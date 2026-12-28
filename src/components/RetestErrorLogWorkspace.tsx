import React, { useMemo, useState } from 'react';
import { SubjectBadge } from './SubjectBadge';
import {
  ArrowRight,
  CloudUpload,
  Download,
  Eye,
  EyeOff,
  Flame,
  Plus,
  RotateCcw,
  Trash2,
  X,
  Loader2,
  CalendarClock,
  Dna,
} from 'lucide-react';
import { MathText } from './MathText';
import type { QuestionActions } from './arena/ExplanationCard';
import { QuestionRedo } from './arena/QuestionRedo';
import type {
  ArenaQuestion,
  B00Subject,
  ErrorLogEntry,
  FormulaFilter,
  PersistentConfig,
  RetestScheduleItem,
} from '../types/b00';
import { callB00AppsScript, isValidAppsScriptUrl } from '../utils/appsScript';
import {
  SPACED_REVIEW_DAYS,
  getTodayIsoDate,
  isDueForReview,
} from '../utils/aiCache';
import { buildErrorLogInput } from '../utils/arenaGrading';
import { LOSS_CAUSES } from '../utils/examDebrief';
import type { PlannerLink } from '../utils/studyPlanner';

interface RetestErrorLogWorkspaceProps {
  /** Chỉ ôn nhóm câu này, ví dụ một chuyên đề trong kế hoạch vá lỗ hổng. */
  focus?: { questionIds?: string[]; label?: string };
  onOpenStudyLink: (link: PlannerLink) => void;
  questions: ArenaQuestion[];
  retestSchedule: Record<string, RetestScheduleItem>;
  errorLogs: ErrorLogEntry[];
  /** Id câu có dòng chưa khắc phục trong Error Log. */
  loggedIds: ReadonlySet<string>;
  config: PersistentConfig;
  onUpdateRetestResult: (questionId: string, passed: boolean) => void;
  onAddVariantQuestion: (variant: ArenaQuestion) => void;
  onAddManualError: (entry: Omit<ErrorLogEntry, 'id' | 'date' | 'synced'>) => void;
  onToggleResolveError: (id: string) => void;
  onDeleteError: (id: string) => void;
  onMarkErrorsSynced: (ids: string[]) => void;
  onOpenFormulaForSubject: (subject: FormulaFilter, query?: string) => void;
  onJumpToArena: () => void;
  onNotify: (msg: string) => void;
}

type LogSubjectFilter = 'Tất cả' | B00Subject;

function formatStageLabel(stage: number): string {
  const days = SPACED_REVIEW_DAYS[Math.min(2, Math.max(0, stage))];
  return `Mốc +${days} ngày (1–3–7)`;
}

export const RetestErrorLogWorkspace: React.FC<RetestErrorLogWorkspaceProps> = ({
  focus,
  onOpenStudyLink,
  questions,
  retestSchedule,
  errorLogs,
  loggedIds,
  config,
  onUpdateRetestResult,
  onAddVariantQuestion,
  onAddManualError,
  onToggleResolveError,
  onDeleteError,
  onMarkErrorsSynced,
  onOpenFormulaForSubject,
  onJumpToArena,
  onNotify,
}) => {
  const [subView, setSubView] = useState<'retest' | 'errorlog'>('retest');
  const [dueOnly, setDueOnly] = useState<boolean>(true);
  const [focusOn, setFocusOn] = useState(Boolean(focus?.questionIds?.length));
  const [retestIdx, setRetestIdx] = useState(0);
  /**
   * Câu đã kiểm tra được giữ lại tới khi bấm "Câu tiếp theo". Trả lời đúng làm câu rời
   * hàng đợi ngay, nếu không giữ thì lời giải hiện ra sẽ là của câu kế tiếp.
   */
  const [heldId, setHeldId] = useState<string | null>(null);

  // Variant generation state
  const [variantBusyId, setVariantBusyId] = useState<string | null>(null);

  // Error log filters & manual entry form
  const [logFilter, setLogFilter] = useState<LogSubjectFilter>('Tất cả');
  const [logDueOnly, setLogDueOnly] = useState<boolean>(false);
  const [maskAnswers, setMaskAnswers] = useState(false);
  /** Dòng đã lật xem khi đang che, và dòng đang mở để làm lại. */
  const [peekedIds, setPeekedIds] = useState<ReadonlySet<string>>(new Set());
  const [redoLogId, setRedoLogId] = useState<string | null>(null);
  const [showAddLog, setShowAddLog] = useState(false);
  const [manualSubject, setManualSubject] = useState<B00Subject>('Hóa học');
  const [manualTopic, setManualTopic] = useState('');
  const [manualCause, setManualCause] = useState('');
  const [manualAction, setManualAction] = useState('');
  const [pushingLogs, setPushingLogs] = useState(false);

  const todayIso = getTodayIsoDate();

  const allRetestPool = useMemo(() => {
    return questions.filter((q) =>
      Object.prototype.hasOwnProperty.call(retestSchedule, q.id)
    );
  }, [questions, retestSchedule]);

  const dueRetestPool = useMemo(() => {
    return allRetestPool.filter((q) =>
      isDueForReview(retestSchedule[q.id]?.nextReviewDate, todayIso)
    );
  }, [allRetestPool, retestSchedule, todayIso]);

  /** Nhóm được chỉ định gồm cả câu chưa tới hạn hoặc đã rời hàng đợi. */
  const focusPool = useMemo(
    () => questions.filter((q) => focus?.questionIds?.includes(q.id)),
    [questions, focus]
  );
  const activePool = focusOn ? focusPool : dueOnly ? dueRetestPool : allRetestPool;
  const safeIdx = activePool.length > 0 ? retestIdx % activePool.length : 0;
  const activeQ =
    (heldId ? questions.find((q) => q.id === heldId) : undefined) ?? activePool[safeIdx] ?? null;
  const activeSchedule = activeQ ? retestSchedule[activeQ.id] : undefined;

  const dueErrorLogsCount = useMemo(
    () =>
      errorLogs.filter(
        (e) => !e.resolved && isDueForReview(e.nextReviewDate, todayIso)
      ).length,
    [errorLogs, todayIso]
  );

  const totalDueToday = dueRetestPool.length;

  const filteredLogs = useMemo(() => {
    return errorLogs.filter((e) => {
      if (logFilter !== 'Tất cả' && e.subject !== logFilter) return false;
      if (logDueOnly && (e.resolved || !isDueForReview(e.nextReviewDate, todayIso))) {
        return false;
      }
      return true;
    });
  }, [errorLogs, logFilter, logDueOnly, todayIso]);

  const questionActions: QuestionActions = {
    loggedIds,
    onNotify,
    onOpenStudyLink,
    onLogQuestion: (question, detail) => {
      onAddManualError(buildErrorLogInput(question, detail));
      onNotify('Đã lưu câu vào Error Log, hẹn ôn lại theo lịch 1–3–7 ngày.');
    },
  };

  const goToNextRetest = () => {
    // Câu vừa làm đúng đã rời hàng đợi thì vị trí hiện tại chính là câu kế tiếp
    const stillQueued = activePool.some((q) => q.id === activeQ?.id);
    setRetestIdx(stillQueued ? safeIdx + 1 : safeIdx);
    setHeldId(null);
  };

  const handleGenerateVariantFromQuestion = async (sourceQ: ArenaQuestion) => {
    if (variantBusyId) return;
    setVariantBusyId(sourceQ.id);
    try {
      const res = await fetch('/api/generate-variant-question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: sourceQ }),
      });
      const data = (await res.json()) as {
        variant?: ArenaQuestion;
        model?: string;
        error?: string;
      };
      if (!res.ok || !data.variant) {
        throw new Error(data.error || 'Không tạo được câu biến thể cùng bẫy.');
      }
      onAddVariantQuestion(data.variant);
      setSubView('retest');
      setDueOnly(true);
      setRetestIdx(0);
      setHeldId(null);
      onNotify(
        `🧬 Đã tạo câu biến thể cùng bẫy (${data.variant.format}) — Đổi số liệu & sẵn sàng luyện ngay!`
      );
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Lỗi tạo câu biến thể AI.');
    } finally {
      setVariantBusyId(null);
    }
  };

  const handleGenerateVariantFromLog = async (entry: ErrorLogEntry) => {
    if (variantBusyId) return;
    setVariantBusyId(entry.id);
    try {
      const linkedQ = entry.questionId
        ? questions.find((q) => q.id === entry.questionId)
        : undefined;
      const bodyPayload = linkedQ
        ? { question: linkedQ }
        : {
            subject: entry.subject,
            topic: entry.topic,
            format: entry.format || 'mcq4',
            rootCause: entry.rootCause,
            action: entry.action,
          };

      const res = await fetch('/api/generate-variant-question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = (await res.json()) as {
        variant?: ArenaQuestion;
        error?: string;
      };
      if (!res.ok || !data.variant) {
        throw new Error(data.error || 'Không tạo được câu biến thể từ Error Log.');
      }
      onAddVariantQuestion(data.variant);
      setSubView('retest');
      setDueOnly(true);
      setRetestIdx(0);
      setHeldId(null);
      onNotify(
        `🧬 Đã sinh câu biến thể cùng bẫy từ Error_Log (${data.variant.subject}) để luyện ngay!`
      );
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Lỗi tạo câu biến thể AI.');
    } finally {
      setVariantBusyId(null);
    }
  };

  const handleAddManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCause.trim()) {
      onNotify('Vui lòng nhập nguyên nhân / nội dung lỗi sai.');
      return;
    }
    onAddManualError({
      source: 'Thủ công',
      subject: manualSubject,
      topic: manualTopic.trim() || 'Ôn tập tự ghi',
      errorType: 'Ghi chú bẫy lỗi',
      rootCause: manualCause.trim(),
      confidence: 'Low',
      action: manualAction.trim() || 'Ôn lại công thức và làm lại theo lịch 1–3–7 ngày.',
    });
    setManualTopic('');
    setManualCause('');
    setManualAction('');
    setShowAddLog(false);
    onNotify('Đã thêm mục mới vào Error_Log với lịch ôn 1–3–7 ngày.');
  };

  const handlePushAllErrorLogs = async () => {
    if (!config.appsScriptUrl || !isValidAppsScriptUrl(config.appsScriptUrl)) {
      onNotify('Chưa gắn Google Apps Script URL hợp lệ trong ⚙️ Cài đặt & Key.');
      return;
    }
    if (errorLogs.length === 0) {
      onNotify('Sổ lỗi đang trống, không có mục nào để đẩy.');
      return;
    }
    setPushingLogs(true);
    try {
      await callB00AppsScript(config.appsScriptUrl, 'logError', {
        sheetName: 'Error_Log',
        rows: errorLogs.map((e) => ({
          date: e.date,
          source: e.source,
          subject: e.subject,
          topic: e.topic,
          errorType: e.errorType,
          rootCause: e.rootCause,
          confidence: e.confidence,
          action: e.action,
          nextReviewDate: e.nextReviewDate || '',
        })),
      });
      onMarkErrorsSynced(errorLogs.map((e) => e.id));
      onNotify(`Đã đẩy ${errorLogs.length} dòng lên Google Sheet Error_Log.`);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Lỗi đẩy Error_Log lên Apps Script.');
    } finally {
      setPushingLogs(false);
    }
  };

  const handleExportCsv = () => {
    if (filteredLogs.length === 0) return;
    const header = [
      'Date',
      'NextReview(1-3-7)',
      'Source',
      'Subject',
      'Topic',
      'ErrorType',
      'RootCause',
      'Action',
    ];
    const escapeCsv = (s: string) => `"${String(s || '').replace(/"/g, '""')}"`;
    const lines = [
      header.join(','),
      ...filteredLogs.map((e) =>
        [
          e.date,
          e.nextReviewDate || '',
          e.source,
          e.subject,
          e.topic,
          e.errorType,
          e.rootCause,
          e.action,
        ]
          .map(escapeCsv)
          .join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `b00-error-log-${getTodayIsoDate()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Header & Mode Switch + Due Today Summary */}
      <section className="nb-card-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="nb-eyebrow mb-0.5">TIẾN ĐỘ &amp; ÔN LỖI 1 – 3 – 7 NGÀY</div>
            <h1 className="font-display font-bold text-base sm:text-lg tracking-tight">
              Trả Thù Lỗi Cũ &amp; Sổ Lỗi (<mark className="mark-yellow">Error_Log</mark>)
            </h1>
            <p className="text-xs text-ink-muted mt-0.5 tabular-nums">
              Lịch ôn tập giãn cách tự động <strong>1 – 3 – 7 ngày</strong> ·{' '}
              <span className="font-bold text-danger-ink">
                📅 Cần ôn hôm nay: {totalDueToday} câu
              </span>{' '}
              ({dueErrorLogsCount} dòng Error_Log đến hạn)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="nb-badge bg-danger-soft text-danger-ink border-danger tabular-nums">
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Cần ôn hôm nay: {totalDueToday}</span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSubView('retest')}
                className={`nb-btn px-3 py-1.5 text-xs ${
                  subView === 'retest'
                    ? 'bg-danger text-white border-line'
                    : 'nb-btn-soft'
                }`}
              >
                Trả Thù Lỗi Cũ ({allRetestPool.length})
              </button>
              <button
                type="button"
                onClick={() => setSubView('errorlog')}
                className={`nb-btn px-3 py-1.5 text-xs ${
                  subView === 'errorlog' ? 'nb-btn-primary' : 'nb-btn-soft'
                }`}
              >
                📓 Sổ Lỗi Error_Log ({errorLogs.length})
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Sub-view 1: Revenge Retest Queue with 1-3-7 Schedule */}
      {subView === 'retest' && (
        <section className="nb-card-sm p-5 sm:p-6 space-y-4">
          {focusOn && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-selected px-4 py-2">
              <p className="text-sm">
                Đang ôn <strong>{focus?.label ?? 'nhóm câu đã chọn'}</strong>, {focusPool.length} câu.
              </p>
              <button
                type="button"
                onClick={() => {
                  setFocusOn(false);
                  setRetestIdx(0);
                  setHeldId(null);
                }}
                className="nb-btn nb-btn-soft px-3 text-sm"
              >
                <X className="w-4 h-4" />
                Xem cả hàng đợi
              </button>
            </div>
          )}
          <div className={focusOn ? 'hidden' : 'flex flex-wrap items-center justify-between gap-2'}>
            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setDueOnly(true);
                  setRetestIdx(0);
                  setHeldId(null);
                }}
                className={`nb-btn px-3 py-1.5 text-xs ${
                  dueOnly
                    ? 'bg-danger text-white border-line'
                    : 'nb-btn-soft'
                }`}
              >
                📅 Đến hạn hôm nay ({dueRetestPool.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setDueOnly(false);
                  setRetestIdx(0);
                  setHeldId(null);
                }}
                className={`nb-btn px-3 py-1.5 text-xs ${
                  !dueOnly ? 'nb-btn-yellow' : 'nb-btn-soft'
                }`}
              >
                Tất cả hàng đợi ({allRetestPool.length})
              </button>
            </div>

            <div className="text-2xs font-mono text-ink-muted">
              Lộ trình xóa sổ: Sai → Ôn hôm nay → +1 ngày → +3 ngày → +7 ngày ✓
            </div>
          </div>

          {!activeQ ? (
            <div className="py-10 text-center space-y-3">
              <Flame className="w-8 h-8 mx-auto text-primary-ink" />
              <h2 className="font-display font-bold text-base">
                {focusOn
                  ? 'Các câu của nhóm này đã bị xóa khỏi ngân hàng.'
                  : dueOnly && allRetestPool.length > 0
                  ? 'Tuyệt vời! Bạn đã hoàn thành toàn bộ câu đến hạn ôn hôm nay.'
                  : 'Hàng đợi Trả thù lỗi cũ đang sạch bóng!'}
              </h2>
              <p className="text-xs text-ink-muted max-w-md mx-auto">
                {dueOnly && allRetestPool.length > 0
                  ? `Còn ${allRetestPool.length} câu đang chờ lịch ôn tiếp theo (+1 / +3 / +7 ngày). Bạn có thể chuyển sang "Tất cả hàng đợi" để ôn trước.`
                  : 'Mỗi khi làm sai một câu trong ⚔️ Đấu Trường B00, câu đó sẽ tự động gắn lịch ôn 1–3–7 ngày tại đây.'}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {dueOnly && allRetestPool.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDueOnly(false)}
                    className="nb-btn nb-btn-soft px-4 py-2 text-xs"
                  >
                    Xem tất cả ({allRetestPool.length} câu)
                  </button>
                )}
                <button
                  type="button"
                  onClick={onJumpToArena}
                  className="nb-btn nb-btn-primary px-4 py-2 text-xs"
                >
                  Vào Đấu Trường B00 luyện đề
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-dashed border-line">
                <div className="text-xs text-ink-muted tabular-nums flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-danger-ink">
                    {formatStageLabel(activeSchedule?.stage ?? 0)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-2xs">
                    Ôn: {activeSchedule?.nextReviewDate ?? todayIso}
                  </span>
                  <span aria-hidden="true">·</span>
                  <SubjectBadge subject={activeQ.subject} />
                  <span aria-hidden="true">·</span>
                  <span>
                    Câu {safeIdx + 1}/{activePool.length}
                  </span>
                  {activeQ.isVariant && (
                    <span className="px-1.5 py-0.5 rounded-md bg-danger-soft text-danger-ink border border-danger font-mono text-2xs font-semibold">
                      Biến thể cùng bẫy
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={variantBusyId !== null}
                    onClick={() => void handleGenerateVariantFromQuestion(activeQ)}
                    className="nb-btn bg-danger text-white px-3 py-1.5 text-xs disabled:opacity-60"
                  >
                    {variantBusyId === activeQ.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Dna className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {variantBusyId === activeQ.id
                        ? 'Đang tạo biến thể...'
                        : 'Tạo câu biến thể cùng bẫy'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onOpenFormulaForSubject(activeQ.subject, activeQ.formulaHintQuery ?? '')
                    }
                    className="nb-btn nb-btn-yellow px-3 py-1.5 text-xs"
                  >
                    Tra công thức ({activeQ.subject})
                  </button>
                </div>
              </div>

              <QuestionRedo
                key={activeQ.id}
                question={activeQ}
                onFirstCheck={(result) => {
                  setHeldId(activeQ.id);
                  onUpdateRetestResult(activeQ.id, result.correct);
                }}
                renderNext={(checked) =>
                  checked && (
                    <button
                      type="button"
                      onClick={goToNextRetest}
                      className="nb-btn nb-btn-primary px-5 text-sm"
                    >
                      Câu tiếp theo
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )
                }
                {...questionActions}
              />
            </div>
          )}
        </section>
      )}

      {/* Sub-view 2: Error_Log Table & 1-3-7 Schedule + Sync */}
      {subView === 'errorlog' && (
        <section className="nb-card-sm p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['Tất cả', 'Toán học', 'Hóa học', 'Sinh học'] as LogSubjectFilter[]).map(
                  (flt) => (
                    <button
                      key={flt}
                      type="button"
                      data-subject={flt}
                      onClick={() => setLogFilter(flt)}
                      className={`nb-btn px-3 py-1.5 text-xs ${
                        logFilter === flt ? 'nb-btn-primary' : 'nb-btn-soft'
                      }`}
                    >
                      {flt}
                    </button>
                  )
                )}
              </div>

              <button
                type="button"
                onClick={() => setLogDueOnly((prev) => !prev)}
                className={`nb-btn px-3 py-1.5 text-xs ${
                  logDueOnly
                    ? 'bg-danger text-white border-line'
                    : 'nb-btn-soft'
                }`}
              >
                📅 Đến hạn hôm nay ({dueErrorLogsCount})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={maskAnswers}
                onClick={() => {
                  setMaskAnswers((prev) => !prev);
                  setPeekedIds(new Set());
                }}
                className={`nb-btn px-3 py-1.5 text-xs ${
                  maskAnswers ? 'nb-btn-yellow' : 'nb-btn-soft'
                }`}
              >
                {maskAnswers ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                <span>{maskAnswers ? 'Hiện đáp án' : 'Che đáp án & Làm lại'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAddLog((prev) => !prev)}
                className="nb-btn nb-btn-soft px-3 py-1.5 text-xs"
              >
                {showAddLog ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                <span>Ghi lỗi thủ công</span>
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredLogs.length === 0}
                className="nb-btn nb-btn-soft px-3 py-1.5 text-xs disabled:opacity-45"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Xuất .CSV</span>
              </button>

              <button
                type="button"
                onClick={handlePushAllErrorLogs}
                disabled={pushingLogs || errorLogs.length === 0}
                className="nb-btn nb-btn-primary px-3.5 py-1.5 text-xs disabled:opacity-50"
              >
                {pushingLogs ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CloudUpload className="w-3.5 h-3.5" />
                )}
                <span>Đẩy lên Sheet Error_Log</span>
              </button>
            </div>
          </div>

          {showAddLog && (
            <form
              onSubmit={handleAddManual}
              className="p-4 rounded-2xl surface-soft border border-line space-y-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={manualSubject}
                  onChange={(e) => setManualSubject(e.target.value as B00Subject)}
                  className="px-3 py-2 rounded-xl surface-card border border-line text-xs font-semibold"
                >
                  <option value="Toán học">Toán học</option>
                  <option value="Hóa học">Hóa học</option>
                  <option value="Sinh học">Sinh học</option>
                </select>
                <input
                  type="text"
                  value={manualTopic}
                  onChange={(e) => setManualTopic(e.target.value)}
                  placeholder="Chuyên đề (vd: Điện phân CuSO₄)"
                  className="sm:col-span-2 px-3 py-2 rounded-xl surface-card border border-line text-xs"
                />
              </div>
              <input
                type="text"
                value={manualCause}
                onChange={(e) => setManualCause(e.target.value)}
                placeholder="Nguyên nhân sai / Câu hỏi bị dính bẫy..."
                className="w-full px-3 py-2 rounded-xl surface-card border border-line text-xs"
              />
              <input
                type="text"
                value={manualAction}
                onChange={(e) => setManualAction(e.target.value)}
                placeholder="Quy tắc khắc phục để không lặp lại..."
                className="w-full px-3 py-2 rounded-xl surface-card border border-line text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  className="nb-btn nb-btn-primary px-4 py-1.5 text-xs"
                >
                  Lưu vào Error_Log
                </button>
              </div>
            </form>
          )}

          {filteredLogs.length === 0 ? (
            <div className="py-10 text-center text-xs text-ink-muted">
              Chưa có dòng lỗi nào trong bộ lọc này. Câu sai từ <strong>Đấu Trường B00</strong> và <strong>Phá Án B00</strong> sẽ tự động lưu và gắn lịch ôn 1–3–7 ngày tại đây.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredLogs.map((entry) => {
                const due = !entry.resolved && isDueForReview(entry.nextReviewDate, todayIso);
                const linkedQ = entry.questionId
                  ? questions.find((q) => q.id === entry.questionId)
                  : undefined;
                const redoing = redoLogId === entry.id && linkedQ !== undefined;
                const hidden = maskAnswers && !peekedIds.has(entry.id);
                return (
                  <article
                    key={entry.id}
                    className={`p-3.5 rounded-lg border space-y-3 text-sm ${
                      entry.resolved
                        ? 'surface-soft border-line opacity-65'
                        : due
                          ? 'surface-card !border-danger'
                          : 'surface-soft border-line'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-2xs text-ink-muted">
                        <SubjectBadge subject={entry.subject} />
                        <span>·</span>
                        <span>{entry.source}</span>
                        <span>·</span>
                        <span>{entry.topic}</span>
                        <span>·</span>
                        {entry.examTitle && (
                          <>
                            <span>Đề: {entry.examTitle}</span>
                            <span>·</span>
                          </>
                        )}
                        {entry.cause && (
                          <>
                            <span className="font-semibold text-ink">
                              {LOSS_CAUSES.find((c) => c.id === entry.cause)?.label}
                            </span>
                            <span>·</span>
                          </>
                        )}
                        <span>{entry.date}</span>
                        {!entry.resolved && entry.nextReviewDate && (
                          <span
                            className={`font-semibold ${
                              due
                                ? 'text-danger-ink'
                                : 'text-warn-ink'
                            }`}
                          >
                            · {due ? '📅 Cần ôn hôm nay' : `Ôn lại: ${entry.nextReviewDate}`} (1–3–7)
                          </span>
                        )}
                        {entry.synced && (
                          <span className="text-primary-ink font-semibold">
                            · Đã đồng bộ Sheet
                          </span>
                        )}
                      </div>
                      <p className="font-semibold leading-relaxed">
                        <MathText text={entry.rootCause} />
                      </p>
                      {redoing ? null : hidden ? (
                        <button
                          type="button"
                          onClick={() => setPeekedIds((prev) => new Set(prev).add(entry.id))}
                          className="nb-btn nb-btn-soft !border-dashed px-3 text-sm"
                        >
                          <Eye className="w-4 h-4" />
                          Tự nhẩm lại, rồi chạm để xem đáp án
                        </button>
                      ) : (
                        <p className="text-ink-muted leading-relaxed">
                          <strong className="text-primary-ink">Khắc phục: </strong>
                          <MathText text={entry.action} />
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {linkedQ && (
                        <button
                          type="button"
                          aria-expanded={redoing}
                          onClick={() => setRedoLogId(redoing ? null : entry.id)}
                          className="nb-btn nb-btn-primary px-2.5 py-1.5 text-2xs"
                        >
                          {redoing ? <X className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
                          <span>{redoing ? 'Đóng' : 'Làm lại'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={variantBusyId !== null}
                        onClick={() => void handleGenerateVariantFromLog(entry)}
                        className="nb-btn nb-btn-soft px-2.5 py-1.5 text-2xs disabled:opacity-60"
                      >
                        {variantBusyId === entry.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Dna className="w-3 h-3" />
                        )}
                        <span>Biến thể cùng bẫy</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleResolveError(entry.id)}
                        className={`nb-btn px-2.5 py-1.5 text-2xs ${
                          entry.resolved
                            ? 'bg-success-soft text-success-ink border-success'
                            : 'nb-btn-soft'
                        }`}
                      >
                        {entry.resolved ? '✓ Đã khắc phục' : 'Đánh dấu xong'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteError(entry.id)}
                        aria-label="Xóa dòng lỗi"
                        className="p-1.5 rounded-lg text-ink-muted hover:text-danger-ink cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    </div>
                    {redoing && linkedQ && (
                      <div className="pt-4 border-t border-line">
                        <p className="mb-4 text-xs text-ink-muted">
                          Làm lại tại đây để tự kiểm tra, không thay đổi lịch ôn 1–3–7.
                        </p>
                        <QuestionRedo question={linkedQ} {...questionActions} />
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
