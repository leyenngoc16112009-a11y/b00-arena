import type { B00Subject } from '../types/b00';

export interface SyllabusTopic {
  id: string;
  subject: B00Subject;
  name: string;
  /** % trọng số ước lượng trong đề của môn. Tổng mỗi môn = 100. */
  weight: number;
  /** Từ khóa mở Bảng công thức; bỏ trống nếu chưa có công thức cho chuyên đề. */
  formulaQuery?: string;
  /** Bài Micro-Video (DEFAULT_MICRO_LESSONS). */
  lessonId?: string;
  /** Câu trong DEFAULT_ARENA_QUESTIONS. */
  questionIds: string[];
  /** Mẹo trong DEFAULT_MEMORY_HACKS. */
  hackId?: string;
}

/**
 * Trọng số là ƯỚC LƯỢNG để xếp thứ tự ôn, không phải ma trận chính thức:
 * bản mô tả bài thi V-SAT 2025 chỉ công bố dạng câu hỏi, không công bố tỉ lệ theo chuyên đề.
 */
export const SYLLABUS_WEIGHT_NOTE =
  'Trọng số % là ước lượng để xếp ưu tiên. Ma trận chi tiết theo chuyên đề của VSAT chưa được công bố.';

/** Trong mỗi môn, chuyên đề xếp theo trọng số giảm dần. */
export const SYLLABUS_TOPICS: SyllabusTopic[] = [
  {
    id: 'math-derivative',
    subject: 'Toán học',
    name: 'Ứng dụng đạo hàm: Đơn điệu, Cực trị & Tối ưu',
    weight: 25,
    formulaQuery: 'Đạo hàm',
    lessonId: 'micro-toan-1',
    questionIds: ['b00-t1', 'b00-t2'],
  },
  {
    id: 'math-integral',
    subject: 'Toán học',
    name: 'Nguyên hàm, Tích phân & Ứng dụng',
    weight: 20,
    formulaQuery: 'Tích phân',
    lessonId: 'micro-toan-2',
    questionIds: ['b00-t3', 'b00-t8'],
    hackId: 'hack-5',
  },
  {
    id: 'math-oxyz',
    subject: 'Toán học',
    name: 'Vectơ & Hệ tọa độ Oxyz',
    weight: 20,
    formulaQuery: 'Oxyz',
    lessonId: 'micro-toan-3',
    questionIds: ['b00-t4', 'b00-t5'],
    hackId: 'hack-2',
  },
  {
    id: 'math-bayes',
    subject: 'Toán học',
    name: 'Xác suất có điều kiện & Bayes',
    weight: 15,
    formulaQuery: 'Xác suất',
    lessonId: 'micro-toan-4',
    questionIds: ['b00-t6'],
  },
  {
    id: 'math-statistics',
    subject: 'Toán học',
    name: 'Mẫu số liệu ghép nhóm',
    weight: 10,
    questionIds: ['b00-t7'],
    hackId: 'hack-12',
  },
  {
    id: 'math-explog',
    subject: 'Toán học',
    name: 'Hàm số mũ & Logarit',
    weight: 10,
    questionIds: [],
    hackId: 'hack-6',
  },
  {
    id: 'chem-electro',
    subject: 'Hóa học',
    name: 'Pin điện hóa & Điện phân',
    weight: 20,
    formulaQuery: 'điện',
    lessonId: 'micro-hoa-1',
    questionIds: ['b00-h2', 'b00-h3'],
    hackId: 'hack-1',
  },
  {
    id: 'chem-ester',
    subject: 'Hóa học',
    name: 'Ester, Lipid & Xà phòng hóa',
    weight: 18,
    formulaQuery: 'Ester',
    lessonId: 'micro-hoa-3',
    questionIds: ['b00-h1'],
    hackId: 'hack-4',
  },
  {
    id: 'chem-metal',
    subject: 'Hóa học',
    name: 'Đại cương kim loại & Phức chất',
    weight: 18,
    questionIds: ['b00-h8'],
  },
  {
    id: 'chem-amino',
    subject: 'Hóa học',
    name: 'Amine, Amino acid & Peptide',
    weight: 14,
    formulaQuery: 'Peptide',
    questionIds: ['b00-h4'],
    hackId: 'hack-8',
  },
  {
    id: 'chem-carb',
    subject: 'Hóa học',
    name: 'Carbohydrate & Nhận biết',
    weight: 12,
    questionIds: ['b00-h5'],
    hackId: 'hack-7',
  },
  {
    id: 'chem-ph',
    subject: 'Hóa học',
    name: 'Cân bằng, pH, Đệm & Chuẩn độ',
    weight: 10,
    formulaQuery: 'pH',
    lessonId: 'micro-hoa-4',
    questionIds: ['b00-h6'],
  },
  {
    id: 'chem-polymer',
    subject: 'Hóa học',
    name: 'Polymer & Vật liệu',
    weight: 8,
    questionIds: ['b00-h7'],
  },
  {
    id: 'bio-genetic-laws',
    subject: 'Sinh học',
    name: 'Quy luật di truyền: Liên kết & Hoán vị gene',
    weight: 20,
    formulaQuery: 'Hoán vị',
    lessonId: 'micro-sinh-3',
    questionIds: ['b00-s3'],
    hackId: 'hack-10',
  },
  {
    id: 'bio-molecular',
    subject: 'Sinh học',
    name: 'Cơ chế phân tử: DNA, Phiên mã & Dịch mã',
    weight: 18,
    formulaQuery: 'DNA',
    lessonId: 'micro-sinh-2',
    questionIds: ['b00-s1'],
    hackId: 'hack-9',
  },
  {
    id: 'bio-ecology',
    subject: 'Sinh học',
    name: 'Sinh thái học & Môi trường',
    weight: 18,
    questionIds: ['b00-s8'],
  },
  {
    id: 'bio-physiology',
    subject: 'Sinh học',
    name: 'Sinh lý: Thần kinh, Bài tiết & Tuần hoàn',
    weight: 12,
    formulaQuery: 'Synapse',
    lessonId: 'micro-sinh-4',
    questionIds: ['b00-s6'],
    hackId: 'hack-11',
  },
  {
    id: 'bio-evolution',
    subject: 'Sinh học',
    name: 'Tiến hóa & Nhân tố tiến hóa',
    weight: 10,
    questionIds: ['b00-s5'],
  },
  {
    id: 'bio-operon',
    subject: 'Sinh học',
    name: 'Điều hòa biểu hiện gene (Operon Lac)',
    weight: 8,
    formulaQuery: 'Operon',
    lessonId: 'micro-sinh-1',
    questionIds: ['b00-s2'],
    hackId: 'hack-3',
  },
  {
    id: 'bio-mutation',
    subject: 'Sinh học',
    name: 'Đột biến gene & Đột biến NST',
    weight: 8,
    formulaQuery: 'Đột biến',
    questionIds: ['b00-s7'],
  },
  {
    id: 'bio-population',
    subject: 'Sinh học',
    name: 'Di truyền quần thể (Hardy–Weinberg)',
    weight: 6,
    formulaQuery: 'Hardy',
    lessonId: 'micro-sinh-3',
    questionIds: ['b00-s4'],
  },
];
