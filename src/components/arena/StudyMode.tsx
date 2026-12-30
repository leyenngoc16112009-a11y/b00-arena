import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Clock, Dna, EyeOff, Lightbulb, Loader2 } from 'lucide-react';
import type {
  ArenaAnswer,
  ArenaQuestion,
  ErrorLogEntry,
  FormulaFilter,
} from '../../types/b00';
import {
  FORMAT_FILTERS,
  FORMAT_LABELS,
  PACING_WARN_SEC,
  SUBJECT_FILTERS,
  getSubjectCardTone,
  type ArenaPreset,
  type FormatFilter,
  type SubjectFilter,
} from '../../data/arenaPresets';
import {
  countAnsweredParts,
  getIncompleteNotice,
  gradeQuestion,
  type GradeResult,
} from '../../utils/arenaGrading';
import { askVariantQuestion } from '../../utils/geminiTasks';
import { formatTimer } from '../../utils/arenaHelpers';
import { MathText } from '../MathText';
import { ExplanationCard, type QuestionActions } from './ExplanationCard';
import { QuestionAnswerForm } from './QuestionAnswerForm';
import { QuestionHeader } from './QuestionHeader';
import { QuestionPalette } from './QuestionPalette';
import { ResultLine } from './QuestionRedo';

type Confidence = ErrorLogEntry['confidence'];

interface StudyRecord {
  answer: ArenaAnswer;
  result: GradeResult | null;
  seconds: number;
}

const EMPTY_RECORD: StudyRecord = { answer: {}, result: null, seconds: 0 };
const CONFIDENCE_LABELS: Record<Confidence, string> = { Low: 'Thấp', Med: 'Vừa', High: 'Cao' };

interface StudyModeProps extends QuestionActions {
  /** false khi đang bị ẩn sau tab khác: đồng hồ từng câu tạm dừng. */
  active: boolean;
  preset?: ArenaPreset;
  questions: ArenaQuestion[];
  examTitles: string[];
  onOpenFormulaForSubject: (subject: FormulaFilter, query?: string) => void;
  onStartSolving?: () => void;
  onAddQuestions: (items: ArenaQuestion[]) => void;
  /** Chấm xong một câu; câu sai được App xếp lịch ôn và ghi Error Log. */
  onGraded: (
    question: ArenaQuestion,
    result: GradeResult,
    answer: ArenaAnswer,
    confidence: Confidence
  ) => void;
}

/** Luyện tập sâu: làm tới đâu mở giải thích tới đó, không khóa tra công thức. */
export const StudyMode: React.FC<StudyModeProps> = ({
  active,
  preset,
  questions,
  examTitles,
  onOpenFormulaForSubject,
  onStartSolving,
  onAddQuestions,
  onGraded,
  ...actions
}) => {
  const [subject, setSubject] = useState<SubjectFilter>(preset?.subject ?? 'Tất cả');
  const [format, setFormat] = useState<FormatFilter>(preset?.format ?? 'Tất cả');
  const [pickedTitle, setExamTitle] = useState(preset?.examTitle ?? '');
  // Đề đang lọc có thể vừa bị xóa ở phòng thi hoặc trên máy khác
  const examTitle = examTitles.includes(pickedTitle) ? pickedTitle : '';
  const [currentId, setCurrentId] = useState(preset?.questionId ?? '');
  const [records, setRecords] = useState<Record<string, StudyRecord>>({});
  const [confidence, setConfidence] = useState<Confidence>('Med');
  const [showHint, setShowHint] = useState(false);
  const [generatingVariant, setGeneratingVariant] = useState(false);
  const startedRef = useRef(false);

  const pool = useMemo(
    () =>
      questions.filter(
        (q) =>
          (subject === 'Tất cả' || q.subject === subject) &&
          (format === 'Tất cả' || q.format === format) &&
          (!examTitle || q.examTitle === examTitle)
      ),
    [questions, subject, format, examTitle]
  );
  const idx = Math.max(
    0,
    pool.findIndex((q) => q.id === currentId)
  );
  const question = pool[idx];
  const record = (question && records[question.id]) || EMPTY_RECORD;
  const done = record.result !== null;

  const patch = (id: string, change: (prev: StudyRecord) => StudyRecord) =>
    setRecords((prev) => ({ ...prev, [id]: change(prev[id] ?? EMPTY_RECORD) }));

  // Đồng hồ từng câu chạy tiếp khi mở FormulaDrawer vì component không bị unmount
  const activeId = question?.id;
  useEffect(() => {
    if (!active || !activeId || done) return;
    const timer = window.setInterval(
      () => {
        if (!document.hidden) patch(activeId, (prev) => ({ ...prev, seconds: prev.seconds + 1 }));
      },
      1000
    );
    return () => window.clearInterval(timer);
  }, [active, activeId, done]);

  const goTo = (nextIdx: number) => {
    const next = pool[(nextIdx + pool.length) % pool.length];
    if (next) setCurrentId(next.id);
    setShowHint(false);
  };

  const submit = () => {
    if (!question || done) return;
    const notice = getIncompleteNotice(question, record.answer);
    if (notice) {
      actions.onNotify(notice);
      return;
    }
    const result = gradeQuestion(question, record.answer);
    patch(question.id, (prev) => ({ ...prev, result }));
    onGraded(question, result, record.answer, confidence);
  };

  const generateVariant = async () => {
    if (!question) return;
    setGeneratingVariant(true);
    try {
      const variant = await askVariantQuestion(question);
      onAddQuestions([variant]);
      setExamTitle('');
      setCurrentId(variant.id);
      actions.onNotify('Đã tạo câu biến thể cùng bẫy. Làm lại ngay nhé!');
    } catch (err: unknown) {
      actions.onNotify(err instanceof Error ? err.message : 'Lỗi tạo câu biến thể AI.');
    } finally {
      setGeneratingVariant(false);
    }
  };

  const graded = pool.map((q) => records[q.id]).filter((r) => r?.result);
  const score = graded.reduce((sum, r) => sum + (r.result?.earned ?? 0), 0);
  const avgSec = graded.length
    ? Math.round(graded.reduce((sum, r) => sum + r.seconds, 0) / graded.length)
    : 0;
  const slowCount = graded.filter((r) => r.seconds > PACING_WARN_SEC).length;
  const isSlow = record.seconds > PACING_WARN_SEC;

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
      <section className="md:col-span-8 md:order-2">
        {!question ? (
          <div className="nb-card p-10 text-center text-sm text-ink-muted">
            Không có câu nào khớp bộ lọc. Hãy chọn lại môn, dạng câu hoặc đề.
          </div>
        ) : (
          <article className={`nb-card ${getSubjectCardTone(question.subject)} p-4 sm:p-6 space-y-5`}>
            <QuestionHeader question={question} index={idx} total={pool.length}>
              <span
                className={`inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-md border font-mono text-sm font-semibold tabular-nums ${
                  isSlow ? 'bg-warn-soft border-warn text-warn-ink' : 'border-line'
                }`}
              >
                <Clock className="w-4 h-4" aria-hidden="true" />
                {formatTimer(record.seconds)}
                {isSlow && <span className="font-sans text-xs">quá 90 giây</span>}
              </span>
              <button
                type="button"
                onClick={() =>
                  onOpenFormulaForSubject(question.subject, question.formulaHintQuery ?? '')
                }
                className="nb-btn nb-btn-soft px-3 text-sm"
              >
                <BookOpen className="w-4 h-4" />
                Tra công thức
              </button>
            </QuestionHeader>

            <QuestionAnswerForm
              question={question}
              answer={record.answer}
              onChange={(answer) => {
                if (!startedRef.current) {
                  startedRef.current = true;
                  onStartSolving?.();
                }
                patch(question.id, (prev) => ({ ...prev, answer }));
              }}
              revealed={done}
              onEnter={submit}
            />

            {showHint && !done && (
              <div className="nb-reading-zone p-4 rounded-lg !bg-warn-soft">
                <strong>Gợi ý: </strong>
                <MathText text={question.hint} />
              </div>
            )}

            {record.result && (
              <>
                <ResultLine result={record.result} />
                <ExplanationCard
                  question={question}
                  detail={record.result.detail}
                  answer={record.answer}
                  {...actions}
                />
              </>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => goTo(idx - 1)}
                  className="nb-btn nb-btn-soft px-3 text-sm"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Câu trước
                </button>
                {done ? (
                  <>
                    <button
                      type="button"
                      onClick={() => patch(question.id, () => EMPTY_RECORD)}
                      className="nb-btn nb-btn-soft px-3 text-sm"
                    >
                      <EyeOff className="w-4 h-4" />
                      Che đáp án &amp; Làm lại
                    </button>
                    {!record.result?.correct && (
                      <button
                        type="button"
                        disabled={generatingVariant}
                        onClick={() => void generateVariant()}
                        className="nb-btn nb-btn-soft px-3 text-sm disabled:opacity-60"
                      >
                        {generatingVariant ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Dna className="w-4 h-4" />
                        )}
                        {generatingVariant ? 'Đang tạo...' : 'Tạo biến thể cùng bẫy'}
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    aria-expanded={showHint}
                    onClick={() => setShowHint((prev) => !prev)}
                    className="nb-btn nb-btn-soft px-3 text-sm"
                  >
                    <Lightbulb className="w-4 h-4" />
                    {showHint ? 'Ẩn gợi ý' : 'Xem gợi ý'}
                  </button>
                )}
              </div>
              {done ? (
                <button
                  type="button"
                  onClick={() => goTo(idx + 1)}
                  className="nb-btn nb-btn-primary px-5 text-sm"
                >
                  Câu tiếp theo
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-2 text-xs text-ink-muted">
                    Độ tự tin
                    <select
                      value={confidence}
                      onChange={(e) => setConfidence(e.target.value as Confidence)}
                      className="px-2 rounded-md border border-line bg-surface text-sm text-ink"
                    >
                      {(Object.keys(CONFIDENCE_LABELS) as Confidence[]).map((c) => (
                        <option key={c} value={c}>
                          {CONFIDENCE_LABELS[c]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="button" onClick={submit} className="nb-btn nb-btn-primary px-5 text-sm">
                    Kiểm tra &amp; xem giải thích
                  </button>
                </div>
              )}
            </div>
          </article>
        )}
      </section>

      <aside className="md:col-span-4 md:order-1 md:sticky md:top-[70px] md:max-h-[calc(100dvh-86px)] md:overflow-y-auto nb-card-sm p-4 space-y-5">
        {pool.length > 0 && (
          <QuestionPalette
            currentIdx={idx}
            onSelect={goTo}
            items={pool.map((q) => {
              const r = records[q.id];
              return {
                id: q.id,
                status: r?.result
                  ? r.result.correct
                    ? 'correct'
                    : 'wrong'
                  : countAnsweredParts(q, r?.answer) > 0
                    ? 'partial'
                    : 'todo',
              };
            })}
          />
        )}

        {graded.length > 0 && (
          <dl className="grid grid-cols-3 gap-2 text-center border-y border-line py-3">
            {[
              ['Điểm', `${Number(score.toFixed(2)).toLocaleString('vi-VN')}/${graded.length}`],
              ['TB mỗi câu', `${avgSec}s`],
              ['Quá 90s', `${slowCount} câu`],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-ink-muted">{label}</dt>
                <dd className="font-mono text-sm font-bold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        )}

        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold text-ink-muted mb-2">Môn</legend>
          <div className="grid grid-cols-2 gap-2">
            {SUBJECT_FILTERS.map((s) => (
              <button
                key={s}
                type="button"
                data-subject={s}
                aria-pressed={subject === s}
                onClick={() => setSubject(s)}
                className={`nb-btn px-2 text-sm ${subject === s ? 'nb-btn-yellow' : 'nb-btn-soft'}`}
              >
                {s}
              </button>
            ))}
          </div>
        </fieldset>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-ink-muted">Dạng câu</span>
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as FormatFilter)}
            className="w-full px-3 rounded-md border border-line bg-surface text-sm"
          >
            {FORMAT_FILTERS.map((f) => (
              <option key={f} value={f}>
                {FORMAT_LABELS[f]}
              </option>
            ))}
          </select>
        </label>

        {examTitles.length > 0 && (
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-ink-muted">Đề</span>
            <select
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              className="w-full px-3 rounded-md border border-line bg-surface text-sm"
            >
              <option value="">Toàn bộ ngân hàng</option>
              {examTitles.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        )}
      </aside>
    </div>
  );
};
