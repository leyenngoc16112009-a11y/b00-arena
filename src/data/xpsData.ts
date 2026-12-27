import type { XpsSubjectCategory } from '../types/b00';

export type XpsFilterKey = 'B00' | 'Toán học' | 'Hóa học' | 'Sinh học' | 'Khác' | 'PINNED';

export type LessonProgressFilter = 'all' | 'todo' | 'done';

export const FILTER_OPTIONS: { key: XpsFilterKey; label: string }[] = [
  { key: 'B00', label: 'B00 (Toán·Hóa·Sinh)' },
  { key: 'Toán học', label: 'Toán' },
  { key: 'Hóa học', label: 'Hoá' },
  { key: 'Sinh học', label: 'Sinh' },
  { key: 'Khác', label: 'Khác' },
  { key: 'PINNED', label: '⭐ Đã ghim' },
];

export const LESSON_PROGRESS_FILTERS: { key: LessonProgressFilter; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'todo', label: 'Chưa học' },
  { key: 'done', label: 'Đã xong' },
];

export function subjectCardAccent(subject: XpsSubjectCategory): {
  cardClass: string;
  badgeBg: string;
  textColor: string;
} {
  if (subject === 'Toán học') {
    return {
      cardClass: 'nb-card-math',
      badgeBg: 'bg-math-soft text-ink',
      textColor: 'text-math-ink',
    };
  }
  if (subject === 'Hóa học') {
    return {
      cardClass: 'nb-card-chem',
      badgeBg: 'bg-chem-soft text-ink',
      textColor: 'text-chem-ink',
    };
  }
  if (subject === 'Sinh học') {
    return {
      cardClass: 'nb-card-bio',
      badgeBg: 'bg-bio-soft text-ink',
      textColor: 'text-bio-ink',
    };
  }
  return {
    cardClass: '',
    badgeBg: 'bg-sunken text-ink-muted',
    textColor: 'text-ink-muted',
  };
}
