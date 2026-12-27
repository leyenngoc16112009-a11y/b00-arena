import React from 'react';
import { maskKeywords, maskRightSides, splitFormulaForRecall } from '../utils/blurting';
import { KatexNode, MathText } from './MathText';

/** Trạng thái lật của các ô đang che; `null` nghĩa là không ở chế độ Blurting. */
export interface RecallState {
  revealed: ReadonlySet<string>;
  toggle: (key: string) => void;
}

/** Câu chữ có từ khóa bẫy hoặc vế phải bị che, chạm từng ô để lật. */
export const RecallText: React.FC<{
  id: string;
  text: string;
  mode: 'right-side' | 'keyword';
  recall: RecallState | null;
}> = ({ id, text, mode, recall }) => {
  if (!recall) return <MathText text={text} />;
  const pieces = mode === 'keyword' ? maskKeywords(text) : maskRightSides(text);
  return (
    <>
      {pieces.map((piece, i) => {
        if (!piece.masked) return <MathText key={i} text={piece.text} />;
        const key = `${id}:${i}`;
        const open = recall.revealed.has(key);
        return (
          <button
            key={i}
            type="button"
            aria-label={open ? undefined : 'Ô đang che, chạm để lật'}
            aria-expanded={open}
            onClick={() => recall.toggle(key)}
            className={`inline-term rounded px-1.5 py-0.5 mx-0.5 border text-left cursor-pointer ${
              open
                ? 'bg-selected border-primary-ink font-semibold text-ink'
                : 'bg-sunken border-dashed border-line-strong font-mono text-ink-muted'
            }`}
          >
            {open ? <MathText text={piece.text} /> : '• • • •'}
          </button>
        );
      })}
    </>
  );
};

/** Công thức LaTeX: bình thường hiện nguyên dòng, chế độ Blurting thì che từng vế phải. */
export const RecallFormula: React.FC<{
  id: string;
  tex: string;
  recall: RecallState | null;
}> = ({ id, tex, recall }) => {
  if (!recall) return <KatexNode tex={tex} displayMode />;
  return (
    <div className="space-y-2">
      {splitFormulaForRecall(tex).map((part, i) => {
        const key = `${id}:${i}`;
        const open = recall.revealed.has(key);
        return (
          <div key={i} className="flex flex-wrap items-center gap-2">
            {part.left && <KatexNode tex={part.left} className="formula-math-scroll max-w-full" />}
            <button
              type="button"
              aria-expanded={open}
              onClick={() => recall.toggle(key)}
              className={`max-w-full px-3 rounded-md border cursor-pointer ${
                open
                  ? 'bg-selected border-primary-ink'
                  : 'bg-surface border-dashed border-line-strong text-sm text-ink-muted'
              }`}
            >
              {open ? (
                <KatexNode tex={part.right} className="formula-math-scroll max-w-full" />
              ) : (
                'Chạm để lật'
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
};
