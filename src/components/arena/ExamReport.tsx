import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookmarkPlus, Download, EyeOff, Loader2, Sparkles } from 'lucide-react';
import type {
  ArenaQuestion,
  ExamAttempt,
  ExamJournalEntry,
  LossCause,
} from '../../types/b00';
import { getSubjectCardTone } from '../../data/arenaPresets';
import { loadCachedQuestionLayers } from '../../utils/aiCache';
import { countAnsweredParts, gradeQuestion, type GradeResult } from '../../utils/arenaGrading';
import { buildPartGroups, formatTimer } from '../../utils/arenaHelpers';
import { buildPartBreakdown } from '../../utils/examAttempts';
import { getNearMissTrueFalse } from '../../utils/examDebrief';
import { loadReviewSpot, saveReviewSpot, type ReviewSpot } from '../../utils/examSession';
import { downloadQuestionsAnkiTsv } from '../../utils/questionAnki';
import { generateQuestionLayers, isMissingLayers } from '../../utils/questionLayers';
import {
  VSAT_PARTS,
  VSAT_POINTS_PER_QUESTION,
  formatPoints,
  scoreVsatQuestion,
} from '../../utils/vsatScoring';
import { CausePicker, DebriefPanel } from './DebriefPanel';
import { ExplanationCard, type QuestionActions } from './ExplanationCard';
import { QuestionAnswerForm } from './QuestionAnswerForm';
import { QuestionHeader } from './QuestionHeader';
import { QuestionPalette, type PaletteStatus } from './QuestionPalette';
import { QuestionRedo } from './QuestionRedo';

export interface DebriefActions {
  onUpdateJournal: (entry: ExamJournalEntry) => void;
  /** Lưu ghi chú và bài học thành thẻ #RútKinhNghiệm trong Cheat Sheet. */
  onSaveLesson: (entry: ExamJournalEntry) => void;
  onPushRemediation: (entry: ExamJournalEntry) => void;
  /** Id các đề đã đẩy kế hoạch vá lỗ hổng. */
  remediatedExamIds: ReadonlySet<string>;
  onOpenPlanner: () => void;
}

interface ExamReportProps extends QuestionActions, DebriefActions {
  attempt: ExamAttempt;
  entry: ExamJournalEntry;
  byId: Map<string, ArenaQuestion>;
  /** Lần làm thứ mấy, giờ nộp và so sánh với lần trước. */
  subtitle: string;
  backLabel: string;
  onBack: () => void;
}

export const ExamReport: React.FC<ExamReportProps> = ({
  attempt,
  entry,
  byId,
  subtitle,
  backLabel,
  onBack,
  onUpdateJournal,
  onSaveLesson,
  onPushRemediation,
  remediatedExamIds,
  onOpenPlanner,
  ...actions
}) => {
  const [spot, setSpot] = useState<ReviewSpot>(() => {
    const saved = loadReviewSpot();
    return saved?.attemptId === attempt.id
      ? saved
      : { attemptId: attempt.id, tab: 'summary', filter: 'all', questionId: '' };
  });
  useEffect(() => saveReviewSpot(spot), [spot]);

  const setCause = (questionId: string, cause: LossCause | undefined) =>
    onUpdateJournal({
      ...entry,
      losses: entry.losses.map((l) => (l.questionId === questionId ? { ...l, cause } : l)),
      updatedAt: Date.now(),
    });

  const openQuestion = (questionId: string) => {
    setSpot((prev) => ({ ...prev, tab: 'questions', filter: 'all', questionId }));
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="space-y-4">
      <section className="nb-card p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold">Kết quả: {entry.title}</h2>
            <p className="text-sm text-ink-muted">{subtitle}</p>
          </div>
          <button type="button" onClick={onBack} className="nb-btn nb-btn-soft px-4 text-sm">
            <ArrowLeft className="w-4 h-4" />
            {backLabel}
          </button>
        </div>
        <ScoreTiles entry={entry} />
        <div role="tablist" aria-label="Phần của báo cáo" className="flex flex-wrap gap-2">
          {(
            [
              ['summary', 'Tổng kết & Đúc kết'],
              ['questions', 'Xem lại từng câu'],
            ] as const
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={spot.tab === tab}
              onClick={() => setSpot((prev) => ({ ...prev, tab }))}
              className={`nb-btn px-4 text-sm ${spot.tab === tab ? 'nb-btn-yellow' : 'nb-btn-soft'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {spot.tab === 'summary' ? (
        <>
          <PartBreakdown attempt={attempt} entry={entry} byId={byId} onOpenQuestion={openQuestion} />
          <DebriefPanel
            entry={entry}
            byId={byId}
            pushed={remediatedExamIds.has(entry.id)}
            onSetCause={setCause}
            onUpdateJournal={onUpdateJournal}
            onSaveLesson={onSaveLesson}
            onPushRemediation={onPushRemediation}
            onOpenPlanner={onOpenPlanner}
            onOpenQuestion={openQuestion}
            onNotify={actions.onNotify}
          />
        </>
      ) : (
        <QuestionReview
          attempt={attempt}
          entry={entry}
          byId={byId}
          spot={spot}
          onSpotChange={setSpot}
          onSetCause={setCause}
          {...actions}
        />
      )}
    </div>
  );
};

/* ---------- Bảng tổng kết ---------- */

const ScoreTiles: React.FC<{ entry: ExamJournalEntry }> = ({ entry }) => {
  const tiles: { label: string; value: string; unit?: string; note?: string }[] = [
    {
      label: 'Điểm V-SAT',
      value: formatPoints(entry.score150),
      unit: '/150',
      note:
        entry.rawMax !== 150
          ? `Điểm thô ${formatPoints(entry.rawScore)}/${entry.rawMax}, quy về thang 150`
          : undefined,
    },
    {
      label: 'Quy đổi THPTQG',
      value: entry.score10 === null ? '–' : formatPoints(entry.score10),
      unit: entry.score10 === null ? '' : '/10',
      note: entry.score10 === null ? 'Đề trộn nhiều môn nên không quy đổi được' : 'Khung quy đổi 2026',
    },
    {
      label: 'Phân vị',
      value: entry.rank ?? '–',
      note: entry.total !== 25 ? 'Chỉ tham khảo: đề không đủ 25 câu' : undefined,
    },
    {
      label: 'Thời gian làm bài',
      value: formatTimer(entry.usedSec),
      note: entry.timed ? 'Có bấm giờ' : 'Tự luyện, không bấm giờ',
    },
  ];
  return (
    <dl className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-line border border-line rounded-lg overflow-hidden">
      {tiles.map((t) => (
        <div key={t.label} className="bg-surface p-3 sm:p-4">
          <dt className="text-xs text-ink-muted">{t.label}</dt>
          <dd>
            <span className="font-mono text-2xl sm:text-3xl font-bold tabular-nums">{t.value}</span>
            {t.unit && <span className="font-mono text-sm text-ink-muted">{t.unit}</span>}
            {t.note && <span className="block text-xs text-ink-muted">{t.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
};

const PartBreakdown: React.FC<{
  attempt: ExamAttempt;
  entry: ExamJournalEntry;
  byId: Map<string, ArenaQuestion>;
  onOpenQuestion: (id: string) => void;
}> = ({ attempt, entry, byId, onOpenQuestion }) => {
  const scores = attempt.partBreakdown ?? buildPartBreakdown(attempt, byId);
  const parts = VSAT_PARTS.flatMap((p) => {
    const score = scores.find((s) => s.format === p.format);
    return score ? [{ ...p, ...score }] : [];
  });
  const near = getNearMissTrueFalse(entry.losses);
  const blanks = entry.losses.filter((l) => l.detail === 'Bỏ trống').length;

  if (parts.length === 0) {
    return (
      <p className="nb-card p-4 text-sm text-ink-muted">
        Máy này không có câu hỏi của đề (đã xóa hoặc nạp ở máy khác), chỉ còn điểm và phần đúc kết
        đã lưu.
      </p>
    );
  }
  return (
    <section className="nb-card p-4 sm:p-6 space-y-4">
      <h2 className="text-base font-bold">Điểm theo từng phần</h2>
      <ul className="space-y-3">
        {parts.map((p) => (
          <li key={p.format} className="space-y-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
              <span className="font-semibold">
                Phần {p.roman}: {p.name}{' '}
                <span className="font-normal text-ink-muted">({p.count} câu)</span>
              </span>
              <span className="font-mono tabular-nums">
                <strong>{formatPoints(p.earned)}</strong>/{p.max}
                <span className={p.max > p.earned ? 'ml-3 text-danger-ink' : 'ml-3 text-success-ink'}>
                  {p.max > p.earned ? `−${formatPoints(p.max - p.earned)}` : 'trọn điểm'}
                </span>
              </span>
            </div>
            <div className="h-2 rounded-full bg-line overflow-hidden" aria-hidden="true">
              <div className="h-full bg-primary" style={{ width: `${(p.earned / p.max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
      {near.length > 0 && (
        <div className="rounded-lg border border-warn bg-warn-soft p-4 space-y-2">
          <p className="text-sm">
            <strong className="text-warn-ink">
              Mất oan {near.length * 3} điểm thưởng ở phần Đúng/Sai.
            </strong>{' '}
            {near.length} câu chỉ sai 1 trong 4 ý nên được 3 điểm thay vì 6.
          </p>
          <div className="flex flex-wrap gap-2">
            {near.map((l) => (
              <button
                key={l.questionId}
                type="button"
                onClick={() => onOpenQuestion(l.questionId)}
                className="nb-btn nb-btn-soft px-3 text-sm"
              >
                Câu {l.no}
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="text-sm text-ink-muted">
        {entry.losses.length > blanks &&
          'Câu sai và câu thiếu điểm đã tự vào Error Log với lịch ôn 1–3–7 ngày.'}
        {blanks > 0 && ` ${blanks} câu bỏ trống không tự lưu, bạn có thể lưu ở phần Xem lại từng câu.`}
      </p>
    </section>
  );
};

/* ---------- Xem lại từng câu ---------- */

const QuestionReview: React.FC<
  QuestionActions & {
    attempt: ExamAttempt;
    entry: ExamJournalEntry;
    byId: Map<string, ArenaQuestion>;
    spot: ReviewSpot;
    onSpotChange: React.Dispatch<React.SetStateAction<ReviewSpot>>;
    onSetCause: (questionId: string, cause: LossCause | undefined) => void;
  }
> = ({ attempt, entry, byId, spot, onSpotChange, onSetCause, ...actions }) => {
  const masked = spot.masked ?? false;
  /** Kết quả làm lại khi đang che đáp án. */
  const [redo, setRedo] = useState<Record<string, GradeResult>>({});
  const [batch, setBatch] = useState<{ done: number; total: number } | null>(null);
  /** Tăng sau mỗi câu AI giải xong để thẻ giải thích đọc lại cache. */
  const [layersVersion, setLayersVersion] = useState(0);
  const stopRef = useRef(false);
  useEffect(
    () => () => {
      stopRef.current = true;
    },
    []
  );

  const rows = useMemo(
    () =>
      attempt.questionIds.flatMap((id, i) => {
        const question = byId.get(id);
        if (!question) return [];
        const answer = attempt.answers[id];
        const result = gradeQuestion(question, answer);
        const status: PaletteStatus =
          countAnsweredParts(question, answer) === 0 ? 'blank' : result.correct ? 'correct' : 'wrong';
        const points = scoreVsatQuestion(question, answer);
        return [{ id, no: i + 1, question, answer: answer ?? {}, result, status, points }];
      }),
    [attempt, byId]
  );
  const lost = rows.filter((r) => r.status !== 'correct');
  const visible = rows.filter(
    (r) =>
      spot.filter === 'all' ||
      (spot.filter === 'flagged' ? attempt.flagged.includes(r.id) : r.status !== 'correct')
  );
  const idx = Math.max(
    0,
    visible.findIndex((r) => r.id === spot.questionId)
  );
  const row = visible[idx];
  const goTo = (i: number) =>
    onSpotChange((prev) => ({ ...prev, questionId: visible[i]?.id ?? '' }));
  const unlogged = lost.filter((r) => !actions.loggedIds.has(r.id));
  const loss = row && entry.losses.find((l) => l.questionId === row.id);

  const cachedLayers = useMemo(loadCachedQuestionLayers, [layersVersion, row?.id]);
  const unsolved = lost.filter((r) => isMissingLayers(r.question, cachedLayers[r.id]));

  /** Lần lượt từng câu để không chạm hạn mức AI; lỗi thì dừng, câu đã giải vẫn giữ. */
  const solveAll = async () => {
    stopRef.current = false;
    const queue = unsolved;
    setBatch({ done: 0, total: queue.length });
    try {
      for (const [i, item] of queue.entries()) {
        if (stopRef.current) break;
        await generateQuestionLayers(item.question);
        setLayersVersion((v) => v + 1);
        setBatch({ done: i + 1, total: queue.length });
      }
      if (!stopRef.current) actions.onNotify(`AI đã giải xong ${queue.length} câu mất điểm.`);
    } catch (err: unknown) {
      actions.onNotify(err instanceof Error ? err.message : 'AI dừng giữa chừng. Hãy thử lại.');
    } finally {
      setBatch(null);
    }
  };

  const FILTERS: [ReviewSpot['filter'], string, number][] = [
    ['all', 'Tất cả', rows.length],
    ['lost', 'Chỉ câu sai / mất điểm', lost.length],
    ['flagged', 'Câu cắm cờ', rows.filter((r) => attempt.flagged.includes(r.id)).length],
  ];

  if (rows.length === 0) {
    return (
      <p className="nb-card p-8 text-center text-sm text-ink-muted">
        Máy này không có câu hỏi của đề (đã xóa hoặc nạp ở máy khác) nên không xem lại từng câu
        được.
      </p>
    );
  }

  return (
    <>
      <section className="nb-card-sm p-3 sm:p-4 flex flex-wrap items-center gap-2">
        {FILTERS.map(([key, label, n]) => (
          <button
            key={key}
            type="button"
            aria-pressed={spot.filter === key}
            onClick={() => onSpotChange((prev) => ({ ...prev, filter: key }))}
            className={`nb-btn px-3 text-sm ${spot.filter === key ? 'nb-btn-yellow' : 'nb-btn-soft'}`}
          >
            {label} ({n})
          </button>
        ))}
        <button
          type="button"
          aria-pressed={masked}
          onClick={() => {
            onSpotChange((prev) => ({ ...prev, masked: !prev.masked }));
            setRedo({});
          }}
          className={`nb-btn px-3 text-sm ${masked ? 'nb-btn-yellow' : 'nb-btn-soft'}`}
        >
          <EyeOff className="w-4 h-4" />
          {masked ? 'Hiện lại kết quả cũ' : 'Che đáp án & Làm lại'}
        </button>
        {unlogged.length > 0 && (
          <button
            type="button"
            onClick={() => {
              unlogged.forEach((r) => actions.onLogQuestion(r.question, r.result.detail, r.answer ?? {}));
              actions.onNotify(`Đã lưu ${unlogged.length} câu vào Error Log.`);
            }}
            className="nb-btn nb-btn-soft px-3 text-sm"
          >
            <BookmarkPlus className="w-4 h-4" />
            Lưu {unlogged.length} câu còn lại vào Error Log
          </button>
        )}
        {lost.length > 0 && (
          <button
            type="button"
            onClick={() =>
              downloadQuestionsAnkiTsv(
                lost.map((r) => ({ ...cachedLayers[r.id], ...r.question })),
                attempt.title
              )
            }
            className="nb-btn nb-btn-soft px-3 text-sm"
          >
            <Download className="w-4 h-4" />
            Xuất Anki {lost.length} câu mất điểm
          </button>
        )}
        {batch ? (
          <span role="status" className="inline-flex items-center gap-2 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            AI đang giải {batch.done + 1}/{batch.total}
            <button
              type="button"
              onClick={() => {
                stopRef.current = true;
              }}
              className="nb-btn nb-btn-soft px-3 text-sm"
            >
              Dừng
            </button>
          </span>
        ) : (
          unsolved.length > 0 && (
            <button
              type="button"
              onClick={() => void solveAll()}
              className="nb-btn nb-btn-primary px-3 text-sm"
            >
              <Sparkles className="w-4 h-4" />
              Giải hàng loạt tất cả câu sai ({unsolved.length})
            </button>
          )
        )}
      </section>

      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_196px] lg:grid-cols-[minmax(0,1fr)_272px] gap-4 lg:gap-5 items-start">
        {!row ? (
          <div className="nb-card p-10 text-center text-sm text-ink-muted">
            Không có câu nào trong nhóm này.
          </div>
        ) : (
          <article className={`nb-card ${getSubjectCardTone(row.question.subject)} p-4 sm:p-6 space-y-5`}>
            <QuestionHeader question={row.question} index={row.no - 1} total={attempt.questionIds.length}>
              {!masked && attempt.secondsById[row.id] !== undefined && (
                <span className="font-mono text-sm text-ink-muted tabular-nums">
                  {formatTimer(attempt.secondsById[row.id])}
                </span>
              )}
            </QuestionHeader>
            {masked ? (
              <QuestionRedo
                key={row.id}
                question={row.question}
                onFirstCheck={(result) => setRedo((prev) => ({ ...prev, [row.id]: result }))}
                {...actions}
              />
            ) : (
              <>
                <QuestionAnswerForm
                  question={row.question}
                  answer={row.answer}
                  onChange={() => undefined}
                  revealed
                  scoring="vsat"
                />
                <p
                  className={`text-base font-bold ${
                    row.result.correct ? 'text-success-ink' : 'text-danger-ink'
                  }`}
                >
                  {row.result.correct ? '✓ Trọn điểm' : '✕ Mất điểm'}:{' '}
                  <span className="font-mono tabular-nums">
                    {formatPoints(row.points)}/{VSAT_POINTS_PER_QUESTION}đ
                  </span>
                  . {row.result.detail}
                </p>
                {loss && (
                  <CausePicker
                    label="Vì sao mất điểm câu này?"
                    value={loss.cause}
                    onChange={(cause) => onSetCause(row.id, cause)}
                  />
                )}
                <ExplanationCard
                  key={`${row.id}-${layersVersion}`}
                  question={row.question}
                  detail={row.result.detail}
                  answer={row.answer ?? {}}
                  {...actions}
                />
              </>
            )}
            <div className="flex justify-between gap-2">
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => goTo(idx - 1)}
                className="nb-btn nb-btn-soft px-4 text-sm disabled:opacity-45"
              >
                <ArrowLeft className="w-4 h-4" />
                Câu trước
              </button>
              <button
                type="button"
                disabled={idx === visible.length - 1}
                onClick={() => goTo(idx + 1)}
                className="nb-btn nb-btn-soft px-4 text-sm disabled:opacity-45"
              >
                Câu tiếp
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </article>
        )}
        <aside className="md:sticky md:top-[70px] md:max-h-[calc(100dvh-86px)] md:overflow-y-auto nb-card-sm p-3">
          <QuestionPalette
            currentIdx={idx}
            onSelect={goTo}
            groups={spot.filter === 'all' ? buildPartGroups(visible.map((r) => r.question)) : undefined}
            items={visible.map((r) => ({
              id: r.id,
              no: r.no,
              status: masked
                ? redo[r.id]
                  ? redo[r.id].correct
                    ? 'correct'
                    : 'wrong'
                  : 'todo'
                : r.status,
              flagged: attempt.flagged.includes(r.id),
            }))}
          />
        </aside>
      </div>
    </>
  );
};
