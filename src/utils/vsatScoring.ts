import type { ArenaAnswer, ArenaQuestion, ArenaQuestionFormat, B00Subject } from '../types/b00';
import { countRightParts, countRequiredParts } from './arenaGrading';

export const VSAT_POINTS_PER_QUESTION = 6;
export const VSAT_MAX_SCORE = 150;

/** Thứ tự và tên 4 phần của đề V-SAT. */
export const VSAT_PARTS: { format: ArenaQuestionFormat; roman: string; name: string }[] = [
  { format: 'tf4', roman: 'I', name: 'Đúng/Sai' },
  { format: 'mcq4', roman: 'II', name: 'Trắc nghiệm' },
  { format: 'match', roman: 'III', name: 'Ghép nối' },
  { format: 'short', roman: 'IV', name: 'Trả lời ngắn' },
];

/** Đúng/Sai: 0–3 ý được 1 điểm mỗi ý, đủ cả 4 ý được 6. */
const TF_POINTS = [0, 1, 2, 3, 6];

/** Điểm V-SAT của một câu (tối đa 6). */
export function scoreVsatQuestion(q: ArenaQuestion, a: ArenaAnswer | undefined): number {
  const right = countRightParts(q, a);
  const required = countRequiredParts(q);
  if (required === 0) return 0;
  if (q.format === 'tf4') {
    if (required === 4) return TF_POINTS[right];
    return right === required ? 6 : Math.min(3, Math.round((right / required) * 4));
  }
  if (q.format === 'match') {
    return Number(((right / required) * VSAT_POINTS_PER_QUESTION).toFixed(2));
  }
  return right > 0 ? VSAT_POINTS_PER_QUESTION : 0;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Đưa điểm thô của đề có số câu bất kỳ về thang 150. */
export function normalizeTo150(raw: number, max: number): number {
  return max > 0 ? round2((raw / max) * VSAT_MAX_SCORE) : 0;
}

/** [a, b, c, d, top %]: điểm V-SAT trong (a, b] ứng với (c, d] ở thang 10. */
type Band = [a: number, b: number, c: number, d: number, top: number | null];

/** Khung quy đổi 2026, xếp từ cao xuống thấp. `null` là ngoài top 90%. */
const CONVERSION_2026: Record<B00Subject, Band[]> = {
  'Toán học': [
    [144, 150, 9.5, 10, 0.5],
    [140.5, 144, 9.5, 9.5, 1],
    [136.5, 140.5, 9, 9.5, 2],
    [129.5, 136.5, 9, 9, 5],
    [122.5, 129.5, 8.5, 9, 10],
    [113, 122.5, 8.25, 8.5, 20],
    [105.5, 113, 7.75, 8.25, 30],
    [98.5, 105.5, 7.5, 7.75, 40],
    [92.5, 98.5, 7.25, 7.5, 50],
    [86, 92.5, 6.75, 7.25, 60],
    [79, 86, 6.25, 6.75, 70],
    [71.5, 79, 5.75, 6.25, 80],
    [61, 71.5, 5, 5.75, 90],
    [0, 61, 0, 5, null],
  ],
  'Hóa học': [
    [140, 150, 9.5, 10, 0.5],
    [136.5, 140, 9.25, 9.5, 1],
    [132, 136.5, 9.25, 9.25, 2],
    [125, 132, 8.75, 9.25, 5],
    [117, 125, 8.5, 8.75, 10],
    [107, 117, 8, 8.5, 20],
    [99, 107, 7.75, 8, 30],
    [92.5, 99, 7.35, 7.75, 40],
    [86, 92.5, 7, 7.35, 50],
    [80, 86, 6.6, 7, 60],
    [73, 80, 6.1, 6.6, 70],
    [66, 73, 5.5, 6.1, 80],
    [57, 66, 4.75, 5.5, 90],
    [0, 57, 0, 4.75, null],
  ],
  'Sinh học': [
    [138, 150, 9.75, 10, 0.5],
    [135, 138, 9.5, 9.75, 1],
    [131, 135, 9.25, 9.5, 2],
    [125, 131, 8.75, 9.25, 5],
    [118.5, 125, 8.25, 8.75, 10],
    [109, 118.5, 7.75, 8.25, 20],
    [102, 109, 7.25, 7.75, 30],
    [96, 102, 6.85, 7.25, 40],
    [90.25, 96, 6.5, 6.85, 50],
    [84, 90.25, 6.1, 6.5, 60],
    [78, 84, 5.75, 6.1, 70],
    [71, 78, 5.35, 5.75, 80],
    [62, 71, 4.75, 5.35, 90],
    [0, 62, 0, 4.75, null],
  ],
};

export interface ConvertedScore {
  score10: number;
  /** "Top 5%" hoặc "Ngoài top 90%". */
  rank: string;
}

/** Quy đổi thang 150 sang thang 10 bằng nội suy tuyến tính trong từng khung. */
export function convertVsatScore(subject: B00Subject, score150: number): ConvertedScore {
  const x = Math.min(VSAT_MAX_SCORE, Math.max(0, score150));
  const bands = CONVERSION_2026[subject];
  const [a, b, c, d, top] = bands.find((band) => x > band[0]) ?? bands[bands.length - 1];
  return {
    score10: round2(c + ((x - a) / (b - a)) * (d - c)),
    rank: top === null ? 'Ngoài top 90%' : `Top ${String(top).replace('.', ',')}%`,
  };
}

/** Thời gian mặc định của bài thi V-SAT theo môn. */
export function getDefaultVsatMinutes(subject: B00Subject | null): number {
  return subject === 'Toán học' ? 90 : 60;
}

export function formatPoints(value: number): string {
  return value.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
}
