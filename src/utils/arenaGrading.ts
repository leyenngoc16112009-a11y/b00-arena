import type { ArenaAnswer, ArenaQuestion, ErrorLogEntry } from '../types/b00';
import { FORMAT_LABELS } from '../data/arenaPresets';
import { normalizeShortAnswerValue } from './aiCache';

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

export function gradeQuestion(q: ArenaQuestion, a: ArenaAnswer | undefined): GradeResult {
  if (countAnsweredParts(q, a) === 0) return { correct: false, earned: 0, detail: 'Bỏ trống' };

  if (q.format === 'mcq4') {
    const correct = a?.mcq === q.correctIndex;
    return {
      correct,
      earned: correct ? 1 : 0,
      detail: correct ? 'Chọn đúng đáp án' : 'Chọn sai phương án',
    };
  }
  if (q.format === 'tf4') {
    const statements = q.statements ?? [];
    const right = statements.filter((st, i) => a?.tf?.[i] === st.answer).length;
    return {
      correct: right === statements.length,
      earned:
        statements.length === 4
          ? TF_POINTS[right]
          : Number((right / Math.max(1, statements.length)).toFixed(2)),
      detail: `Đúng ${right}/${statements.length} ý`,
    };
  }
  if (q.format === 'match') {
    const pairs = q.pairs ?? [];
    const right = pairs.filter((_, i) => a?.match?.[i] === i).length;
    return {
      correct: right === pairs.length,
      earned: Number((right / Math.max(1, pairs.length)).toFixed(2)),
      detail: `Ghép đúng ${right}/${pairs.length} cặp`,
    };
  }
  const accepted = [q.answer ?? '', ...(q.acceptedAnswers ?? [])]
    .filter((s) => s.trim())
    .map(normalizeShortAnswerValue);
  const correct = accepted.includes(normalizeShortAnswerValue(a?.short ?? ''));
  return {
    correct,
    earned: correct ? 1 : 0,
    detail: correct ? 'Trùng khớp đáp số' : `Bạn nhập "${a?.short?.trim()}"`,
  };
}

export function buildErrorLogInput(
  q: ArenaQuestion,
  detail: string,
  confidence: ErrorLogEntry['confidence'] = 'Med'
): Omit<ErrorLogEntry, 'id' | 'date' | 'synced'> {
  return {
    source: 'Đấu Trường B00',
    subject: q.subject,
    topic: q.topic,
    errorType: `${FORMAT_LABELS[q.format]} (${detail})`,
    rootCause: q.question,
    confidence,
    action: q.explanation,
    questionId: q.id,
    format: q.format,
  };
}
