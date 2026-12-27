import type { ExamAttempt, ExamSession } from '../types/b00';

/** Bài thi đang chạy: giữ qua reload và khi chuyển tab, đồng hồ tính theo `deadline`. */
const SESSION_KEY = 'b00_exam_session_v1';
const ATTEMPTS_KEY = 'b00_exam_attempts_v1';
const MAX_ATTEMPTS = 12;

function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Hết quota: bài thi vẫn chạy trong bộ nhớ
  }
}

export function loadExamSession(): ExamSession | null {
  const s = readJson<ExamSession>(SESSION_KEY);
  return s && Array.isArray(s.questionIds) && typeof s.deadline === 'number' ? s : null;
}

export function saveExamSession(session: ExamSession | null): void {
  if (session) {
    writeJson(SESSION_KEY, session);
    return;
  }
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Bỏ qua lỗi storage
  }
}

export function loadExamAttempts(): ExamAttempt[] {
  const list = readJson<ExamAttempt[]>(ATTEMPTS_KEY);
  return Array.isArray(list) ? list : [];
}

/** Thêm lượt thi mới nhất lên đầu và trả về danh sách đã lưu. */
export function pushExamAttempt(attempt: ExamAttempt): ExamAttempt[] {
  const next = [attempt, ...loadExamAttempts()].slice(0, MAX_ATTEMPTS);
  writeJson(ATTEMPTS_KEY, next);
  return next;
}
