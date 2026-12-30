import React, { useMemo, useRef, useState } from 'react';
import { History, Hourglass, Play, Timer } from 'lucide-react';
import type { ArenaQuestion, ExamDraft } from '../../types/b00';
import {
  FORMAT_FILTERS,
  FORMAT_LABELS,
  SUBJECT_FILTERS,
  type ArenaPreset,
  type FormatFilter,
  type SubjectFilter,
} from '../../data/arenaPresets';
import { formatTimer } from '../../utils/arenaHelpers';
import { formatVnDateTime } from '../../utils/dateFormat';
import { BANK_EXAM_ID, countDraftAnswered } from '../../utils/examDrafts';
import type { HistoryRow } from '../../utils/examAttempts';
import { VSAT_PARTS, formatPoints } from '../../utils/vsatScoring';
import { SubjectBadge } from '../SubjectBadge';
import type { ExamSet } from './AddExamPanel';
import { DocxImageMatcher } from './DocxImageMatcher';

const MAX_MINUTES = 240;
const RECENT_ATTEMPTS = 5;
/** Giá trị của ô chọn đề khi thi lại đúng bộ câu của một lượt cũ. */
const RETAKE_SOURCE = '__retake__';

/** Gắn ảnh tách từ file Word vào các câu của một đề đã lưu. */
export type AttachImages = (title: string, apply: (q: ArenaQuestion) => ArenaQuestion) => void;

interface ExamSetupProps {
  preset?: ArenaPreset;
  questions: ArenaQuestion[];
  examSets: ExamSet[];
  history: HistoryRow[];
  onDeleteExam: (title: string) => void;
  onAttachImages: AttachImages;
  onReview: (id: string) => void;
  onOpenHistory: () => void;
  /** Bài làm dở, bản lưu gần nhất đứng đầu. */
  drafts: ExamDraft[];
  /** Mở sẵn đề của bản nháp này. */
  focusDraftId?: string;
  onResume: (draft: ExamDraft) => void;
  /** Bản nháp cũ của cùng đề bị thay thế. */
  onStart: (exam: ExamStart) => void;
}

export interface ExamStart {
  examId: string;
  picked: ArenaQuestion[];
  title: string;
  /** null: tự luyện, không bấm giờ. */
  minutes: number | null;
  allowCheck: boolean;
}

function getSetId(set: ExamSet): string {
  return set.id ?? `title:${set.title}`;
}

function describeDraftClock(draft: ExamDraft): string {
  return draft.remainingSeconds === null
    ? `Đã làm ${formatTimer(draft.elapsedSeconds)}`
    : `Còn ${formatTimer(draft.remainingSeconds)}`;
}

function shuffle<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const ExamSetup: React.FC<ExamSetupProps> = ({
  preset,
  questions,
  examSets,
  history,
  onDeleteExam,
  onAttachImages,
  onReview,
  onOpenHistory,
  drafts,
  focusDraftId,
  onResume,
  onStart,
}) => {
  // Vào từ checklist có sẵn môn/dạng thì rút từ ngân hàng, còn lại mở đề mới nạp nhất
  // null: máy chưa có đề nào lúc mở, chờ Cloud Sync tải về rồi tự chọn đề mới nhất
  const [pickedTitle, setExamTitle] = useState<string | null>(() => {
    const focused = examSets.find((s) => getSetId(s) === focusDraftId);
    if (focused) return focused.title;
    if (focusDraftId === BANK_EXAM_ID) return '';
    if (preset?.retake) return RETAKE_SOURCE;
    return preset ? (preset.examTitle ?? '') : (examSets[0]?.title ?? null);
  });
  // Đề đang chọn có thể vừa bị xóa, ở đây hoặc trên máy khác
  const examTitle =
    pickedTitle === '' ||
    pickedTitle === RETAKE_SOURCE ||
    (pickedTitle !== null && examSets.some((s) => s.title === pickedTitle))
      ? pickedTitle
      : (examSets[0]?.title ?? '');
  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const restartDialogRef = useRef<HTMLDialogElement>(null);
  const [subject, setSubject] = useState<SubjectFilter>(preset?.subject ?? 'Tất cả');
  const [format, setFormat] = useState<FormatFilter>(preset?.format ?? 'Tất cả');
  const [countInput, setCountInput] = useState('');
  // Đề đang làm dở thì mở sẵn chế độ của bài đó, để làm lại từ đầu không bị đổi chế độ
  const focusDraft = drafts.find((d) => d.examId === focusDraftId);
  const [timed, setTimed] = useState(focusDraft?.mode !== 'untimed');
  const [minutesInput, setMinutesInput] = useState('');
  const [checkWhenTimed, setCheckWhenTimed] = useState(
    focusDraft?.mode === 'timed' && focusDraft.allowCheck
  );
  const [checkWhenUntimed, setCheckWhenUntimed] = useState(
    focusDraft?.mode !== 'untimed' || focusDraft.allowCheck
  );
  const allowCheck = timed ? checkWhenTimed : checkWhenUntimed;

  const byId = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);
  const retakeQuestions = useMemo(() => {
    return (preset?.retake?.questionIds ?? []).flatMap((id) => byId.get(id) ?? []);
  }, [preset, byId]);
  const retake = examTitle === RETAKE_SOURCE ? preset?.retake : undefined;
  const sourceTitle = retake ? retake.title : examTitle;
  const source = retake
    ? retakeQuestions
    : questions.filter((q) => !examTitle || q.examTitle === examTitle);
  // Lượt cũ chỉ thi một phần đề thì không dùng thời gian mặc định của cả đề
  const examSet = examSets.find(
    (s) =>
      s.title === sourceTitle &&
      (!retake ||
        (s.count === source.length && source.every((q) => q.examTitle === sourceTitle)))
  );
  const deletable = retake ? undefined : examSet;
  const examId = examSet
    ? getSetId(examSet)
    : retake
      ? `retake:${retake.title}`
      : BANK_EXAM_ID;
  // Đề của bản nháp có thể chưa tải về máy này hoặc đã bị xóa
  const usableDrafts = drafts.filter((d) => d.questionIds.some((id) => byId.has(id)));
  const draft = usableDrafts.find((d) => d.examId === examId);
  const otherDrafts = usableDrafts.filter((d) => d !== draft);
  const fixedOrder = Boolean(retake || examSet);
  const pool = source.filter(
    (q) =>
      (subject === 'Tất cả' || q.subject === subject) &&
      (format === 'Tất cả' || q.format === format)
  );
  // Đề đã nạp thì thi trọn đề theo thứ tự gốc; ngân hàng chung thì rút ngẫu nhiên
  const defaultCount = fixedOrder ? pool.length : Math.min(20, pool.length);
  const count = Math.max(1, Math.min(pool.length, Math.round(Number(countInput)) || defaultCount));
  const isWholeSet = examSet !== undefined && count === examSet.count;
  const defaultMinutes = isWholeSet ? examSet.minutes : Math.max(5, Math.ceil((count * 90) / 60));
  const minutes = Math.max(
    1,
    Math.min(MAX_MINUTES, Math.round(Number(minutesInput)) || defaultMinutes)
  );

  const start = () => {
    const keepOrder = fixedOrder && count === pool.length;
    const picked = keepOrder ? pool : shuffle(pool).slice(0, count);
    const partOrder = (q: ArenaQuestion) => VSAT_PARTS.findIndex((p) => p.format === q.format);
    onStart({
      examId,
      picked: keepOrder ? picked : [...picked].sort((a, b) => partOrder(a) - partOrder(b)),
      title: sourceTitle || (subject === 'Tất cả' ? 'Đề tổng hợp B00' : `Đề ${subject}`),
      minutes: timed ? minutes : null,
      allowCheck,
    });
  };

  const pickSource = (title: string) => {
    setExamTitle(title);
    setSubject('Tất cả');
    setFormat('Tất cả');
    setCountInput('');
    setMinutesInput('');
    const set = examSets.find((s) => s.title === title);
    const saved = drafts.find((d) => d.examId === (set ? getSetId(set) : title || BANK_EXAM_ID));
    if (saved) {
      setTimed(saved.mode === 'timed');
      (saved.mode === 'timed' ? setCheckWhenTimed : setCheckWhenUntimed)(saved.allowCheck);
    }
  };

  const deleteSelected = () => {
    deleteDialogRef.current?.close();
    if (!deletable) return;
    onDeleteExam(deletable.title);
    pickSource(examSets.find((s) => s.title !== deletable.title)?.title ?? '');
  };

  const field = 'w-full px-3 rounded-md border border-line bg-surface text-sm';
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <section className="lg:col-span-7 nb-card p-4 sm:p-6 space-y-5">
        <h2 className="text-lg font-bold">Phòng thi V-SAT</h2>

        <div className="flex flex-wrap items-end gap-3">
          <label className="block flex-1 min-w-[min(100%,16rem)] space-y-1.5">
            <span className="text-sm font-semibold">Đề thi</span>
            <select value={examTitle} onChange={(e) => pickSource(e.target.value)} className={field}>
              {preset?.retake && (
                <option value={RETAKE_SOURCE}>
                  Làm lại: {preset.retake.title} ({retakeQuestions.length} câu)
                </option>
              )}
              {examSets.map((s) => (
                <option key={s.title} value={s.title}>
                  {s.title} ({s.count} câu)
                </option>
              ))}
              <option value="">Rút ngẫu nhiên từ ngân hàng ({questions.length} câu)</option>
            </select>
          </label>
          <DocxImageMatcher
            key={deletable?.title ?? ''}
            questions={deletable ? source : []}
            onApply={(apply) => deletable && onAttachImages(deletable.title, apply)}
          />
          <button
            type="button"
            disabled={!deletable}
            onClick={() => deleteDialogRef.current?.showModal()}
            className="nb-btn nb-btn-soft min-h-[44px] px-4 text-sm !text-danger-ink disabled:opacity-50"
          >
            <span aria-hidden="true">🗑️</span>
            Xóa đề đang chọn
          </button>
        </div>
        <dialog
          ref={deleteDialogRef}
          aria-labelledby="delete-exam-title"
          className="m-auto w-[min(92vw,480px)] rounded-lg border border-line bg-surface text-ink p-5 backdrop:bg-scrim"
        >
          <h2 id="delete-exam-title" className="text-lg font-bold">
            Xóa đề này?
          </h2>
          <p className="mt-2 text-sm font-semibold [overflow-wrap:anywhere]">
            {deletable?.title} ({deletable?.count} câu)
          </p>
          <p className="mt-2 text-sm text-ink-muted">
            Toàn bộ câu hỏi và lịch ôn của đề sẽ bị xóa, không hoàn tác được. Nếu đang dùng Cloud Sync,
            đề cũng bị xóa trên Cloud và các máy khác. Điểm trong Lịch sử làm bài vẫn được giữ.
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => deleteDialogRef.current?.close()}
              className="nb-btn nb-btn-soft px-4 text-sm"
            >
              Giữ lại
            </button>
            <button
              type="button"
              onClick={deleteSelected}
              className="nb-btn !bg-danger !border-danger !text-white px-4 text-sm"
            >
              Xóa đề
            </button>
          </div>
        </dialog>

        {draft && (
          <section
            aria-label="Bài đang làm dở"
            className="rounded-lg border-2 border-warn bg-warn-soft p-4 space-y-3"
          >
            <div>
              <p className="text-base font-bold text-warn-ink">
                Đang làm dở:{' '}
                <span className="font-mono tabular-nums">
                  {countDraftAnswered(draft, byId)}/{draft.questionIds.length}
                </span>{' '}
                câu · <span className="tabular-nums">{describeDraftClock(draft)}</span>
              </p>
              <p className="mt-1 text-sm text-ink">
                {examId === BANK_EXAM_ID && `${draft.title}. `}
                Đang ở câu {draft.currentQuestionIndex + 1}, lưu lúc{' '}
                {formatVnDateTime(Date.parse(draft.updatedAt))}.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onResume(draft)}
                className="nb-btn nb-btn-primary px-4 text-sm"
              >
                <span aria-hidden="true">▶️</span>
                Tiếp tục làm bài
              </button>
              <button
                type="button"
                disabled={pool.length === 0}
                onClick={() => restartDialogRef.current?.showModal()}
                className="nb-btn nb-btn-soft px-4 text-sm disabled:opacity-50"
              >
                <span aria-hidden="true">🔄</span>
                Xóa nháp &amp; Làm lại từ đầu
              </button>
            </div>
          </section>
        )}
        <dialog
          ref={restartDialogRef}
          aria-labelledby="restart-exam-title"
          className="m-auto w-[min(92vw,480px)] rounded-lg border border-line bg-surface text-ink p-5 backdrop:bg-scrim"
        >
          <h2 id="restart-exam-title" className="text-lg font-bold">
            Xóa bài làm dở và làm lại?
          </h2>
          <p className="mt-2 text-sm">
            Đáp án đã chọn trong bài làm dở sẽ mất, không hoàn tác được. Bài mới có {count} câu,{' '}
            {timed ? `${minutes} phút` : 'không bấm giờ'}.
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => restartDialogRef.current?.close()}
              className="nb-btn nb-btn-soft px-4 text-sm"
            >
              Giữ bài làm dở
            </button>
            <button
              type="button"
              onClick={start}
              className="nb-btn !bg-danger !border-danger !text-white px-4 text-sm"
            >
              Xóa nháp &amp; Làm lại
            </button>
          </div>
        </dialog>

        <div className="rounded-lg border border-line">
          <div className="px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line">
            <span className="font-semibold min-w-0">{sourceTitle || 'Đề rút ngẫu nhiên'}</span>
            {examSet?.subject ? (
              <SubjectBadge subject={examSet.subject} />
            ) : (
              subject !== 'Tất cả' && <SubjectBadge subject={subject} />
            )}
            <span className="text-sm text-ink-muted tabular-nums">{count} câu</span>
          </div>
          {isWholeSet && (
            <dl className="grid grid-cols-2 sm:grid-cols-4 divide-line max-sm:divide-y sm:divide-x">
              {VSAT_PARTS.map((p) => (
                <div key={p.format} className="px-4 py-3">
                  <dt className="text-xs text-ink-muted">
                    Phần {p.roman}: {p.name}
                  </dt>
                  <dd className="font-mono text-lg font-bold tabular-nums">
                    {pool.filter((q) => q.format === p.format).length} câu
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {retake && retakeQuestions.length < retake.questionIds.length && (
          <p className="text-sm text-warn-ink">
            Máy này chỉ còn {retakeQuestions.length}/{retake.questionIds.length} câu của lượt cũ, nên
            điểm lần này không so sánh trực tiếp được.
          </p>
        )}

        <details open={!fixedOrder} className="group">
          <summary className="min-h-[44px] flex items-center text-sm font-semibold cursor-pointer text-primary-ink">
            {fixedOrder ? 'Chỉ thi một phần của đề' : 'Chọn môn, dạng và số câu'}
          </summary>
          <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-4">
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
          </div>
        </details>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold mb-2">Thời gian</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TimingOption
              checked={timed}
              onSelect={() => setTimed(true)}
              icon={<Timer />}
              title="Bấm giờ thi thật"
              note="Đếm ngược, hết giờ tự nộp bài. Đồng hồ vẫn chạy khi chuyển tab; muốn nghỉ thì bấm Dừng & Lưu bài."
            />
            <TimingOption
              checked={!timed}
              onSelect={() => setTimed(false)}
              icon={<Hourglass />}
              title="Không bấm giờ (Tự luyện)"
              note="Đếm xuôi khi đang mở bài, ẩn tab thì dừng. Ẩn được đồng hồ, không tự nộp bài."
            />
          </div>
          {timed && (
            <label className="flex flex-wrap items-center gap-3 text-sm">
              <span className="font-semibold">Số phút làm bài</span>
              <input
                type="number"
                min={1}
                max={MAX_MINUTES}
                value={minutesInput}
                placeholder={String(defaultMinutes)}
                onChange={(e) => setMinutesInput(e.target.value)}
                className="w-28 px-3 rounded-md border border-line-strong bg-surface font-mono text-base"
              />
              {isWholeSet && (
                <span className="text-ink-muted">Mặc định của đề: {examSet.minutes} phút</span>
              )}
            </label>
          )}
        </fieldset>

        <label className="flex items-center gap-3 min-h-[44px] p-4 rounded-lg border border-line cursor-pointer">
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-semibold">Cho phép xem đáp án ngay từng câu</span>
            <span className="block text-xs text-ink-muted mt-0.5">
              Mỗi câu có nút Kiểm tra: chấm và mở lời giải ngay, sau đó câu bị khóa.
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={allowCheck}
            onChange={(e) =>
              (timed ? setCheckWhenTimed : setCheckWhenUntimed)(e.target.checked)
            }
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className="relative w-12 h-7 shrink-0 rounded-full border border-line-strong bg-sunken transition-colors peer-checked:bg-primary peer-checked:border-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary-ink peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface after:absolute after:top-0.5 after:left-0.5 after:w-[22px] after:h-[22px] after:rounded-full after:border after:border-line-strong after:bg-surface after:transition-transform peer-checked:after:translate-x-5"
          />
          <span aria-hidden="true" className="w-8 text-sm font-semibold">
            {allowCheck ? 'Bật' : 'Tắt'}
          </span>
        </label>

        <button
          type="button"
          disabled={pool.length === 0}
          onClick={() => (draft ? restartDialogRef.current?.showModal() : start())}
          className="nb-btn nb-btn-primary w-full px-5 text-base disabled:opacity-50"
        >
          <Play className="w-4 h-4" />
          {pool.length === 0
            ? 'Không có câu nào khớp lựa chọn'
            : timed
              ? `Vào thi: ${count} câu trong ${minutes} phút`
              : `Tự luyện ${count} câu, không bấm giờ`}
        </button>
        <p className="text-sm text-ink-muted">
          {allowCheck
            ? 'Điểm cả bài hiện sau khi nộp. Tra công thức bị khóa tới lúc đó.'
            : 'Điểm và lời giải chỉ hiện sau khi nộp. Tra công thức bị khóa tới lúc đó.'}
        </p>
      </section>

      <section className="lg:col-span-5 nb-card p-4 sm:p-6 space-y-3">
        {otherDrafts.length > 0 && (
          <div className="pb-3 border-b border-line">
            <h2 className="text-base font-bold">Bài làm dở khác</h2>
            <ul className="divide-y divide-line">
              {otherDrafts.map((d) => (
                <li key={d.examId} className="py-3 flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{d.title}</span>
                    <span className="block text-xs text-ink-muted">
                      {countDraftAnswered(d, byId)}/{d.questionIds.length} câu ·{' '}
                      {describeDraftClock(d)}
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Tiếp tục làm bài ${d.title}`}
                    onClick={() => onResume(d)}
                    className="nb-btn nb-btn-soft px-3 text-sm shrink-0"
                  >
                    Tiếp tục
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <h2 className="text-base font-bold flex items-center gap-2">
          <History className="w-4 h-4" aria-hidden="true" />
          Bài đã làm
        </h2>
        {history.length === 0 ? (
          <p className="text-sm text-ink-muted">
            Chưa có bài nào. Sau khi nộp, bài thi nằm ở đây để xem lại hoặc che đáp án làm lại.
          </p>
        ) : (
          <>
          <ul className="divide-y divide-line">
            {history.slice(0, RECENT_ATTEMPTS).map(({ attempt: a, no, score150 }) => {
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => onReview(a.id)}
                    className="w-full py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:text-primary-ink"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">
                        {a.title} <span className="font-normal text-ink-muted">(Lần {no})</span>
                      </span>
                      <span className="block text-xs text-ink-muted">
                        {formatVnDateTime(a.finishedAt)}, làm trong {formatTimer(a.usedSec)}
                      </span>
                    </span>
                    <span className="font-mono text-sm font-bold tabular-nums shrink-0">
                      {score150 !== null
                        ? `${formatPoints(score150)}/150`
                        : `${formatPoints(a.score)}/${a.questionIds.length}`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={onOpenHistory}
            className="nb-btn nb-btn-soft w-full px-4 text-sm"
          >
            Xem tất cả {history.length} lượt trong Lịch sử làm bài
          </button>
          </>
        )}
      </section>
    </div>
  );
};

const TimingOption: React.FC<{
  checked: boolean;
  onSelect: () => void;
  icon: React.ReactElement;
  title: string;
  note: string;
}> = ({ checked, onSelect, icon, title, note }) => (
  <label
    className={`flex items-start gap-3 p-4 rounded-lg border cursor-pointer ${
      checked ? 'bg-selected border-primary-ink' : 'bg-surface border-line hover:border-line-strong'
    }`}
  >
    <input
      type="radio"
      name="exam-timing"
      checked={checked}
      onChange={onSelect}
      className="mt-1 w-5 h-5 shrink-0 accent-(--primary)"
    />
    <span className="min-w-0">
      <span className="flex items-center gap-2 text-sm font-semibold [&>svg]:w-4 [&>svg]:h-4">
        {title}
        {React.cloneElement(icon as React.ReactElement<{ 'aria-hidden'?: boolean }>, {
          'aria-hidden': true,
        })}
      </span>
      <span className="block text-xs text-ink-muted mt-0.5">{note}</span>
    </span>
  </label>
);
