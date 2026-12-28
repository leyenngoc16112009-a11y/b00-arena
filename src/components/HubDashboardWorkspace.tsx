import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  AlertTriangle,
  RefreshCw,
  Loader2,
  MapPin,
  ExternalLink,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import { MathText } from './MathText';
import { SubjectBadge } from './SubjectBadge';
import { NAV_AREAS } from '../data/navigation';
import { ExamSchedulePanel } from './planner/ExamSchedulePanel';
import { SprintRoadmap } from './planner/SprintRoadmap';
import { DailyChecklist, type LiveTask } from './planner/DailyChecklist';
import { DebriefJournal } from './planner/DebriefJournal';
import { SyllabusTracker } from './planner/SyllabusTracker';
import type {
  B00Subject,
  BrainWarmupQuestion,
  CalendarEventItem,
  ErrorLogEntry,
  ExamJournal,
  ExamScheduleState,
  FormulaFilter,
  PdfPersistentState,
  PdfReadingRecord,
  PersistentConfig,
  PlannerProgressState,
} from '../types/b00';
import {
  HERO_TOPIC_BY_SUBJECT,
  STARTER_WARMUP_BY_SUBJECT,
  WARMUP_SUBJECTS,
  type AppModuleId,
} from '../data/hubData';
import {
  fetchCalendarEventsFromAppsScript,
  isValidAppsScriptUrl,
  normalizeUpcomingCalendarEvents,
} from '../utils/appsScript';
import { formatCalendarEventDate, getLocalTodayIso } from '../utils/dateFormat';
import { computeMastery } from '../utils/examDebrief';
import { formatPdfProgressBadge } from '../utils/pdfStorage';
import {
  buildDailyTasks,
  buildRemediationTasks,
  buildSprintPlan,
  toggleSyllabusTopic,
  toggleTask,
  updateExam,
  type PlannerLink,
} from '../utils/studyPlanner';

export type { AppModuleId };

interface HubDashboardWorkspaceProps {
  config: PersistentConfig;
  xp: number;
  todayCount: number;
  errorLogs: ErrorLogEntry[];
  retestCount: number;
  ankiCount: number;
  xpsCompletedCount: number;
  microCompletedCount: number;
  pdfState: PdfPersistentState;
  examSchedule: ExamScheduleState;
  plannerProgress: PlannerProgressState;
  examJournal: ExamJournal;
  onUpdateExamSchedule: (updater: (prev: ExamScheduleState) => ExamScheduleState) => void;
  onUpdatePlannerProgress: (
    updater: (prev: PlannerProgressState) => PlannerProgressState
  ) => void;
  onOpenPlannerLink: (link: PlannerLink) => void;
  onResumePdf: (record: PdfReadingRecord) => void;
  onNavigate: (tab: AppModuleId) => void;
  onOpenFormulaForSubject: (subject: FormulaFilter, query?: string) => void;
  onOpenSettings: () => void;
  onOpenSync: () => void;
  onAwardXp: (amount: number, reason: string) => void;
  onNotify: (msg: string) => void;
}

const CALENDAR_CACHE_KEY = 'b00_calendar_events_v1';
export const HubDashboardWorkspace: React.FC<HubDashboardWorkspaceProps> = ({
  config,
  xp,
  todayCount,
  errorLogs,
  retestCount,
  ankiCount,
  xpsCompletedCount,
  microCompletedCount,
  pdfState,
  examSchedule,
  plannerProgress,
  examJournal,
  onUpdateExamSchedule,
  onUpdatePlannerProgress,
  onOpenPlannerLink,
  onResumePdf,
  onNavigate,
  onOpenFormulaForSubject,
  onOpenSettings,
  onOpenSync,
  onAwardXp,
  onNotify,
}) => {
  const dailyGoal = config.dailyGoal && config.dailyGoal > 0 ? config.dailyGoal : 20;
  const progressPct = Math.min(100, Math.round((todayCount / dailyGoal) * 100));
  const totalLessonsCompleted = xpsCompletedCount + microCompletedCount;
  const recentPdfRecords = Object.values(pdfState.records)
    .sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0))
    .slice(0, 5);
  const openErrors = errorLogs.filter((e) => !e.resolved);

  // Step 1 Hero Subject Switcher
  const [heroSubject, setHeroSubject] = useState<B00Subject>('Hóa học');
  const activeHero = HERO_TOPIC_BY_SUBJECT[heroSubject];

  // Google Calendar Upcoming Events ONLY (no fake schedule generation)
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>(() => {
    try {
      const raw = window.localStorage.getItem(CALENDAR_CACHE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? normalizeUpcomingCalendarEvents(parsed) : [];
    } catch {
      return [];
    }
  });
  const [calLoading, setCalLoading] = useState(false);
  const [calError, setCalError] = useState<string | null>(null);
  const [calLoadedOnce, setCalLoadedOnce] = useState(false);

  const loadUpcomingCalendarEvents = useCallback(
    async (silent = false) => {
      if (!config.appsScriptUrl || !isValidAppsScriptUrl(config.appsScriptUrl)) {
        setCalendarEvents([]);
        setCalError(null);
        setCalLoadedOnce(true);
        return;
      }
      setCalLoading(true);
      setCalError(null);
      try {
        const upcoming = await fetchCalendarEventsFromAppsScript(config.appsScriptUrl, 30);
        setCalendarEvents(upcoming);
        setCalLoadedOnce(true);
        try {
          window.localStorage.setItem(CALENDAR_CACHE_KEY, JSON.stringify(upcoming));
        } catch {
          // Ignore storage quota errors
        }
        if (!silent) {
          onNotify(
            upcoming.length > 0
              ? `📅 Đã tải ${upcoming.length} sự kiện sắp tới từ Google Calendar.`
              : '📅 Không có sự kiện sắp tới nào trên Google Calendar.'
          );
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'Không tải được lịch Google Calendar.';
        setCalError(msg);
        setCalLoadedOnce(true);
        if (!silent) onNotify(msg);
      } finally {
        setCalLoading(false);
      }
    },
    [config.appsScriptUrl, onNotify]
  );

  useEffect(() => {
    if (config.appsScriptUrl && isValidAppsScriptUrl(config.appsScriptUrl)) {
      void loadUpcomingCalendarEvents(true);
    }
  }, [config.appsScriptUrl, loadUpcomingCalendarEvents]);

  // ⚡ Brain Warmup (3 rapid reflex questions with Event Delegation for iPad + PC)
  const [warmupSubject, setWarmupSubject] = useState<B00Subject>('Hóa học');
  const [warmupItems, setWarmupItems] = useState<BrainWarmupQuestion[]>(
    () => STARTER_WARMUP_BY_SUBJECT['Hóa học']
  );
  const [warmupAnswers, setWarmupAnswers] = useState<Record<number, number>>({});
  const [warmupLoading, setWarmupLoading] = useState(false);
  const [warmupRewarded, setWarmupRewarded] = useState(false);

  const generateAiWarmup = useCallback(
    async (subj: B00Subject) => {
      if (warmupLoading) return;
      setWarmupLoading(true);
      setWarmupAnswers({});
      setWarmupRewarded(false);
      try {
        const res = await fetch('/api/brain-warmup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subject: subj }),
        });
        const data = (await res.json()) as {
          items?: BrainWarmupQuestion[];
          error?: string;
        };
        if (!res.ok || !Array.isArray(data.items) || data.items.length === 0) {
          throw new Error(data.error || 'Chưa tạo được 3 câu phản xạ AI.');
        }
        setWarmupItems(data.items);
        onNotify(`⚡ Đã tạo 3 câu phản xạ ${subj} mới tinh!`);
      } catch (err: unknown) {
        onNotify(err instanceof Error ? err.message : 'Lỗi kết nối AI Khởi Động Não.');
      } finally {
        setWarmupLoading(false);
      }
    },
    [warmupLoading, onNotify]
  );

  // Single Event Delegation handler for responsive iPad Safari & PC clicks
  const handleWarmupDelegatedClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(
      '[data-warmup-action]'
    );
    if (!target) return;
    const action = target.dataset.warmupAction;

    if (action === 'subject') {
      const subj = target.dataset.subject as B00Subject | undefined;
      if (!subj || !WARMUP_SUBJECTS.includes(subj)) return;
      setWarmupSubject(subj);
      setWarmupItems(STARTER_WARMUP_BY_SUBJECT[subj]);
      setWarmupAnswers({});
      setWarmupRewarded(false);
      return;
    }

    if (action === 'generate') {
      void generateAiWarmup(warmupSubject);
      return;
    }

    if (action === 'reset') {
      setWarmupAnswers({});
      setWarmupRewarded(false);
      return;
    }

    if (action === 'answer') {
      const qIdx = Number(target.dataset.qidx);
      const optIdx = Number(target.dataset.optidx);
      if (!Number.isInteger(qIdx) || !Number.isInteger(optIdx)) return;
      if (warmupAnswers[qIdx] !== undefined) return;
      const next = { ...warmupAnswers, [qIdx]: optIdx };
      setWarmupAnswers(next);

      if (Object.keys(next).length === warmupItems.length && !warmupRewarded) {
        const correctCount = warmupItems.filter(
          (item, i) => next[i] === item.correctIndex
        ).length;
        setWarmupRewarded(true);
        onAwardXp(
          10 + correctCount * 5,
          `Khởi Động Não ${warmupSubject} (${correctCount}/${warmupItems.length})`
        );
      }
    }
  };

  const answeredCount = Object.keys(warmupAnswers).length;
  const correctWarmupCount = warmupItems.filter(
    (item, idx) => warmupAnswers[idx] === item.correctIndex
  ).length;

  const todayIso = getLocalTodayIso();
  const sprintPlan = buildSprintPlan(examSchedule, todayIso);
  const mastery = useMemo(() => computeMastery(examJournal), [examJournal]);
  const fixTasks = buildRemediationTasks(plannerProgress, todayIso);
  const fixTopics = new Set(fixTasks.map((t) => t.topicId).filter(Boolean));
  const plannedTasks = [
    ...fixTasks,
    // Chuyên đề đang được vá thì không giao thêm lần nữa trong lịch chung
    ...(sprintPlan
      ? buildDailyTasks(sprintPlan, todayIso, errorLogs, mastery, plannerProgress)
      : []
    ).filter((t) => !t.topicId || !fixTopics.has(t.topicId)),
  ];

  // Nhiệm vụ tự cập nhật từ dữ liệu học thật, không cần tick tay
  const nextPdf = recentPdfRecords.find((rec) => !rec.completed);
  const isFinalPhase = sprintPlan?.currentPhase?.id === 'final';
  const liveTasks: LiveTask[] = [
    {
      id: 'retest',
      title: 'Giải lại câu sai đến hạn',
      detail:
        retestCount > 0
          ? `${retestCount} câu theo chu kỳ 1–3–7 ngày, ${openErrors.length} lỗi đang mở`
          : `Không còn câu đến hạn, ${openErrors.length} lỗi đang mở`,
      done: retestCount === 0,
      action: 'Ôn lại',
      onStart: () => onNavigate('retest'),
    },
  ];
  // 3 ngày cuối chỉ giải lại câu sai và Blurting, không giao thêm việc mới
  if (!isFinalPhase) {
    liveTasks.push({
      id: 'goal',
      title: 'Giải đề theo mục tiêu ngày',
      detail: `${todayCount}/${dailyGoal} câu`,
      done: todayCount >= dailyGoal,
      action: 'Giải đề',
      onStart: () => onNavigate('arena'),
    });
    if (nextPdf) {
      liveTasks.push({
        id: 'pdf',
        title: `Đọc tiếp: ${nextPdf.title}`,
        detail: `${nextPdf.subject}, trang ${nextPdf.currentPage}${
          nextPdf.totalPages > 0 ? `/${nextPdf.totalPages}` : ''
        }`,
        done: false,
        action: 'Đọc tiếp',
        onStart: () => onResumePdf(nextPdf),
      });
    }
    if (ankiCount > 0) {
      liveTasks.push({
        id: 'anki',
        title: 'Lật thẻ Anki',
        detail: `${ankiCount} thẻ đã lưu`,
        done: false,
        action: 'Ôn thẻ',
        onStart: () => onNavigate('anki'),
      });
    }
  }

  return (
    <div className="max-w-[1180px] mx-auto space-y-5">
      <h1 className="font-bold text-2xl text-ink">Kế hoạch hôm nay</h1>

      <ExamSchedulePanel
        schedule={examSchedule}
        plan={sprintPlan}
        todayIso={todayIso}
        onUpdate={onUpdateExamSchedule}
        onNotify={onNotify}
      />

      {sprintPlan && (
        <SprintRoadmap
          plan={sprintPlan}
          todayIso={todayIso}
          mastery={mastery}
          onOpenLink={onOpenPlannerLink}
          onRestart={() => {
            onUpdateExamSchedule((prev) =>
              updateExam(prev, sprintPlan.exam.id, { sprintStart: todayIso })
            );
            onNotify('Đã chia lại 3 chặng từ hôm nay.');
          }}
        />
      )}

      <section
        aria-label="Tiến độ học"
        className="nb-card grid grid-cols-1 sm:grid-cols-2 gap-px bg-line overflow-hidden"
      >
        <div className="bg-surface p-4">
          <div className="text-xs text-ink-muted">Mục tiêu hôm nay</div>
          <div className="font-mono text-3xl font-semibold tabular-nums leading-tight text-ink">
            {todayCount}
            <span className="text-sm font-medium text-ink-muted">/{dailyGoal} câu</span>
          </div>
          <div
            role="progressbar"
            aria-label="Mục tiêu câu hôm nay"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-2 h-1.5 rounded-full bg-line overflow-hidden"
          >
            <div className="h-full bg-primary" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
        <div className="bg-surface p-4">
          <div className="text-xs text-ink-muted">Bài đã hoàn thành</div>
          <div className="font-mono text-3xl font-semibold tabular-nums leading-tight text-ink">
            {totalLessonsCompleted}
          </div>
          <div className="text-2xs text-ink-muted font-mono tabular-nums">
            XPS {xpsCompletedCount}, Micro {microCompletedCount}, {xp} XP
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-5 min-w-0">
          <DailyChecklist
            tasks={plannedTasks}
            liveTasks={liveTasks}
            phase={sprintPlan?.currentPhase ?? null}
            progress={plannerProgress}
            todayIso={todayIso}
            onToggle={(task) =>
              onUpdatePlannerProgress((prev) => toggleTask(prev, todayIso, task))
            }
            onOpenLink={onOpenPlannerLink}
          />

          {/* Chuyên đề gợi ý theo môn */}
          <section
            data-subject={heroSubject}
            className={`nb-card ${activeHero.cardClass} p-4 sm:p-5 space-y-4`}
          >
            <div role="group" aria-label="Chọn môn" className="flex flex-wrap gap-2">
              {WARMUP_SUBJECTS.map((subj) => (
                <button
                  key={subj}
                  type="button"
                  data-subject={subj}
                  aria-pressed={heroSubject === subj}
                  onClick={() => setHeroSubject(subj)}
                  className={`nb-btn px-3.5 text-sm ${
                    heroSubject === subj ? 'nb-btn-yellow' : 'nb-btn-soft'
                  }`}
                >
                  {subj}
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              <h2 className="font-semibold text-lg leading-snug text-ink">{activeHero.title}</h2>
              <p className="text-sm text-ink-muted max-w-[62ch]">{activeHero.summary}</p>
              <p className="text-xs font-medium text-subject-ink">{activeHero.eyebrow}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate(activeHero.targetTab)}
                className="nb-btn nb-btn-primary px-4 text-sm"
              >
                {activeHero.ctaLabel}
              </button>
              <button
                type="button"
                onClick={() => onOpenFormulaForSubject(heroSubject, '')}
                className="nb-btn nb-btn-soft px-4 text-sm"
              >
                Tra công thức {heroSubject}
              </button>
            </div>
          </section>

          {/* Khởi động não: giữ nguyên event delegation */}
          <section>
            <div
              onClick={handleWarmupDelegatedClick}
              className="nb-card p-4 sm:p-5 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  
                  <h2 className="font-semibold text-lg text-ink">Khởi động não: 3 câu phản xạ</h2>
                </div>

                {answeredCount > 0 && (
                  <div className="inline-flex items-center gap-2 text-xs font-mono font-semibold text-primary-ink">
                    <span className="px-2.5 py-1 rounded-lg bg-success-soft border border-line text-ink">
                      {correctWarmupCount}/{warmupItems.length} đúng
                    </span>
                    <button
                      type="button"
                      data-warmup-action="reset"
                      title="Làm lại 3 câu này"
                      className="nb-btn nb-btn-soft p-2 !rounded-lg touch-manipulation"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Subject Picker + AI Generate Button (Event Delegation intact) */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="inline-flex flex-wrap items-center gap-1.5">
                  {WARMUP_SUBJECTS.map((subj) => {
                    const active = warmupSubject === subj;
                    return (
                      <button
                        key={subj}
                        type="button"
                        data-subject={subj}
                        data-warmup-action="subject"
                        className={`nb-btn px-3.5 py-1.5 text-xs font-display font-semibold touch-manipulation ${
                          active ? 'nb-btn-yellow' : 'nb-btn-soft'
                        }`}
                      >
                        {subj}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={warmupLoading}
                  data-warmup-action="generate"
                  className="nb-btn nb-btn-primary px-4 py-2 text-xs font-display font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 touch-manipulation"
                >
                  {warmupLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {warmupLoading ? 'AI đang tạo 3 câu...' : 'Tạo 3 câu phản xạ AI mới'}
                  </span>
                </button>
              </div>

              {/* 3 Rapid Reflex Questions */}
              <div className="space-y-3.5">
                {warmupItems.map((item, qIdx) => {
                  const picked = warmupAnswers[qIdx];
                  const isAnswered = picked !== undefined;
                  const isRight = picked === item.correctIndex;

                  return (
                    <div
                      key={item.id}
                      className="p-4 rounded-lg bg-canvas border border-line space-y-3"
                    >
                      <div className="text-sm font-semibold text-ink leading-[1.55]">
                        <span className="font-mono font-semibold text-primary-ink mr-1.5">
                          Câu {qIdx + 1}/3:
                        </span>
                        <MathText text={item.question} />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {item.options.map((opt, optIdx) => {
                          const isThisPicked = picked === optIdx;
                          const isCorrectOpt = optIdx === item.correctIndex;

                          let btnStyle =
                            'bg-surface border border-line text-ink hover:bg-sunken';
                          if (isAnswered) {
                            if (isCorrectOpt) {
                              btnStyle =
                                'bg-success-soft border border-success text-success-ink font-semibold';
                            } else if (isThisPicked) {
                              btnStyle =
                                'bg-danger-soft border border-danger text-danger-ink font-semibold';
                            } else {
                              btnStyle =
                                'bg-surface/60 border border-line opacity-60';
                            }
                          }

                          return (
                            <button
                              key={optIdx}
                              type="button"
                              disabled={isAnswered}
                              data-warmup-action="answer"
                              data-qidx={String(qIdx)}
                              data-optidx={String(optIdx)}
                              className={`text-left px-3.5 py-2.5 rounded-lg text-sm transition-colors cursor-pointer touch-manipulation ${btnStyle}`}
                            >
                              <span className="font-mono font-semibold mr-1.5">
                                {String.fromCharCode(65 + optIdx)}.
                              </span>
                              <MathText text={opt} />
                            </button>
                          );
                        })}
                      </div>

                      {isAnswered && (
                        <div className="space-y-2 pt-1">
                          <div
                            className={`p-3 rounded-lg border text-xs leading-relaxed space-y-1 ${
                              isRight
                                ? 'bg-success-soft border-success'
                                : 'bg-danger-soft border-danger'
                            }`}
                          >
                            <div className="font-display font-semibold flex items-center gap-1.5">
                              {isRight ? (
                                <CheckCircle2 className="w-4 h-4 text-success-ink" />
                              ) : (
                                <AlertTriangle className="w-4 h-4 text-danger-ink" />
                              )}
                              <span>
                                {isRight
                                  ? 'Phản xạ chính xác!'
                                  : `Đáp án chuẩn: ${String.fromCharCode(65 + item.correctIndex)}`}
                              </span>
                            </div>
                            <p className="text-ink">
                              <MathText text={item.explain} />
                            </p>
                          </div>
                          <div className="nb-trap-box px-3 py-2 text-xs text-danger-ink font-semibold">
                            ⚠️ Bẫy đề thi: <MathText text={item.trap} />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        <div className="lg:col-span-5 space-y-5 min-w-0">
          <DebriefJournal
            journal={examJournal}
            onOpenExams={() => onOpenPlannerLink({ to: 'arena', exam: true })}
            onOpenHistory={() => onNavigate('history')}
          />

          <SyllabusTracker
            mastery={mastery}
            progress={plannerProgress}
            errorLogs={errorLogs}
            onToggle={(topicId) =>
              onUpdatePlannerProgress((prev) => toggleSyllabusTopic(prev, topicId))
            }
            onOpenLink={onOpenPlannerLink}
          />

          {/* Google Calendar: chỉ sự kiện thật */}
          <section className="nb-card p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold text-lg text-ink">Lịch sắp tới</h2>
              <button
                type="button"
                disabled={calLoading}
                onClick={() => void loadUpcomingCalendarEvents(false)}
                className="nb-btn nb-btn-soft px-3 text-sm disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${calLoading ? 'animate-spin' : ''}`} />
                <span>Tải lịch</span>
              </button>
            </div>
            {!config.appsScriptUrl ? (
              <div className="p-3.5 rounded-lg bg-canvas border border-dashed border-line space-y-2.5 text-xs">
                <p className="text-ink-muted leading-relaxed">
                  Gắn Apps Script URL (<code className="font-mono">/exec</code>) trong Cài đặt để kéo sự kiện sắp tới từ <code className="font-mono">getCalendarEvents</code>.
                </p>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="nb-link-sketch text-primary-ink"
                >
                  Mở Cài đặt &amp; Key →
                </button>
              </div>
            ) : calError ? (
              <div className="nb-trap-box p-3 text-xs space-y-1">
                <div className="font-semibold text-danger-ink">⚠️ {calError}</div>
                <p className="text-2xs text-ink-muted">
                  Kiểm tra Apps Script đã có action <code className="font-mono">getCalendarEvents</code> và cấp quyền Calendar chưa.
                </p>
              </div>
            ) : calendarEvents.length === 0 ? (
              <div className="p-4 rounded-lg bg-canvas border border-dashed border-line text-center space-y-1 text-xs">
                <p className="font-display font-semibold text-ink">
                  {calLoading
                    ? 'Đang tải sự kiện sắp tới...'
                    : calLoadedOnce
                      ? 'Không có sự kiện sắp tới nào.'
                      : 'Bấm "Tải lịch" để xem lịch Google Calendar.'}
                </p>
                <p className="text-2xs text-ink-muted">
                  Chỉ hiển thị sự kiện sắp tới thật — không tự sinh lịch học ảo.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[240px] overflow-y-auto pr-0.5">
                {calendarEvents.map((ev, idx) => (
                  <div
                    key={`${ev.id}_${ev.start}_${idx}`}
                    className="p-3 rounded-lg bg-canvas border border-line space-y-1 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-display font-semibold text-ink leading-snug">
                        {ev.title}
                      </div>
                      {ev.url && (
                        <a
                          href={ev.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Mở sự kiện ${ev.title}`}
                          className="text-primary-ink shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                    <div className="font-mono text-2xs font-semibold text-primary-ink">
                      {formatCalendarEventDate(ev)}
                    </div>
                    {ev.location && (
                      <div className="text-2xs text-ink-muted inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{ev.location}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* PDF đang đọc dở */}
          <section className="nb-card p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold text-lg text-ink">Đang đọc dở</h2>
              <button
                type="button"
                onClick={() => onNavigate('drive')}
                className="nb-link-sketch text-sm text-primary-ink"
              >
                Mở thư viện
              </button>
            </div>
            {recentPdfRecords.length === 0 ? (
              <p className="text-sm text-ink-muted">
                Mở một PDF trong Thư Viện, trang đang đọc sẽ được lưu ở đây.
              </p>
            ) : (
              <ul className="space-y-2">
                {recentPdfRecords.map((rec) => {
                  const badge = formatPdfProgressBadge(rec);
                  const pct = rec.completed
                    ? 100
                    : rec.totalPages > 0
                      ? Math.min(100, Math.max(0, Math.round((rec.currentPage / rec.totalPages) * 100)))
                      : rec.percent || 0;
                  return (
                    <li key={rec.docKey}>
                      <button
                        type="button"
                        data-subject={rec.subject}
                        onClick={() => onResumePdf(rec)}
                        className="w-full text-left p-3 rounded-lg border border-line hover:border-line-strong cursor-pointer space-y-2"
                      >
                        <span className="block text-sm font-semibold text-ink line-clamp-2">
                          {rec.title}
                        </span>
                        <span className="flex items-center justify-between gap-2 text-2xs">
                          <SubjectBadge subject={rec.subject} />
                          <span className="font-mono tabular-nums text-ink-muted">
                            {badge?.label || `Tr.${rec.currentPage}`}
                          </span>
                        </span>
                        <span className="block h-1 rounded-full bg-line overflow-hidden">
                          <span className="block h-full bg-subject" style={{ width: `${pct}%` }} />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Các khu vực còn lại */}
          <section className="nb-card">
            <h2 className="font-semibold text-lg text-ink px-4 sm:px-5 pt-4 pb-2">Công cụ</h2>
            <ul className="divide-y divide-line">
              {NAV_AREAS.filter((area) => area.id !== 'planner').map((area) => (
                <li key={area.id} className="px-4 sm:px-5 py-2.5">
                  <div className="text-xs font-semibold text-ink-muted">{area.name}</div>
                  <div className="flex flex-wrap gap-x-4">
                    {area.tabs.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => onNavigate(tab.id)}
                        className="text-sm font-medium text-primary-ink hover:underline underline-offset-4 cursor-pointer"
                      >
                        {tab.name}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            <div className="px-4 sm:px-5 py-2 border-t border-line">
              <button
                type="button"
                onClick={onOpenSync}
                className="text-sm font-medium text-ink-muted hover:text-ink cursor-pointer"
              >
                Quản lý đồng bộ{config.syncUser ? ` (@${config.syncUser})` : ''}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
