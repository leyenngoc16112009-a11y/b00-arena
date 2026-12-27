import type {
  ArenaQuestionFormat,
  B00Subject,
  ErrorLogEntry,
  ExamScheduleItem,
  ExamScheduleState,
  PlannerCheckRecord,
  PlannerProgressState,
} from '../types/b00';
import { FORMAT_LABELS } from '../data/arenaPresets';
import { WARMUP_SUBJECTS } from '../data/hubData';
import { SYLLABUS_TOPICS, type SyllabusTopic } from '../data/syllabus';
import { diffIsoDays, getLocalTodayIso, isValidIsoDate, shiftIsoDate } from './dateFormat';

export const EXAM_SCHEDULE_STORAGE_KEY = 'b00_exam_schedule_v1';
export const PLANNER_PROGRESS_STORAGE_KEY = 'b00_planner_progress_v1';

export const MAX_EXAMS = 12;
export const MAX_EXAM_NAME_LENGTH = 60;
const TASK_RETENTION_DAYS = 60;

/* ---------- Lịch thi: lưu trữ & đồng bộ ---------- */

export function createDefaultExamSchedule(todayIso = getLocalTodayIso()): ExamScheduleState {
  return {
    exams: [
      { id: 'vsat-1', name: 'VSAT Đợt 1 (Ưu tiên)', date: '2027-01-15', sprintStart: todayIso },
      { id: 'vsat-2', name: 'VSAT Đợt 2', date: '2027-02-20', sprintStart: todayIso },
      { id: 'thptqg', name: 'THPTQG Khối B00', date: '2027-06-26', sprintStart: todayIso },
    ],
    primaryId: 'vsat-1',
    updatedAt: 0, // chưa chỉnh sửa: lịch từ cloud luôn được ưu tiên hơn mặc định
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Trả null nếu dữ liệu không phải lịch thi. Danh sách rỗng là hợp lệ (người dùng đã xóa hết). */
export function normalizeExamSchedule(raw: unknown): ExamScheduleState | null {
  if (!isRecord(raw) || !Array.isArray(raw.exams)) return null;
  const seen = new Set<string>();
  const exams: ExamScheduleItem[] = [];
  raw.exams.forEach((item: unknown) => {
    if (!isRecord(item) || !isValidIsoDate(item.date)) return;
    const id = String(item.id ?? '').trim();
    const name = String(item.name ?? '').trim().slice(0, MAX_EXAM_NAME_LENGTH);
    if (!id || !name || seen.has(id) || exams.length >= MAX_EXAMS) return;
    seen.add(id);
    exams.push({
      id,
      name,
      date: item.date,
      sprintStart: isValidIsoDate(item.sprintStart) ? item.sprintStart : getLocalTodayIso(),
    });
  });
  const primaryId =
    typeof raw.primaryId === 'string' && seen.has(raw.primaryId) ? raw.primaryId : null;
  return { exams, primaryId, updatedAt: Number(raw.updatedAt) || 0 };
}

export function loadExamSchedule(): ExamScheduleState {
  try {
    const raw = window.localStorage.getItem(EXAM_SCHEDULE_STORAGE_KEY);
    const saved = raw ? normalizeExamSchedule(JSON.parse(raw)) : null;
    if (saved) return saved;
  } catch {
    // Dữ liệu hỏng: dùng lịch mặc định
  }
  return createDefaultExamSchedule();
}

/** Bản sửa sau cùng thắng trọn vẹn, nhờ vậy kỳ thi đã xóa không sống lại sau khi đồng bộ. */
export function mergeExamSchedules(
  local: ExamScheduleState,
  incoming: ExamScheduleState
): ExamScheduleState {
  return incoming.updatedAt >= local.updatedAt ? incoming : local;
}

/* ---------- Lịch thi: thêm, sửa, xóa ---------- */

export function addExam(
  state: ExamScheduleState,
  input: { name: string; date: string }
): ExamScheduleState {
  if (state.exams.length >= MAX_EXAMS) return state;
  const id = `exam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    ...state,
    exams: [...state.exams, { id, ...input, sprintStart: getLocalTodayIso() }],
    updatedAt: Date.now(),
  };
}

export function updateExam(
  state: ExamScheduleState,
  id: string,
  patch: Partial<Pick<ExamScheduleItem, 'name' | 'date' | 'sprintStart'>>
): ExamScheduleState {
  return {
    ...state,
    exams: state.exams.map((exam) => (exam.id === id ? { ...exam, ...patch } : exam)),
    updatedAt: Date.now(),
  };
}

export function removeExam(state: ExamScheduleState, id: string): ExamScheduleState {
  return {
    exams: state.exams.filter((exam) => exam.id !== id),
    primaryId: state.primaryId === id ? null : state.primaryId,
    updatedAt: Date.now(),
  };
}

export function setPrimaryExam(state: ExamScheduleState, id: string): ExamScheduleState {
  return { ...state, primaryId: id, updatedAt: Date.now() };
}

export function sortExams(exams: ExamScheduleItem[]): ExamScheduleItem[] {
  return [...exams].sort((a, b) => a.date.localeCompare(b.date));
}

/** Mục tiêu chính nếu chưa thi, nếu không thì kỳ thi sắp tới gần nhất. */
export function getTargetExam(
  state: ExamScheduleState,
  todayIso: string
): ExamScheduleItem | null {
  const upcoming = sortExams(state.exams).filter((exam) => exam.date >= todayIso);
  return upcoming.find((exam) => exam.id === state.primaryId) ?? upcoming[0] ?? null;
}

/* ---------- 3 chặng nước rút ---------- */

export type SprintPhaseId = 'theory' | 'drill' | 'final';

export interface SprintPhase {
  id: SprintPhaseId;
  order: 1 | 2 | 3;
  title: string;
  goal: string;
  days: number;
  /** null khi quỹ thời gian quá ngắn để có chặng này. */
  start: string | null;
  end: string | null;
}

export interface SprintPlan {
  exam: ExamScheduleItem;
  start: string;
  totalDays: number;
  daysLeft: number;
  elapsedPct: number;
  phases: SprintPhase[];
  /** null đúng ngày thi. */
  currentPhase: SprintPhase | null;
}

const FINAL_PHASE_DAYS = 3;
const THEORY_SHARE = 0.55;

const PHASE_TEXT: Record<SprintPhaseId, { title: string; goal: string }> = {
  theory: {
    title: 'Tổng ôn Lý thuyết + Bẫy & Hack nhớ',
    goal: 'Quét chuyên đề trọng số cao trước, mỗi ngày đủ cả Toán, Hóa, Sinh.',
  },
  drill: {
    title: 'Luyện đề bấm giờ',
    goal: 'Xoay vòng các dạng câu hỏi ở chế độ Thi thử, khóa tra công thức.',
  },
  final: {
    title: '3 ngày cuối: Vá lỗ hổng',
    goal: 'Chỉ giải lại câu sai và Blurting Cheat Sheet, không học kiến thức mới.',
  },
};

/** THPTQG không có dạng ghép nối; VSAT và kỳ thi tự thêm luyện đủ 4 dạng. */
export function getExamFormats(exam: ExamScheduleItem): ArenaQuestionFormat[] {
  return /thpt/i.test(exam.name)
    ? ['mcq4', 'tf4', 'short']
    : ['mcq4', 'tf4', 'match', 'short'];
}

export function buildSprintPlan(
  state: ExamScheduleState,
  todayIso: string
): SprintPlan | null {
  const exam = getTargetExam(state, todayIso);
  if (!exam) return null;

  // Nước rút của kỳ thi sau chỉ bắt đầu khi kỳ thi trước đã xong
  const lastPast = sortExams(state.exams)
    .filter((item) => item.date < todayIso)
    .pop();
  let start = exam.sprintStart;
  if (lastPast && lastPast.date >= start) start = shiftIsoDate(lastPast.date, 1);
  if (start > todayIso) start = todayIso;

  // Ngày học là [start, ngày thi), không tính ngày thi
  const totalDays = diffIsoDays(start, exam.date);
  const finalDays = Math.min(FINAL_PHASE_DAYS, totalDays);
  const theoryDays = Math.round((totalDays - finalDays) * THEORY_SHARE);
  const lengths: [SprintPhaseId, number][] = [
    ['theory', theoryDays],
    ['drill', totalDays - finalDays - theoryDays],
    ['final', finalDays],
  ];

  let cursor = start;
  const phases = lengths.map(([id, days], idx): SprintPhase => {
    const phase: SprintPhase = {
      id,
      order: (idx + 1) as 1 | 2 | 3,
      ...PHASE_TEXT[id],
      days,
      start: days > 0 ? cursor : null,
      end: days > 0 ? shiftIsoDate(cursor, days - 1) : null,
    };
    cursor = shiftIsoDate(cursor, days);
    return phase;
  });

  const elapsed = diffIsoDays(start, todayIso);
  return {
    exam,
    start,
    totalDays,
    daysLeft: diffIsoDays(todayIso, exam.date),
    elapsedPct: totalDays > 0 ? Math.round((elapsed / totalDays) * 100) : 100,
    phases,
    currentPhase:
      phases.find((p) => p.start && p.end && p.start <= todayIso && todayIso <= p.end) ?? null,
  };
}

/* ---------- Checklist trong ngày ---------- */

/** Đích nhảy tới của một nhiệm vụ; App.tsx đổi thành tab + bộ lọc tương ứng. */
export type PlannerLink =
  | { to: 'micro'; lessonId: string }
  | { to: 'formulas'; subject: B00Subject; query: string }
  | { to: 'hacks'; subject: B00Subject }
  | {
      to: 'arena';
      subject?: B00Subject;
      format?: ArenaQuestionFormat;
      questionId?: string;
      exam: boolean;
    }
  | { to: 'feynman'; subject: B00Subject; topic: string }
  | { to: 'retest' };

export interface PlannerTask {
  id: string;
  subject: B00Subject | null;
  title: string;
  detail: string;
  /** Tick nhiệm vụ này thì chuyên đề trong Syllabus cũng được tính là đã ôn. */
  topicId?: string;
  links: { label: string; link: PlannerLink }[];
}

export function getTopicTheoryLink(topic: SyllabusTopic): PlannerLink {
  if (topic.lessonId) return { to: 'micro', lessonId: topic.lessonId };
  if (topic.formulaQuery)
    return { to: 'formulas', subject: topic.subject, query: topic.formulaQuery };
  return { to: 'feynman', subject: topic.subject, topic: topic.name };
}

function getCheatSheetLink(topic: SyllabusTopic): PlannerLink {
  return topic.formulaQuery
    ? { to: 'formulas', subject: topic.subject, query: topic.formulaQuery }
    : { to: 'hacks', subject: topic.subject };
}

/** Số lỗi đã ghi theo từng chuyên đề, khớp qua câu hỏi gốc. */
export function countErrorsByTopic(errorLogs: ErrorLogEntry[]): Record<string, number> {
  const counts: Record<string, number> = {};
  SYLLABUS_TOPICS.forEach((topic) => {
    counts[topic.id] = errorLogs.filter(
      (log) => log.questionId && topic.questionIds.includes(log.questionId)
    ).length;
  });
  return counts;
}

/**
 * Nhiệm vụ học của một ngày. Cùng ngày và cùng dữ liệu luôn cho cùng id,
 * nên dấu tick không bị lệch khi mở lại app.
 */
export function buildDailyTasks(
  plan: SprintPlan,
  todayIso: string,
  errorLogs: ErrorLogEntry[]
): PlannerTask[] {
  const phase = plan.currentPhase;
  if (!phase?.start) return [];
  const dayIdx = diffIsoDays(phase.start, todayIso);

  if (phase.id === 'theory') {
    return WARMUP_SUBJECTS.flatMap((subject) => {
      const topics = SYLLABUS_TOPICS.filter((t) => t.subject === subject);
      // Chặng ngắn hơn số chuyên đề thì gộp nhiều chuyên đề một ngày; dài hơn thì quay vòng
      const perDay = Math.ceil(topics.length / phase.days);
      const from = (dayIdx * perDay) % topics.length;
      return topics.slice(from, from + perDay).map((topic): PlannerTask => {
        const links: PlannerTask['links'] = [
          { label: 'Lý thuyết', link: getTopicTheoryLink(topic) },
        ];
        if (topic.hackId)
          links.push({ label: 'Hack nhớ', link: { to: 'hacks', subject } });
        if (topic.questionIds[0])
          links.push({
            label: 'Bài tập',
            link: { to: 'arena', subject, questionId: topic.questionIds[0], exam: false },
          });
        return {
          id: `theory:${topic.id}`,
          subject,
          title: topic.name,
          detail: `Lý thuyết, bẫy và bài tập, trọng số ~${topic.weight}%`,
          topicId: topic.id,
          links,
        };
      });
    });
  }

  if (phase.id === 'drill') {
    const formats = getExamFormats(plan.exam);
    const drills = WARMUP_SUBJECTS.map((subject, idx): PlannerTask => {
      const format = formats[(dayIdx + idx) % formats.length];
      return {
        id: `drill:${subject}:${format}`,
        subject,
        title: `Bấm giờ dạng ${FORMAT_LABELS[format]}`,
        detail: 'Chế độ Thi thử, khóa tra công thức tới khi nộp',
        links: [{ label: 'Vào đề', link: { to: 'arena', subject, format, exam: true } }],
      };
    });
    return [
      ...drills,
      {
        id: 'drill:mixed',
        subject: null,
        title: 'Đề trộn 3 môn, đủ dạng',
        detail: 'Giữ nhịp dưới 90 giây mỗi câu',
        links: [{ label: 'Vào đề', link: { to: 'arena', exam: true } }],
      },
    ];
  }

  const errors = countErrorsByTopic(errorLogs);
  return WARMUP_SUBJECTS.flatMap((subject) => {
    const ranked = SYLLABUS_TOPICS.filter((t) => t.subject === subject).sort(
      (a, b) => errors[b.id] - errors[a.id] || b.weight - a.weight
    );
    return ranked.slice(dayIdx * 2, dayIdx * 2 + 2).map((topic): PlannerTask => ({
      id: `blurt:${topic.id}`,
      subject,
      title: `Blurting: ${topic.name}`,
      detail: errors[topic.id]
        ? `Viết lại từ trí nhớ rồi đối chiếu, ${errors[topic.id]} lần sai đã ghi`
        : 'Viết lại từ trí nhớ rồi đối chiếu Cheat Sheet',
      topicId: topic.id,
      links: [
        { label: 'Blurting', link: { to: 'feynman', subject, topic: topic.name } },
        { label: 'Cheat Sheet', link: getCheatSheetLink(topic) },
      ],
    }));
  });
}

/* ---------- Tiến độ checklist & syllabus ---------- */

function normalizeChecks(raw: unknown): Record<string, PlannerCheckRecord> {
  if (!isRecord(raw)) return {};
  const out: Record<string, PlannerCheckRecord> = {};
  Object.entries(raw).forEach(([key, value]) => {
    if (!isRecord(value) || typeof value.done !== 'boolean') return;
    out[key] = { done: value.done, updatedAt: Number(value.updatedAt) || 0 };
  });
  return out;
}

/** Bỏ dấu tick quá 60 ngày để localStorage và payload đồng bộ không phình ra. */
export function normalizePlannerProgress(raw: unknown): PlannerProgressState {
  const source = isRecord(raw) ? raw : {};
  const oldest = shiftIsoDate(getLocalTodayIso(), -TASK_RETENTION_DAYS);
  const tasks = Object.fromEntries(
    Object.entries(normalizeChecks(source.tasks)).filter(([key]) => key.slice(0, 10) >= oldest)
  );
  return { tasks, syllabus: normalizeChecks(source.syllabus) };
}

export function loadPlannerProgress(): PlannerProgressState {
  try {
    const raw = window.localStorage.getItem(PLANNER_PROGRESS_STORAGE_KEY);
    return normalizePlannerProgress(raw ? JSON.parse(raw) : null);
  } catch {
    return { tasks: {}, syllabus: {} };
  }
}

function mergeChecks(
  local: Record<string, PlannerCheckRecord>,
  incoming: Record<string, PlannerCheckRecord>
): Record<string, PlannerCheckRecord> {
  const merged = { ...local };
  Object.entries(incoming).forEach(([key, record]) => {
    if (!merged[key] || record.updatedAt > merged[key].updatedAt) merged[key] = record;
  });
  return merged;
}

export function mergePlannerProgress(
  local: PlannerProgressState,
  incoming: PlannerProgressState
): PlannerProgressState {
  return {
    tasks: mergeChecks(local.tasks, incoming.tasks),
    syllabus: mergeChecks(local.syllabus, incoming.syllabus),
  };
}

export function isTaskDone(
  progress: PlannerProgressState,
  todayIso: string,
  taskId: string
): boolean {
  return Boolean(progress.tasks[`${todayIso}|${taskId}`]?.done);
}

export function toggleSyllabusTopic(
  progress: PlannerProgressState,
  topicId: string
): PlannerProgressState {
  return {
    ...progress,
    syllabus: {
      ...progress.syllabus,
      [topicId]: { done: !progress.syllabus[topicId]?.done, updatedAt: Date.now() },
    },
  };
}

/**
 * Tick nhiệm vụ thì chuyên đề trong Syllabus được đánh dấu đã ôn. Bỏ tick chỉ gỡ dấu do chính
 * lần tick đó tạo ra (cùng updatedAt), không đụng tới dấu có từ trước.
 */
export function toggleTask(
  progress: PlannerProgressState,
  todayIso: string,
  task: Pick<PlannerTask, 'id' | 'topicId'>
): PlannerProgressState {
  const key = `${todayIso}|${task.id}`;
  const previous = progress.tasks[key];
  const done = !previous?.done;
  const updatedAt = Date.now();
  const tasks = { ...progress.tasks, [key]: { done, updatedAt } };
  if (!task.topicId) return { ...progress, tasks };

  const topic = progress.syllabus[task.topicId];
  const shouldFlip = done ? !topic?.done : topic?.done && topic.updatedAt === previous.updatedAt;
  if (!shouldFlip) return { ...progress, tasks };
  return {
    tasks,
    syllabus: { ...progress.syllabus, [task.topicId]: { done, updatedAt } },
  };
}
