import type {
  ArenaQuestion,
  B00Subject,
  ExamAttempt,
  ExamJournal,
  ExamJournalEntry,
  ExamLossItem,
  LossCause,
  QuestionLayers,
  RemediationPlan,
} from '../types/b00';
import { findQuestionTopic } from '../data/cheatSheet';
import { SYLLABUS_TOPICS } from '../data/syllabus';
import { countAnsweredParts, gradeQuestion } from './arenaGrading';
import { getLocalTodayIso } from './dateFormat';
import {
  VSAT_MAX_SCORE,
  VSAT_POINTS_PER_QUESTION,
  convertVsatScore,
  formatPoints,
  normalizeTo150,
  round2,
  scoreVsatQuestion,
} from './vsatScoring';

export const EXAM_JOURNAL_STORAGE_KEY = 'b00_exam_journal_v1';
export const MAX_JOURNAL_ENTRIES = 120;
/** Payload đồng bộ chỉ mang các đề gần nhất; máy nào đã có đề cũ hơn vẫn giữ. */
const MAX_SYNCED_ENTRIES = 20;

export const LOSS_CAUSES: { id: LossCause; label: string; advice: string }[] = [
  { id: 'theory', label: 'Hổng lý thuyết', advice: 'Học lại lý thuyết gốc rồi Blurting trước khi giải đề mới.' },
  { id: 'trap', label: 'Dính bẫy đề / Đọc ẩu', advice: 'Gạch chân từ phủ định, đơn vị và điều kiện trước khi chọn.' },
  { id: 'calc', label: 'Tính toán nhầm', advice: 'Viết đủ bước, thử lại đáp số bằng cách ước lượng.' },
  { id: 'time', label: 'Hết giờ / Đoán bừa', advice: 'Quá 2 phút chưa ra hướng thì cắm cờ, làm câu khác trước.' },
];

/* ---------- Dựng một dòng nhật ký từ bài thi ---------- */

export function buildJournalEntry(
  attempt: ExamAttempt,
  byId: ReadonlyMap<string, ArenaQuestion>
): ExamJournalEntry {
  const losses: ExamLossItem[] = [];
  const topicStats: ExamJournalEntry['topicStats'] = {};
  const subjects = new Set<B00Subject>();
  let raw = 0;
  let total = 0;

  attempt.questionIds.forEach((id, i) => {
    const q = byId.get(id);
    if (!q) return;
    total += 1;
    subjects.add(q.subject);
    const answer = attempt.answers[id];
    const points = scoreVsatQuestion(q, answer);
    raw += points;
    const topic = findQuestionTopic(q);
    if (topic) {
      const stat = (topicStats[topic.id] ??= { earned: 0, max: 0 });
      stat.earned = round2(stat.earned + points);
      stat.max += VSAT_POINTS_PER_QUESTION;
    }
    const lost = round2(VSAT_POINTS_PER_QUESTION - points);
    if (lost > 0) {
      losses.push({
        questionId: id,
        no: i + 1,
        format: q.format,
        topicId: topic?.id ?? null,
        topic: topic?.name ?? q.topic,
        lost,
        detail: gradeQuestion(q, answer).detail,
        // Bỏ trống gần như luôn là hết giờ; người học vẫn đổi được
        ...(countAnsweredParts(q, answer) === 0 ? { cause: 'time' as const } : {}),
      });
    }
  });

  const rawMax = total * VSAT_POINTS_PER_QUESTION;
  const score150 = normalizeTo150(raw, rawMax);
  const subject = subjects.size === 1 ? [...subjects][0] : null;
  const converted = subject ? convertVsatScore(subject, score150) : null;
  return {
    id: attempt.id,
    title: attempt.title,
    subject,
    finishedAt: attempt.finishedAt,
    usedSec: attempt.usedSec,
    timed: attempt.timed !== false,
    total,
    rawScore: round2(raw),
    rawMax,
    score150,
    score10: converted?.score10 ?? null,
    rank: converted?.rank ?? null,
    topicStats,
    losses,
    takeaways: [],
    takeawaysByAi: false,
    note: '',
    updatedAt: Date.now(),
  };
}

/* ---------- Phân tích ---------- */

export interface TopicLoss {
  key: string;
  topicId: string | null;
  topic: string;
  lost: number;
  items: ExamLossItem[];
}

/** Chuyên đề mất điểm nhiều nhất đứng trước. */
export function groupLossesByTopic(losses: ExamLossItem[]): TopicLoss[] {
  const groups = new Map<string, TopicLoss>();
  losses.forEach((item) => {
    const key = item.topicId ?? item.topic;
    const group = groups.get(key) ?? {
      key,
      topicId: item.topicId,
      topic: item.topic,
      lost: 0,
      items: [],
    };
    group.lost = round2(group.lost + item.lost);
    group.items.push(item);
    groups.set(key, group);
  });
  return [...groups.values()].sort((a, b) => b.lost - a.lost);
}

export interface CauseShare {
  cause: LossCause;
  label: string;
  count: number;
  pct: number;
}

/** Tỉ lệ nguyên nhân trên các câu đã gắn nhãn. */
export function summarizeCauses(losses: ExamLossItem[]): CauseShare[] {
  const labelled = losses.filter((l) => l.cause);
  return LOSS_CAUSES.map(({ id, label }) => {
    const count = labelled.filter((l) => l.cause === id).length;
    return {
      cause: id,
      label,
      count,
      pct: labelled.length > 0 ? Math.round((count / labelled.length) * 100) : 0,
    };
  });
}

/** Câu Đúng/Sai chỉ sai một ý: được 3 thay vì 6 điểm. */
export function getNearMissTrueFalse(losses: ExamLossItem[]): ExamLossItem[] {
  return losses.filter((l) => l.format === 'tf4' && l.lost === 3);
}

/** Tự tổng hợp 3–5 điều rút ra khi không dùng AI. */
export function buildOfflineTakeaways(
  entry: ExamJournalEntry,
  getQuestion: (id: string) => (ArenaQuestion & QuestionLayers) | undefined
): string[] {
  const out: string[] = [];
  const near = getNearMissTrueFalse(entry.losses);
  if (near.length > 0) {
    out.push(
      `Đúng/Sai: ${near.length} câu chỉ sai 1 ý (câu ${near.map((l) => l.no).join(', ')}), mất ${near.length * 3} điểm. Soát lại từng ý trước khi qua câu mới.`
    );
  }
  const topics = groupLossesByTopic(entry.losses);
  const pickFrom = (field: 'trapAlert' | 'theoryCore' | 'memoryHack', skip: number) => {
    for (const { topic, items } of topics.slice(skip)) {
      for (const item of items) {
        const text = getQuestion(item.questionId)?.[field];
        if (text) return { topic, no: item.no, text };
      }
    }
    return null;
  };
  const trap = pickFrom('trapAlert', 0);
  if (trap) out.push(`Bẫy vừa dính ở câu ${trap.no} (${trap.topic}): ${trap.text}`);
  const theory = pickFrom('theoryCore', 0);
  if (theory) out.push(`Học lại ${theory.topic}: ${theory.text}`);
  const hack = pickFrom('memoryHack', 1) ?? pickFrom('memoryHack', 0);
  if (hack) out.push(`Nhớ nhanh ${hack.topic}: ${hack.text}`);

  const topCause = summarizeCauses(entry.losses).sort((a, b) => b.count - a.count)[0];
  if (topCause?.count > 0) {
    const advice = LOSS_CAUSES.find((c) => c.id === topCause.cause)?.advice;
    out.push(`${topCause.label} chiếm ${topCause.pct}% số câu đã gắn nhãn. ${advice}`);
  }
  if (out.length < 3 && topics[0]) {
    out.push(
      `Chuyên đề cần ưu tiên: ${topics
        .slice(0, 3)
        .map((t) => `${t.topic} (mất ${formatPoints(t.lost)} điểm)`)
        .join('; ')}.`
    );
  }
  if (out.length < 3 && entry.total > 0 && entry.usedSec >= entry.total) {
    out.push(
      `Nhịp làm bài trung bình ${Math.round(entry.usedSec / entry.total)} giây mỗi câu. Dành ít nhất 5 phút cuối để soát câu cắm cờ.`
    );
  }
  return out.slice(0, 5);
}

/* ---------- Kế hoạch vá lỗ hổng ---------- */

const MAX_PLANS_PER_EXAM = 3;

/** Tối đa 3 chuyên đề yếu nhất của đề; bấm lại chỉ cập nhật, không tạo trùng. */
export function buildRemediationPlans(
  entry: ExamJournalEntry,
  getSubject: (questionId: string) => B00Subject | undefined
): RemediationPlan[] {
  const createdOn = getLocalTodayIso();
  return groupLossesByTopic(entry.losses)
    .slice(0, MAX_PLANS_PER_EXAM)
    .map((group) => ({
      id: `${entry.id}_${group.key}`,
      examTitle: entry.title,
      subject:
        SYLLABUS_TOPICS.find((t) => t.id === group.topicId)?.subject ??
        entry.subject ??
        getSubject(group.items[0].questionId) ??
        'Hóa học',
      topicId: group.topicId,
      topicName: group.topic,
      lost: group.lost,
      questionIds: group.items.map((i) => i.questionId),
      createdOn,
      updatedAt: Date.now(),
    }));
}

/* ---------- Mức độ vững từng chuyên đề ---------- */

export type MasteryLevel = 'solid' | 'review' | 'alert';

export interface TopicMastery {
  level: MasteryLevel;
  /** % điểm đạt được, đề mới có trọng số cao hơn. */
  pct: number;
  exams: number;
}

export const MASTERY_LABELS: Record<MasteryLevel, string> = {
  solid: 'Vững',
  review: 'Cần ôn lại',
  alert: 'Báo động đỏ',
};

const RECENCY_WEIGHTS = [1, 0.6, 0.35];

/** Tính từ 3 đề gần nhất có chuyên đề đó. */
export function computeMastery(journal: ExamJournal): Record<string, TopicMastery> {
  const recent = listJournal(journal);
  const out: Record<string, TopicMastery> = {};
  SYLLABUS_TOPICS.forEach(({ id }) => {
    const stats = recent
      .flatMap((e) => (e.topicStats[id]?.max > 0 ? [e.topicStats[id]] : []))
      .slice(0, RECENCY_WEIGHTS.length);
    if (stats.length === 0) return;
    const sum = (key: 'earned' | 'max') =>
      stats.reduce((acc, s, i) => acc + s[key] * RECENCY_WEIGHTS[i], 0);
    const pct = Math.round((sum('earned') / sum('max')) * 100);
    out[id] = {
      pct,
      exams: stats.length,
      level: pct >= 80 ? 'solid' : pct >= 50 ? 'review' : 'alert',
    };
  });
  return out;
}

/* ---------- Lưu trữ & đồng bộ ---------- */

/** Đề mới nhất đứng trước. */
export function listJournal(journal: ExamJournal): ExamJournalEntry[] {
  return Object.values(journal).sort((a, b) => b.finishedAt - a.finishedAt);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function toNumber(v: unknown): number {
  return Number.isFinite(Number(v)) ? Number(v) : 0;
}

export function normalizeExamJournal(raw: unknown): ExamJournal {
  if (!isRecord(raw)) return {};
  const out: ExamJournal = {};
  Object.values(raw).forEach((e) => {
    if (!isRecord(e) || typeof e.id !== 'string' || !toNumber(e.finishedAt)) return;
    const subject = (['Toán học', 'Hóa học', 'Sinh học'] as const).find((s) => s === e.subject) ?? null;
    out[e.id] = {
      id: e.id,
      title: String(e.title ?? 'Đề chưa đặt tên'),
      subject,
      finishedAt: toNumber(e.finishedAt),
      usedSec: toNumber(e.usedSec),
      timed: e.timed !== false,
      total: toNumber(e.total),
      rawScore: toNumber(e.rawScore),
      rawMax: toNumber(e.rawMax),
      score150: Math.min(VSAT_MAX_SCORE, toNumber(e.score150)),
      score10: typeof e.score10 === 'number' ? e.score10 : null,
      rank: typeof e.rank === 'string' ? e.rank : null,
      topicStats: isRecord(e.topicStats)
        ? Object.fromEntries(
            Object.entries(e.topicStats).flatMap(([k, s]) =>
              isRecord(s) ? [[k, { earned: toNumber(s.earned), max: toNumber(s.max) }]] : []
            )
          )
        : {},
      losses: Array.isArray(e.losses)
        ? (e.losses.filter(
            (l) => isRecord(l) && typeof l.questionId === 'string' && typeof l.topic === 'string'
          ) as ExamLossItem[])
        : [],
      takeaways: Array.isArray(e.takeaways) ? e.takeaways.map(String) : [],
      takeawaysByAi: e.takeawaysByAi === true,
      note: String(e.note ?? ''),
      updatedAt: toNumber(e.updatedAt),
    };
  });
  return out;
}

function keepNewest(journal: ExamJournal, limit: number): ExamJournal {
  return Object.fromEntries(
    listJournal(journal)
      .slice(0, limit)
      .map((e) => [e.id, e])
  );
}

export function loadExamJournal(): ExamJournal {
  try {
    return normalizeExamJournal(JSON.parse(window.localStorage.getItem(EXAM_JOURNAL_STORAGE_KEY) ?? 'null'));
  } catch {
    return {};
  }
}

export function upsertJournalEntry(journal: ExamJournal, entry: ExamJournalEntry): ExamJournal {
  return keepNewest({ ...journal, [entry.id]: entry }, MAX_JOURNAL_ENTRIES);
}

/** Trùng đề thì bản sửa sau cùng thắng. */
export function mergeExamJournals(local: ExamJournal, incoming: ExamJournal): ExamJournal {
  const merged = { ...local };
  Object.values(incoming).forEach((e) => {
    if (!merged[e.id] || e.updatedAt > merged[e.id].updatedAt) merged[e.id] = e;
  });
  return keepNewest(merged, MAX_JOURNAL_ENTRIES);
}

export function buildJournalSyncPayload(journal: ExamJournal): ExamJournal {
  return keepNewest(journal, MAX_SYNCED_ENTRIES);
}
