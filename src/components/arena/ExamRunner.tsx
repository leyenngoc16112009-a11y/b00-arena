import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Clock, Eye, EyeOff, Flag, Pause, Play } from 'lucide-react';
import type { ArenaAnswer, ArenaQuestion, ExamSession } from '../../types/b00';
import { getSubjectCardTone } from '../../data/arenaPresets';
import {
  countAnsweredParts,
  countRequiredParts,
  getIncompleteNotice,
  gradeQuestion,
} from '../../utils/arenaGrading';
import {
  buildPartGroups,
  formatTimer,
  getPassageRange,
  isLongPassage,
  splitPassage,
} from '../../utils/arenaHelpers';
import { resumeClock } from '../../utils/examDrafts';
import { VSAT_POINTS_PER_QUESTION, formatPoints, scoreVsatQuestion } from '../../utils/vsatScoring';
import { SubjectBadge } from '../SubjectBadge';
import { ExplanationCard, type QuestionActions } from './ExplanationCard';
import { PassageBlock, QuestionAnswerForm } from './QuestionAnswerForm';
import { QuestionFigures } from './QuestionFigures';
import { QuestionPalette, type PaletteStatus } from './QuestionPalette';

const URGENT_SEC = 5 * 60;
/** Ghi thời gian đang ở câu hiện tại đều đặn, để rời tab giữa chừng không mất. */
const FLUSH_MS = 10_000;
/** Nhịp đồng hồ dài hơn mức này nghĩa là máy đã ngủ, phần dư không tính vào giờ làm. */
const MAX_TICK_MS = 5_000;

interface ExamRunnerProps {
  session: ExamSession;
  byId: Map<string, ArenaQuestion>;
  onChange: React.Dispatch<React.SetStateAction<ExamSession | null>>;
  onFinish: (final: ExamSession) => void;
  /** Dừng đồng hồ, lưu nháp và thoát về màn chọn đề. */
  onPause: (current: ExamSession) => void;
  actions: QuestionActions;
}

function addSeconds(s: ExamSession, id: string, seconds: number): ExamSession {
  if (seconds <= 0) return s;
  return { ...s, secondsById: { ...s.secondsById, [id]: (s.secondsById[id] ?? 0) + seconds } };
}

/** Phòng thi: câu hỏi bên trái, bảng câu hỏi bên phải, đồng hồ và nút nộp cố định phía trên. */
export const ExamRunner: React.FC<ExamRunnerProps> = ({
  session,
  byId,
  onChange,
  onFinish,
  onPause,
  actions,
}) => {
  const [now, setNow] = useState(Date.now);
  const enteredAtRef = useRef(Date.now());
  const lastTickRef = useRef(Date.now());
  const wasHiddenRef = useRef(document.hidden);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);

  const timed = session.timed !== false;
  const total = session.questionIds.length;
  const idx = Math.min(session.currentIdx, total - 1);
  const id = session.questionIds[idx];
  const question = byId.get(id);
  const list = useMemo(
    () => session.questionIds.map((qid) => byId.get(qid)),
    [session.questionIds, byId]
  );
  const groups = useMemo(() => buildPartGroups(list), [list]);
  const passageRange = getPassageRange(list, idx);
  const passageBody = splitPassage(question?.passage).body;
  const hasFigures = Boolean(question?.passageImageIds?.length || question?.imageIds?.length);
  const hasPassage = Boolean(passageBody || question?.passageImageIds?.length);
  const hasAside = hasPassage || hasFigures;
  // Ngữ liệu ngắn nằm ngay trên câu hỏi, không chiếm nửa bề ngang
  const splitable = hasFigures || isLongPassage(passageBody);

  const { pausedAt } = session;
  const remaining = Math.max(0, Math.ceil((session.deadline - (pausedAt ?? now)) / 1000));
  const spent =
    Object.values(session.secondsById).reduce((sum, s) => sum + s, 0) +
    Math.max(0, Math.floor((now - enteredAtRef.current) / 1000));

  /** Bỏ quãng tab bị ẩn hoặc máy ngủ khỏi thời gian ở câu hiện tại. */
  const skipIdle = useCallback(() => {
    const at = Date.now();
    const delta = Math.max(0, at - lastTickRef.current);
    const idle = wasHiddenRef.current ? delta : Math.max(0, delta - MAX_TICK_MS);
    lastTickRef.current = at;
    wasHiddenRef.current = document.hidden;
    enteredAtRef.current += idle;
  }, []);

  /** Số giây trọn vẹn đã ở câu hiện tại kể từ lần ghi trước; phần lẻ giữ cho lần sau. */
  const takeElapsed = useCallback(() => {
    skipIdle();
    const at = Math.min(pausedAt ?? Date.now(), session.deadline);
    const seconds = Math.max(0, Math.floor((at - enteredAtRef.current) / 1000));
    enteredAtRef.current += seconds * 1000;
    return seconds;
  }, [pausedAt, session.deadline, skipIdle]);

  useEffect(() => {
    const flush = () => {
      const seconds = takeElapsed();
      onChange((prev) => prev && addSeconds(prev, id, seconds));
    };
    const tick = () => {
      skipIdle();
      setNow(Date.now());
    };
    const handleVisibility = () => {
      // Ẩn tab: lưu ngay số giây đã làm. Mở lại: bỏ quãng ẩn trước khi vẽ đồng hồ
      flush();
      setNow(Date.now());
    };
    const ticker = window.setInterval(tick, 500);
    const saver = window.setInterval(flush, FLUSH_MS);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(ticker);
      window.clearInterval(saver);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [id, onChange, skipIdle, takeElapsed]);

  useEffect(() => {
    if (timed && remaining === 0) onFinish(session);
  }, [timed, remaining, session, onFinish]);

  /** Bài đang làm với thời gian đã chốt tới lúc này. */
  const settle = () => addSeconds(session, id, takeElapsed());

  /** Như `settle`, đồng thời cho đồng hồ chạy lại nếu đang tạm dừng để đọc lời giải. */
  const settleRunning = () => {
    const settled = settle();
    if (!pausedAt) return settled;
    enteredAtRef.current = Date.now();
    setNow(Date.now());
    return resumeClock(settled);
  };

  const goTo = (next: number) => {
    onChange({ ...settleRunning(), currentIdx: next });
    // Vừa đọc xong lời giải dài thì trang đang cuộn sâu, đưa về đầu câu mới
    if (checked && (articleRef.current?.getBoundingClientRect().top ?? 0) < 0) {
      articleRef.current?.scrollIntoView({ block: 'start' });
    }
  };

  const answer = session.answers[id];
  const checked = session.checked?.includes(id) ?? false;
  const result = useMemo(
    () => (checked && question ? gradeQuestion(question, answer) : null),
    [checked, question, answer]
  );
  // Đồng hồ nhảy mỗi nửa giây; giữ nguyên phần lời giải để không dựng lại công thức
  const explanation = useMemo(
    () =>
      result &&
      question && (
        <ExplanationCard
          question={question}
          detail={result.detail}
          answer={answer ?? {}}
          inExam
          {...actions}
        />
      ),
    [result, question, answer, actions]
  );

  const checkCurrent = () => {
    if (!question || checked) return;
    const notice = getIncompleteNotice(question, answer);
    if (notice) {
      actions.onNotify(notice);
      return;
    }
    onChange({ ...session, checked: [...(session.checked ?? []), id] });
  };

  const toggleClock = () =>
    onChange(pausedAt ? settleRunning() : { ...settle(), pausedAt: Date.now() });

  const statuses = list.map((q, i): PaletteStatus => {
    if (!q) return 'blank';
    if (session.checked?.includes(q.id)) {
      return gradeQuestion(q, session.answers[q.id]).correct ? 'correct' : 'wrong';
    }
    const parts = countAnsweredParts(q, session.answers[session.questionIds[i]]);
    return parts === 0 ? 'todo' : parts < countRequiredParts(q) ? 'partial' : 'answered';
  });
  const countOf = (status: PaletteStatus) => statuses.filter((s) => s === status).length;
  const todo = countOf('todo');
  const partial = countOf('partial');
  const answered = countOf('answered') + countOf('correct') + countOf('wrong');
  const firstOpen = statuses.findIndex((s) => s === 'todo' || s === 'partial');
  const flagged = session.flagged.includes(id);
  const urgent = timed && remaining <= URGENT_SEC;
  const subjects = new Set(list.flatMap((q) => (q ? [q.subject] : [])));

  const closeAndGo = (target: number) => {
    dialogRef.current?.close();
    goTo(target);
  };

  return (
    <div className="space-y-4">
      <div className="sticky top-[62px] z-20 nb-card-sm px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-48">
          <p className="flex flex-wrap items-center gap-x-2 text-sm font-bold">
            <span className="min-w-0 truncate">{session.title}</span>
            {subjects.size === 1 && <SubjectBadge subject={[...subjects][0]} />}
          </p>
          <p className="text-xs text-ink-muted">
            Đã làm{' '}
            <span className="font-mono font-semibold text-ink tabular-nums">
              {answered}/{total}
            </span>{' '}
            câu
          </p>
          <div
            role="progressbar"
            aria-label="Số câu đã làm"
            aria-valuenow={answered}
            aria-valuemin={0}
            aria-valuemax={total}
            className="mt-1 h-1 rounded-full bg-line overflow-hidden"
          >
            <div className="h-full bg-success" style={{ width: `${(answered / total) * 100}%` }} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {timed ? (
            <span
              role="timer"
              aria-label="Thời gian còn lại"
              className={`inline-flex items-center gap-2 px-3 min-h-[44px] rounded-md border font-mono text-lg font-bold tabular-nums ${
                urgent ? 'bg-danger-soft border-danger text-danger-ink' : 'border-line'
              }`}
            >
              <Clock className="w-4 h-4" aria-hidden="true" />
              {formatTimer(remaining)}
              {pausedAt ? (
                <span className="font-sans text-xs">tạm dừng</span>
              ) : (
                urgent && <span className="max-sm:sr-only font-sans text-xs">sắp hết giờ</span>
              )}
            </span>
          ) : (
            <button
              type="button"
              aria-pressed={!session.hideClock}
              aria-label={session.hideClock ? 'Hiện đồng hồ đếm xuôi' : 'Ẩn đồng hồ đếm xuôi'}
              onClick={() => onChange({ ...session, hideClock: !session.hideClock })}
              className="nb-btn nb-btn-soft px-3 text-sm"
            >
              {session.hideClock ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              <span>Không bấm giờ</span>
              {!session.hideClock && (
                <span className="font-mono tabular-nums">{formatTimer(spent)}</span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onPause(settle())}
            className="nb-btn nb-btn-soft px-3 text-sm"
          >
            <span aria-hidden="true">⏸️</span>
            Dừng &amp; Lưu bài
          </button>
          <button
            type="button"
            onClick={() => dialogRef.current?.showModal()}
            className="nb-btn nb-btn-primary px-4 sm:px-5 text-sm"
          >
            Nộp bài
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_196px] lg:grid-cols-[minmax(0,1fr)_272px] gap-4 lg:gap-5 items-start">
        <article
          ref={articleRef}
          className={`scroll-mt-[150px] nb-card ${question ? getSubjectCardTone(question.subject) : ''} p-4 sm:p-6 space-y-5`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
            <h1 className="text-base font-bold">
              Câu <span className="font-mono tabular-nums">{idx + 1}</span>
              <span className="ml-2 text-sm font-normal text-ink-muted">
                {groups.find((g) => idx >= g.from && idx <= g.to)?.label}
              </span>
            </h1>
            {passageRange && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                Chung ngữ liệu:
                {Array.from({ length: passageRange.to - passageRange.from + 1 }, (_, k) => {
                  const target = passageRange.from + k;
                  return (
                    <button
                      key={target}
                      type="button"
                      aria-current={target === idx ? 'step' : undefined}
                      aria-label={`Câu ${target + 1}`}
                      onClick={() => goTo(target)}
                      className={`nb-btn font-mono text-sm ${
                        target === idx ? 'nb-btn-yellow' : 'nb-btn-soft'
                      }`}
                    >
                      {target + 1}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {question ? (
            // Chia cột theo bề rộng thật của thẻ câu hỏi: iPad ngang còn sidebar và bảng câu hỏi nên
            // luôn xếp dọc, chỉ màn hình rộng mới đủ chỗ cho hai cột
            <div className="@container">
              <div
                className={
                  hasAside
                    ? `grid grid-cols-1 gap-5 items-start ${splitable ? '@4xl:grid-cols-2' : ''}`
                    : ''
                }
              >
                {hasAside && (
                  // key theo nhóm: đổi câu trong cùng ngữ liệu thì giữ nguyên chỗ đang cuộn
                  <section
                    key={`aside-${question.passageGroup ?? question.id}`}
                    aria-label={hasPassage ? 'Ngữ liệu và hình' : 'Hình của câu hỏi'}
                    tabIndex={0}
                    className="min-w-0 space-y-3 @4xl:sticky @4xl:top-[150px] @4xl:max-h-[calc(100dvh-260px)] @4xl:overflow-y-auto"
                  >
                    {hasPassage && (
                      <div className="max-h-[42dvh] overflow-y-auto @4xl:max-h-none @4xl:overflow-visible">
                        <PassageBlock question={question} />
                      </div>
                    )}
                    {/* Khi xếp dọc, câu nhiều hình không được đẩy đề bài xuống quá xa */}
                    <div className="max-h-[42dvh] overflow-y-auto @4xl:max-h-none @4xl:overflow-visible">
                      <QuestionFigures ids={question.imageIds} label="Hình của câu hỏi" />
                    </div>
                  </section>
                )}
                <QuestionAnswerForm
                  key={question.id}
                  question={question}
                  answer={session.answers[id] ?? {}}
                  onChange={(answer: ArenaAnswer) =>
                    onChange({ ...session, answers: { ...session.answers, [id]: answer } })
                  }
                  revealed={checked}
                  hidePassage
                  hideFigures
                  scoring="vsat"
                />
              </div>
            </div>
          ) : (
            <p className="text-sm text-ink-muted">Câu này đã bị xóa khỏi ngân hàng đề.</p>
          )}

          {question && result && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CheckResult
                  correct={result.correct}
                  points={scoreVsatQuestion(question, answer)}
                  detail={result.detail}
                  note={
                    question.format === 'match' && question.pairs?.length
                      ? `mỗi cặp đúng ${formatPoints(VSAT_POINTS_PER_QUESTION / question.pairs.length)}đ`
                      : ''
                  }
                />
                {timed && (
                  <button
                    type="button"
                    aria-pressed={pausedAt !== undefined}
                    onClick={toggleClock}
                    className="nb-btn nb-btn-soft px-3 text-sm"
                  >
                    {pausedAt ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                    {pausedAt ? 'Chạy tiếp đồng hồ' : 'Tạm dừng đồng hồ để đọc'}
                  </button>
                )}
              </div>
              {explanation}
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-[auto_1fr_auto] gap-2 pt-4 border-t border-line">
            <button
              type="button"
              disabled={idx === 0}
              onClick={() => goTo(idx - 1)}
              className="nb-btn nb-btn-soft px-4 text-sm disabled:opacity-45"
            >
              <ArrowLeft className="w-4 h-4" />
              Câu trước
            </button>
            <div className="flex flex-wrap justify-center gap-2 max-lg:order-last max-lg:col-span-2 max-lg:[&>button]:flex-1 [&>button]:whitespace-nowrap">
              {session.allowCheck && question && !checked && (
                <button
                  type="button"
                  onClick={checkCurrent}
                  className="nb-btn nb-btn-yellow px-3 text-sm"
                >
                  <span aria-hidden="true">✅</span>
                  Kiểm tra câu này
                </button>
              )}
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
                {flagged ? 'Đã cắm cờ, bấm để gỡ' : 'Cắm cờ xem lại'}
              </button>
            </div>
            <button
              type="button"
              disabled={idx === total - 1}
              onClick={() => goTo(idx + 1)}
              className="nb-btn nb-btn-primary px-4 text-sm disabled:opacity-45"
            >
              Câu tiếp
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </article>

        <aside className="md:sticky md:top-[146px] md:max-h-[calc(100dvh-162px)] md:overflow-y-auto nb-card-sm p-3">
          <h2 className="text-sm font-bold px-1 mb-2">Bảng câu hỏi</h2>
          <QuestionPalette
            currentIdx={idx}
            onSelect={goTo}
            groups={groups}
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
        className="m-auto w-[min(92vw,440px)] rounded-lg border border-line bg-surface text-ink p-5 backdrop:bg-scrim"
      >
        <h2 id="submit-exam-title" className="text-lg font-bold">
          Nộp bài thi?
        </h2>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            ['Đã làm', answered],
            ['Chưa làm', todo],
            ['Làm dở', partial],
          ].map(([label, value]) => (
            <div key={label} className="rounded-md bg-canvas border border-line py-2">
              <dt className="text-xs text-ink-muted">{label}</dt>
              <dd className="font-mono text-xl font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm">
          {todo + partial > 0
            ? `Còn ${todo + partial} câu chưa trả lời đủ, các câu này sẽ mất điểm.`
            : 'Bạn đã trả lời đủ tất cả các câu.'}
          {session.flagged.length > 0 && ` Có ${session.flagged.length} câu đang cắm cờ.`} Nộp rồi thì
          không sửa được đáp án.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {firstOpen >= 0 && (
            <button
              type="button"
              onClick={() => closeAndGo(firstOpen)}
              className="nb-btn nb-btn-soft px-3 text-sm"
            >
              Tới câu {firstOpen + 1} chưa xong
            </button>
          )}
          {session.flagged.length > 0 && (
            <button
              type="button"
              onClick={() =>
                closeAndGo(session.questionIds.findIndex((q) => session.flagged.includes(q)))
              }
              className="nb-btn nb-btn-soft px-3 text-sm"
            >
              Tới câu cắm cờ
            </button>
          )}
        </div>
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
            onClick={() => onFinish(settleRunning())}
            className="nb-btn nb-btn-primary px-4 text-sm"
          >
            Nộp bài
          </button>
        </div>
      </dialog>
    </div>
  );
};

const CheckResult: React.FC<{
  correct: boolean;
  points: number;
  detail: string;
  note: string;
}> = ({ correct, points, detail, note }) => (
  <p
    role="status"
    className={`flex-1 basis-60 px-4 py-3 rounded-lg border text-base font-bold ${
      correct
        ? 'bg-success-soft border-success text-success-ink'
        : 'bg-danger-soft border-danger text-danger-ink'
    }`}
  >
    {correct ? '✓ Chính xác' : '✕ Chưa trọn điểm'}:{' '}
    <span className="font-mono tabular-nums">
      {formatPoints(points)}/{VSAT_POINTS_PER_QUESTION}đ
    </span>
    <span className="block text-sm font-normal">
      {detail}
      {note && ` (${note})`}. Đáp án câu này đã khóa.
    </span>
  </p>
);
