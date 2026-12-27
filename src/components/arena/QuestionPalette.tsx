import React from 'react';
import { Flag } from 'lucide-react';

export type PaletteStatus = 'todo' | 'partial' | 'answered' | 'correct' | 'wrong' | 'blank';

const STATUS: Record<PaletteStatus, { label: string; mark: string; cls: string }> = {
  todo: { label: 'Chưa làm', mark: '', cls: 'bg-surface border-line text-ink' },
  partial: { label: 'Làm dở', mark: '…', cls: 'bg-warn-soft border-warn text-warn-ink' },
  answered: { label: 'Đã trả lời', mark: '', cls: 'bg-primary border-primary text-white' },
  correct: { label: 'Đúng', mark: '✓', cls: 'bg-success-soft border-success text-success-ink' },
  wrong: { label: 'Chưa đúng', mark: '✕', cls: 'bg-danger-soft border-danger text-danger-ink' },
  blank: { label: 'Bỏ trống', mark: '–', cls: 'bg-sunken border-line-strong text-ink-muted' },
};

interface QuestionPaletteProps {
  items: { id: string; status: PaletteStatus; flagged?: boolean }[];
  currentIdx: number;
  onSelect: (idx: number) => void;
}

/** Bảng số câu; trạng thái luôn có ký hiệu và chú thích, không chỉ dựa vào màu. */
export const QuestionPalette: React.FC<QuestionPaletteProps> = ({
  items,
  currentIdx,
  onSelect,
}) => {
  const present = (Object.keys(STATUS) as PaletteStatus[]).filter((s) =>
    items.some((it) => it.status === s)
  );
  const anyFlag = items.some((it) => it.flagged);
  return (
    <nav aria-label="Bảng số câu" className="space-y-3">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-2 max-h-64 overflow-y-auto p-1">
        {items.map((it, idx) => {
          const st = STATUS[it.status];
          const current = idx === currentIdx;
          return (
            <button
              key={it.id}
              type="button"
              onClick={() => onSelect(idx)}
              aria-current={current ? 'step' : undefined}
              aria-label={`Câu ${idx + 1}: ${st.label}${it.flagged ? ', đã cắm cờ' : ''}`}
              className={`relative min-h-[44px] rounded-md border font-mono text-sm font-semibold tabular-nums cursor-pointer flex items-center justify-center gap-0.5 ${st.cls} ${
                current ? 'ring-2 ring-primary-ink ring-offset-2 ring-offset-surface' : ''
              }`}
            >
              {idx + 1}
              {st.mark && <span aria-hidden="true">{st.mark}</span>}
              {it.flagged && (
                <Flag
                  aria-hidden="true"
                  className="absolute -top-1 -right-1 w-4 h-4 p-0.5 rounded-sm bg-warn text-white"
                />
              )}
            </button>
          );
        })}
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-muted">
        {present.map((s) => (
          <li key={s} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={`w-4 h-4 rounded-sm border inline-flex items-center justify-center font-mono text-[10px] ${STATUS[s].cls}`}
            >
              {STATUS[s].mark}
            </span>
            {STATUS[s].label}
          </li>
        ))}
        {anyFlag && (
          <li className="inline-flex items-center gap-1.5">
            <Flag aria-hidden="true" className="w-4 h-4 p-0.5 rounded-sm bg-warn text-white" />
            Cắm cờ
          </li>
        )}
      </ul>
    </nav>
  );
};
