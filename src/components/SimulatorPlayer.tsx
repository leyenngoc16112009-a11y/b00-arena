import React from 'react';
import { SubjectBadge } from './SubjectBadge';
import {
  Play,
  Pause,
  SkipForward,
  SkipBack,
  RotateCcw,
  BookOpen,
} from 'lucide-react';
import { MathText } from './MathText';
import type { B00Subject } from '../types/b00';

export interface SimMetric {
  label: string;
  value: string;
  tone?: 'default' | 'teal' | 'rose' | 'amber';
}

interface SimulatorPlayerProps {
  subject: B00Subject;
  title: string;
  equation?: string;
  stepIndex: number;
  totalSteps: number;
  stepLabel: string;
  stepDescription: string;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onStepForward: () => void;
  onStepBack: () => void;
  onReset: () => void;
  metrics: SimMetric[];
  examTrap: string;
  formulaHintQuery?: string;
  onOpenFormulaHint?: (query: string) => void;
  controls: React.ReactNode;
  children: React.ReactNode;
}

export const SimulatorPlayer: React.FC<SimulatorPlayerProps> = ({
  subject,
  title,
  equation,
  stepIndex,
  totalSteps,
  stepLabel,
  stepDescription,
  isPlaying,
  onTogglePlay,
  onStepForward,
  onStepBack,
  onReset,
  metrics,
  examTrap,
  formulaHintQuery,
  onOpenFormulaHint,
  controls,
  children,
}) => {
  const progressPct =
    totalSteps > 1 ? Math.round((stepIndex / (totalSteps - 1)) * 100) : 100;

  const subjectShadowClass =
    subject === 'Toán học'
      ? 'nb-card-math'
      : subject === 'Hóa học'
        ? 'nb-card-chem'
        : 'nb-card-bio';

  const toneClasses: Record<NonNullable<SimMetric['tone']>, string> = {
    default: 'text-ink',
    teal: 'text-primary-ink',
    rose: 'text-danger-ink',
    amber: 'text-warn-ink',
  };

  return (
    <div className="space-y-4">
      {/* Header Bar of Active Simulation */}
      <div
        className={`nb-card-sm ${subjectShadowClass} p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3`}
      >
        <div className="min-w-0 max-w-full space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <SubjectBadge subject={subject} />
            <span className="font-mono font-semibold tabular-nums">
              Bước {stepIndex + 1}/{totalSteps}
            </span>
            {equation && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-ink min-w-0 break-words">
                  {equation}
                </span>
              </>
            )}
          </div>
          <h2 className="font-display font-bold text-lg sm:text-xl tracking-tight text-ink">
            {title}
          </h2>
        </div>

        {/* Playback Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            className="nb-btn nb-btn-primary text-xs px-4 py-2 whitespace-nowrap cursor-pointer"
          >
            {isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span>Tạm dừng</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Chạy mô phỏng</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onStepBack}
            aria-label="Bước trước"
            title="Bước trước"
            className="nb-btn nb-btn-soft p-2 cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onStepForward}
            className="nb-btn nb-btn-soft text-xs px-3 py-2 whitespace-nowrap cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
            <span>Từng bước</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            aria-label="Đặt lại mô phỏng"
            title="Đặt lại"
            className="nb-btn nb-btn-soft p-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          {formulaHintQuery && onOpenFormulaHint && (
            <button
              type="button"
              onClick={() => onOpenFormulaHint(formulaHintQuery)}
              className="nb-btn nb-btn-yellow text-xs px-3 py-2 whitespace-nowrap cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Tra công thức</span>
            </button>
          )}
        </div>
      </div>

      {/* Two-Zone Sandbox Layout: Stage (left ~62%) + Control & Concept Deck (right ~38%) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Interactive Visual Stage */}
        <div className="lg:col-span-7 xl:col-span-8 nb-card-sm p-4 sm:p-5 space-y-4">
          <div className="rounded-xl surface-soft border border-line overflow-hidden p-3 sm:p-4">
            {children}
          </div>

          {/* Stage Narration & Progress Bar */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-primary-ink">
                {stepLabel}
              </span>
              <span className="font-mono font-semibold tabular-nums text-ink-muted">
                {progressPct}%
              </span>
            </div>
            <div data-subject={subject} className="w-full h-2 rounded-full surface-soft border border-line overflow-hidden">
              <div
                className="h-full bg-subject transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p className="text-xs sm:text-sm leading-relaxed text-ink-muted">
              {stepDescription}
            </p>
          </div>
        </div>

        {/* Control & Concept Deck */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-4">
          {/* Interactive Controls Panel */}
          <div className="nb-card-sm p-4 sm:p-5 space-y-4">
            <h3 className="nb-eyebrow">Bảng điều khiển thông số</h3>
            {controls}
          </div>

          {/* Live Readout Metrics */}
          <div className="nb-card-sm p-4 sm:p-5 space-y-3">
            <h3 className="nb-eyebrow">Chỉ số trực tiếp</h3>
            <div className="grid grid-cols-2 gap-2.5">
              {metrics.map((m) => (
                <div
                  key={m.label}
                  className="p-3 rounded-xl surface-soft border border-line space-y-1"
                >
                  <div className="text-2xs text-ink-muted truncate">
                    {m.label}
                  </div>
                  <div
                    className={`font-mono text-xs sm:text-sm font-semibold tabular-nums ${
                      toneClasses[m.tone ?? 'default']
                    }`}
                  >
                    {m.value}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Exam Trap Callout Box */}
          <div className="nb-trap-box space-y-1.5">
            <div className="text-xs font-bold text-danger-ink">
              ⚠️ Bẫy đề thi THPTQG &amp; VSAT
            </div>
            <p className="text-xs leading-relaxed text-danger-ink">
              <MathText text={examTrap} />
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
