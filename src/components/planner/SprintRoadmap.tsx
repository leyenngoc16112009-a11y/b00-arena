import React from 'react';
import { RotateCcw } from 'lucide-react';
import { diffIsoDays, formatIsoDateVi } from '../../utils/dateFormat';
import { SYLLABUS_TOPICS } from '../../data/syllabus';
import { MASTERY_LABELS, type TopicMastery } from '../../utils/examDebrief';
import {
  getTopicTheoryLink,
  sortTopicsByMastery,
  type PlannerLink,
  type SprintPhase,
  type SprintPlan,
} from '../../utils/studyPlanner';
import { SubjectBadge } from '../SubjectBadge';

const MAX_WEAK_TOPICS = 5;

interface SprintRoadmapProps {
  plan: SprintPlan;
  todayIso: string;
  onRestart: () => void;
  mastery: Record<string, TopicMastery>;
  onOpenLink: (link: PlannerLink) => void;
}

function getPhaseStatus(phase: SprintPhase, todayIso: string): { label: string; pct: number } {
  if (!phase.start || !phase.end) return { label: 'Không đủ ngày', pct: 0 };
  if (todayIso > phase.end) return { label: 'Đã qua', pct: 100 };
  if (todayIso < phase.start) return { label: 'Sắp tới', pct: 0 };
  const day = diffIsoDays(phase.start, todayIso) + 1;
  return { label: `Ngày ${day}/${phase.days}`, pct: Math.round((day / phase.days) * 100) };
}

export const SprintRoadmap: React.FC<SprintRoadmapProps> = ({
  plan,
  todayIso,
  onRestart,
  mastery,
  onOpenLink,
}) => {
  const weak = sortTopicsByMastery(SYLLABUS_TOPICS, mastery)
    .filter((t) => mastery[t.id] && mastery[t.id].level !== 'solid')
    .slice(0, MAX_WEAK_TOPICS);
  return (
    <section className="nb-card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-lg text-ink">Lộ trình nước rút</h2>
        {plan.start !== todayIso && plan.daysLeft > 0 && (
          <button type="button" onClick={onRestart} className="nb-btn nb-btn-soft px-3.5 text-sm">
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            Chia lại từ hôm nay
          </button>
        )}
      </div>
      {weak.length > 0 && (
        <div className="rounded-lg border border-line p-3 sm:p-4 space-y-1">
          <h3 className="text-sm font-semibold text-ink">Chương yếu cần vá trước</h3>
          <ul className="divide-y divide-line">
            {weak.map((t) => (
              <li key={t.id} className="flex items-center gap-3">
                <span className="flex-1 min-w-0 py-2 text-sm">
                  <span className="block text-ink">{t.name}</span>
                  <span className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
                    <SubjectBadge subject={t.subject} />
                    <strong
                      className={
                        mastery[t.id].level === 'alert' ? 'text-danger-ink' : 'text-warn-ink'
                      }
                    >
                      {MASTERY_LABELS[mastery[t.id].level]}
                    </strong>
                    <span className="font-mono tabular-nums">{mastery[t.id].pct}%</span>
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => onOpenLink(getTopicTheoryLink(t))}
                  aria-label={`Ôn ${t.name}`}
                  className="px-3 rounded-lg text-sm font-semibold text-primary-ink hover:bg-sunken cursor-pointer shrink-0"
                >
                  Ôn
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ol className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {plan.phases.map((phase) => {
          const isCurrent = plan.currentPhase?.id === phase.id;
          const { label, pct } = getPhaseStatus(phase, todayIso);
          return (
            <li
              key={phase.id}
              aria-current={isCurrent ? 'step' : undefined}
              className="space-y-1.5"
            >
              <div className="h-1.5 rounded-full bg-line overflow-hidden" aria-hidden="true">
                <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
              </div>
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className={isCurrent ? 'font-semibold text-primary-ink' : 'text-ink-muted'}>
                  Chặng {phase.order}
                  {isCurrent && ', đang học'}
                </span>
                <span className="font-mono tabular-nums text-ink-muted">{label}</span>
              </div>
              <h3 className="text-sm font-semibold text-ink">{phase.title}</h3>
              <p className="text-sm text-ink-muted">{phase.goal}</p>
              {phase.start && phase.end && (
                <p className="font-mono text-xs tabular-nums text-ink-muted">
                  {formatIsoDateVi(phase.start).slice(0, 5)} –{' '}
                  {formatIsoDateVi(phase.end).slice(0, 5)}, {phase.days} ngày
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
};
