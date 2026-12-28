import type { ArenaQuestionFormat, B00Subject, LessonVideoGuide } from '../types/b00';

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

/**
 * Từ khóa song ngữ và video mẫu theo id của `DEFAULT_MICRO_LESSONS`.
 * Mọi videoId đã đối chiếu tên, kênh và quyền nhúng qua YouTube oEmbed (12/2026).
 */
export const LESSON_VIDEO_GUIDES: Partial<Record<string, LessonVideoGuide>> = {
  'micro-toan-1': {
    enQuery: 'Relative extrema first derivative test increasing decreasing Organic Chemistry Tutor OR Khan Academy',
    viQuery: 'Tính đơn điệu và cực trị của hàm số Toán 12 luyện thi THPTQG VSAT',
    videos: [
      {
        videoId: 'V239IIoGVT8',
        title: 'Relative Extrema, Local Maximum and Minimum, First Derivative Test, Critical Points',
        channelTitle: 'The Organic Chemistry Tutor',
        durationSeconds: 749,
        lang: 'en',
      },
      {
        videoId: 'OySpnhCWlng',
        title: 'Finding Local Maximum and Minimum Values of a Function - First Derivative Test',
        channelTitle: 'Calculus by Christee',
        durationSeconds: 604,
        lang: 'en',
      },
      {
        videoId: 'B_8-G4aMEyw',
        title: 'Bài 1. Tính đơn điệu và cực trị hàm số (Phần 1) | Toán 12 SGK mới',
        channelTitle: 'Thầy Phạm Tuấn',
        durationSeconds: 2946,
        lang: 'vi',
      },
      {
        videoId: 'BbFj2KgZy6Q',
        title: 'Bài 1.2 Cực trị của hàm số - Toán 12 (SGK mới)',
        channelTitle: 'Thầy Nguyễn Phan Tiến',
        durationSeconds: 4662,
        lang: 'vi',
      },
    ],
  },
  'micro-toan-2': {
    enQuery: 'Area between curves volume of revolution disk washer method Organic Chemistry Tutor OR 3Blue1Brown',
    viQuery: 'Ứng dụng tích phân diện tích hình phẳng thể tích khối tròn xoay Toán 12 luyện thi THPTQG VSAT',
    videos: [
      {
        videoId: 'SAHSVg7Jw_A',
        title: 'Disk & Washer Method - Calculus',
        channelTitle: 'The Organic Chemistry Tutor',
        durationSeconds: 1199,
        lang: 'en',
      },
      {
        videoId: 'B6fWlI2ZKGY',
        title: 'Volumes of Revolution: Disk & Washer Method Explained',
        channelTitle: 'Remy Proves It',
        durationSeconds: 491,
        lang: 'en',
      },
      {
        videoId: '4DE9Cz-e2mo',
        title: 'Bài 3. Ứng dụng hình học của tích phân - Toán 12 (SGK mới)',
        channelTitle: 'Thầy Nguyễn Phan Tiến',
        durationSeconds: 6842,
        lang: 'vi',
      },
      {
        videoId: 'RIXbrbBsJ6Y',
        title: 'Ứng dụng hình học của tích phân | Toán 12 Cánh diều',
        channelTitle: 'Tuyensinh247',
        durationSeconds: 0,
        lang: 'vi',
      },
      {
        videoId: 'SDZ0kXt2rBg',
        title: 'Hướng dẫn dựng khối tròn xoay bằng GeoGebra 6.0',
        channelTitle: 'Mrs. Xuka',
        durationSeconds: 2588,
        lang: 'vi',
      },
    ],
  },
  'micro-toan-3': {
    enQuery: 'Distance point to plane angle between two planes 3D vectors Organic Chemistry Tutor OR Khan Academy',
    viQuery: 'Góc và khoảng cách trong không gian Oxyz Toán 12 luyện thi THPTQG VSAT',
    videos: [
      {
        videoId: 'zWMTTRJ0l4w',
        title: 'How To Find The Distance Between a Point and a Plane',
        channelTitle: 'The Organic Chemistry Tutor',
        durationSeconds: 646,
        lang: 'en',
      },
      {
        videoId: '7G07dPSlWbY',
        title: 'How To Find The Angle Between Two Planes',
        channelTitle: 'The Organic Chemistry Tutor',
        durationSeconds: 355,
        lang: 'en',
      },
      {
        videoId: 'UmSfHUDpDvY',
        title: 'Góc và khoảng cách trong không gian Oxyz - Phần 1 (SGK mới)',
        channelTitle: 'Thầy Ninh Hoàng Phúc',
        durationSeconds: 2304,
        lang: 'vi',
      },
      {
        videoId: 'GbZxmfrD6j0',
        title: 'Hình Oxyz (Toán 12): Góc và khoảng cách - Phần 1',
        channelTitle: 'Thầy Nguyễn Phan Tiến',
        durationSeconds: 5751,
        lang: 'vi',
      },
    ],
  },
  'micro-toan-4': {
    enQuery: 'Bayes theorem conditional probability tree diagram medical test 3Blue1Brown OR Khan Academy',
    viQuery: 'Xác suất có điều kiện công thức Bayes sơ đồ cây Toán 12 luyện thi THPTQG VSAT',
    videos: [
      {
        videoId: 'HZGCoVF3YvM',
        title: 'Bayes theorem, the geometry of changing beliefs',
        channelTitle: '3Blue1Brown',
        durationSeconds: 911,
        lang: 'en',
      },
      {
        videoId: 'lG4VkPoG3ko',
        title: "The medical test paradox, and redesigning Bayes' rule",
        channelTitle: '3Blue1Brown',
        durationSeconds: 1273,
        lang: 'en',
      },
      {
        videoId: 'n3aIKJb1xZo',
        title: 'Công thức xác suất toàn phần và công thức Bayes | Toán 12 CTST',
        channelTitle: 'Tech12h',
        durationSeconds: 0,
        lang: 'vi',
      },
      {
        videoId: 'ZN4LSnQLEyc',
        title: 'Bài 2.2 Công thức Bayes. Xác suất có điều kiện (Toán 12 - SGK mới)',
        channelTitle: 'Thầy Nguyễn Phan Tiến',
        durationSeconds: 5228,
        lang: 'vi',
      },
    ],
  },
  'micro-hoa-1': {
    enQuery: 'Galvanic cell Zn Cu salt bridge Organic Chemistry Tutor OR Professor Dave',
    viQuery: 'Pin điện hóa Galvani Zn-Cu thế điện cực chuẩn Hóa 12 luyện thi THPTQG VSAT',
    videos: [
      {
        videoId: '7b34XYgADlM',
        title: 'Galvanic Cells (Voltaic Cells)',
        channelTitle: 'Tyler DeWitt',
        durationSeconds: 1414,
        lang: 'en',
      },
      {
        videoId: 'IV4IUsholjg',
        title: 'Electrochemistry: Crash Course Chemistry #36',
        channelTitle: 'CrashCourse',
        durationSeconds: 543,
        lang: 'en',
      },
      {
        videoId: 'dlGy6tEUmiA',
        title: 'Nguồn điện hóa học - Hóa học 12',
        channelTitle: 'Học trực tuyến OLM',
        durationSeconds: 761,
        lang: 'vi',
      },
      {
        videoId: 'GD27br7n4cM',
        title: 'Thế điện cực, pin điện hóa (pin Galvani) | Hóa 12 Bài 17',
        channelTitle: 'Thầy Lâm Mạnh Cường',
        durationSeconds: 5239,
        lang: 'vi',
      },
    ],
  },
  'micro-hoa-2': {
    enQuery: 'Electrolysis aqueous solution Faraday law calculation Organic Chemistry Tutor OR Cognito',
    viQuery: 'Điện phân dung dịch định luật Faraday Hóa 12 luyện thi THPTQG VSAT',
    videos: [
      {
        videoId: 'dRtSjJCKkIo',
        title: 'Electrolysis',
        channelTitle: 'Tyler DeWitt',
        durationSeconds: 1965,
        lang: 'en',
      },
      {
        videoId: 'jSElZkG1wyM',
        title: "Electrolytic Calculations Practice - Faraday's Law Calculations Explained!",
        channelTitle: 'MrGrodskiChemistry',
        durationSeconds: 2086,
        lang: 'en',
      },
      {
        videoId: '99BWsrnAQzs',
        title: 'Giảng bài 12: Điện phân | Hóa học 12 Cánh diều',
        channelTitle: 'Tech12h',
        durationSeconds: 735,
        lang: 'vi',
      },
      {
        videoId: 'qM5seXqhqDs',
        title: 'Điện phân, định luật Faraday | Hóa 12 Bài 18',
        channelTitle: 'Thầy Lâm Mạnh Cường',
        durationSeconds: 4872,
        lang: 'vi',
      },
    ],
  },
  'micro-hoa-3': {
    enQuery: 'Saponification base hydrolysis of ester mechanism Organic Chemistry Tutor OR Professor Dave',
    viQuery: 'Ester lipid xà phòng hóa ester phenol Hóa 12 luyện thi THPTQG VSAT',
    videos: [
      {
        videoId: 'MVT4NYXupHY',
        title: 'Saponification (Hydrolysis of Esters with OH-)',
        channelTitle: 'chemistNATE',
        durationSeconds: 237,
        lang: 'en',
      },
      {
        videoId: 'J1g3vfGNMns',
        title: 'Basic Hydrolysis of an Ester',
        channelTitle: 'Organic Chemistry Decoded',
        durationSeconds: 270,
        lang: 'en',
      },
      {
        videoId: 'Pxeo6VcuOj4',
        title: 'Giảng bài 1: Ester - Lipid | Hóa học 12 Cánh diều',
        channelTitle: 'Tech12h',
        durationSeconds: 984,
        lang: 'vi',
      },
      {
        videoId: '1Wp_jlJbK7w',
        title: 'Hóa 12 (chương trình mới) - Ester: Danh pháp, tính chất hóa học',
        channelTitle: 'Thầy Tony Long',
        durationSeconds: 4936,
        lang: 'vi',
      },
    ],
  },
  'micro-hoa-4': {
    enQuery: 'Acid base titration curve indicator buffer pH Organic Chemistry Tutor OR Professor Dave',
    viQuery: 'Chuẩn độ acid base đường cong pH chất chỉ thị Hóa 11 luyện thi THPTQG VSAT',
    videos: [
      {
        videoId: '8ZlKR9crGws',
        title: 'Titration Curves: Strong/Strong & Weak/Strong Acid-Base',
        channelTitle: 'Chad\'s Prep',
        durationSeconds: 1729,
        lang: 'en',
      },
      {
        videoId: 'lHtlitt_d3s',
        title: 'Titration Curves and Indicators',
        channelTitle: 'Dr.T Does Chemistry',
        durationSeconds: 560,
        lang: 'en',
      },
      {
        videoId: 'uE7Np9W6Ors',
        title: 'pH & chuẩn độ dung dịch acid, base (Hóa học 11)',
        channelTitle: 'HọcHóaTT',
        durationSeconds: 1734,
        lang: 'vi',
      },
      {
        videoId: 'sDMDnnv0VC4',
        title: 'Giảng bài 3: pH của dung dịch - chuẩn độ acid và base | Hóa học 11',
        channelTitle: 'Tech12h',
        durationSeconds: 0,
        lang: 'vi',
      },
    ],
  },
  'micro-sinh-1': {
    enQuery: 'Lac operon gene regulation animation Amoeba Sisters OR Professor Dave OR Khan Academy',
    viQuery: 'Điều hòa biểu hiện gene operon Lac Sinh 12 luyện thi THPTQG VSAT',
    videos: [
      {
        videoId: 'qjjgMSHI06M',
        title: 'Gene Regulation: The Lac Operon | A-level Biology',
        channelTitle: 'Launchpad Learning',
        durationSeconds: 838,
        lang: 'en',
      },
      {
        videoId: 'q90gI6vOHy0',
        title: 'Lac Operon Animation (Advanced) - Lac Operon mutations',
        channelTitle: 'Rethink Biology',
        durationSeconds: 309,
        lang: 'en',
      },
      {
        videoId: '51YRFAscuo0',
        title: 'Bài 3 Điều hòa biểu hiện gene operon Lac ở E. coli',
        channelTitle: 'Chuyên Sinh',
        durationSeconds: 385,
        lang: 'vi',
      },
      {
        videoId: 'DMi3m9DQ9Is',
        title: 'Điều hòa biểu hiện gene - Sinh học 12 - Ôn thi THPT quốc gia',
        channelTitle: 'Học trực tuyến OLM',
        durationSeconds: 865,
        lang: 'vi',
      },
    ],
  },
  'micro-sinh-2': {
    enQuery: 'DNA replication leading lagging strand transcription Amoeba Sisters OR Professor Dave',
    viQuery: 'Nhân đôi DNA phiên mã Sinh 12 luyện thi THPTQG VSAT',
    videos: [
      {
        videoId: 'Qqe4thU-os8',
        title: 'DNA Replication (Updated)',
        channelTitle: 'Amoeba Sisters',
        durationSeconds: 491,
        lang: 'en',
      },
      {
        videoId: 'oefAI2x2CQM',
        title: 'Protein Synthesis: Transcription and Translation (Updated)',
        channelTitle: 'Amoeba Sisters',
        durationSeconds: 527,
        lang: 'en',
      },
      {
        videoId: 'TNKWgcFPHqw',
        title: 'DNA replication - 3D',
        channelTitle: 'yourgenome',
        durationSeconds: 208,
        lang: 'en',
      },
      {
        videoId: 'AqxgBb3yftg',
        title: 'Cơ chế nhân đôi ADN | Sinh học 12',
        channelTitle: 'Nhã Trần',
        durationSeconds: 300,
        lang: 'vi',
      },
      {
        videoId: 'M0Zg7gY-P1A',
        title: 'Sinh học lớp 12 - Bài 1 - Gen, mã di truyền và quá trình nhân đôi ADN',
        channelTitle: 'Thầy Quang',
        durationSeconds: 1508,
        lang: 'vi',
      },
    ],
  },
  'micro-sinh-3': {
    enQuery: 'Hardy-Weinberg equilibrium linked genes recombination frequency Amoeba Sisters OR Khan Academy',
    viQuery: 'Hoán vị gene cân bằng Hardy-Weinberg di truyền quần thể Sinh 12 luyện thi THPTQG VSAT',
    videos: [
      {
        videoId: '7S4WMwesMts',
        title: 'Hardy-Weinberg Equilibrium',
        channelTitle: 'Amoeba Sisters',
        durationSeconds: 575,
        lang: 'en',
      },
      {
        videoId: 'ROlMzyeVPd4',
        title: 'Linkage Between Genes',
        channelTitle: 'LabXchange',
        durationSeconds: 579,
        lang: 'en',
      },
      {
        videoId: 'cbO4gLeexdM',
        title: 'Hoán vị gene - Sinh học 12 - Ôn thi THPT quốc gia',
        channelTitle: 'Học trực tuyến OLM',
        durationSeconds: 523,
        lang: 'vi',
      },
      {
        videoId: 'T5ijQ_bBslk',
        title: 'Sinh học lớp 12 - Bài 17 - Cấu trúc di truyền của quần thể (tiếp theo)',
        channelTitle: 'Thầy Quang',
        durationSeconds: 0,
        lang: 'vi',
      },
    ],
  },
  'micro-sinh-4': {
    enQuery: 'Action potential synapse nephron ADH animation Amoeba Sisters OR Khan Academy',
    viQuery: 'Điện thế hoạt động synapse bài tiết nephron ADH Sinh 11 luyện thi THPTQG VSAT',
    videos: [
      {
        videoId: '-uty1gne6zs',
        title: 'Action Potential',
        channelTitle: 'Amoeba Sisters',
        durationSeconds: 673,
        lang: 'en',
      },
      {
        videoId: 'q5qaGHfdmYM',
        title: 'Excretory System and the Nephron',
        channelTitle: 'Amoeba Sisters',
        durationSeconds: 590,
        lang: 'en',
      },
      {
        videoId: 'ZQd4W45DnRg',
        title: 'Bài 29: Điện thế hoạt động và sự lan truyền xung thần kinh',
        channelTitle: 'thái lê',
        durationSeconds: 919,
        lang: 'vi',
      },
      {
        videoId: 'Ft2Xj1TZcy0',
        title: 'Bài tiết & cân bằng nội môi - Sinh học 11',
        channelTitle: 'Chuyên Sinh',
        durationSeconds: 0,
        lang: 'vi',
      },
    ],
  },
};
