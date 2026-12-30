import type { ExamSession } from '../types/b00';
import { removeLocal, saveLocal } from './localStore';

/** Bài thi đang chạy: giữ qua reload và khi chuyển tab. Đồng hồ đếm ngược tính theo `deadline`. */
const SESSION_KEY = 'b00_exam_session_v1';

function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

/** Bản app cũ tính cả lúc gập máy vào câu đang mở. Không ai ở một câu quá lâu như vậy. */
const MAX_LEGACY_QUESTION_SEC = 600;

export function capLegacySeconds(secondsById: Record<string, number>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(secondsById).map(([id, s]) => [id, Math.min(s, MAX_LEGACY_QUESTION_SEC)])
  );
}

export function loadExamSession(): ExamSession | null {
  const s = readJson<ExamSession>(SESSION_KEY);
  if (!s || !Array.isArray(s.questionIds) || typeof s.deadline !== 'number') return null;
  return s.activeClock || s.timed !== false
    ? s
    : { ...s, activeClock: true, secondsById: capLegacySeconds(s.secondsById ?? {}) };
}

export function saveExamSession(session: ExamSession | null): void {
  if (session) saveLocal(SESSION_KEY, JSON.stringify(session));
  else removeLocal(SESSION_KEY);
}

/** Chỗ đang xem ở màn kết quả: mở Cheat Sheet hay video rồi quay lại vẫn đúng câu cũ. */
const REVIEW_SPOT_KEY = 'b00_exam_review_spot_v1';

export interface ReviewSpot {
  attemptId: string;
  tab: 'summary' | 'questions';
  filter: 'all' | 'lost' | 'flagged';
  questionId: string;
  /** Đang che đáp án để làm lại. */
  masked?: boolean;
  /** Báo cáo mở từ phòng thi hay từ tab Lịch sử làm bài. */
  from?: 'history';
}

export function loadReviewSpot(): ReviewSpot | null {
  try {
    const spot = JSON.parse(window.sessionStorage.getItem(REVIEW_SPOT_KEY) ?? 'null') as ReviewSpot | null;
    return spot && typeof spot.attemptId === 'string' ? spot : null;
  } catch {
    return null;
  }
}

export function saveReviewSpot(spot: ReviewSpot | null): void {
  try {
    if (spot) window.sessionStorage.setItem(REVIEW_SPOT_KEY, JSON.stringify(spot));
    else window.sessionStorage.removeItem(REVIEW_SPOT_KEY);
  } catch {
    // Bỏ qua lỗi storage
  }
}
