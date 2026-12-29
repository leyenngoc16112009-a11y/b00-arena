import { FORMAT_LABELS } from '../data/arenaPresets';
import type { ArenaQuestion, ErrorLogEntry } from '../types/b00';
import { loadCachedQuestionLayers } from './aiCache';
import { formatCorrectAnswer } from './arenaGrading';
import { toVnIsoString } from './dateFormat';
import { LOSS_CAUSES } from './examDebrief';
import { NO_EXPLANATION } from './examImport';

/** Một dòng của sheet Error_Log, đúng thứ tự cột A -> I. */
export interface ErrorLogSheetRow {
  /** YYYY-MM-DD HH:mm theo UTC+7 */
  timestamp: string;
  examType: string;
  subject: string;
  topic: string;
  questionType: string;
  question: string;
  userAnswer: string;
  correctAnswer: string;
  reason: string;
}

const NOT_RECORDED = 'Chưa ghi nhận';

/** Id có dạng err_<mốc ms>_<ngẫu nhiên>, nên dòng cũ cũng lấy lại được giờ ghi. */
function getLoggedAt(entry: ErrorLogEntry): string {
  const ms = Number(/^err_(\d{13})_/.exec(entry.id)?.[1]);
  return ms ? toVnIsoString(ms).slice(0, 16).replace('T', ' ') : `${entry.date} 00:00`;
}

function getReason(entry: ErrorLogEntry, question: ArenaQuestion | undefined): string {
  const cause = LOSS_CAUSES.find((c) => c.id === entry.cause)?.label;
  const trap =
    question?.trapAlert ||
    (entry.questionId ? loadCachedQuestionLayers()[entry.questionId]?.trapAlert : '');
  const note = trap
    ? `⚠️ Bẫy đề thi: ${trap}`
    : entry.action === NO_EXPLANATION
      ? ''
      : entry.action;
  return [cause, note].filter((s) => s?.trim()).join(' | ') || entry.errorType || NOT_RECORDED;
}

/** null khi không có nội dung câu hỏi: dòng đó không được gửi lên Sheet. */
export function buildErrorLogSheetRow(
  entry: ErrorLogEntry,
  question?: ArenaQuestion
): ErrorLogSheetRow | null {
  // Lỗi từ Đấu Trường và lỗi ghi tay giữ nội dung câu ở rootCause
  const text = (entry.question || question?.question || entry.rootCause || '').trim();
  if (!text) return null;
  const format = entry.format ?? question?.format;
  return {
    timestamp: getLoggedAt(entry),
    examType: entry.examType || question?.exam || entry.source || NOT_RECORDED,
    subject: entry.subject || question?.subject || NOT_RECORDED,
    topic: entry.topic || question?.topic || NOT_RECORDED,
    questionType: (format && FORMAT_LABELS[format]) || entry.errorType || NOT_RECORDED,
    question: text,
    userAnswer: entry.userAnswer || NOT_RECORDED,
    correctAnswer:
      entry.correctAnswer || (question && formatCorrectAnswer(question)) || NOT_RECORDED,
    reason: getReason(entry, question),
  };
}
