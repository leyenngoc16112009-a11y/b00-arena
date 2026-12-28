/** Kho đề tự nạp: gom câu theo đề và trộn kho của hai máy. Mọi hàm ở đây đều thuần, không đọc/ghi storage. */
import type { ArenaQuestion, ExamSetMeta } from '../types/b00';
import { getDefaultVsatMinutes } from './vsatScoring';

/** Giới hạn ngân hàng câu tự thêm để không tràn localStorage. */
export const MAX_CUSTOM_QUESTIONS = 600;
const MAX_REMOVED = 300;
/** Câu lẻ không thuộc đề nào (biến thể, câu tạo từ video) đi chung một gói. */
export const LOOSE_DOC_ID = 'loose';

export interface ExamLibrary {
  /** Câu mới thêm đứng đầu. */
  questions: ArenaQuestion[];
  /** Khóa là tên đề, vì câu hỏi trỏ về đề bằng `examTitle`. */
  metas: Record<string, ExamSetMeta>;
  /** Id đề đã xóa -> thời điểm xóa, để máy khác không làm sống lại. */
  removed: Record<string, number>;
}

/** Một đề tách rời khỏi kho; câu không mang `examTitle`, tên lấy từ `meta`. */
export interface ExamDoc {
  id: string;
  meta: ExamSetMeta | null;
  questions: ArenaQuestion[];
}

/** cyrb53: đủ để nhận ra nội dung đổi, không dùng cho bảo mật. */
export function hashText(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    a = Math.imul(a ^ ch, 2654435761);
    b = Math.imul(b ^ ch, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

export function capRemoved(removed: Record<string, number>): Record<string, number> {
  const entries = Object.entries(removed);
  return entries.length <= MAX_REMOVED
    ? removed
    : Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, MAX_REMOVED));
}

export function createExamId(): string {
  return `ex_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Đề nạp từ bản cũ chưa có id, thậm chí chưa có meta: cấp cho đủ để đồng bộ được. */
export function normalizeLibrary(lib: ExamLibrary): ExamLibrary {
  const metas = { ...lib.metas };
  let changed = false;
  const byTitle = new Map<string, ArenaQuestion[]>();
  lib.questions.forEach((q) => {
    if (!q.examTitle) return;
    const items = byTitle.get(q.examTitle);
    if (items) items.push(q);
    else byTitle.set(q.examTitle, [q]);
  });
  byTitle.forEach((items, title) => {
    if (metas[title]?.id) return;
    const subject = items.every((q) => q.subject === items[0].subject) ? items[0].subject : null;
    const firstId = items.map((q) => q.id).sort()[0];
    metas[title] = {
      ...(metas[title] ?? {
        title,
        subject,
        minutes: getDefaultVsatMinutes(subject),
        createdAt: 0,
      }),
      id: `ex_${hashText(`${title}|${firstId}`)}`,
    };
    changed = true;
  });
  return changed ? { ...lib, metas } : lib;
}

export function addQuestions(lib: ExamLibrary, items: ArenaQuestion[]): ExamLibrary {
  return normalizeLibrary({
    ...lib,
    questions: [...items, ...lib.questions].slice(0, MAX_CUSTOM_QUESTIONS),
  });
}

export function saveExam(lib: ExamLibrary, items: ArenaQuestion[], meta: ExamSetMeta): ExamLibrary {
  return addQuestions(
    {
      ...lib,
      metas: {
        ...lib.metas,
        [meta.title]: {
          ...meta,
          id: lib.metas[meta.title]?.id ?? createExamId(),
          updatedAt: Date.now(),
        },
      },
    },
    items
  );
}

export function removeExam(lib: ExamLibrary, title: string): ExamLibrary {
  const id = lib.metas[title]?.id;
  const { [title]: _dropped, ...metas } = lib.metas;
  return {
    questions: lib.questions.filter((q) => q.examTitle !== title),
    metas,
    removed: id ? capRemoved({ ...lib.removed, [id]: Date.now() }) : lib.removed,
  };
}

/* ---------- Tách và trộn từng đề ---------- */

function metaTime(meta: ExamSetMeta | null): number {
  return meta?.updatedAt ?? meta?.createdAt ?? 0;
}

function metaKey(meta: ExamSetMeta | null): unknown[] | null {
  return meta && [meta.title, meta.subject, meta.minutes, meta.createdAt, meta.updatedAt ?? 0];
}

/** Bản sửa sau thắng; cùng mốc thì chọn theo nội dung để hai máy ra cùng kết quả. */
function isNewer(a: ExamSetMeta | null, b: ExamSetMeta | null): boolean {
  const diff = metaTime(a) - metaTime(b);
  return diff !== 0 ? diff > 0 : JSON.stringify(metaKey(a)) > JSON.stringify(metaKey(b));
}

export function toDocs(lib: ExamLibrary): ExamDoc[] {
  const docs = new Map<string, ExamDoc>();
  lib.questions.forEach(({ examTitle, ...question }) => {
    const meta = (examTitle && lib.metas[examTitle]) || null;
    const id = meta?.id ?? LOOSE_DOC_ID;
    const doc = docs.get(id);
    if (doc) doc.questions.push(question);
    else docs.set(id, { id, meta, questions: [question] });
  });
  return [...docs.values()];
}

/** Không phụ thuộc thứ tự câu, để hai máy có cùng đề luôn ra cùng một mã. */
export function hashDoc(doc: ExamDoc): string {
  const items = doc.questions.map((q) => JSON.stringify(q)).sort();
  return hashText(`${JSON.stringify(metaKey(doc.meta))}\n${items.join('\n')}`);
}

export function unionDocs(a: ExamDoc, b: ExamDoc): ExamDoc {
  const theirs = new Map(b.questions.map((q) => [q.id, q]));
  const mine = new Set(a.questions.map((q) => q.id));
  const timeDiff = metaTime(a.meta) - metaTime(b.meta);
  return {
    id: a.id,
    meta: isNewer(b.meta, a.meta) ? b.meta : a.meta,
    questions: [
      ...a.questions.map((q) => {
        const other = theirs.get(q.id);
        if (!other || timeDiff > 0) return q;
        return timeDiff < 0 || JSON.stringify(other) > JSON.stringify(q) ? other : q;
      }),
      ...b.questions.filter((q) => !mine.has(q.id)),
    ],
  };
}

/** Hai đề khác nhau trùng tên: đề nạp trước giữ tên, máy nào tính cũng ra như nhau. */
function keepsTitle(a: ExamSetMeta, b: ExamSetMeta): boolean {
  return a.createdAt !== b.createdAt ? a.createdAt < b.createdAt : (a.id ?? '') < (b.id ?? '');
}

/**
 * Trộn các đề tải từ Cloud vào kho theo id: thêm đề chưa có, bổ sung câu còn thiếu,
 * bỏ đề đã xóa ở máy khác. Đề không còn chỗ thì bỏ qua, không đẩy đề đang có ra ngoài.
 */
export function mergeLibrary(
  lib: ExamLibrary,
  incoming: ExamDoc[],
  removedElsewhere: Record<string, number>
): ExamLibrary {
  const removed = Object.keys(removedElsewhere).some((id) => !(id in lib.removed))
    ? capRemoved({ ...removedElsewhere, ...lib.removed })
    : lib.removed;
  const metas = { ...lib.metas };
  let questions = lib.questions;

  const gone = new Set(
    Object.keys(metas).filter((title) => (metas[title].id ?? '') in removed)
  );
  if (gone.size > 0) {
    gone.forEach((title) => delete metas[title]);
    questions = questions.filter((q) => !q.examTitle || !gone.has(q.examTitle));
  }

  const rename = (from: string, meta: ExamSetMeta) => {
    delete metas[from];
    metas[meta.title] = meta;
    questions = questions.map((q) => (q.examTitle === from ? { ...q, examTitle: meta.title } : q));
  };
  const withFreeTitle = (meta: ExamSetMeta): ExamSetMeta => {
    let title = meta.title;
    for (let n = 2; metas[title]; n++) title = `${meta.title} (${n})`;
    return { ...meta, title, updatedAt: metaTime(meta) + 1 };
  };

  incoming.forEach((doc) => {
    if (doc.id in removed) return;
    const known = new Set(questions.map((q) => q.id));
    const fresh = doc.questions.filter((q) => !known.has(q.id));
    if (questions.length + fresh.length > MAX_CUSTOM_QUESTIONS) return;
    if (!doc.meta) {
      if (fresh.length > 0) questions = [...questions, ...fresh];
      return;
    }

    const current = Object.values(metas).find((m) => m.id === doc.id) ?? null;
    let meta: ExamSetMeta =
      current && !isNewer(doc.meta, current) ? current : { ...doc.meta, id: doc.id };
    const holder = metas[meta.title];
    if (holder && holder.id !== doc.id) {
      if (holder.id && keepsTitle(holder, meta)) meta = withFreeTitle(meta);
      else rename(meta.title, withFreeTitle(holder));
    }
    if (current && current.title !== meta.title) rename(current.title, meta);
    else metas[meta.title] = meta;

    if (current && metaTime(doc.meta) > metaTime(current)) {
      const theirs = new Map(doc.questions.map((q) => [q.id, q]));
      questions = questions.map((q) =>
        theirs.has(q.id) ? { ...(theirs.get(q.id) as ArenaQuestion), examTitle: meta.title } : q
      );
    }
    if (fresh.length > 0) {
      questions = [...questions, ...fresh.map((q) => ({ ...q, examTitle: meta.title }))];
    }
  });

  return { questions, metas, removed };
}
