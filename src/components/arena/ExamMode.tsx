import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookmarkPlus, Clock, Download, EyeOff, Flag, History, Play } from 'lucide-react';
import type {
  ArenaAnswer,
  ArenaQuestion,
  ExamAttempt,
  ExamSession,
} from '../../types/b00';
import {
  FORMAT_FILTERS,
  FORMAT_LABELS,
  SUBJECT_FILTERS,
  getSubjectCardTone,
  type ArenaPreset,
  type FormatFilter,
  type SubjectFilter,
} from '../../data/arenaPresets';
import {
  countAnsweredParts,
  countRequiredParts,
  gradeQuestion,
  type GradeResult,
} from '../../utils/arenaGrading';
import {
  loadExamAttempts,
  loadExamSession,
  pushExamAttempt,
  saveExamSession,
} from '../../utils/examSession';
import { loadCachedQuestionLayers } from '../../utils/aiCache';
import { formatTimer } from '../../utils/arenaHelpers';
import { downloadQuestionsAnkiTsv } from '../../utils/questionAnki';
import { ExplanationCard, type QuestionActions } from './ExplanationCard';
import { QuestionAnswerForm } from './QuestionAnswerForm';
import { QuestionHeader } from './QuestionHeader';
import { QuestionPalette, type PaletteStatus } from './QuestionPalette';
import { QuestionRedo, ResultLine } from './QuestionRedo';

interface ExamModeProps extends QuestionActions {
  preset?: ArenaPreset;
  questions: ArenaQuestion[];
  examTitles: string[];
  onExamLockChange: (locked: boolean) => void;
  onStartSolving?: () => void;
  /** Ghi nhận từng câu đã trả lời khi nộp bài. */
  onAnswerRecorded: (questionId: string, correct: boolean) => void;
}

/** Thi thử bấm giờ: cấu hình -> làm bài -> xem lại. */
export const ExamMode: React.FC<ExamModeProps> = ({
  preset,
  questions,
  examTitles,
  onExamLockChange,
  onStartSolving,
  onAnswerRecorded,
  ...actions
}) => {
  const [session, setSession] = useState<ExamSession | null>(loadExamSession);
  const [attempts, setAttempts] = useState<ExamAttempt[]>(loadExamAttempts);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const byId = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);
  const finishedRef = useRef<string | null>(null);

  useEffect(() => saveExamSession(session), [session]);

  // Không mở khóa khi unmount: chuyển tab giữa giờ thi thì vẫn chưa được tra công thức
  const running = session !== null;
  useEffect(() => onExamLockChange(running), [running, onExamLockChange]);

  const finish = useCallback(
    (final: ExamSession) => {
      if (finishedRef.current === final.id) return;
      finishedRef.current = final.id;
      let score = 0;
      final.questionIds.forEach((id) => {
        const q = byId.get(id);
        if (!q) return;
        const result = gradeQuestion(q, final.answers[id]);
        score += result.earned;
        // Câu bỏ trống không phải lỗi kiến thức nên không vào lịch ôn
        if (countAnsweredParts(q, final.answers[id]) > 0) onAnswerRecorded(id, result.correct);
      });
      const finishedAt = Math.min(Date.now(), final.deadline);
      const attempt: ExamAttempt = {
        id: final.id,
        title: final.title,
        questionIds: final.questionIds,
        answers: final.answers,
        flagged: final.flagged,
        secondsById: final.secondsById,
        finishedAt,
        usedSec: Math.round((finishedAt - final.startedAt) / 1000),
        score: Number(score.toFixed(2)),
      };
      setAttempts(pushExamAttempt(attempt));
      setSession(null);
      setReviewId(attempt.id);
      window.scrollTo({ top: 0 });
    },
    [byId, onAnswerRecorded]
  );

  if (session) {
    return (
      <ExamRunner
        key={session.id}
        session={session}
        byId={byId}
        onChange={setSession}
        onFinish={finish}
      />
    );
  }

  const review = attempts.find((a) => a.id === reviewId);
  if (review) {
    return (
      <ExamReview
        key={review.id}
        attempt={review}
        byId={byId}
        onBack={() => setReviewId(null)}
        {...actions}
      />
    );
  }

  return (
    <ExamSetup
      preset={preset}
      questions={questions}
      examTitles={examTitles}
      attempts={attempts}
      onReview={setReviewId}
      onStart={(picked, title, minutes) => {
        const now = Date.now();
        setSession({
          id: `exam_${now}`,
          title,
          questionIds: picked.map((q) => q.id),
          answers: {},
          flagged: [],
          secondsById: {},
          currentIdx: 0,
          startedAt: now,
          deadline: now + minutes * 60_000,
        });
        onStartSolving?.();
        window.scrollTo({ top: 0 });
      }}
    />
  );
};

/* ---------- Cấu hình ---------- */

const ExamSetup: React.FC<{
  preset?: ArenaPreset;
  questions: ArenaQuestion[];
  examTitles: string[];
  attempts: ExamAttempt[];
  onReview: (id: string) => void;
  onStart: (picked: ArenaQuestion[], title: string, minutes: number) => void;
}> = ({ preset, questions, examTitles, attempts, onReview, onStart }) => {
  const [examTitle, setExamTitle] = useState(preset?.examTitle ?? '');
  const [subject, setSubject] = useState<SubjectFilter>(preset?.subject ?? 'Tất cả');
  const [format, setFormat] = useState<FormatFilter>(preset?.format ?? 'Tất cả');
  const [countInput, setCountInput] = useState('');
  const [minutesInput, setMinutesInput] = useState('');

  const pool = questions.filter(
    (q) =>
      (!examTitle || q.examTitle === examTitle) &&
      (subject === 'Tất cả' || q.subject === subject) &&
      (format === 'Tất cả' || q.format === format)
  );
  // Đề đã nhập thì thi trọn đề theo thứ tự gốc; ngân hàng chung thì rút ngẫu nhiên
  const defaultCount = examTitle ? pool.length : Math.min(20, pool.length);
  const count = Math.max(1, Math.min(pool.length, Math.round(Number(countInput)) || defaultCount));
  const defaultMinutes = Math.max(5, Math.ceil((count * 90) / 60));
  const minutes = Math.max(1, Math.min(180, Math.round(Number(minutesInput)) || defaultMinutes));

  const start = () => {
    const picked = [...pool];
    if (!examTitle || count < pool.length) {
      for (let i = picked.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [picked[i], picked[j]] = [picked[j], picked[i]];
      }
    }
    onStart(
      picked.slice(0, count),
      examTitle || (subject === 'Tất cả' ? 'Đề tổng hợp B00' : `Đề ${subject}`),
      minutes
    );
  };

  const field = 'w-full px-3 rounded-md border border-line bg-surface text-sm';
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <section className="lg:col-span-7 nb-card p-4 sm:p-6 space-y-5">
        <div>
          <h2 className="text-lg font-bold">Tạo bài thi thử</h2>
          <p className="text-sm text-ink-muted mt-1">
            Điểm và lời giải chỉ hiện sau khi nộp bài. Tra công thức bị khóa trong giờ thi. Đồng hồ
            vẫn chạy nếu bạn chuyển tab hoặc tải lại trang.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1.5 sm:col-span-2">
            <span className="text-sm font-semibold">Nguồn câu hỏi</span>
            <select value={examTitle} onChange={(e) => setExamTitle(e.target.value)} className={field}>
              <option value="">Rút ngẫu nhiên từ ngân hàng ({questions.length} câu)</option>
              {examTitles.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">Môn</span>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value as SubjectFilter)}
              className={field}
            >
              {SUBJECT_FILTERS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">Dạng câu</span>
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as FormatFilter)}
              className={field}
            >
              {FORMAT_FILTERS.map((f) => (
                <option key={f} value={f}>
                  {FORMAT_LABELS[f]}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">Số câu (tối đa {pool.length})</span>
            <input
              type="number"
              min={1}
              max={pool.length}
              value={countInput}
              placeholder={String(defaultCount)}
              onChange={(e) => setCountInput(e.target.value)}
              className={`${field} font-mono`}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">Thời gian (phút)</span>
            <input
              type="number"
              min={1}
              max={180}
              value={minutesInput}
              placeholder={String(defaultMinutes)}
              onChange={(e) => setMinutesInput(e.target.value)}
              className={`${field} font-mono`}
            />
          </label>
        </div>
        <button
          type="button"
          disabled={pool.length === 0}
          onClick={start}
          className="nb-btn nb-btn-primary w-full px-5 text-base disabled:opacity-50"
        >
          <Play className="w-4 h-4" />
          {pool.length === 0
            ? 'Không có câu nào khớp lựa chọn'
            : `Bắt đầu: ${count} câu trong ${minutes} phút`}
        </button>
      </section>

      <section className="lg:col-span-5 nb-card p-4 sm:p-6 space-y-3">
        <h2 className="text-base font-bold flex items-center gap-2">
          <History className="w-4 h-4" aria-hidden="true" />
          Bài đã làm
        </h2>
        {attempts.length === 0 ? (
          <p className="text-sm text-ink-muted">
            Chưa có bài nào. Sau khi nộp, bài thi nằm ở đây để xem lại hoặc che đáp án làm lại.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {attempts.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => onReview(a.id)}
                  className="w-full py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:text-primary-ink"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{a.title}</span>
                    <span className="block text-xs text-ink-muted">
                      {new Date(a.finishedAt).toLocaleString('vi-VN', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      , làm trong {formatTimer(a.usedSec)}
                    </span>
                  </span>
                  <span className="font-mono text-sm font-bold tabular-nums shrink-0">
                    {a.score.toLocaleString('vi-VN')}/{a.questionIds.length}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

/* ---------- Làm bài ---------- */

const ExamRunner: React.FC<{
  session: ExamSession;
  byId: Map<string, ArenaQuestion>;
  onChange: React.Dispatch<React.SetStateAction<ExamSession | null>>;
  onFinish: (final: ExamSession) => void;
}> = ({ session, byId, onChange, onFinish }) => {
  const [now, setNow] = useState(Date.now);
  const enteredAtRef = useRef(Date.now());
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const total = session.questionIds.length;
  const idx = Math.min(session.currentIdx, total - 1);
  const id = session.questionIds[idx];
  const question = byId.get(id);
  const remaining = Math.max(0, Math.ceil((session.deadline - now) / 1000));

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);

  /** Cộng thời gian đã ở câu hiện tại rồi mới rời đi. */
  const withElapsed = (s: ExamSession): ExamSession => {
    const at = Math.min(Date.now(), s.deadline);
    const spent = Math.max(0, Math.round((at - enteredAtRef.current) / 1000));
    enteredAtRef.current = at;
    return { ...s, secondsById: { ...s.secondsById, [id]: (s.secondsById[id] ?? 0) + spent } };
  };

  useEffect(() => {
    if (remaining === 0) onFinish(session);
  }, [remaining, session, onFinish]);

  const goTo = (next: number) => onChange({ ...withElapsed(session), currentIdx: next });

  const statusOf = (qid: string): PaletteStatus => {
    const q = byId.get(qid);
    if (!q) return 'blank';
    const parts = countAnsweredParts(q, session.answers[qid]);
    return parts === 0 ? 'todo' : parts < countRequiredParts(q) ? 'partial' : 'answered';
  };
  const statuses = session.questionIds.map(statusOf);
  const unfinished = statuses.filter((s) => s !== 'answered').length;
  const flagged = session.flagged.includes(id);
  const urgent = remaining <= 300;

  return (
    <div className="space-y-4">
      <div className="sticky top-[62px] z-20 nb-card-sm px-4 py-2 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold">{session.title}</p>
          <p className="text-xs text-ink-muted tabular-nums">
            Đã trả lời {total - unfinished}/{total}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            role="timer"
            aria-label="Thời gian còn lại"
            className={`inline-flex items-center gap-2 px-3 min-h-[44px] rounded-md border font-mono text-lg font-bold tabular-nums ${
              urgent ? 'bg-danger-soft border-danger text-danger-ink' : 'border-line'
            }`}
          >
            <Clock className="w-4 h-4" aria-hidden="true" />
            {formatTimer(remaining)}
          </span>
          <button
            type="button"
            onClick={() => dialogRef.current?.showModal()}
            className="nb-btn nb-btn-primary px-5 text-sm"
          >
            Nộp bài
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        <section className="md:col-span-8">
          <article
            className={`nb-card ${question ? getSubjectCardTone(question.subject) : ''} p-4 sm:p-6 space-y-5`}
          >
            {question ? (
              <>
                <QuestionHeader question={question} index={idx} total={total}>
                  <button
                    type="button"
                    aria-pressed={flagged}
                    onClick={() =>
                      onChange({
                        ...session,
                        flagged: flagged
                          ? session.flagged.filter((f) => f !== id)
                          : [...session.flagged, id],
                      })
                    }
                    className={`nb-btn px-3 text-sm ${
                      flagged ? '!bg-warn-soft !border-warn !text-warn-ink' : 'nb-btn-soft'
                    }`}
                  >
                    <Flag className="w-4 h-4" />
                    {flagged ? 'Đã cắm cờ' : 'Cắm cờ xem lại'}
                  </button>
                </QuestionHeader>
                <QuestionAnswerForm
                  question={question}
                  answer={session.answers[id] ?? {}}
                  onChange={(answer: ArenaAnswer) =>
                    onChange({ ...session, answers: { ...session.answers, [id]: answer } })
                  }
                  revealed={false}
                />
              </>
            ) : (
              <p className="text-sm text-ink-muted">Câu này đã bị xóa khỏi ngân hàng đề.</p>
            )}
            <div className="flex justify-between gap-2 pt-1">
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
                disabled={idx === total - 1}
                onClick={() => goTo(idx + 1)}
                className="nb-btn nb-btn-soft px-4 text-sm disabled:opacity-45"
              >
                Câu sau
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </article>
        </section>
        <aside className="md:col-span-4 md:sticky md:top-[140px] nb-card-sm p-4">
          <QuestionPalette
            currentIdx={idx}
            onSelect={goTo}
            items={session.questionIds.map((qid, i) => ({
              id: qid,
              status: statuses[i],
              flagged: session.flagged.includes(qid),
            }))}
          />
        </aside>
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby="submit-exam-title"
        className="m-auto w-[min(92vw,420px)] rounded-lg border border-line bg-surface text-ink p-5 backdrop:bg-scrim"
      >
        <h2 id="submit-exam-title" className="text-lg font-bold">
          Nộp bài thi?
        </h2>
        <p className="mt-2 text-sm">
          {unfinished > 0
            ? `Còn ${unfinished} câu chưa trả lời đủ.`
            : 'Bạn đã trả lời đủ tất cả các câu.'}
          {session.flagged.length > 0 && ` Có ${session.flagged.length} câu đang cắm cờ xem lại.`}{' '}
          Nộp rồi thì không sửa được đáp án.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="nb-btn nb-btn-soft px-4 text-sm"
          >
            Làm tiếp
          </button>
          <button
            type="button"
            onClick={() => onFinish(withElapsed(session))}
            className="nb-btn nb-btn-primary px-4 text-sm"
          >
            Nộp bài
          </button>
        </div>
      </dialog>
    </div>
  );
};

/* ---------- Xem lại ---------- */

type ReviewFilter = 'all' | 'wrong' | 'blank' | 'flagged';

const ExamReview: React.FC<
  QuestionActions & {
    attempt: ExamAttempt;
    byId: Map<string, ArenaQuestion>;
    onBack: () => void;
  }
> = ({ attempt, byId, onBack, ...actions }) => {
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [masked, setMasked] = useState(false);
  const [currentId, setCurrentId] = useState('');
  /** Kết quả làm lại khi đang che đáp án. */
  const [redo, setRedo] = useState<Record<string, GradeResult>>({});

  const rows = useMemo(
    () =>
      attempt.questionIds.flatMap((id) => {
        const question = byId.get(id);
        if (!question) return [];
        const answer = attempt.answers[id];
        const result = gradeQuestion(question, answer);
        const status: PaletteStatus =
          countAnsweredParts(question, answer) === 0 ? 'blank' : result.correct ? 'correct' : 'wrong';
        return [{ id, question, answer: answer ?? {}, result, status }];
      }),
    [attempt, byId]
  );

  const wrong = rows.filter((r) => r.status === 'wrong');
  const blank = rows.filter((r) => r.status === 'blank');
  const correctCount = rows.length - wrong.length - blank.length;
  const total = attempt.questionIds.length;
  const visible = rows.filter(
    (r) =>
      filter === 'all' ||
      (filter === 'flagged' ? attempt.flagged.includes(r.id) : r.status === filter)
  );
  const idx = Math.max(
    0,
    visible.findIndex((r) => r.id === currentId)
  );
  const row = visible[idx];
  const unlogged = wrong.filter((r) => !actions.loggedIds.has(r.id));

  const byFormat = (['mcq4', 'tf4', 'match', 'short'] as const)
    .map((f) => {
      const group = rows.filter((r) => r.question.format === f);
      return {
        label: FORMAT_LABELS[f],
        count: group.length,
        earned: group.reduce((sum, r) => sum + r.result.earned, 0),
      };
    })
    .filter((g) => g.count > 0);

  const FILTERS: [ReviewFilter, string, number][] = [
    ['all', 'Tất cả', rows.length],
    ['wrong', 'Chưa đúng', wrong.length],
    ['blank', 'Bỏ trống', blank.length],
    ['flagged', 'Cắm cờ', attempt.flagged.length],
  ];

  return (
    <div className="space-y-4">
      <section className="nb-card p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Kết quả: {attempt.title}</h2>
            <p className="text-sm text-ink-muted">
              Làm trong {formatTimer(attempt.usedSec)}.
              {rows.length < total && ` ${total - rows.length} câu đã bị xóa khỏi ngân hàng.`}
            </p>
          </div>
          <button type="button" onClick={onBack} className="nb-btn nb-btn-soft px-4 text-sm">
            <ArrowLeft className="w-4 h-4" />
            Về danh sách bài thi
          </button>
        </div>

        {!masked && (
          <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
            <p>
              <span className="font-mono text-3xl font-bold tabular-nums">
                {((attempt.score / Math.max(1, total)) * 10).toLocaleString('vi-VN', {
                  maximumFractionDigits: 2,
                })}
              </span>
              <span className="text-sm text-ink-muted"> /10 (quy đổi, mỗi câu 1 điểm)</span>
            </p>
            {rows.length > 0 && (
              <p className="text-sm">
                {correctCount} đúng, {wrong.length} chưa trọn điểm, {blank.length} bỏ trống
              </p>
            )}
            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
              {byFormat.map((g) => (
                <li key={g.label}>
                  {g.label}:{' '}
                  <span className="font-mono font-semibold text-ink tabular-nums">
                    {Number(g.earned.toFixed(2)).toLocaleString('vi-VN')}/{g.count}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {rows.length > 0 && (
            <button
              type="button"
              aria-pressed={masked}
              onClick={() => {
                setMasked((prev) => !prev);
                setRedo({});
              }}
              className={`nb-btn px-4 text-sm ${masked ? 'nb-btn-yellow' : 'nb-btn-primary'}`}
            >
              <EyeOff className="w-4 h-4" />
              {masked ? 'Hiện lại kết quả cũ' : 'Che đáp án & Làm lại'}
            </button>
          )}
          {wrong.length > 0 && (
            <>
              <button
                type="button"
                disabled={unlogged.length === 0}
                onClick={() => {
                  unlogged.forEach((r) => actions.onLogQuestion(r.question, r.result.detail));
                  actions.onNotify(`Đã lưu ${unlogged.length} câu sai vào Error Log.`);
                }}
                className="nb-btn nb-btn-soft px-4 text-sm disabled:opacity-60"
              >
                <BookmarkPlus className="w-4 h-4" />
                {unlogged.length > 0
                  ? `Lưu ${unlogged.length} câu sai vào Error Log`
                  : 'Câu sai đã có trong Error Log'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const cached = loadCachedQuestionLayers();
                  downloadQuestionsAnkiTsv(
                    wrong.map((r) => ({ ...cached[r.id], ...r.question })),
                    attempt.title
                  );
                }}
                className="nb-btn nb-btn-soft px-4 text-sm"
              >
                <Download className="w-4 h-4" />
                Xuất Anki {wrong.length} câu sai
              </button>
            </>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        <section className="md:col-span-8">
          {!row ? (
            <div className="nb-card p-10 text-center text-sm text-ink-muted">
              Không có câu nào trong nhóm này.
            </div>
          ) : (
            <article className={`nb-card ${getSubjectCardTone(row.question.subject)} p-4 sm:p-6 space-y-5`}>
              <QuestionHeader question={row.question} index={idx} total={visible.length}>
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
                  />
                  <ResultLine result={row.result} />
                  <ExplanationCard question={row.question} detail={row.result.detail} {...actions} />
                </>
              )}
              <div className="flex justify-between gap-2">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => setCurrentId(visible[idx - 1].id)}
                  className="nb-btn nb-btn-soft px-4 text-sm disabled:opacity-45"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Câu trước
                </button>
                <button
                  type="button"
                  disabled={idx === visible.length - 1}
                  onClick={() => setCurrentId(visible[idx + 1].id)}
                  className="nb-btn nb-btn-soft px-4 text-sm disabled:opacity-45"
                >
                  Câu sau
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </article>
          )}
        </section>
        <aside className="md:col-span-4 md:sticky md:top-[70px] nb-card-sm p-4 space-y-4">
          <div className="flex flex-wrap gap-2">
            {FILTERS.map(([key, label, n]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={`nb-btn px-3 text-sm ${filter === key ? 'nb-btn-yellow' : 'nb-btn-soft'}`}
              >
                {label} ({n})
              </button>
            ))}
          </div>
          <QuestionPalette
            currentIdx={idx}
            onSelect={(i) => setCurrentId(visible[i].id)}
            items={visible.map((r) => ({
              id: r.id,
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
    </div>
  );
};
