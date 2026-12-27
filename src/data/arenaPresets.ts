import type { ArenaQuestionFormat, B00Subject } from '../types/b00';

export type ArenaMode = 'practice' | 'exam';

export type SubjectFilter = 'Tất cả' | B00Subject;

export type FormatFilter = 'Tất cả' | ArenaQuestionFormat;

export const SUBJECT_FILTERS: SubjectFilter[] = ['Tất cả', 'Toán học', 'Hóa học', 'Sinh học'];

export const FORMAT_FILTERS: FormatFilter[] = ['Tất cả', 'mcq4', 'tf4', 'match', 'short'];

export const FORMAT_LABELS: Record<FormatFilter, string> = {
  'Tất cả': 'Tất cả dạng',
  mcq4: '4 chọn 1',
  tf4: 'Đúng/Sai a–d',
  match: 'Ghép nối VSAT',
  short: 'Trả lời ngắn',
};

export const PACING_WARN_SEC = 90;

export const MATCH_PAIR_STYLES = [
  { bg: 'bg-[#BDDDFB]', text: 'text-[#1B2430]', label: 'Cặp 1' },
  { bg: 'bg-[#FFD5B8]', text: 'text-[#1B2430]', label: 'Cặp 2' },
  { bg: 'bg-[#B8F0A8]', text: 'text-[#1B2430]', label: 'Cặp 3' },
  { bg: 'bg-[#FDE46B]', text: 'text-[#1B2430]', label: 'Cặp 4' },
  { bg: 'bg-[#DDD6FE]', text: 'text-[#1B2430]', label: 'Cặp 5' },
];

export function getSubjectCardTone(subject: B00Subject): string {
  if (subject === 'Toán học') return 'nb-card-math';
  if (subject === 'Hóa học') return 'nb-card-chem';
  return 'nb-card-bio';
}
