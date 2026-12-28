import type { ArenaQuestionFormat, B00Subject } from '../types/b00';

/** Bộ lọc mở sẵn khi vào từ checklist của Study Planner hoặc từ danh sách đề. */
export interface ArenaPreset {
  subject?: B00Subject;
  format?: ArenaQuestionFormat;
  questionId?: string;
  examTitle?: string;
  /** Thi lại đúng bộ câu của một lượt đã làm. */
  retake?: { title: string; questionIds: string[] };
  exam: boolean;
}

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
  { bg: 'bg-math-soft', text: 'text-ink', label: 'Cặp 1' },
  { bg: 'bg-chem-soft', text: 'text-ink', label: 'Cặp 2' },
  { bg: 'bg-bio-soft', text: 'text-ink', label: 'Cặp 3' },
  { bg: 'bg-selected', text: 'text-ink', label: 'Cặp 4' },
  { bg: 'bg-pair-5', text: 'text-ink', label: 'Cặp 5' },
];

export function getSubjectCardTone(subject: B00Subject): string {
  if (subject === 'Toán học') return 'nb-card-math';
  if (subject === 'Hóa học') return 'nb-card-chem';
  return 'nb-card-bio';
}
