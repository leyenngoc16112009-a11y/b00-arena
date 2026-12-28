import React, { useState } from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import type { PlannerProgressState } from '../../types/b00';
import { SUBJECT_FILTERS, type SubjectFilter } from '../../data/arenaPresets';
import {
  isTaskDone,
  type PlannerLink,
  type PlannerTask,
  type SprintPhase,
} from '../../utils/studyPlanner';
import { SubjectBadge } from '../SubjectBadge';

/** Nhiệm vụ có trạng thái lấy thẳng từ dữ liệu học, không tick tay. */
export interface LiveTask {
  id: string;
  title: string;
  detail: string;
  done: boolean;
  action: string;
  onStart: () => void;
}

interface DailyChecklistProps {
  tasks: PlannerTask[];
  liveTasks: LiveTask[];
  phase: SprintPhase | null;
  progress: PlannerProgressState;
  todayIso: string;
  onToggle: (task: PlannerTask) => void;
  onOpenLink: (link: PlannerLink) => void;
}

export const DailyChecklist: React.FC<DailyChecklistProps> = ({
  tasks,
  liveTasks,
  phase,
  progress,
  todayIso,
  onToggle,
  onOpenLink,
}) => {
  const [filter, setFilter] = useState<SubjectFilter>('Tất cả');
  const visible = tasks.filter((task) => filter === 'Tất cả' || task.subject === filter);
  // Nhiệm vụ chung cho cả 3 môn chỉ hiện khi không lọc
  const visibleLive = filter === 'Tất cả' ? liveTasks : [];
  const total = visible.length + visibleLive.length;
  const doneCount =
    visible.filter((task) => isTaskDone(progress, todayIso, task)).length +
    visibleLive.filter((task) => task.done).length;

  return (
    <section className="nb-card">
      <div className="px-4 sm:px-5 pt-4 pb-3 space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-semibold text-lg text-ink">Checklist hôm nay</h2>
          <span className="text-sm text-ink-muted" aria-live="polite">
            Xong{' '}
            <span className="font-mono tabular-nums text-ink font-semibold">
              {doneCount}/{total}
            </span>
          </span>
        </div>
        {phase && (
          <p className="text-sm text-ink-muted">
            Chặng {phase.order}: {phase.title}
          </p>
        )}
        <div role="group" aria-label="Lọc checklist theo môn" className="flex flex-wrap gap-2">
          {SUBJECT_FILTERS.map((item) => (
            <button
              key={item}
              type="button"
              data-subject={item}
              aria-pressed={filter === item}
              onClick={() => setFilter(item)}
              className={`nb-btn px-3.5 text-sm ${filter === item ? 'nb-btn-yellow' : 'nb-btn-soft'}`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      {total === 0 && (
        <p className="px-4 sm:px-5 pb-5 text-sm text-ink-muted">
          Hôm nay không có nhiệm vụ riêng cho môn này.
        </p>
      )}
      <ul className="divide-y divide-line border-t border-line">
        {visible.map((task) => {
          const done = isTaskDone(progress, todayIso, task);
          return (
            <li key={task.id} className="px-4 sm:px-5 py-2 flex flex-wrap items-center gap-x-3">
              <label className="flex-1 min-w-[14rem] min-h-11 py-1.5 flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={done}
                  onChange={() => onToggle(task)}
                  className="mt-0.5 w-5 h-5 shrink-0 accent-primary cursor-pointer"
                />
                <span className="min-w-0">
                  {task.priority && (
                    <span className="inline-block mb-0.5 px-2 py-0.5 rounded-md bg-danger-soft text-danger-ink text-xs font-semibold">
                      {task.priority}
                    </span>
                  )}
                  <span
                    className={`block text-sm font-semibold ${
                      done ? 'text-ink-muted line-through' : 'text-ink'
                    }`}
                  >
                    {task.title}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
                    {task.subject && <SubjectBadge subject={task.subject} />}
                    {task.detail}
                  </span>
                </span>
              </label>
              <div className="flex flex-wrap gap-x-1 pl-6">
                {task.links.map(({ label, link }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => onOpenLink(link)}
                    aria-label={`${label}: ${task.title}`}
                    className="px-2 rounded-lg text-sm font-semibold text-primary-ink hover:bg-sunken cursor-pointer"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </li>
          );
        })}
        {visibleLive.map((task) => (
          <li key={task.id} className="px-4 sm:px-5 py-2 flex items-center gap-3">
            {task.done ? (
              <CheckCircle2 className="w-5 h-5 shrink-0 text-success-ink" aria-label="Đã xong" />
            ) : (
              <Circle className="w-5 h-5 shrink-0 text-line-strong" aria-label="Chưa xong" />
            )}
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-ink line-clamp-2">{task.title}</div>
              <div className="text-xs text-ink-muted tabular-nums">
                {task.detail}. Tự cập nhật
              </div>
            </div>
            <button
              type="button"
              onClick={task.onStart}
              className="px-2 rounded-lg text-sm font-semibold text-primary-ink hover:bg-sunken cursor-pointer shrink-0"
            >
              {task.action}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};
