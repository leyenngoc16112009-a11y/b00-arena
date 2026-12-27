import type { B00Subject, BrainWarmupQuestion } from '../types/b00';

export type AppModuleId =
  | 'home'
  | 'micro'
  | 'xps'
  | 'arena'
  | 'retest'
  | 'feynman'
  | 'hacks'
  | 'cases'
  | 'drive'
  | 'formulas'
  | 'simlab'
  | 'anki';

export const WARMUP_SUBJECTS: B00Subject[] = ['Toán học', 'Hóa học', 'Sinh học'];

export const HERO_TOPIC_BY_SUBJECT: Record<
  B00Subject,
  {
    cardClass: string;
    labelColor: string;
    pillActiveBg: string;
    eyebrow: string;
    title: string;
    summary: string;
    targetTab: AppModuleId;
    ctaLabel: string;
  }
> = {
  'Hóa học': {
    cardClass: 'nb-card-chem',
    labelColor: 'text-[#8A4B2A] dark:text-[#FFD5B8]',
    pillActiveBg: 'bg-[#FFD5B8] text-[#1B2430]',
    eyebrow: 'HÓA HỌC 12 • ~10 PHÚT • THPTQG',
    title: 'Pin điện hóa Daniell & Điện phân Faraday',
    summary:
      'Phân biệt cực Anode/Cathode giữa Pin và Bình điện phân, tính nhanh khối lượng m = AIt/nF.',
    targetTab: 'arena',
    ctaLabel: 'Tiếp tục chuyên đề →',
  },
  'Toán học': {
    cardClass: 'nb-card-math',
    labelColor: 'text-[#335C81] dark:text-[#BDDDFB]',
    pillActiveBg: 'bg-[#BDDDFB] text-[#1B2430]',
    eyebrow: 'TOÁN HỌC 12 • ~12 PHÚT • THPTQG × VSAT',
    title: 'Tích phân ứng dụng & Xác suất Bayes',
    summary:
      'Rèn tốc độ bấm diện tích hình phẳng, thể tích khối tròn xoay và công thức xác suất toàn phần.',
    targetTab: 'arena',
    ctaLabel: 'Tiếp tục chuyên đề →',
  },
  'Sinh học': {
    cardClass: 'nb-card-bio',
    labelColor: 'text-[#3F6A44] dark:text-[#B8F0A8]',
    pillActiveBg: 'bg-[#B8F0A8] text-[#1B2430]',
    eyebrow: 'SINH HỌC 12 • ~10 PHÚT • THPTQG × VSAT',
    title: 'Điều hòa Operon Lac & Hoán vị gen',
    summary:
      'Bắt gọn bẫy đề thi cơ chế điều hòa biểu hiện gen, tính nhanh tần số giao tử và cân bằng quần thể.',
    targetTab: 'arena',
    ctaLabel: 'Tiếp tục chuyên đề →',
  },
};

export const STARTER_WARMUP_BY_SUBJECT: Record<B00Subject, BrainWarmupQuestion[]> = {
  'Toán học': [
    {
      id: 'wu_m1',
      subject: 'Toán học',
      question:
        'Hàm số y = (ax + b)/(cx + d) (ad − bc ≠ 0) luôn đơn điệu trên từng khoảng xác định khi nào?',
      options: [
        'Luôn đơn điệu với mọi ad − bc ≠ 0',
        'Chỉ khi a > 0 và c > 0',
        'Chỉ khi ad − bc > 0',
        'Không bao giờ đơn điệu vì có tiệm cận đứng',
      ],
      correctIndex: 0,
      explain: "Đạo hàm y' = (ad − bc)/(cx + d)² luôn cùng dấu với (ad − bc) ≠ 0 trên mỗi khoảng.",
      trap: 'Cấm kết luận đồng biến trên ℝ hoặc dùng dấu hợp ∪ giữa 2 khoảng!',
    },
    {
      id: 'wu_m2',
      subject: 'Toán học',
      question:
        'Trong Oxyz, khoảng cách từ điểm M(1; 2; 2) tới mặt phẳng (P): 2x − 2y + z + 3 = 0 bằng:',
      options: ['1', '3', '1/3', '5/3'],
      correctIndex: 0,
      explain: 'd(M,(P)) = |2·1 − 2·2 + 2 + 3| / √(2² + (−2)² + 1²) = 3 / 3 = 1.',
      trap: 'Quên lấy trị tuyệt đối ở tử số hoặc quên bình phương hệ số âm (−2)² = 4.',
    },
    {
      id: 'wu_m3',
      subject: 'Toán học',
      question: 'Nếu P(A) = 0,4 và P(B|A) = 0,5 thì xác suất giao P(A ∩ B) bằng:',
      options: ['0,20', '0,90', '0,80', '0,10'],
      correctIndex: 0,
      explain: 'Công thức nhân xác suất: P(A ∩ B) = P(A) · P(B|A) = 0,4 · 0,5 = 0,20.',
      trap: 'Nhầm P(B|A) với P(A|B) rồi lấy 0,4 / 0,5.',
    },
  ],
  'Hóa học': [
    {
      id: 'wu_h1',
      subject: 'Hóa học',
      question:
        'Trong pin điện hóa Daniell Zn–Cu chuẩn (E°Zn²⁺/Zn = −0,76V; E°Cu²⁺/Cu = +0,34V), cực âm (Anode) xảy ra quá trình nào?',
      options: [
        'Zn → Zn²⁺ + 2e (Oxi hóa)',
        'Cu²⁺ + 2e → Cu (Khử)',
        'Cu → Cu²⁺ + 2e (Oxi hóa)',
        'Zn²⁺ + 2e → Zn (Khử)',
      ],
      correctIndex: 0,
      explain: 'Pin điện hóa: Anode là cực âm (kim loại mạnh hơn Zn bị oxi hóa mất e).',
      trap: 'Đảo dấu điện cực với bình điện phân (ở bình điện phân Anode lại là cực dương!).',
    },
    {
      id: 'wu_h2',
      subject: 'Hóa học',
      question:
        'Thủy phân hoàn toàn 1 mol phenyl axetat (CH₃COOC₆H₅) cần tối đa bao nhiêu mol NaOH?',
      options: ['2 mol', '1 mol', '3 mol', '0,5 mol'],
      correctIndex: 0,
      explain: 'CH₃COOC₆H₅ + 2NaOH → CH₃COONa + C₆H₅ONa + H₂O (tạo 2 muối + nước, KHÔNG tạo ancol).',
      trap: 'Nhầm este của phenol chỉ tốn 1 NaOH như este ancol thông thường.',
    },
    {
      id: 'wu_h3',
      subject: 'Hóa học',
      question: 'Trong công thức điện phân Faraday m = (A·I·t)/(n·F), đơn vị bắt buộc của thời gian t là:',
      options: ['Giây (s)', 'Phút (min)', 'Giờ (h)', 'Mili-giây (ms)'],
      correctIndex: 0,
      explain: 'F = 96500 C/mol = A·s/mol nên t bắt buộc đổi sang giây (s).',
      trap: 'Đề hay cho t theo phút (vd: 16 phút 5 giây = 965 s) để gài bẫy quên đổi đơn vị.',
    },
  ],
  'Sinh học': [
    {
      id: 'wu_s1',
      subject: 'Sinh học',
      question:
        'Trong cơ chế điều hòa Operon Lac ở E. coli, khi môi trường CÓ lactose, phân tử lactose bám vào đâu?',
      options: [
        'Protein ức chế làm bất hoạt nó',
        'Vùng vận hành O để mở khóa',
        'Vùng khởi động P để gọi RNA polymerase',
        'Gen điều hòa lacI để ngừng phiên mã',
      ],
      correctIndex: 0,
      explain: 'Allolactose liên kết với protein ức chế → biến đổi cấu hình → không bám được vào vùng O.',
      trap: 'Rất nhiều thí sinh nhầm lactose bám trực tiếp vào vùng vận hành O!',
    },
    {
      id: 'wu_s2',
      subject: 'Sinh học',
      question:
        'Quần thể giao phối ngẫu nhiên cân bằng Hardy–Weinberg có tỷ lệ kiểu hình lặn (aa) = 0,04. Tần số alen trội A bằng:',
      options: ['0,8', '0,2', '0,96', '0,32'],
      correctIndex: 0,
      explain: 'q² = 0,04 ⇒ q(a) = √0,04 = 0,2 ⇒ p(A) = 1 − 0,2 = 0,8.',
      trap: 'Quên khai căn q² mà lấy thẳng 1 − 0,04 = 0,96.',
    },
    {
      id: 'wu_s3',
      subject: 'Sinh học',
      question: 'Cơ thể có kiểu gen AB/ab với tần số hoán vị gen f = 20% tạo giao tử Ab chiếm tỷ lệ:',
      options: ['10%', '20%', '40%', '30%'],
      correctIndex: 0,
      explain: 'Ab là giao tử hoán vị nên tỷ lệ = f/2 = 20%/2 = 10% (mỗi loại giao tử liên kết AB = ab = 40%).',
      trap: 'Nhầm f = 20% là tỷ lệ của RIÊNG 1 loại giao tử hoán vị thay vì tổng cả 2 loại (Ab + aB).',
    },
  ],
};
