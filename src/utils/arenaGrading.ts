import type { ArenaAnswer, ArenaQuestion, ErrorLogEntry } from '../types/b00';
import { FORMAT_LABELS } from '../data/arenaPresets';
import { normalizeShortAnswerValue } from './aiCache';
import { flattenTables } from './textTables';

export interface GradeResult {
  correct: boolean;
  /** Điểm trên thang 1 điểm mỗi câu. */
  earned: number;
  detail: string;
}

/** Thang Bộ GD&ĐT cho câu Đúng/Sai: 0 / 1 / 2 / 3 / 4 ý đúng. */
const TF_POINTS = [0, 0.1, 0.25, 0.5, 1];

export function countAnsweredParts(q: ArenaQuestion, a: ArenaAnswer | undefined): number {
  if (!a) return 0;
  if (q.format === 'mcq4') return a.mcq === undefined ? 0 : 1;
  if (q.format === 'tf4') return Object.keys(a.tf ?? {}).length;
  if (q.format === 'match') return Object.keys(a.match ?? {}).length;
  return a.short?.trim() ? 1 : 0;
}

export function countRequiredParts(q: ArenaQuestion): number {
  if (q.format === 'tf4') return q.statements?.length ?? 0;
  if (q.format === 'match') return q.pairs?.length ?? 0;
  return 1;
}

/** Lời nhắc khi câu chưa làm xong; null nếu đã đủ để chấm. */
export function getIncompleteNotice(q: ArenaQuestion, a: ArenaAnswer | undefined): string | null {
  if (countAnsweredParts(q, a) >= countRequiredParts(q)) return null;
  if (q.format === 'mcq4') return 'Hãy chọn một đáp án A, B, C hoặc D.';
  if (q.format === 'tf4') return 'Hãy chọn Đúng hoặc Sai cho đủ cả 4 ý.';
  if (q.format === 'match') return 'Hãy ghép đủ tất cả các cặp Cột I – Cột II.';
  return 'Hãy nhập đáp số.';
}

/** Toàn bộ thẻ Cột II: các cặp đúng trước, phương án nhiễu sau. */
export function getMatchRights(q: ArenaQuestion): string[] {
  return [...(q.pairs ?? []).map((p) => p.right), ...(q.extraRights ?? [])];
}

/** So theo nội dung vì đề có thể cho hai mục Cột I cùng một đáp án. */
export function isMatchRight(q: ArenaQuestion, a: ArenaAnswer | undefined, left: number): boolean {
  const chosen = a?.match?.[left];
  if (chosen === undefined) return false;
  return chosen === left || getMatchRights(q)[chosen] === q.pairs?.[left]?.right;
}

function isShortRight(q: ArenaQuestion, a: ArenaAnswer | undefined): boolean {
  const value = normalizeShortAnswerValue(a?.short ?? '');
  return (
    value !== '' &&
    [q.answer ?? '', ...(q.acceptedAnswers ?? [])]
      .filter((s) => s.trim())
      .some((s) => normalizeShortAnswerValue(s) === value)
  );
}

/** Vị trí các ý / cặp bị sai hoặc bỏ trống của câu Đúng/Sai và Ghép nối. */
export function getWrongParts(q: ArenaQuestion, a: ArenaAnswer | undefined): number[] {
  if (q.format === 'tf4') {
    return (q.statements ?? []).flatMap((st, i) => (a?.tf?.[i] === st.answer ? [] : [i]));
  }
  if (q.format === 'match') {
    return (q.pairs ?? []).flatMap((_, i) => (isMatchRight(q, a, i) ? [] : [i]));
  }
  return [];
}

export function countRightParts(q: ArenaQuestion, a: ArenaAnswer | undefined): number {
  if (q.format === 'mcq4') return a?.mcq !== undefined && a.mcq === q.correctIndex ? 1 : 0;
  if (q.format === 'short') return isShortRight(q, a) ? 1 : 0;
  return countRequiredParts(q) - getWrongParts(q, a).length;
}

export function gradeQuestion(q: ArenaQuestion, a: ArenaAnswer | undefined): GradeResult {
  if (countAnsweredParts(q, a) === 0) return { correct: false, earned: 0, detail: 'Bỏ trống' };

  const total = countRequiredParts(q);
  const right = countRightParts(q, a);
  const correct = right === total;
  const wrong = getWrongParts(q, a);

  if (q.format === 'mcq4') {
    return {
      correct,
      earned: right,
      detail: correct ? 'Chọn đúng đáp án' : 'Chọn sai phương án',
    };
  }
  if (q.format === 'tf4') {
    return {
      correct,
      earned: total === 4 ? TF_POINTS[right] : Number((right / Math.max(1, total)).toFixed(2)),
      detail: `Đúng ${right}/${total} ý${
        correct ? '' : `, sai ý ${wrong.map((i) => 'abcd'[i]).join(', ')}`
      }`,
    };
  }
  if (q.format === 'match') {
    return {
      correct,
      earned: Number((right / Math.max(1, total)).toFixed(2)),
      detail: `Ghép đúng ${right}/${total} cặp${
        correct ? '' : `, sai mục ${wrong.map((i) => i + 1).join(', ')}`
      }`,
    };
  }
  return {
    correct,
    earned: right,
    detail: correct ? 'Trùng khớp đáp số' : `Bạn nhập "${a?.short?.trim()}"`,
  };
}

/** Đủ để đọc lại trên Sheet mà không làm phình payload đồng bộ. */
const MAX_USER_ANSWER_CHARS = 500;

function formatOption(q: ArenaQuestion, index: number): string {
  const text = (q.options?.[index] ?? '').replace(/^\s*[A-D][.)]\s*/, '');
  return `${'ABCD'[index] ?? index + 1}. ${text}`.trim();
}

const formatTruth = (value: boolean | undefined) =>
  value === undefined ? 'Bỏ trống' : value ? 'Đúng' : 'Sai';

/** Đáp án đã chọn dạng chữ. */
export function formatUserAnswer(q: ArenaQuestion, a: ArenaAnswer): string {
  if (countAnsweredParts(q, a) === 0) return 'Bỏ trống';
  if (q.format === 'mcq4') return formatOption(q, a.mcq ?? 0);
  if (q.format === 'tf4') {
    return (q.statements ?? [])
      .map((_, i) => `${'abcd'[i] ?? i + 1}) ${formatTruth(a.tf?.[i])}`)
      .join('; ');
  }
  if (q.format === 'match') {
    const rights = getMatchRights(q);
    return (q.pairs ?? [])
      .map((p, i) => {
        const chosen = a.match?.[i];
        return `${p.left} → ${chosen === undefined ? 'Bỏ trống' : rights[chosen] ?? 'Bỏ trống'}`;
      })
      .join('; ');
  }
  return a.short?.trim() ?? '';
}

/** Đáp án đúng dạng chữ; rỗng khi câu thiếu đáp án. */
export function formatCorrectAnswer(q: ArenaQuestion): string {
  if (q.format === 'mcq4') return q.correctIndex === undefined ? '' : formatOption(q, q.correctIndex);
  if (q.format === 'tf4') {
    return (q.statements ?? [])
      .map((st, i) => `${'abcd'[i] ?? i + 1}) ${formatTruth(st.answer)}`)
      .join('; ');
  }
  if (q.format === 'match') return (q.pairs ?? []).map((p) => `${p.left} → ${p.right}`).join('; ');
  return q.answer?.trim() || q.acceptedAnswers?.[0]?.trim() || '';
}

export function buildErrorLogInput(
  q: ArenaQuestion,
  detail: string,
  answer: ArenaAnswer,
  confidence: ErrorLogEntry['confidence'] = 'Med'
): Omit<ErrorLogEntry, 'id' | 'date' | 'synced'> {
  return {
    source: 'Đấu Trường B00',
    subject: q.subject,
    topic: q.topic,
    errorType: `${FORMAT_LABELS[q.format]} (${detail})`,
    rootCause: flattenTables(q.question),
    confidence,
    action: flattenTables(q.explanation),
    questionId: q.id,
    format: q.format,
    examType: q.exam,
    userAnswer: formatUserAnswer(q, answer).slice(0, MAX_USER_ANSWER_CHARS),
    ...(q.examTitle ? { examTitle: q.examTitle } : {}),
  };
}
