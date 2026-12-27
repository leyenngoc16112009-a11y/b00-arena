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
      badgeBg: 'bg-[#BDDDFB]/80 dark:bg-[#335C81]/40 text-[#1B2430] dark:text-[#BDDDFB]',
      textColor: 'text-[#335C81] dark:text-[#BDDDFB]',
    };
  }
  if (subject === 'Hóa học') {
    return {
      cardClass: 'nb-card-chem',
      badgeBg: 'bg-[#FFD5B8]/80 dark:bg-[#8A4B2A]/40 text-[#1B2430] dark:text-[#FFD5B8]',
      textColor: 'text-[#8A4B2A] dark:text-[#FFD5B8]',
    };
  }
  if (subject === 'Sinh học') {
    return {
      cardClass: 'nb-card-bio',
      badgeBg: 'bg-[#B8F0A8]/80 dark:bg-[#3F6A44]/40 text-[#1B2430] dark:text-[#B8F0A8]',
      textColor: 'text-[#3F6A44] dark:text-[#B8F0A8]',
    };
  }
  return {
    cardClass: '',
    badgeBg: 'bg-[#F3EEE2] dark:bg-[#2A3240] text-[#4A5568] dark:text-[#CBD5E1]',
    textColor: 'text-[#4A5568] dark:text-[#CBD5E1]',
  };
}
