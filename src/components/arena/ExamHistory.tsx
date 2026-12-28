import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Equal,
  Eye,
  EyeOff,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { ArenaQuestion, ExamAttempt, ExamJournal } from '../../types/b00';
import { SUBJECT_FILTERS, type SubjectFilter } from '../../data/arenaPresets';
import { formatTimer } from '../../utils/arenaHelpers';
import { formatVnDateTime } from '../../utils/dateFormat';
import { describeDelta, getLostQuestionIds, type HistoryRow } from '../../utils/examAttempts';
import { buildJournalEntry } from '../../utils/examDebrief';
import { loadReviewSpot, saveReviewSpot, type ReviewSpot } from '../../utils/examSession';
import { normalizeSearchText } from '../../utils/textHelpers';
import { VSAT_PARTS, formatPoints } from '../../utils/vsatScoring';
import { SubjectBadge } from '../SubjectBadge';
import { describeAttempt } from './ExamMode';
import { ExamReport, type DebriefActions } from './ExamReport';
import type { QuestionActions } from './ExplanationCard';
import { ScoreTrend } from './ScoreTrend';

const PAGE_SIZE = 10;
/** Nhiều hơn thì nhãn điểm chen nhau trên iPad dọc. */
const TREND_ATTEMPTS = 10;

const MODE_FILTERS = ['Tất cả', 'Bấm giờ', 'Tự luyện'] as const;
type ModeFilter = (typeof MODE_FILTERS)[number];

interface ExamHistoryProps extends QuestionActions, DebriefActions {
  /** Lượt mới nhất đứng đầu. */
  rows: HistoryRow[];
  byId: Map<string, ArenaQuestion>;
  journal: ExamJournal;
  /** Đang có bài thi chưa nộp: khóa để không xem được đáp án cũ. */
  locked: boolean;
  onOpenExams: () => void;
  onRetake: (attempt: ExamAttempt) => void;
  onDelete: (id: string) => void;
}

function average(values: number[]): string {
  return values.length > 0
    ? formatPoints(values.reduce((sum, v) => sum + v, 0) / values.length)
    : '–';
}

/** Lịch sử làm bài: lọc, so sánh giữa các lần, xem lại và làm lại. */
export const ExamHistory: React.FC<ExamHistoryProps> = ({
  rows,
  byId,
  journal,
  locked,
  onOpenExams,
  onRetake,
  onDelete,
  ...actions
}) => {
  const [subject, setSubject] = useState<SubjectFilter>('Tất cả');
  const [mode, setMode] = useState<ModeFilter>('Tất cả');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [reviewId, setReviewId] = useState<string | null>(() => {
    const spot = loadReviewSpot();
    return spot?.from === 'history' ? spot.attemptId : null;
  });
  const [dialog, setDialog] = useState<{ kind: 'retake' | 'delete'; row: HistoryRow } | null>(null);
  const listScrollRef = useRef<number | null>(null);

  // Đóng báo cáo thì trở về đúng chỗ đang xem trong danh sách
  useEffect(() => {
    if (reviewId !== null || listScrollRef.current === null) return;
    window.scrollTo({ top: listScrollRef.current });
    listScrollRef.current = null;
  }, [reviewId]);

  const review = rows.find((r) => r.attempt.id === reviewId);
  const reviewEntry = useMemo(
    () => review && (journal[review.attempt.id] ?? buildJournalEntry(review.attempt, byId)),
    [review, journal, byId]
  );

  const openReview = (
    row: HistoryRow,
    spot: Partial<ReviewSpot> = {}
  ) => {
    saveReviewSpot({
      attemptId: row.attempt.id,
      tab: 'summary',
      filter: 'all',
      questionId: '',
      from: 'history',
      ...spot,
    });
    listScrollRef.current = window.scrollY;
    setReviewId(row.attempt.id);
    window.scrollTo({ top: 0 });
  };

  if (locked) {
    return (
      <section className="nb-card p-6 space-y-3">
        <p className="text-sm">
          Bạn đang có bài thi chưa nộp. Nộp bài xong thì lịch sử và đáp án các lần trước sẽ mở lại.
        </p>
        <button type="button" onClick={onOpenExams} className="nb-btn nb-btn-primary px-4 text-sm">
          Về bài đang thi
        </button>
      </section>
    );
  }

  if (review && reviewEntry) {
    return (
      <ExamReport
        key={review.attempt.id}
        attempt={review.attempt}
        entry={reviewEntry}
        byId={byId}
        subtitle={describeAttempt(review)}
        backLabel="Về lịch sử làm bài"
        onBack={() => {
          saveReviewSpot(null);
          setReviewId(null);
        }}
        {...actions}
      />
    );
  }

  if (rows.length === 0) {
    return (
      <section className="nb-card p-6 space-y-3">
        <p className="text-sm">
          Chưa có lượt làm bài nào. Nộp bài ở phòng thi, có bấm giờ hay tự luyện, thì bài làm được
          lưu ở đây.
        </p>
        <button type="button" onClick={onOpenExams} className="nb-btn nb-btn-primary px-4 text-sm">
          Vào phòng thi V-SAT
        </button>
      </section>
    );
  }

  const needle = normalizeSearchText(query);
  const filtered = rows.filter(
    (r) =>
      (subject === 'Tất cả' || r.subject === subject) &&
      (mode === 'Tất cả' || (r.attempt.timed !== false) === (mode === 'Bấm giờ')) &&
      (!needle || normalizeSearchText(r.attempt.title).includes(needle))
  );
  const visible = filtered.slice(0, limit);
  const siblingsOf = (row: HistoryRow) => rows.filter((r) => r.examKey === row.examKey);
  /** Bảng so sánh chỉ gắn vào lượt đầu tiên hiện ra của mỗi đề. */
  const isFirstOfExam = (row: HistoryRow) =>
    visible.find((r) => r.examKey === row.examKey) === row;

  return (
    <div className="space-y-4">
      <section aria-label="Bộ lọc" className="nb-card p-4 flex flex-wrap items-end gap-x-6 gap-y-4">
        <FilterGroup
          label="Môn"
          options={SUBJECT_FILTERS}
          value={subject}
          onChange={(v) => {
            setSubject(v);
            setLimit(PAGE_SIZE);
          }}
        />
        <FilterGroup
          label="Chế độ"
          options={MODE_FILTERS}
          value={mode}
          onChange={(v) => {
            setMode(v);
            setLimit(PAGE_SIZE);
          }}
        />
        <label className="flex-1 basis-56 min-w-0 space-y-1.5">
          <span className="block text-sm font-semibold">Tìm theo tên đề</span>
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE_SIZE);
            }}
            className="w-full px-3 rounded-md border border-line-strong bg-surface text-base"
          />
        </label>
      </section>

      {filtered.length === 0 ? (
        <section className="nb-card p-6 space-y-3">
          <p className="text-sm">Không có lượt làm bài nào khớp bộ lọc.</p>
          <button
            type="button"
            onClick={() => {
              setSubject('Tất cả');
              setMode('Tất cả');
              setQuery('');
            }}
            className="nb-btn nb-btn-soft px-4 text-sm"
          >
            Bỏ lọc
          </button>
        </section>
      ) : (
        <>
          <Overview rows={filtered} />
          <ul className="nb-card divide-y divide-line">
            {visible.map((row) => {
              const siblings = siblingsOf(row);
              return (
                <HistoryItem
                  key={row.attempt.id}
                  row={row}
                  siblings={siblings.length > 1 && isFirstOfExam(row) ? siblings : []}
                  onReview={() => openReview(row)}
                  onRetake={() => setDialog({ kind: 'retake', row })}
                  onDelete={() => setDialog({ kind: 'delete', row })}
                />
              );
            })}
          </ul>
          {filtered.length > limit && (
            <button
              type="button"
              onClick={() => setLimit((n) => n + PAGE_SIZE)}
              className="nb-btn nb-btn-soft w-full px-4 text-sm"
            >
              Xem thêm {Math.min(PAGE_SIZE, filtered.length - limit)} lượt
            </button>
          )}
        </>
      )}

      {dialog?.kind === 'retake' && (
        <RetakeDialog
          row={dialog.row}
          lostCount={getLostQuestionIds(dialog.row.attempt, byId).length}
          onClose={() => setDialog(null)}
          onRetakeAll={() => onRetake(dialog.row.attempt)}
          onRetakeLost={() => {
            setDialog(null);
            openReview(dialog.row, { tab: 'questions', filter: 'lost', masked: true });
          }}
        />
      )}
      {dialog?.kind === 'delete' && (
        <HistoryDialog title="Xóa lượt làm bài này?" onClose={() => setDialog(null)}>
          <p className="mt-2 text-sm">
            {dialog.row.attempt.title}, {describeAttempt(dialog.row)}.
          </p>
          <p className="mt-2 text-sm">
            Bài làm, điểm và phần đúc kết của lượt này sẽ bị xóa trên mọi máy đã đồng bộ, không khôi
            phục được. Error Log và kế hoạch ôn đã lên lịch vẫn giữ nguyên.
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setDialog(null)}
              className="nb-btn nb-btn-soft px-4 text-sm"
            >
              Giữ lại
            </button>
            <button
              type="button"
              onClick={() => {
                onDelete(dialog.row.attempt.id);
                setDialog(null);
              }}
              className="nb-btn !bg-danger !border-danger !text-white px-4 text-sm"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              Xóa lượt này
            </button>
          </div>
        </HistoryDialog>
      )}
    </div>
  );
};

/* ---------- Bộ lọc & thống kê ---------- */

function FilterGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={`Lọc theo ${label.toLowerCase()}`} className="space-y-1.5">
      <span className="block text-sm font-semibold">{label}</span>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            data-subject={option}
            aria-pressed={value === option}
            onClick={() => onChange(option)}
            className={`nb-btn px-3 text-sm ${value === option ? 'nb-btn-yellow' : 'nb-btn-soft'}`}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

const Overview: React.FC<{ rows: HistoryRow[] }> = ({ rows }) => {
  const exams = new Set(rows.map((r) => r.examKey)).size;
  const scored = rows.flatMap((r) =>
    r.score150 === null
      ? []
      : [{ id: r.attempt.id, score150: r.score150, finishedAt: r.attempt.finishedAt }]
  );
  const scores10 = rows.flatMap((r) => (r.score10 === null ? [] : [r.score10]));
  return (
    <section
      aria-label="Tổng quan"
      className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-line border border-line rounded-lg overflow-hidden"
    >
      <div className="bg-surface p-4">
        <h2 className="text-sm font-semibold">Đề đã làm</h2>
        <p className="font-mono text-3xl font-bold tabular-nums">{exams}</p>
        <p className="text-sm text-ink-muted">{rows.length} lượt nộp bài</p>
      </div>
      <div className="bg-surface p-4">
        <h2 className="text-sm font-semibold">Điểm trung bình</h2>
        <p className="font-mono text-3xl font-bold tabular-nums">
          {average(scored.map((s) => s.score150))}
          <span className="text-sm font-normal text-ink-muted">/150</span>
        </p>
        <p className="font-mono text-lg font-semibold tabular-nums">
          {average(scores10)}
          <span className="text-sm font-normal text-ink-muted">/10</span>
        </p>
        {scores10.length < scored.length && (
          <p className="text-xs text-ink-muted">Thang 10 không tính đề trộn nhiều môn</p>
        )}
      </div>
      <div className="col-span-2 bg-surface p-4 space-y-1">
        <h2 className="text-sm font-semibold">Xu hướng gần đây</h2>
        {scored.length > 1 ? (
          <ScoreTrend entries={scored.slice(0, TREND_ATTEMPTS).reverse()} />
        ) : (
          <p className="text-sm text-ink-muted">Cần ít nhất 2 lượt làm bài để thấy xu hướng.</p>
        )}
      </div>
    </section>
  );
};

/* ---------- Một lượt làm bài ---------- */

const Delta: React.FC<{ row: HistoryRow }> = ({ row }) => {
  if (row.delta === null) return null;
  const Icon = row.delta > 0 ? ArrowUp : row.delta < 0 ? ArrowDown : Equal;
  const tone =
    row.delta > 0 ? 'text-success-ink' : row.delta < 0 ? 'text-danger-ink' : 'text-ink-muted';
  return (
    <p className={`inline-flex items-center gap-1 text-sm font-semibold ${tone}`}>
      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
      {describeDelta(row)}
    </p>
  );
};

const HistoryItem: React.FC<{
  row: HistoryRow;
  /** Mọi lần làm cùng đề; rỗng thì không hiện bảng so sánh. */
  siblings: HistoryRow[];
  onReview: () => void;
  onRetake: () => void;
  onDelete: () => void;
}> = ({ row, siblings, onReview, onRetake, onDelete }) => {
  const { attempt } = row;
  return (
    <li className="p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="flex-1 basis-64 min-w-0 space-y-1">
          <h3 className="text-base font-semibold [overflow-wrap:anywhere]">
            {attempt.title} <span className="nb-badge align-middle">Lần {row.no}</span>
          </h3>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
            {row.subject ? <SubjectBadge subject={row.subject} /> : <SubjectBadge subject="Nhiều môn" />}
            <span className="font-mono tabular-nums">{formatVnDateTime(attempt.finishedAt)}</span>
            <span>{attempt.questionIds.length} câu</span>
            <span>
              {attempt.timed !== false ? 'Bấm giờ' : 'Tự luyện'}, làm trong{' '}
              <span className="font-mono tabular-nums">{formatTimer(attempt.usedSec)}</span>
            </span>
          </p>
          {row.note && <p className="text-sm font-medium">Nhắc mình: {row.note}</p>}
        </div>
        <div className="sm:text-right">
          <p className="font-mono tabular-nums">
            {row.score150 === null ? (
              <span className="font-sans text-sm text-ink-muted">Bài cũ không còn điểm V-SAT</span>
            ) : (
              <>
                <strong className="text-xl">{formatPoints(row.score150)}</strong>/150
                {row.score10 !== null && (
                  <>
                    {' '}
                    → <strong className="text-xl">{formatPoints(row.score10)}</strong>/10
                  </>
                )}
                {row.rank && <span className="font-sans text-sm text-ink-muted"> ({row.rank})</span>}
              </>
            )}
          </p>
          <Delta row={row} />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!row.canReview}
          onClick={onReview}
          className="nb-btn nb-btn-primary px-3 text-sm disabled:opacity-50"
        >
          <Eye className="w-4 h-4" aria-hidden="true" />
          Xem lại bài làm
        </button>
        <button
          type="button"
          disabled={row.available === 0}
          onClick={onRetake}
          className="nb-btn nb-btn-soft px-3 text-sm disabled:opacity-50"
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
          Làm lại đề này
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="nb-btn nb-btn-soft !text-danger-ink px-3 text-sm sm:ml-auto"
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
          Xóa lượt này
        </button>
      </div>
      {row.available === 0 && (
        <p className="text-sm text-ink-muted">
          Máy này không có câu hỏi của đề (đã xóa hoặc nạp ở máy khác) nên không làm lại được
          {row.canReview && ', phần xem lại chỉ còn điểm và đúc kết'}.
        </p>
      )}

      {siblings.length > 0 && (
        <details>
          <summary className="min-h-[44px] flex items-center text-sm font-semibold text-primary-ink cursor-pointer">
            So sánh {siblings.length} lần làm đề này
          </summary>
          <CompareTable rows={siblings} currentId={attempt.id} />
        </details>
      )}
    </li>
  );
};

const CompareTable: React.FC<{ rows: HistoryRow[]; currentId: string }> = ({ rows, currentId }) => {
  const parts = VSAT_PARTS.filter((p) => rows.some((r) => r.parts.some((s) => s.format === p.format)));
  const cell = 'px-3 py-2 text-right whitespace-nowrap';
  return (
    <div className="overflow-x-auto rounded-lg border border-line" tabIndex={0} role="region" aria-label="Bảng so sánh các lần làm">
      <table className="w-full text-sm">
        <thead className="bg-sunken">
          <tr>
            <th scope="col" className="px-3 py-2 text-left whitespace-nowrap">Lần làm</th>
            {parts.map((p) => (
              <th key={p.format} scope="col" className={cell}>
                {p.name}
              </th>
            ))}
            <th scope="col" className={cell}>Tổng /150</th>
            <th scope="col" className={cell}>Thang 10</th>
            <th scope="col" className={cell}>Thời gian</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line font-mono tabular-nums">
          {rows.map((r) => (
            <tr key={r.attempt.id} className={r.attempt.id === currentId ? 'bg-selected' : ''}>
              <th scope="row" className="px-3 py-2 text-left font-normal whitespace-nowrap">
                <span className="font-sans font-semibold">Lần {r.no}</span>{' '}
                <span className="text-ink-muted">{formatVnDateTime(r.attempt.finishedAt)}</span>
              </th>
              {parts.map((p) => {
                const score = r.parts.find((s) => s.format === p.format);
                return (
                  <td key={p.format} className={cell}>
                    {score ? `${formatPoints(score.earned)}/${score.max}` : '–'}
                  </td>
                );
              })}
              <td className={`${cell} font-bold`}>
                {r.score150 === null ? '–' : formatPoints(r.score150)}
              </td>
              <td className={cell}>{r.score10 === null ? '–' : formatPoints(r.score10)}</td>
              <td className={cell}>{formatTimer(r.attempt.usedSec)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/* ---------- Hộp thoại ---------- */

const HistoryDialog: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, onClose, children }) => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="history-dialog-title"
      className="m-auto w-[min(92vw,480px)] rounded-lg border border-line bg-surface text-ink p-5 backdrop:bg-scrim"
    >
      <h2 id="history-dialog-title" className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </dialog>
  );
};

const RetakeDialog: React.FC<{
  row: HistoryRow;
  lostCount: number;
  onClose: () => void;
  onRetakeAll: () => void;
  onRetakeLost: () => void;
}> = ({ row, lostCount, onClose, onRetakeAll, onRetakeLost }) => (
  <HistoryDialog title="Làm lại đề này" onClose={onClose}>
    <p className="mt-2 text-sm text-ink-muted">{row.attempt.title}</p>
    <div className="mt-4 space-y-4">
      <div className="space-y-1.5">
        <button
          type="button"
          onClick={onRetakeAll}
          className="nb-btn nb-btn-primary w-full px-4 text-sm"
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
          Thi lại từ đầu ({row.available} câu)
        </button>
        <p className="text-sm text-ink-muted">
          Chọn thời gian rồi vào thi. Điểm được lưu thành lần làm mới để so sánh.
        </p>
      </div>
      <div className="space-y-1.5">
        <button
          type="button"
          disabled={lostCount === 0}
          onClick={onRetakeLost}
          className="nb-btn nb-btn-soft w-full px-4 text-sm disabled:opacity-50"
        >
          <EyeOff className="w-4 h-4" aria-hidden="true" />
          Chỉ làm lại {lostCount} câu sai của lần này
        </button>
        <p className="text-sm text-ink-muted">
          {lostCount === 0
            ? 'Lần này bạn đã đúng hết.'
            : 'Che đáp án, kiểm tra từng câu. Không tính thành lần thi mới.'}
        </p>
      </div>
    </div>
    <div className="mt-5 flex justify-end">
      <button type="button" onClick={onClose} className="nb-btn nb-btn-soft px-4 text-sm">
        Đóng
      </button>
    </div>
  </HistoryDialog>
);
