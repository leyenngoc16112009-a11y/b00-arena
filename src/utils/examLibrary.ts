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

function slugify(text: string, max: number): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, max)
    .replace(/^-+|-+$/g, '');
}

/** Mỗi lần nạp là một id mới: tên đề để dễ đọc, mốc thời gian và số ngẫu nhiên để không trùng. */
export function createExamId(title: string): string {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `ex_${slugify(title, 40) || 'de'}_${stamp}`;
}

/** Id ghi sẵn trong file JSON; rỗng khi file không có. */
export function toExamId(fileId: string): string {
  const slug = slugify(fileId, 80);
  return slug && `ex_${slug}`;
}

/** Tên chưa ai dùng: "Đề A", "Đề A (2)", "Đề A (3)"... */
export function getFreeTitle(base: string, isTaken: (title: string) => boolean): string {
  let title = base;
  for (let n = 2; isTaken(title); n++) title = `${base} (${n})`;
  return title;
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

/**
 * `items` là toàn bộ câu của đề. Trùng tên với đề khác đang có thì thay hẳn đề đó, không cộng dồn
 * câu; id cũ được ghi là đã xóa để Cloud Sync không tải ngược lại.
 */
export function saveExam(lib: ExamLibrary, items: ArenaQuestion[], meta: ExamSetMeta): ExamLibrary {
  const { [meta.title]: previous, ...metas } = lib.metas;
  const isTaken = (id: string) =>
    id in lib.removed || Object.values(metas).some((m) => m.id === id);
  // Id trong file có thể là id chung chung ("vsat-sinh") mà đề khác đã dùng
  const id =
    meta.id && (meta.id === previous?.id || !isTaken(meta.id)) ? meta.id : createExamId(meta.title);
  const now = Date.now();
  return addQuestions(
    {
      questions: lib.questions.filter((q) => q.examTitle !== meta.title),
      metas: { ...metas, [meta.title]: { ...meta, id, updatedAt: now } },
      removed:
        previous?.id && previous.id !== id
          ? capRemoved({ ...lib.removed, [previous.id]: now })
          : lib.removed,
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

/** Không phụ thuộc thứ tự câu, để hai máy có cùng đề luôn ra cùng một nội dung. */
function getDocContent(doc: ExamDoc): string {
  const items = doc.questions.map((q) => JSON.stringify(q)).sort();
  return `${JSON.stringify(metaKey(doc.meta))}\n${items.join('\n')}`;
}

export function hashDoc(doc: ExamDoc): string {
  return hashText(getDocContent(doc));
}

/** Bản lưu sau thắng; cùng mốc thì chọn theo nội dung rồi id để hai máy ra cùng kết quả. */
function isNewer(a: ExamDoc, b: ExamDoc): boolean {
  const diff = metaTime(a.meta) - metaTime(b.meta) || a.questions.length - b.questions.length;
  if (diff !== 0) return diff > 0;
  const [mine, theirs] = [getDocContent(a), getDocContent(b)];
  return mine !== theirs ? mine > theirs : a.id > b.id;
}

/**
 * Chọn giữa hai bản của cùng một gói. Đề thi lấy nguyên bản mới hơn, không gộp câu của hai bản;
 * chỉ gói câu lẻ mới được cộng dồn vì các câu trong đó không thuộc đề nào.
 */
export function combineDocs(a: ExamDoc, b: ExamDoc): ExamDoc {
  if (a.meta || b.meta) return isNewer(b, a) ? b : a;
  const theirs = new Map(b.questions.map((q) => [q.id, q]));
  const mine = new Set(a.questions.map((q) => q.id));
  return {
    ...a,
    questions: [
      ...a.questions.map((q) => {
        const other = theirs.get(q.id);
        return other && JSON.stringify(other) > JSON.stringify(q) ? other : q;
      }),
      ...b.questions.filter((q) => !mine.has(q.id)),
    ],
  };
}

/**
 * Trộn các đề tải từ Cloud vào kho. Khớp cả id lẫn tên là cùng một đề: bản mới hơn thay cả bộ câu.
 * Chỉ trùng tên: bản mới hơn thay hẳn bản kia. Chỉ trùng id: hai đề khác nhau, đề trên máy nhận
 * id mới. Bỏ đề đã xóa ở máy khác. Đề không còn chỗ thì bỏ qua, không đẩy đề đang có ra ngoài.
 */
export function mergeLibrary(
  lib: ExamLibrary,
  incoming: ExamDoc[],
  removedElsewhere: Record<string, number>
): ExamLibrary {
  let removed = Object.keys(removedElsewhere).some((id) => !(id in lib.removed))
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

  const getLocalDoc = (title: string): ExamDoc => ({
    id: metas[title].id ?? '',
    meta: metas[title],
    questions: questions
      .filter((q) => q.examTitle === title)
      .map(({ examTitle: _title, ...q }) => q),
  });
  const dropLocal = (title: string) => {
    delete metas[title];
    questions = questions.filter((q) => q.examTitle !== title);
  };
  const markRemoved = (id: string, winner: ExamDoc) => {
    if (id) removed = capRemoved({ ...removed, [id]: Math.max(1, metaTime(winner.meta)) });
  };

  incoming.forEach((doc) => {
    if (doc.id in removed) return;
    if (!doc.meta) {
      const known = new Set(questions.map((q) => q.id));
      const fresh = doc.questions.filter((q) => !known.has(q.id));
      if (fresh.length > 0 && questions.length + fresh.length <= MAX_CUSTOM_QUESTIONS) {
        questions = [...questions, ...fresh];
      }
      return;
    }

    const { title } = doc.meta;
    const holder = metas[title] ? getLocalDoc(title) : null;
    if (holder && !isNewer(doc, holder)) {
      if (holder.id !== doc.id) markRemoved(doc.id, holder);
      return;
    }
    const sameId = Object.values(metas).find((m) => m.id === doc.id && m.title !== title);
    const other = sameId ? getLocalDoc(sameId.title) : null;
    const incomingIds = new Set(doc.questions.map((q) => q.id));
    // Bản app cũ từng tự đánh số lại tên đề: câu trùng id nghĩa là vẫn đề đó, chỉ khác tên
    const renamed = other?.questions.some((q) => incomingIds.has(q.id)) ? other : null;
    if (renamed && !isNewer(doc, renamed)) return;

    const freed = (holder?.questions.length ?? 0) + (renamed?.questions.length ?? 0);
    if (questions.length - freed + doc.questions.length > MAX_CUSTOM_QUESTIONS) return;
    if (holder) {
      dropLocal(title);
      if (holder.id !== doc.id) markRemoved(holder.id, doc);
    }
    if (renamed?.meta) dropLocal(renamed.meta.title);
    else if (sameId) {
      metas[sameId.title] = {
        ...sameId,
        id: `ex_${hashText(`${doc.id}|${sameId.title}|${sameId.createdAt}`)}`,
      };
    }
    metas[title] = { ...doc.meta, id: doc.id };
    questions = [...questions, ...doc.questions.map((q) => ({ ...q, examTitle: title }))];
  });

  return { questions, metas, removed };
}
