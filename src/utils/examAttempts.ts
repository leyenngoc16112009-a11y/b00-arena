import type {
  ArenaAnswer,
  ArenaQuestion,
  B00Subject,
  ExamAttempt,
  ExamAttemptState,
  ExamJournal,
  ExamJournalEntry,
  ExamPartScore,
} from '../types/b00';
import { gradeQuestion } from './arenaGrading';
import { MAX_JOURNAL_ENTRIES, buildJournalEntry } from './examDebrief';
import {
  VSAT_PARTS,
  VSAT_POINTS_PER_QUESTION,
  formatPoints,
  round2,
  scoreVsatQuestion,
} from './vsatScoring';

/** Mảng ExamAttempt, giữ nguyên dạng cũ để bài đã lưu vẫn đọc được. */
export const EXAM_ATTEMPTS_STORAGE_KEY = 'b00_exam_attempts_v1';
export const EXAM_ATTEMPTS_REMOVED_KEY = 'b00_exam_attempts_removed_v1';
/** Bằng nhật ký đúc kết để lượt nào còn trong lịch sử cũng còn phần đúc kết. */
const MAX_ATTEMPTS = MAX_JOURNAL_ENTRIES;
/** Payload đồng bộ chỉ mang các lượt gần nhất; máy nào đã có lượt cũ hơn vẫn giữ. */
const MAX_SYNCED_ATTEMPTS = 20;
const MAX_REMOVED = 300;

/* ---------- Điểm của một lượt ---------- */

export function buildPartBreakdown(
  attempt: Pick<ExamAttempt, 'questionIds' | 'answers'>,
  byId: ReadonlyMap<string, ArenaQuestion>
): ExamPartScore[] {
  return VSAT_PARTS.flatMap(({ format }) => {
    const points = attempt.questionIds.flatMap((id) => {
      const q = byId.get(id);
      return q?.format === format ? [scoreVsatQuestion(q, attempt.answers[id])] : [];
    });
    if (points.length === 0) return [];
    return [
      {
        format,
        count: points.length,
        earned: round2(points.reduce((sum, p) => sum + p, 0)),
        max: points.length * VSAT_POINTS_PER_QUESTION,
      },
    ];
  });
}

/** Chép điểm vào lượt làm để vẫn xem được khi đề đã bị xóa hoặc nằm ở máy khác. */
export function withScoreSummary(
  attempt: ExamAttempt,
  entry: ExamJournalEntry,
  byId: ReadonlyMap<string, ArenaQuestion>
): ExamAttempt {
  return {
    ...attempt,
    subject: entry.subject,
    score150: entry.score150,
    score10: entry.score10,
    percentile: entry.rank,
    partBreakdown: buildPartBreakdown(attempt, byId),
    debriefNote: entry.note,
  };
}

/** Câu chưa trọn điểm của lượt này, bỏ qua câu không còn trong ngân hàng. */
export function getLostQuestionIds(
  attempt: ExamAttempt,
  byId: ReadonlyMap<string, ArenaQuestion>
): string[] {
  return attempt.questionIds.filter((id) => {
    const q = byId.get(id);
    return q !== undefined && !gradeQuestion(q, attempt.answers[id]).correct;
  });
}

/* ---------- Lịch sử: đánh số lần làm và so sánh ---------- */

export interface HistoryRow {
  attempt: ExamAttempt;
  subject: B00Subject | null;
  /** null khi bài cũ chưa lưu điểm mà đề đã bị xóa. */
  score150: number | null;
  score10: number | null;
  rank: string | null;
  parts: ExamPartScore[];
  note: string;
  /** Lần thứ mấy làm đúng bộ câu này, tính từ 1. */
  no: number;
  /** Chênh lệch điểm /150 so với lần làm liền trước. */
  delta: number | null;
  /** Số câu của lượt này còn trong ngân hàng trên máy. */
  available: number;
  canReview: boolean;
  /** Các lượt cùng bộ câu có cùng khóa. */
  examKey: string;
}

/** Cùng đề nghĩa là cùng bộ câu: hai lần rút ngẫu nhiên trùng tên không so được với nhau. */
function getExamKey(attempt: ExamAttempt): string {
  return [...attempt.questionIds].sort().join('|');
}

/** Lượt mới nhất đứng đầu. */
export function buildHistoryRows(
  attempts: ExamAttempt[],
  journal: ExamJournal,
  byId: ReadonlyMap<string, ArenaQuestion>
): HistoryRow[] {
  const latestByExam = new Map<string, HistoryRow>();
  return [...attempts]
    .sort((a, b) => a.finishedAt - b.finishedAt)
    .map((attempt) => {
      const available = attempt.questionIds.filter((id) => byId.has(id)).length;
      const complete = available === attempt.questionIds.length;
      const saved = journal[attempt.id];
      const entry =
        saved ??
        (attempt.score150 === undefined && complete ? buildJournalEntry(attempt, byId) : undefined);
      const examKey = getExamKey(attempt);
      const prev = latestByExam.get(examKey);
      const score150 = attempt.score150 ?? entry?.score150 ?? null;
      const row: HistoryRow = {
        attempt,
        subject: attempt.subject ?? entry?.subject ?? null,
        score150,
        score10: attempt.score10 ?? entry?.score10 ?? null,
        rank: attempt.percentile ?? entry?.rank ?? null,
        parts: attempt.partBreakdown ?? (complete ? buildPartBreakdown(attempt, byId) : []),
        note: saved?.note || attempt.debriefNote || '',
        no: (prev?.no ?? 0) + 1,
        delta:
          prev && prev.score150 !== null && score150 !== null
            ? round2(score150 - prev.score150)
            : null,
        available,
        canReview: saved !== undefined || available > 0,
        examKey,
      };
      latestByExam.set(examKey, row);
      return row;
    })
    .reverse();
}

export function describeDelta({ delta, no }: HistoryRow): string {
  if (delta === null) return '';
  if (delta === 0) return `Bằng điểm Lần ${no - 1}`;
  return `${delta > 0 ? 'Tăng' : 'Giảm'} ${formatPoints(Math.abs(delta))} điểm so với Lần ${no - 1}`;
}

/* ---------- Lưu trữ & đồng bộ ---------- */

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function toNumber(v: unknown): number {
  return Number.isFinite(Number(v)) ? Number(v) : 0;
}

/**
 * Dạng gọn để đồng bộ: đáp án, cờ và số giây xếp theo thứ tự `questionIds`
 * nên id câu chỉ xuất hiện một lần.
 */
function packAttempt(a: ExamAttempt): Record<string, unknown> {
  const { answers, flagged, secondsById, ...rest } = a;
  return {
    ...rest,
    packedAnswers: a.questionIds.map((id) => answers[id] ?? 0),
    packedFlags: a.questionIds.flatMap((id, i) => (flagged.includes(id) ? [i] : [])),
    packedSeconds: a.questionIds.map((id) => secondsById[id] ?? 0),
  };
}

function normalizeAttempt(raw: unknown): ExamAttempt | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || !Array.isArray(raw.questionIds)) return null;
  const finishedAt = toNumber(raw.finishedAt);
  if (!finishedAt) return null;
  const questionIds = raw.questionIds.map(String);
  const { packedAnswers, packedFlags, packedSeconds } = raw;

  const answers = Array.isArray(packedAnswers)
    ? Object.fromEntries(
        questionIds.flatMap((id, i) => (isRecord(packedAnswers[i]) ? [[id, packedAnswers[i]]] : []))
      )
    : isRecord(raw.answers)
      ? raw.answers
      : {};
  const secondsById = Array.isArray(packedSeconds)
    ? Object.fromEntries(
        questionIds.flatMap((id, i) =>
          toNumber(packedSeconds[i]) > 0 ? [[id, toNumber(packedSeconds[i])]] : []
        )
      )
    : isRecord(raw.secondsById)
      ? raw.secondsById
      : {};
  const flagged = Array.isArray(packedFlags)
    ? questionIds.filter((_, i) => packedFlags.includes(i))
    : Array.isArray(raw.flagged)
      ? raw.flagged.map(String)
      : [];
  const subject = (['Toán học', 'Hóa học', 'Sinh học'] as const).find((s) => s === raw.subject);

  return {
    id: raw.id,
    title: String(raw.title ?? 'Đề chưa đặt tên'),
    questionIds,
    answers: answers as Record<string, ArenaAnswer>,
    flagged,
    secondsById: secondsById as Record<string, number>,
    finishedAt,
    usedSec: toNumber(raw.usedSec),
    score: toNumber(raw.score),
    timed: raw.timed !== false,
    ...(typeof raw.score150 === 'number'
      ? {
          subject: subject ?? null,
          score150: raw.score150,
          score10: typeof raw.score10 === 'number' ? raw.score10 : null,
          percentile: typeof raw.percentile === 'string' ? raw.percentile : null,
        }
      : {}),
    ...(Array.isArray(raw.partBreakdown)
      ? {
          partBreakdown: raw.partBreakdown.flatMap((p: unknown): ExamPartScore[] => {
            const part = isRecord(p) && VSAT_PARTS.find((v) => v.format === p.format);
            return part && isRecord(p)
              ? [
                  {
                    format: part.format,
                    count: toNumber(p.count),
                    earned: toNumber(p.earned),
                    max: toNumber(p.max),
                  },
                ]
              : [];
          }),
        }
      : {}),
    ...(typeof raw.debriefNote === 'string' ? { debriefNote: raw.debriefNote } : {}),
  };
}

function createAttemptState(
  items: ExamAttempt[],
  removed: Record<string, number>,
  limit = MAX_ATTEMPTS
): ExamAttemptState {
  return {
    items: items
      .filter((a) => !(a.id in removed))
      .sort((a, b) => b.finishedAt - a.finishedAt)
      .slice(0, limit),
    removed: Object.fromEntries(
      Object.entries(removed)
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_REMOVED)
    ),
  };
}

export function normalizeAttemptState(raw: unknown): ExamAttemptState {
  if (!isRecord(raw)) return { items: [], removed: {} };
  const items = Array.isArray(raw.items) ? raw.items : [];
  const removed = isRecord(raw.removed) ? raw.removed : {};
  return createAttemptState(
    items.flatMap((item) => normalizeAttempt(item) ?? []),
    Object.fromEntries(Object.entries(removed).map(([id, at]) => [id, toNumber(at)]))
  );
}

export function loadAttemptState(): ExamAttemptState {
  const read = (key: string): unknown => {
    try {
      return JSON.parse(window.localStorage.getItem(key) ?? 'null');
    } catch {
      return null;
    }
  };
  return normalizeAttemptState({
    items: read(EXAM_ATTEMPTS_STORAGE_KEY),
    removed: read(EXAM_ATTEMPTS_REMOVED_KEY),
  });
}

/** Ném lỗi khi bộ nhớ đầy để nơi gọi báo cho người học. */
export function saveAttemptState(state: ExamAttemptState): void {
  window.localStorage.setItem(EXAM_ATTEMPTS_REMOVED_KEY, JSON.stringify(state.removed));
  window.localStorage.setItem(EXAM_ATTEMPTS_STORAGE_KEY, JSON.stringify(state.items));
}

export function addAttempt(state: ExamAttemptState, attempt: ExamAttempt): ExamAttemptState {
  return createAttemptState(
    [attempt, ...state.items.filter((a) => a.id !== attempt.id)],
    state.removed
  );
}

/** Để lại dấu vết xóa, nếu không lượt này sẽ sống lại ở lần đồng bộ sau. */
export function removeAttempt(state: ExamAttemptState, id: string): ExamAttemptState {
  return createAttemptState(state.items, { ...state.removed, [id]: Date.now() });
}

export function setAttemptNote(
  state: ExamAttemptState,
  id: string,
  debriefNote: string
): ExamAttemptState {
  return state.items.some((a) => a.id === id && (a.debriefNote ?? '') !== debriefNote)
    ? { ...state, items: state.items.map((a) => (a.id === id ? { ...a, debriefNote } : a)) }
    : state;
}

/** Bài đã nộp không đổi nữa nên trùng id thì giữ bản của máy này. */
export function mergeAttemptStates(
  local: ExamAttemptState,
  incoming: ExamAttemptState
): ExamAttemptState {
  const localIds = new Set(local.items.map((a) => a.id));
  return createAttemptState(
    [...local.items, ...incoming.items.filter((a) => !localIds.has(a.id))],
    { ...incoming.removed, ...local.removed }
  );
}

export function buildAttemptSyncPayload(state: ExamAttemptState): Record<string, unknown> {
  return {
    items: state.items.slice(0, MAX_SYNCED_ATTEMPTS).map(packAttempt),
    removed: state.removed,
  };
}

/** Lượt đã xóa thì phần đúc kết của nó cũng không còn được tính. */
export function omitRemovedEntries(
  journal: ExamJournal,
  removed: Record<string, number>
): ExamJournal {
  return Object.keys(journal).some((id) => id in removed)
    ? Object.fromEntries(Object.entries(journal).filter(([id]) => !(id in removed)))
    : journal;
}
