import React, { useId, useState } from 'react';
import { Pencil, Plus, Star, Trash2 } from 'lucide-react';
import type { ExamScheduleItem, ExamScheduleState } from '../../types/b00';
import { diffIsoDays, formatIsoDateVi, isValidIsoDate } from '../../utils/dateFormat';
import {
  MAX_EXAMS,
  MAX_EXAM_NAME_LENGTH,
  addExam,
  removeExam,
  setPrimaryExam,
  sortExams,
  updateExam,
  type SprintPlan,
} from '../../utils/studyPlanner';

interface ExamSchedulePanelProps {
  schedule: ExamScheduleState;
  plan: SprintPlan | null;
  todayIso: string;
  onUpdate: (updater: (prev: ExamScheduleState) => ExamScheduleState) => void;
  onNotify: (msg: string) => void;
}

const ExamForm: React.FC<{
  initial?: ExamScheduleItem;
  todayIso: string;
  onSubmit: (value: { name: string; date: string }) => void;
  onCancel: () => void;
}> = ({ initial, todayIso, onSubmit, onCancel }) => {
  const formId = useId();
  const [name, setName] = useState(initial?.name ?? '');
  const [date, setDate] = useState(initial?.date ?? '');
  const [error, setError] = useState<{ field: 'name' | 'date'; text: string } | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError({ field: 'name', text: 'Nhập tên kỳ thi.' });
      return;
    }
    if (!isValidIsoDate(date)) {
      setError({ field: 'date', text: 'Chọn ngày thi hợp lệ.' });
      return;
    }
    // Vẫn cho đổi tên một kỳ thi đã qua khi giữ nguyên ngày
    if (date < todayIso && date !== initial?.date) {
      setError({ field: 'date', text: 'Ngày thi phải từ hôm nay trở đi.' });
      return;
    }
    onSubmit({ name: cleanName, date });
  };

  const fieldClass = 'w-full px-3 rounded-lg bg-surface border border-line-strong text-base text-ink';
  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-label={initial ? `Sửa ${initial.name}` : 'Thêm lịch thi'}
      className="p-3 rounded-lg bg-sunken space-y-3"
    >
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_11rem] gap-3">
        <div>
          <label htmlFor={`${formId}-name`} className="block text-xs font-semibold text-ink mb-1">
            Tên kỳ thi
          </label>
          <input
            id={`${formId}-name`}
            type="text"
            autoFocus
            maxLength={MAX_EXAM_NAME_LENGTH}
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={error?.field === 'name'}
            aria-describedby={error?.field === 'name' ? `${formId}-error` : undefined}
            className={fieldClass}
          />
        </div>
        <div>
          <label htmlFor={`${formId}-date`} className="block text-xs font-semibold text-ink mb-1">
            Ngày thi
          </label>
          <input
            id={`${formId}-date`}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-invalid={error?.field === 'date'}
            aria-describedby={error?.field === 'date' ? `${formId}-error` : undefined}
            className={`${fieldClass} font-mono`}
          />
        </div>
      </div>
      {error && (
        <p id={`${formId}-error`} role="alert" className="text-sm font-medium text-danger-ink">
          {error.text}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="nb-btn nb-btn-primary px-4 text-sm">
          {initial ? 'Lưu' : 'Thêm lịch thi'}
        </button>
        <button type="button" onClick={onCancel} className="nb-btn nb-btn-soft px-4 text-sm">
          Hủy
        </button>
      </div>
    </form>
  );
};

export const ExamSchedulePanel: React.FC<ExamSchedulePanelProps> = ({
  schedule,
  plan,
  todayIso,
  onUpdate,
  onNotify,
}) => {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const exams = sortExams(schedule.exams);
  const nearest = exams.find((exam) => exam.date >= todayIso);
  const isFull = exams.length >= MAX_EXAMS;

  const renderExam = (exam: ExamScheduleItem) => {
    if (editingId === exam.id) {
      return (
        <ExamForm
          initial={exam}
          todayIso={todayIso}
          onCancel={() => setEditingId(null)}
          onSubmit={(value) => {
            onUpdate((prev) => updateExam(prev, exam.id, value));
            setEditingId(null);
            onNotify(`Đã lưu ${value.name}, thi ngày ${formatIsoDateVi(value.date)}.`);
          }}
        />
      );
    }
    if (deletingId === exam.id) {
      return (
        <div
          role="group"
          aria-label={`Xác nhận xóa ${exam.name}`}
          className="p-3 rounded-lg bg-danger-soft flex flex-wrap items-center gap-2"
        >
          <p className="flex-1 min-w-[12rem] text-sm font-medium text-danger-ink">
            Xóa {exam.name}?
          </p>
          <button
            type="button"
            autoFocus
            onClick={() => setDeletingId(null)}
            className="nb-btn nb-btn-soft px-4 text-sm"
          >
            Giữ lại
          </button>
          <button
            type="button"
            onClick={() => {
              onUpdate((prev) => removeExam(prev, exam.id));
              setDeletingId(null);
              onNotify(`Đã xóa ${exam.name}.`);
            }}
            className="nb-btn !bg-danger !border-danger text-white px-4 text-sm"
          >
            Xóa
          </button>
        </div>
      );
    }

    const daysLeft = diffIsoDays(todayIso, exam.date);
    const isTarget = plan?.exam.id === exam.id;
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="flex-1 min-w-[11rem]">
          <div className="text-sm font-semibold text-ink break-words">{exam.name}</div>
          <div className="text-xs text-ink-muted">
            <span className="font-mono tabular-nums">{formatIsoDateVi(exam.date)}</span>
            {', '}
            {daysLeft < 0 ? (
              'đã qua'
            ) : daysLeft === 0 ? (
              'thi hôm nay'
            ) : (
              <>
                còn <span className="font-mono tabular-nums">{daysLeft}</span> ngày
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1">
          {isTarget ? (
            <span className="nb-badge bg-selected text-primary-ink">
              <Star className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              Mục tiêu
            </span>
          ) : (
            daysLeft >= 0 && (
              <button
                type="button"
                onClick={() => {
                  onUpdate((prev) => setPrimaryExam(prev, exam.id));
                  onNotify(`Mục tiêu chính: ${exam.name}.`);
                }}
                aria-label={`Đặt ${exam.name} làm mục tiêu chính`}
                className="px-2 rounded-lg text-xs font-semibold text-primary-ink hover:bg-sunken cursor-pointer"
              >
                Đặt làm mục tiêu
              </button>
            )
          )}
          <button
            type="button"
            onClick={() => {
              setAdding(false);
              setDeletingId(null);
              setEditingId(exam.id);
            }}
            aria-label={`Sửa ${exam.name}`}
            className="rounded-lg text-ink-muted hover:text-ink hover:bg-sunken cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setDeletingId(exam.id);
            }}
            aria-label={`Xóa ${exam.name}`}
            className="rounded-lg text-ink-muted hover:text-danger-ink hover:bg-danger-soft cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <section
      aria-label="Đếm ngược và lịch thi"
      className="nb-card overflow-hidden grid grid-cols-1 lg:grid-cols-12"
    >
      <div className="lg:col-span-5 p-5 sm:p-6 bg-primary-soft flex flex-col justify-center gap-3">
        {plan ? (
          <>
            <h2 className="font-semibold text-lg leading-snug text-ink break-words">
              {plan.exam.name}
            </h2>
            {plan.daysLeft > 0 ? (
              <p className="text-ink">
                <span className="font-mono text-6xl sm:text-7xl font-semibold tabular-nums leading-none">
                  {plan.daysLeft}
                </span>{' '}
                <span className="text-lg font-medium">ngày nữa</span>
              </p>
            ) : (
              <p className="text-4xl font-bold text-ink">Thi hôm nay</p>
            )}
            <p className="font-mono text-sm tabular-nums text-ink-muted">
              {formatIsoDateVi(plan.exam.date)}
            </p>
            <div>
              <div
                role="progressbar"
                aria-label="Tiến độ nước rút"
                aria-valuenow={plan.elapsedPct}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2 rounded-full bg-line overflow-hidden"
              >
                <div className="h-full bg-primary" style={{ width: `${plan.elapsedPct}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-ink-muted">
                Đã qua{' '}
                <span className="font-mono tabular-nums">
                  {plan.totalDays - plan.daysLeft}/{plan.totalDays}
                </span>{' '}
                ngày nước rút
              </p>
            </div>
            {nearest && nearest.id !== plan.exam.id && (
              <p className="text-sm text-ink">
                Kỳ thi gần nhất là {nearest.name}, còn{' '}
                <span className="font-mono tabular-nums">
                  {diffIsoDays(todayIso, nearest.date)}
                </span>{' '}
                ngày.
              </p>
            )}
          </>
        ) : (
          <>
            <h2 className="font-semibold text-lg text-ink">Chưa có kỳ thi sắp tới</h2>
            <p className="text-sm text-ink-muted">
              Thêm một lịch thi để bắt đầu đếm ngược và chia lộ trình 3 chặng.
            </p>
          </>
        )}
      </div>

      <div className="lg:col-span-7 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 mb-1">
          <h2 className="font-semibold text-lg text-ink">Lịch thi</h2>
          <button
            type="button"
            disabled={adding || isFull}
            title={isFull ? `Tối đa ${MAX_EXAMS} kỳ thi` : undefined}
            onClick={() => {
              setEditingId(null);
              setDeletingId(null);
              setAdding(true);
            }}
            className="nb-btn nb-btn-soft px-3.5 text-sm disabled:opacity-60"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Thêm lịch thi
          </button>
        </div>
        {adding && (
          <ExamForm
            todayIso={todayIso}
            onCancel={() => setAdding(false)}
            onSubmit={(value) => {
              onUpdate((prev) => addExam(prev, value));
              setAdding(false);
              onNotify(`Đã thêm ${value.name}, thi ngày ${formatIsoDateVi(value.date)}.`);
            }}
          />
        )}
        <ul className="divide-y divide-line">
          {exams.map((exam) => (
            <li key={exam.id} className="py-2.5">
              {renderExam(exam)}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};
