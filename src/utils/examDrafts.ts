/** Bản nháp bài thi làm dở: mỗi đề giữ tối đa một bản, đi theo Cloud Sync để làm tiếp ở máy khác. */
import { useSyncExternalStore } from 'react';
import type { ArenaAnswer, ArenaQuestion, ExamDraft, ExamDraftState, ExamSession } from '../types/b00';
import { countAnsweredParts, countRequiredParts } from './arenaGrading';
import { toVnIsoString } from './dateFormat';
import { loadExamSession, saveExamSession } from './examSession';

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

function toDraft(session: ExamSession): ExamDraft {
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
    updatedAt: toVnIsoString(Date.now()),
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
  return {
    examId: raw.examId,
    title: String(raw.title ?? 'Đề chưa đặt tên'),
    mode: timed ? 'timed' : 'untimed',
    remainingSeconds: timed ? toSeconds(raw.remainingSeconds) : null,
    elapsedSeconds: toSeconds(raw.elapsedSeconds),
    questionIds,
    userAnswers: Object.fromEntries(
      Object.entries(isRecord(raw.userAnswers) ? raw.userAnswers : {}).filter(
        ([id, answer]) => known.has(id) && isRecord(answer)
      )
    ) as Record<string, ArenaAnswer>,
    flaggedIds: ids(raw.flaggedIds),
    checkedQuestionIds: ids(raw.checkedQuestionIds),
    currentQuestionIndex: Math.min(questionIds.length - 1, toSeconds(raw.currentQuestionIndex)),
    secondsById: Object.fromEntries(
      Object.entries(isRecord(raw.secondsById) ? raw.secondsById : {}).map(([id, s]) => [
        id,
        toSeconds(s),
      ])
    ),
    allowCheck: raw.allowCheck === true,
    updatedAt: raw.updatedAt,
  };
}

/** Nháp chỉ còn hiệu lực khi được lưu sau lần xóa (hoặc nộp bài) gần nhất của đề đó. */
function createDraftState(items: ExamDraft[], removed: Record<string, number>): ExamDraftState {
  const newest = new Map<string, ExamDraft>();
  items.forEach((d) => {
    const at = Date.parse(d.updatedAt);
    const other = newest.get(d.examId);
    if (at <= (removed[d.examId] ?? 0)) return;
    if (!other || at > Date.parse(other.updatedAt)) newest.set(d.examId, d);
  });
  return {
    items: [...newest.values()]
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .slice(0, MAX_DRAFTS),
    removed: Object.fromEntries(
      Object.entries(removed)
        .sort((a, b) => b[1] - a[1])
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
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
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

/** Bản lưu gần nhất đứng đầu. */
export function useExamDrafts(): ExamDraft[] {
  return useSyncExternalStore(subscribe, getDraftState).items;
}

export function saveDraft(session: ExamSession): boolean {
  const draft = toDraft(session);
  return commit(
    createDraftState(
      [draft, ...current.items.filter((d) => d.examId !== draft.examId)],
      current.removed
    )
  );
}

/** Tự lưu ngầm; bài vừa mở chưa đụng tới thì chưa cần nháp. */
export function autosaveDraft(session: ExamSession): void {
  const touched =
    session.currentIdx > 0 ||
    session.flagged.length > 0 ||
    Object.keys(session.answers).length > 0;
  if (touched) saveDraft(session);
}

/** Để lại dấu vết xóa, nếu không bản nháp sẽ sống lại từ cloud. */
export function removeDraft(examId: string): void {
  if (!current.items.some((d) => d.examId === examId)) return;
  commit(createDraftState(current.items, { ...current.removed, [examId]: Date.now() }));
}

export function applyIncomingDrafts(raw: unknown): void {
  const next = mergeDraftStates(current, normalizeDraftState(raw));
  if (JSON.stringify(next) !== JSON.stringify(current)) commit(next);
}

/**
 * Gọi một lần lúc mở app: bài bấm giờ hết hạn trong lúc app đóng thì quay về bản nháp tự lưu
 * thay vì bị nộp ngay khi mở lại.
 */
export function shelveExpiredSession(): void {
  const session = loadExamSession();
  if (!session || session.timed === false || session.pausedAt || session.deadline > Date.now()) {
    return;
  }
  const examId = getSessionExamId(session);
  if (current.items.some((d) => d.examId === examId)) saveExamSession(null);
}
