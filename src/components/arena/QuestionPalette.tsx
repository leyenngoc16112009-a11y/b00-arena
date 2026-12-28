import React from 'react';
import { Flag } from 'lucide-react';

export type PaletteStatus = 'todo' | 'partial' | 'answered' | 'correct' | 'wrong' | 'blank';

const STATUS: Record<PaletteStatus, { label: string; mark: string; cls: string }> = {
  todo: { label: 'Chưa trả lời', mark: '', cls: 'bg-sunken border-line-strong text-ink' },
  partial: { label: 'Làm dở', mark: '…', cls: 'bg-warn-soft border-warn text-warn-ink' },
  answered: { label: 'Đã trả lời', mark: '', cls: 'bg-success border-success text-white' },
  correct: { label: 'Đúng', mark: '✓', cls: 'bg-success-soft border-success text-success-ink' },
  wrong: { label: 'Chưa đúng', mark: '✕', cls: 'bg-danger-soft border-danger text-danger-ink' },
  blank: { label: 'Bỏ trống', mark: '–', cls: 'bg-sunken border-line-strong text-ink-muted' },
};

const FLAG_TONE = 'bg-warn-soft border-warn text-warn-ink';

export interface PaletteGroup {
  label: string;
  /** Vị trí đầu và cuối, tính từ 0. */
  from: number;
  to: number;
}

interface QuestionPaletteProps {
  /** `no`: số câu trong đề khi danh sách đang bị lọc. */
  items: { id: string; status: PaletteStatus; flagged?: boolean; no?: number }[];
  currentIdx: number;
  onSelect: (idx: number) => void;
  /** Chia cụm theo phần của đề; bỏ trống thì hiện một lưới liền. */
  groups?: PaletteGroup[];
}

/** Bảng số câu; trạng thái luôn có ký hiệu và chú thích, không chỉ dựa vào màu. */
export const QuestionPalette: React.FC<QuestionPaletteProps> = ({
  items,
  currentIdx,
  onSelect,
  groups,
}) => {
  const present = (Object.keys(STATUS) as PaletteStatus[]).filter((s) =>
    items.some((it) => it.status === s)
  );
  const anyFlag = items.some((it) => it.flagged);
  const sections = groups?.length ? groups : [{ label: '', from: 0, to: items.length - 1 }];
  return (
    <nav aria-label="Bảng số câu" className="space-y-3">
      <div className={`space-y-3 p-1 ${groups?.length ? '' : 'max-h-64 overflow-y-auto'}`}>
        {sections.map((group) => (
          <div key={group.from} className="space-y-1.5">
            {group.label && (
              <h3 className="text-xs font-semibold text-ink-muted">
                {group.label}{' '}
                <span className="font-mono tabular-nums">
                  ({group.from + 1}–{group.to + 1})
                </span>
              </h3>
            )}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-2">
        {items.slice(group.from, group.to + 1).map((it, offset) => {
          const idx = group.from + offset;
          const st = STATUS[it.status];
          const current = idx === currentIdx;
          // Trước khi chấm, cờ được ưu tiên màu; đã trả lời thì giữ thêm dấu tích
          const flaggedLive = it.flagged && ['todo', 'partial', 'answered'].includes(it.status);
          const mark = flaggedLive && it.status === 'answered' ? '✓' : st.mark;
          return (
            <button
              key={it.id}
              type="button"
              onClick={() => onSelect(idx)}
              aria-current={current ? 'step' : undefined}
              aria-label={`Câu ${it.no ?? idx + 1}: ${st.label}${it.flagged ? ', đã cắm cờ' : ''}`}
              className={`relative min-h-[44px] rounded-md border font-mono text-sm font-semibold tabular-nums cursor-pointer flex items-center justify-center gap-0.5 ${flaggedLive ? FLAG_TONE : st.cls} ${
                current ? 'ring-2 ring-primary-ink ring-offset-2 ring-offset-surface' : ''
              }`}
            >
              {it.no ?? idx + 1}
              {mark && <span aria-hidden="true">{mark}</span>}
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
          </div>
        ))}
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
            Cắm cờ xem lại
          </li>
        )}
      </ul>
    </nav>
  );
};
