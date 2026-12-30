export type B00Subject = 'Toán học' | 'Hóa học' | 'Sinh học';

export type FormulaFilter = 'Tất cả' | B00Subject | '📌 Đã ghim';

export interface FormulaEntry {
  label?: string;
  latex: string;
}

export interface FormulaItem {
  id: string;
  subject: B00Subject;
  topic: string;
  name: string;
  formula: string;
  entries?: FormulaEntry[];
  units: string;
  trap: string;
  custom?: boolean;
}

export interface FormulaAiExplanation {
  text: string;
  model: string;
  cached: boolean;
}

export interface AnkiCard {
  id: string;
  subject: B00Subject;
  topic: string;
  lessonId?: string;
  front: string;
  back: string;
  tags: string;
  createdAt: string;
}

export type SimulatorId =
  | 'chem_electro'
  | 'chem_titration'
  | 'chem_lechatelier'
  | 'math_cubic'
  | 'math_bayes'
  | 'bio_molecular'
  | 'bio_physio'
  | 'math_oxyz3d'
  | 'chem_vsepr_electro'
  | 'bio_mutation';

export interface SimulatorMeta {
  id: SimulatorId;
  order: number;
  subject: B00Subject;
  shortTitle: string;
  title: string;
  subtitle: string;
}

export interface DriveFolderConfig {
  id: string;
  rawInput: string;
  folderId: string;
  label: string;
  subjectHint?: B00Subject | 'Tất cả';
}

/** Thời điểm (ms) người dùng sửa từng key, để key mới hơn thắng khi đồng bộ. */
export interface ApiKeyStamps {
  youtubeApiKey?: number;
  geminiApiKey?: number;
}

export interface PersistentConfig {
  youtubeApiKey?: string;
  /** Một hoặc nhiều key, cách nhau bằng dấu phẩy. */
  geminiApiKey?: string;
  /** Cho hai API key đi theo Cloud Sync, Gói Cấu Hình và file sao lưu. Thiếu = bật. */
  syncApiKeys?: boolean;
  apiKeyStamps?: ApiKeyStamps;
  appsScriptUrl: string;
  xpsMasterSheetUrl?: string;
  syncUser: string;
  /** Không còn dùng; giữ giá trị đã lưu trên máy từ bản app cũ. */
  syncPin?: string;
  driveFolders: DriveFolderConfig[];
  vsatDate?: string;
  thptDate?: string;
  dailyGoal?: number;
  lastSyncAt?: string;
}

export type XpsSubjectCategory = B00Subject | 'Khác';

export interface XpsCourseItem {
  id: string;
  title: string;
  teacher: string;
  subject: XpsSubjectCategory;
  subjectRaw?: string;
  sheetUrl: string;
  description?: string;
}

export interface XpsLessonItem {
  id: string;
  title: string;
  chapter: string;
  tabName: string;
  driveUrl: string;
  videoUrl?: string;
  pdfUrl?: string;
  note?: string;
}

export interface XpsCourseTab {
  name: string;
  lessons: XpsLessonItem[];
}

export interface XpsCourseDetail {
  courseId: string;
  courseTitle: string;
  tabs: XpsCourseTab[];
  fetchedAt: string;
}

export interface XpsDriveAsset {
  id: string;
  name: string;
  kind: 'video' | 'pdf' | 'folder';
  mimeType: string;
  url: string;
  previewUrl: string;
  size?: string;
  updatedAt?: string;
}

export interface XpsDriveAssetsBundle {
  sourceUrl: string;
  folderName?: string;
  videos: XpsDriveAsset[];
  pdfs: XpsDriveAsset[];
  folders: XpsDriveAsset[];
  fetchedAt: string;
}

export interface XpsCompletionRecord {
  completed: boolean;
  updatedAt: number;
}

export interface XpsCoursePosition {
  tabName: string;
  lessonKey?: string;
  lessonTitle?: string;
  updatedAt: number;
}

export interface XpsPersistentState {
  activeCourseBySubject: Record<string, string>;
  customTeacherAliases: Record<string, string>;
  pinnedCourses: string[];
  lastPositionByCourse: Record<string, XpsCoursePosition>;
  completedLessons: Record<string, XpsCompletionRecord>;
  completedAssets: Record<string, XpsCompletionRecord>;
  updatedAt: number;
}

export interface PdfBookmark {
  page: number;
  note: string;
  createdAt: number;
}

/** Đoạn chữ được tô/lưu lại từ một trang PDF, kèm ghi chú tùy chọn. */
export interface PdfHighlight {
  id: string;
  page: number;
  text: string;
  note?: string;
  createdAt: number;
}

export interface PdfReadingRecord {
  docKey: string;
  title: string;
  sourceType: 'drive' | 'local';
  subject: B00Subject | 'Khác';
  openUrl?: string;
  driveFileId?: string;
  localFileSize?: number;
  currentPage: number;
  totalPages: number;
  percent: number;
  zoomScale: number;
  bookmarks: PdfBookmark[];
  highlights?: PdfHighlight[];
  /** Dấu vết đã xóa (khóa đánh dấu -> thời điểm xóa) để máy khác không làm sống lại. */
  removedMarks?: Record<string, number>;
  completed: boolean;
  lastReadAt: number;
  updatedAt: number;
}

export interface PdfPersistentState {
  records: Record<string, PdfReadingRecord>;
  updatedAt: number;
}

export interface PdfReaderTarget {
  docKey: string;
  title: string;
  sourceType: 'drive' | 'local';
  subject: B00Subject | 'Khác';
  driveFileId?: string;
  openUrl?: string;
  previewUrl?: string;
  mimeType?: string;
  localFileSize?: number;
}

export interface MicroLessonNote5 {
  overview: string;
  mechanism: string;
  problemTypes: string;
  examTraps: string;
  threeLineTakeaway: string;
  videoTitle?: string;
  updatedAt?: string;
}

export type VideoLang = 'vi' | 'en';

export interface YouTubeSearchVideo {
  videoId: string;
  title: string;
  channelTitle: string;
  description: string;
  thumbnail: string;
  durationSeconds: number;
  durationLabel: string;
  visualScore: number;
  visualBadges: string[];
  /** Ngôn ngữ của truy vấn đã tìm ra video này. */
  lang?: VideoLang;
}

/** Video mẫu gắn sẵn cho một chuyên đề (ID đã đối chiếu với YouTube). */
export interface SuggestedLessonVideo {
  videoId: string;
  title: string;
  channelTitle: string;
  /** 0 = chưa rõ thời lượng. */
  durationSeconds: number;
  lang: VideoLang;
}

export interface LessonVideoGuide {
  enQuery: string;
  viQuery: string;
  /** Video đầu tiên là video phát mặc định khi chuyên đề chưa gắn video. */
  videos: SuggestedLessonVideo[];
}

export interface MicroLesson {
  id: string;
  subject: B00Subject;
  topic: string;
  title: string;
  duration: string;
  defaultVideoUrl?: string;
  essence: string;
  formulaCore: string;
  quickExample: string;
  examTrap: string;
  clozeKeywords: string[];
}

export interface MemoryHack {
  id: string;
  title: string;
  subject: B00Subject;
  rule: string;
  /** Chương hiển thị trong Cheat Sheet Hub; mẹo cũ không có thì xếp vào "Khác". */
  topic?: string;
  /**
   * Thiếu = hack nhớ. 'lesson': điều tự rút ra sau một đề, gắn tag #RútKinhNghiệm.
   * 'theory' và 'trap': lý thuyết, bẫy nạp từ Knowledge Pack.
   */
  kind?: 'lesson' | 'theory' | 'trap';
  /** Thẻ trích từ một câu trong đề: không hiện ở drawer tra nhanh vì có thể lộ đáp án. */
  sourceQuestionId?: string;
  custom?: boolean;
  /** Mốc lưu lại gần nhất, để chọn bản mới hơn khi trộn hai máy. */
  updatedAt?: number;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  url: string;
  previewUrl: string;
  folder: string;
  subject: B00Subject | 'Khác';
  size?: string;
  updatedAt?: string;
}

export interface CalendarEventItem {
  id: string;
  title: string;
  start: string; // ISO string or date string
  end?: string;
  allDay?: boolean;
  location?: string;
  description?: string;
  url?: string;
}

export interface BrainWarmupQuestion {
  id: string;
  subject: B00Subject;
  question: string;
  options: string[];
  correctIndex: number;
  explain: string;
  trap: string;
}

export interface CaseStep {
  q: string;
  options: string[];
  answer: number;
  explain: string;
  trap: string;
}

export interface DetectiveCase {
  id: string;
  subject: B00Subject;
  topicTag: string;
  title: string;
  story: string;
  clues: string[];
  keywords: string[];
  steps: CaseStep[];
  aiGenerated?: boolean;
}

export interface ConceptLookupResult {
  term: string;
  subject: B00Subject;
  definition: string;
  mechanism: string;
  examTrap: string;
  ankiFront: string;
  ankiBack: string;
}

export interface ErrorLogEntry {
  id: string;
  date: string;
  source: 'Phá Án B00' | 'Đấu Trường B00' | 'Thủ công';
  subject: B00Subject;
  topic: string;
  errorType: string;
  rootCause: string;
  confidence: 'Low' | 'Med' | 'High';
  action: string;
  questionId?: string;
  format?: ArenaQuestionFormat;
  reviewStage?: number; // 0: +1d, 1: +3d, 2: +7d
  nextReviewDate?: string; // YYYY-MM-DD
  synced?: boolean;
  resolved?: boolean;
  /** Tên đề đã làm sai câu này. */
  examTitle?: string;
  /** Nguyên nhân tự gắn ở màn Đúc kết sau đề. */
  cause?: LossCause;
  /** Kỳ thi của câu; không có thì lấy theo `source`. */
  examType?: ArenaQuestion['exam'];
  /** Nội dung câu hỏi khi `rootCause` còn chứa thêm thông tin khác. */
  question?: string;
  /** Đáp án đã chọn, dạng chữ để ghi lên Sheet. */
  userAnswer?: string;
  /** Chỉ lưu khi không tra lại được từ câu hỏi gốc (Phá Án). */
  correctAnswer?: string;
}

/** Nguyên nhân mất điểm: hổng lý thuyết, dính bẫy, tính nhầm, hết giờ. */
export type LossCause = 'theory' | 'trap' | 'calc' | 'time';

export interface RetestScheduleItem {
  streak: number;
  stage: 0 | 1 | 2; // 1 - 3 - 7 day milestones
  nextReviewDate: string; // YYYY-MM-DD
  lastMissedAt: string; // YYYY-MM-DD
}

export interface PacingRecord {
  questionId: string;
  subject: B00Subject;
  format: ArenaQuestionFormat;
  seconds: number;
  correct: boolean;
}

export type ArenaQuestionFormat = 'mcq4' | 'tf4' | 'match' | 'short';

export interface ArenaQuestion {
  id: string;
  exam: 'THPTQG' | 'VSAT';
  subject: B00Subject;
  topic: string;
  format: ArenaQuestionFormat;
  passage?: string;
  question: string;
  options?: string[];
  correctIndex?: number;
  statements?: { text: string; answer: boolean }[];
  pairs?: { left: string; right: string }[];
  answer?: string;
  acceptedAnswers?: string[];
  hint: string;
  explanation: string;
  formulaHintQuery?: string;
  isVariant?: boolean;
  /** Tầng 2–4 của thẻ giải thích. Câu cũ không có thì AI sinh bổ sung. */
  theoryCore?: string;
  memoryHack?: string;
  trapAlert?: string;
  /** Người dùng đã tự chọn kiến thức để nạp, nên Cheat Sheet Hub không tự lấy từ câu này nữa. */
  knowledgeCurated?: boolean;
  /** Tên đề đã nhập, dùng để gom câu thành một đề. */
  examTitle?: string;
  /** Các câu cùng khóa dùng chung một ngữ liệu. */
  passageGroup?: string;
  /** Id ảnh trong IndexedDB (utils/examImages). */
  imageIds?: string[];
  passageImageIds?: string[];
  /** Đề gốc có hình ở câu này, để ghép ảnh từ file Word. */
  hasImage?: boolean;
  /** Số thứ tự câu in trong đề gốc. */
  sourceNo?: number;
  /** Dạng ghép nối: phương án nhiễu ở Cột II, đánh số tiếp sau `pairs`. */
  extraRights?: string[];
  /** Thứ tự a–f của Cột II trong đề gốc; không có thì xáo theo id câu. */
  rightOrder?: number[];
}

export type QuestionLayers = Pick<ArenaQuestion, 'theoryCore' | 'memoryHack' | 'trapAlert'> & {
  /** Lời giải chi tiết do AI viết khi đề gốc không có hoặc quá sơ sài. */
  detailedSolution?: string;
};

/** Bài làm của một câu; chỉ trường ứng với `format` được dùng. */
export interface ArenaAnswer {
  mcq?: number;
  tf?: Record<number, boolean>;
  /** Vị trí Cột I -> vị trí gốc của Cột II (pairs trước, extraRights sau). */
  match?: Record<number, number>;
  short?: string;
}

export interface ExamSession {
  id: string;
  title: string;
  questionIds: string[];
  answers: Record<string, ArenaAnswer>;
  flagged: string[];
  secondsById: Record<string, number>;
  currentIdx: number;
  startedAt: number;
  deadline: number;
  /** false: tự luyện, không đếm ngược và không tự nộp. Bài cũ không có trường này là có bấm giờ. */
  timed?: boolean;
  hideClock?: boolean;
  /** Khóa bản nháp của đề; bài mở từ bản cũ không có. */
  examId?: string;
  /** Cho xem đáp án ngay từng câu. */
  allowCheck?: boolean;
  /** Câu đã xem đáp án, không sửa được nữa. */
  checked?: string[];
  /** Đồng hồ đếm ngược đang tạm dừng từ mốc này để đọc lời giải. */
  pausedAt?: number;
  /** Lần cuối người học trả lời, cắm cờ hay chuyển câu; để so với bản nháp từ máy khác. */
  updatedAt?: number;
  /** `secondsById` chỉ gồm lúc đang mở bài. Bài mở từ bản app cũ không có trường này. */
  activeClock?: boolean;
  /** Chung cho mọi lần dừng rồi làm tiếp của một lượt làm, kể cả trên máy khác. */
  runId?: string;
}

/** Bài làm dở đã lưu, đủ để làm tiếp ở máy này hoặc máy khác. */
export interface ExamDraft {
  examId: string;
  title: string;
  mode: 'timed' | 'untimed';
  /** null khi không bấm giờ. */
  remainingSeconds: number | null;
  elapsedSeconds: number;
  questionIds: string[];
  userAnswers: Record<string, ArenaAnswer>;
  flaggedIds: string[];
  checkedQuestionIds: string[];
  currentQuestionIndex: number;
  secondsById: Record<string, number>;
  allowCheck: boolean;
  /** Lần thao tác cuối của người học, ISO 8601 theo giờ UTC+7. */
  updatedAt: string;
  runId?: string;
  /** Dấu nội dung từng câu theo `questionIds`, để nhận ra câu khi đề được nạp lại với id khác. */
  questionKeys?: string[];
  /** Thời gian chỉ gồm lúc đang mở bài. Nháp của bản app cũ không có trường này. */
  activeClock?: boolean;
}

export interface ExamDraftState {
  /** Mỗi đề một bản, bản lưu gần nhất đứng đầu. */
  items: ExamDraft[];
  /** examId -> thời điểm nộp bài hoặc xóa nháp. */
  removed: Record<string, number>;
}

/** Một bộ đề đã nạp. Câu hỏi nằm trong ngân hàng, nối qua `ArenaQuestion.examTitle`. */
export interface ExamSetMeta {
  /** Định danh khi đồng bộ; đề nạp từ bản cũ được cấp lúc mở app. */
  id?: string;
  /** Mốc sửa gần nhất, để chọn bản mới hơn khi trộn hai máy. */
  updatedAt?: number;
  title: string;
  subject: B00Subject | null;
  minutes: number;
  createdAt: number;
}

export interface ExamAttempt {
  id: string;
  title: string;
  questionIds: string[];
  answers: Record<string, ArenaAnswer>;
  flagged: string[];
  secondsById: Record<string, number>;
  finishedAt: number;
  usedSec: number;
  score: number;
  timed?: boolean;
  /* Bài nộp trước khi có tab Lịch sử không có các trường dưới đây. */
  /** null khi đề trộn nhiều môn. */
  subject?: B00Subject | null;
  score150?: number;
  score10?: number | null;
  /** "Top 5%" hoặc "Ngoài top 90%". */
  percentile?: string | null;
  partBreakdown?: ExamPartScore[];
  /** Bản sao câu tự nhắc trong Nhật Ký Đúc Kết. */
  debriefNote?: string;
}

/** Điểm của một phần trong đề V-SAT. */
export interface ExamPartScore {
  format: ArenaQuestionFormat;
  count: number;
  earned: number;
  max: number;
}

export interface ExamAttemptState {
  /** Lượt mới nhất đứng đầu. */
  items: ExamAttempt[];
  /** Id lượt đã xóa -> thời điểm xóa, để máy khác không làm sống lại. */
  removed: Record<string, number>;
}

/** Một câu mất điểm, gọn đủ để đồng bộ mà không cần kèm nội dung câu hỏi. */
export interface ExamLossItem {
  questionId: string;
  /** Số thứ tự câu trong bài thi. */
  no: number;
  format: ArenaQuestionFormat;
  /** SyllabusTopic.id; null khi chuyên đề nằm ngoài Syllabus của app. */
  topicId: string | null;
  topic: string;
  /** Điểm mất theo thang V-SAT (tối đa 6 mỗi câu). */
  lost: number;
  detail: string;
  cause?: LossCause;
}

/** Một dòng trong Nhật Ký Đúc Kết Đề; id trùng id của ExamAttempt. */
export interface ExamJournalEntry {
  id: string;
  title: string;
  /** null khi đề trộn nhiều môn, lúc đó không quy đổi được sang thang 10. */
  subject: B00Subject | null;
  finishedAt: number;
  usedSec: number;
  timed: boolean;
  total: number;
  rawScore: number;
  rawMax: number;
  score150: number;
  score10: number | null;
  rank: string | null;
  /** Điểm theo SyllabusTopic.id. */
  topicStats: Record<string, { earned: number; max: number }>;
  losses: ExamLossItem[];
  takeaways: string[];
  takeawaysByAi: boolean;
  note: string;
  updatedAt: number;
}

export type ExamJournal = Record<string, ExamJournalEntry>;

/** Nhiệm vụ bù lỗ hổng: hôm nay rồi ôn lại sau 1, 3, 7 ngày. */
export interface RemediationPlan {
  id: string;
  examTitle: string;
  subject: B00Subject;
  topicId: string | null;
  topicName: string;
  lost: number;
  questionIds: string[];
  /** YYYY-MM-DD, ngày bấm đẩy vào Study Planner. */
  createdOn: string;
  updatedAt: number;
}

export interface ExamScheduleItem {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD
  /** Ngày bắt đầu tính nước rút cho kỳ thi này (YYYY-MM-DD). */
  sprintStart: string;
}

export interface ExamScheduleState {
  exams: ExamScheduleItem[];
  /** Mục tiêu chính do người dùng chọn; null hoặc đã qua thì dùng kỳ thi gần nhất. */
  primaryId: string | null;
  updatedAt: number;
}

export interface PlannerCheckRecord {
  done: boolean;
  updatedAt: number;
}

export interface PlannerProgressState {
  /** Khóa `YYYY-MM-DD|taskId`. */
  tasks: Record<string, PlannerCheckRecord>;
  /** Khóa là SyllabusTopic.id. */
  syllabus: Record<string, PlannerCheckRecord>;
  /** Kế hoạch vá lỗ hổng đẩy từ màn kết quả thi. Dữ liệu cũ không có trường này. */
  remediation?: Record<string, RemediationPlan>;
}
