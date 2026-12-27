import React from 'react';
import { MathText } from '../MathText';

interface SimSliderProps {
  label: string;
  /** Giá trị kèm đơn vị, hiển thị bên phải nhãn */
  display: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  /** Các mốc bên dưới thanh trượt */
  marks?: string[];
}

/** Thanh trượt thông số dùng chung cho mọi mô phỏng. */
export const SimSlider: React.FC<SimSliderProps> = ({
  label,
  display,
  value,
  min,
  max,
  step,
  onChange,
  marks,
}) => (
  <label className="block">
    <span className="flex justify-between gap-3 text-xs">
      <MathText text={label} className="font-medium" />
      <span className="font-mono font-semibold tabular-nums text-primary-ink whitespace-nowrap">
        {display}
      </span>
    </span>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-valuetext={display}
      onChange={(e) => onChange(Number(e.target.value))}
      className="sim-range"
    />
    {marks && (
      <span className="flex justify-between text-2xs font-mono text-ink-muted">
        {marks.map((mark) => (
          <span key={mark}>{mark}</span>
        ))}
      </span>
    )}
  </label>
);

interface SimChoiceProps<T extends string> {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  columns?: 2 | 3 | 4;
}

const COLUMN_CLASS = { 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-4' } as const;

/** Nhóm nút chọn một. */
export function SimChoice<T extends string>({
  label,
  options,
  value,
  onChange,
  columns = 2,
}: SimChoiceProps<T>) {
  return (
    <div role="group" aria-label={label} className="space-y-1.5">
      <div className="text-xs font-semibold">{label}</div>
      <div className={`grid ${COLUMN_CLASS[columns]} gap-1.5`}>
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={value === opt.id}
            onClick={() => onChange(opt.id)}
            className={`nb-btn px-2 text-xs ${value === opt.id ? 'nb-btn-yellow' : 'nb-btn-soft'}`}
          >
            <MathText text={opt.label} />
          </button>
        ))}
      </div>
    </div>
  );
}
