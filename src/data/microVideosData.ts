import type { ArenaQuestionFormat, B00Subject } from '../types/b00';

export const SUBJECTS: B00Subject[] = ['Toán học', 'Hóa học', 'Sinh học'];

export const QUESTION_FORMAT_OPTIONS: {
  id: 'all' | ArenaQuestionFormat;
  label: string;
}[] = [
  { id: 'all', label: 'Tất cả 4 dạng' },
  { id: 'mcq4', label: 'Trắc nghiệm A–D' },
  { id: 'tf4', label: 'Đúng/Sai 4 ý' },
  { id: 'match', label: 'Ghép nối VSAT' },
  { id: 'short', label: 'Trả lời ngắn' },
];
