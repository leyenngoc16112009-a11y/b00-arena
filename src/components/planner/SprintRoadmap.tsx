import React from 'react';
import { RotateCcw } from 'lucide-react';
import { diffIsoDays, formatIsoDateVi } from '../../utils/dateFormat';
import type { SprintPhase, SprintPlan } from '../../utils/studyPlanner';

interface SprintRoadmapProps {
  plan: SprintPlan;
  todayIso: string;
  onRestart: () => void;
}

function getPhaseStatus(phase: SprintPhase, todayIso: string): { label: string; pct: number } {
  if (!phase.start || !phase.end) return { label: 'Không đủ ngày', pct: 0 };
  if (todayIso > phase.end) return { label: 'Đã qua', pct: 100 };
  if (todayIso < phase.start) return { label: 'Sắp tới', pct: 0 };
  const day = diffIsoDays(phase.start, todayIso) + 1;
  return { label: `Ngày ${day}/${phase.days}`, pct: Math.round((day / phase.days) * 100) };
}

export const SprintRoadmap: React.FC<SprintRoadmapProps> = ({ plan, todayIso, onRestart }) => (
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
    <ol className="grid grid-cols-1 md:grid-cols-3 gap-5">
      {plan.phases.map((phase) => {
        const isCurrent = plan.currentPhase?.id === phase.id;
        const { label, pct } = getPhaseStatus(phase, todayIso);
        return (
          <li key={phase.id} aria-current={isCurrent ? 'step' : undefined} className="space-y-1.5">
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
                {formatIsoDateVi(phase.start).slice(0, 5)} – {formatIsoDateVi(phase.end).slice(0, 5)}
                , {phase.days} ngày
              </p>
            )}
          </li>
        );
      })}
    </ol>
  </section>
);
