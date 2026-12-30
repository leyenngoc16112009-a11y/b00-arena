/** Bản nháp bài thi làm dở: mỗi đề giữ tối đa một bản, đi theo Cloud Sync để làm tiếp ở máy khác. */
import { saveLocal } from './localStore';
import { useSyncExternalStore } from 'react';
import type { ArenaAnswer, ArenaQuestion, ExamDraft, ExamDraftState, ExamSession } from '../types/b00';
import { countAnsweredParts, countRequiredParts } from './arenaGrading';
import { toVnIsoString } from './dateFormat';
import { hashText } from './examLibrary';
import { capLegacySeconds, loadExamSession, saveExamSession } from './examSession';

const STORAGE_KEY = 'b00_exam_drafts_v1';
const MAX_DRAFTS = 20;
const MAX_REMOVED = 200;

/** Khóa nháp của đề rút ngẫu nhiên từ ngân hàng. */
export const BANK_EXAM_ID = 'bank';

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function toSeconds(v: unknown): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/* ---------- Đồng hồ và chuyển đổi với bài đang chạy ---------- */

/** Bài bắt đầu từ bản app cũ chưa có `examId`. */
export function getSessionExamId(session: ExamSession): string {
  return session.examId ?? `title:${session.title}`;
}

/** Chạy lại đồng hồ đang tạm dừng: dời cả mốc bắt đầu lẫn hạn nộp đúng bằng quãng đã dừng. */
export function resumeClock(session: ExamSession): ExamSession {
  if (!session.pausedAt) return session;
  const gap = Math.max(0, Date.now() - session.pausedAt);
  return {
    ...session,
    startedAt: session.startedAt + gap,
    deadline: session.deadline + gap,
    pausedAt: undefined,
  };
}

function sumSeconds(secondsById: Record<string, number>): number {
  return Object.values(secondsById).reduce((sum, s) => sum + s, 0);
}

/** Chỉ gồm phần quyết định ý nghĩa của đáp án: đổi thứ tự phương án là thành câu khác. */
export function getQuestionKey(q: ArenaQuestion): string {
  return hashText(
    JSON.stringify([
      q.format,
      q.question,
      q.options ?? [],
      (q.statements ?? []).map((s) => s.text),
      (q.pairs ?? []).map((p) => [p.left, p.right]),
      q.extraRights ?? [],
    ])
  );
}

function getQuestionKeys(
  questionIds: string[],
  byId: ReadonlyMap<string, ArenaQuestion>
): string[] | undefined {
  const keys = questionIds.flatMap((id) => {
    const q = byId.get(id);
    return q ? [getQuestionKey(q)] : [];
  });
  return keys.length === questionIds.length ? keys : undefined;
}

/** Mốc cho một thao tác mới, luôn đứng sau lần xóa nháp gần nhất dù đồng hồ hai máy lệch nhau. */
export function getActionTime(examId: string): number {
  return Math.max(Date.now(), (current.removed[examId] ?? 0) + 1);
}

function toDraft(session: ExamSession, questionKeys?: string[]): ExamDraft {
  const now = session.pausedAt ?? Date.now();
  const timed = session.timed !== false;
  return {
    examId: getSessionExamId(session),
    title: session.title,
    mode: timed ? 'timed' : 'untimed',
    remainingSeconds: timed ? Math.max(0, Math.ceil((session.deadline - now) / 1000)) : null,
    elapsedSeconds: timed
      ? Math.max(0, Math.floor((now - session.startedAt) / 1000))
      : sumSeconds(session.secondsById),
    questionIds: session.questionIds,
    userAnswers: session.answers,
    flaggedIds: session.flagged,
    checkedQuestionIds: session.checked ?? [],
    currentQuestionIndex: session.currentIdx,
    secondsById: session.secondsById,
    allowCheck: session.allowCheck === true,
    updatedAt: toVnIsoString(session.updatedAt ?? Date.now()),
    activeClock: true,
    ...(session.runId ? { runId: session.runId } : {}),
    ...(questionKeys ? { questionKeys } : {}),
  };
}

export function draftToSession(draft: ExamDraft): ExamSession {
  const now = Date.now();
  return {
    id: `exam_${now}`,
    examId: draft.examId,
    title: draft.title,
    questionIds: draft.questionIds,
    answers: draft.userAnswers,
    flagged: draft.flaggedIds,
    checked: draft.checkedQuestionIds,
    allowCheck: draft.allowCheck,
    secondsById: draft.secondsById,
    currentIdx: draft.currentQuestionIndex,
    startedAt: now - draft.elapsedSeconds * 1000,
    timed: draft.mode === 'timed',
    deadline:
      draft.remainingSeconds === null
        ? Number.MAX_SAFE_INTEGER
        : now + draft.remainingSeconds * 1000,
    updatedAt: Date.parse(draft.updatedAt),
    activeClock: true,
    runId: draft.runId ?? `run_${draft.examId}_${draft.updatedAt}`,
  };
}

/** Số câu đã trả lời đủ. */
export function countDraftAnswered(
  draft: ExamDraft,
  byId: ReadonlyMap<string, ArenaQuestion>
): number {
  return draft.questionIds.filter((id) => {
    const q = byId.get(id);
    const parts = q ? countAnsweredParts(q, draft.userAnswers[id]) : 0;
    return q !== undefined && parts > 0 && parts >= countRequiredParts(q);
  }).length;
}

/* ---------- Chuẩn hóa và trộn hai máy ---------- */

function normalizeDraft(raw: unknown): ExamDraft | null {
  if (!isRecord(raw) || typeof raw.examId !== 'string' || !raw.examId) return null;
  if (!Array.isArray(raw.questionIds) || raw.questionIds.length === 0) return null;
  if (typeof raw.updatedAt !== 'string' || Number.isNaN(Date.parse(raw.updatedAt))) return null;
  const questionIds = raw.questionIds.map(String);
  const known = new Set(questionIds);
  const ids = (v: unknown) => (Array.isArray(v) ? v.map(String).filter((id) => known.has(id)) : []);
  const timed = raw.mode !== 'untimed';
  const answers = isRecord(raw.userAnswers) ? raw.userAnswers : {};
  const seconds = Object.fromEntries(
    Object.entries(isRecord(raw.secondsById) ? raw.secondsById : {}).map(([id, s]) => [
      id,
      toSeconds(s),
    ])
  );
  const legacyClock = !timed && raw.activeClock !== true;
  const secondsById = legacyClock ? capLegacySeconds(seconds) : seconds;
  const keys = raw.questionKeys;
  return {
    examId: raw.examId,
    title: String(raw.title ?? 'Đề chưa đặt tên'),
    mode: timed ? 'timed' : 'untimed',
    remainingSeconds: timed ? toSeconds(raw.remainingSeconds) : null,
    elapsedSeconds: legacyClock
      ? Math.min(toSeconds(raw.elapsedSeconds), sumSeconds(secondsById))
      : toSeconds(raw.elapsedSeconds),
    questionIds,
    // Theo thứ tự câu, để hai máy có cùng nháp thì ra cùng một nội dung
    userAnswers: Object.fromEntries(
      questionIds.flatMap((id) => (isRecord(answers[id]) ? [[id, answers[id]]] : []))
    ) as Record<string, ArenaAnswer>,
    flaggedIds: ids(raw.flaggedIds),
    checkedQuestionIds: ids(raw.checkedQuestionIds),
    currentQuestionIndex: Math.min(questionIds.length - 1, toSeconds(raw.currentQuestionIndex)),
    secondsById: Object.fromEntries(
      questionIds.flatMap((id) => (secondsById[id] ? [[id, secondsById[id]]] : []))
    ),
    allowCheck: raw.allowCheck === true,
    updatedAt: raw.updatedAt,
    ...(raw.activeClock === true ? { activeClock: true } : {}),
    ...(typeof raw.runId === 'string' ? { runId: raw.runId } : {}),
    ...(Array.isArray(keys) && keys.length === questionIds.length
      ? { questionKeys: keys.map(String) }
      : {}),
  };
}

/** Bản thao tác sau thắng; cùng mốc thì bản đã làm lâu hơn, rồi tới nội dung để hai máy chọn giống nhau. */
function isNewerDraft(a: ExamDraft, b: ExamDraft): boolean {
  const diff =
    Date.parse(a.updatedAt) - Date.parse(b.updatedAt) || a.elapsedSeconds - b.elapsedSeconds;
  return diff !== 0 ? diff > 0 : JSON.stringify(a) > JSON.stringify(b);
}

/** Hai máy cùng làm tiếp một lượt: câu bản mới chưa trả lời thì giữ đáp án của bản kia. */
function combineDrafts(a: ExamDraft, b: ExamDraft): ExamDraft {
  const [winner, other] = isNewerDraft(b, a) ? [b, a] : [a, b];
  if (!winner.runId || winner.runId !== other.runId) return winner;
  const filled = winner.questionIds.filter(
    (id) => !winner.userAnswers[id] && other.userAnswers[id]
  );
  if (filled.length === 0) return winner;
  return {
    ...winner,
    userAnswers: Object.fromEntries(
      winner.questionIds.flatMap((id) => {
        const answer = winner.userAnswers[id] ?? other.userAnswers[id];
        return answer ? [[id, answer]] : [];
      })
    ),
    checkedQuestionIds: [
      ...winner.checkedQuestionIds,
      ...filled.filter(
        (id) => other.checkedQuestionIds.includes(id) && !winner.checkedQuestionIds.includes(id)
      ),
    ],
  };
}

/** Nháp chỉ còn hiệu lực khi được lưu sau lần xóa (hoặc nộp bài) gần nhất của đề đó. */
function createDraftState(items: ExamDraft[], removed: Record<string, number>): ExamDraftState {
  const newest = new Map<string, ExamDraft>();
  items.forEach((d) => {
    if (Date.parse(d.updatedAt) <= (removed[d.examId] ?? 0)) return;
    const other = newest.get(d.examId);
    newest.set(d.examId, other ? combineDrafts(other, d) : d);
  });
  return {
    items: [...newest.values()]
      .sort(
        (a, b) =>
          Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || (a.examId < b.examId ? -1 : 1)
      )
      .slice(0, MAX_DRAFTS),
    removed: Object.fromEntries(
      Object.entries(removed)
        .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
        .slice(0, MAX_REMOVED)
    ),
  };
}

export function normalizeDraftState(raw: unknown): ExamDraftState {
  if (!isRecord(raw)) return { items: [], removed: {} };
  return createDraftState(
    (Array.isArray(raw.items) ? raw.items : []).flatMap((item) => normalizeDraft(item) ?? []),
    Object.fromEntries(
      Object.entries(isRecord(raw.removed) ? raw.removed : {}).flatMap(([id, at]) =>
        Number(at) > 0 ? [[id, Number(at)]] : []
      )
    )
  );
}

export function mergeDraftStates(a: ExamDraftState, b: ExamDraftState): ExamDraftState {
  const removed = { ...a.removed };
  Object.entries(b.removed).forEach(([id, at]) => {
    removed[id] = Math.max(at, removed[id] ?? 0);
  });
  return createDraftState([...a.items, ...b.items], removed);
}

/* ---------- Kho nháp ---------- */

// Để ngoài state của App: tự lưu sau mỗi đáp án không được kéo cả app render lại
function readStorage(): ExamDraftState {
  try {
    return normalizeDraftState(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return { items: [], removed: {} };
  }
}

let current = readStorage();
const listeners = new Set<() => void>();

function publish(next: ExamDraftState): void {
  current = next;
  listeners.forEach((notify) => notify());
}

/** Trả về false khi trình duyệt không cho ghi (hết bộ nhớ); nháp khi đó chỉ còn trong phiên này. */
function commit(next: ExamDraftState): boolean {
  publish(next);
  return saveLocal(STORAGE_KEY, JSON.stringify(next));
}

window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEY) publish(readStorage());
});

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

export function getDraftState(): ExamDraftState {
  return current;
}

/** `items`: bản lưu gần nhất đứng đầu. */
export function useDraftState(): ExamDraftState {
  return useSyncExternalStore(subscribe, getDraftState);
}

/** Chỉ render lại khi số bản nháp đổi. */
export function useDraftCount(): number {
  return useSyncExternalStore(subscribe, () => current.items.length);
}

/** Không đè lên bản nháp mới hơn vừa tải từ máy khác. */
export function saveDraft(
  session: ExamSession,
  byId: ReadonlyMap<string, ArenaQuestion>
): boolean {
  const draft = normalizeDraft(toDraft(session, getQuestionKeys(session.questionIds, byId)));
  return draft ? commit(createDraftState([draft, ...current.items], current.removed)) : false;
}

/** Tự lưu ngầm; bài vừa mở chưa đụng tới thì chưa cần nháp. */
export function autosaveDraft(
  session: ExamSession,
  byId: ReadonlyMap<string, ArenaQuestion>
): void {
  const touched =
    session.currentIdx > 0 ||
    session.flagged.length > 0 ||
    Object.keys(session.answers).length > 0;
  if (touched) saveDraft(session, byId);
}

/** Để lại dấu vết xóa, nếu không bản nháp sẽ sống lại từ cloud. */
export function removeDraft(examId: string): void {
  const saved = current.items.find((d) => d.examId === examId);
  // Nháp có thể đến từ máy chạy nhanh giờ hơn
  const at = Math.max(getActionTime(examId), saved ? Date.parse(saved.updatedAt) + 1 : 0);
  commit(createDraftState(current.items, { ...current.removed, [examId]: at }));
}

function commitIfChanged(next: ExamDraftState): void {
  if (JSON.stringify(next) !== JSON.stringify(current)) commit(next);
}

export function applyIncomingDrafts(raw: unknown): void {
  commitIfChanged(mergeDraftStates(current, normalizeDraftState(raw)));
}

/**
 * Cùng một đề nạp riêng trên hai máy có hai id; đồng bộ chỉ giữ lại một. Chuyển bản nháp của id đã
 * mất sang đề đang có cùng tên, khớp từng câu theo nội dung. Không khớp đủ thì giữ nguyên bản nháp.
 */
export function adoptOrphanDrafts(
  sets: { id?: string; title: string }[],
  questions: ArenaQuestion[]
): void {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const liveIds = new Set(sets.map((s) => s.id));
  let { removed } = current;
  const items = current.items.map((draft) => {
    const known = draft.questionIds.every((id) => byId.has(id));
    const questionKeys =
      draft.questionKeys ?? (known ? getQuestionKeys(draft.questionIds, byId) : undefined);
    const own = questionKeys && !draft.questionKeys ? { ...draft, questionKeys } : draft;
    if (liveIds.has(draft.examId) || draft.examId === BANK_EXAM_ID) return own;
    if (draft.examId.startsWith('retake:')) return own;
    const id = sets.find((s) => s.title === draft.title)?.id;
    if (!id) return own;

    let questionIds = draft.questionIds;
    if (!known) {
      const pool = new Map<string, string[]>();
      questions
        .filter((q) => q.examTitle === draft.title)
        .forEach((q) => {
          const key = getQuestionKey(q);
          pool.set(key, [...(pool.get(key) ?? []), q.id]);
        });
      questionIds = (questionKeys ?? []).flatMap((key) => pool.get(key)?.shift() ?? []);
      if (questionIds.length !== draft.questionIds.length) return own;
    }
    const renamed = new Map(draft.questionIds.map((old, i) => [old, questionIds[i]]));
    const rename = (old: string) => renamed.get(old) ?? old;
    const renameKeys = <T,>(map: Record<string, T>): Record<string, T> =>
      Object.fromEntries(Object.entries(map).map(([old, value]) => [rename(old), value]));
    removed = {
      ...removed,
      [draft.examId]: Math.max(removed[draft.examId] ?? 0, Date.parse(draft.updatedAt)),
    };
    return {
      ...own,
      examId: id,
      questionIds,
      userAnswers: renameKeys(draft.userAnswers),
      flaggedIds: draft.flaggedIds.map(rename),
      checkedQuestionIds: draft.checkedQuestionIds.map(rename),
      secondsById: renameKeys(draft.secondsById),
    };
  });
  commitIfChanged(createDraftState(items, removed));
}

/**
 * Gọi một lần lúc mở app, trước mọi lượt đồng bộ. Bài lưu từ bản app cũ chưa có mốc thao tác thì
 * lấy theo bản nháp cùng máy, để so đúng với nháp sắp tải về từ máy khác.
 *
 * Bài bấm giờ hết hạn trong lúc app đóng thì quay về bản nháp tự lưu thay vì bị nộp ngay.
 */
export function prepareSavedSession(): void {
  const session = loadExamSession();
  if (!session) return;
  const examId = getSessionExamId(session);
  const draft = current.items.find((d) => d.examId === examId);
  if (!session.updatedAt) {
    saveExamSession({
      ...session,
      updatedAt: draft ? Date.parse(draft.updatedAt) : session.startedAt,
    });
  }
  if (session.timed === false || session.pausedAt || session.deadline > Date.now()) {
    return;
  }
  if (draft) saveExamSession(null);
}
