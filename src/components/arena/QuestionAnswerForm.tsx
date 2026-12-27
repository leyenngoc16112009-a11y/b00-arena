import React, { useMemo, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import type { ArenaAnswer, ArenaQuestion } from '../../types/b00';
import { MATCH_PAIR_STYLES } from '../../data/arenaPresets';
import { getDeterministicShuffleOrder } from '../../utils/arenaHelpers';
import { MathText } from '../MathText';

interface QuestionAnswerFormProps {
  question: ArenaQuestion;
  answer: ArenaAnswer;
  onChange: (next: ArenaAnswer) => void;
  /** Hiện đáp án đúng và khóa nhập. */
  revealed: boolean;
  onEnter?: () => void;
}

/** Ngữ liệu, câu hỏi và ô trả lời cho cả 4 dạng; dùng chung cho Luyện tập, Thi thử, Xem lại, Ôn lỗi. */
export const QuestionAnswerForm: React.FC<QuestionAnswerFormProps> = (props) => {
  const { question } = props;
  return (
    <div className="space-y-5">
      <div className="nb-reading-zone space-y-3">
        {question.passage && (
          <div className="p-4 rounded-lg bg-canvas border border-line text-base leading-[1.68] whitespace-pre-line">
            <MathText text={question.passage} />
          </div>
        )}
        <h2 className="font-semibold text-[17px] sm:text-[19px] leading-[1.55] text-ink whitespace-pre-line">
          <MathText text={question.question} />
        </h2>
      </div>
      {question.format === 'mcq4' && <McqField {...props} />}
      {question.format === 'tf4' && <TrueFalseField {...props} />}
      {question.format === 'match' && <MatchField key={question.id} {...props} />}
      {question.format === 'short' && <ShortField {...props} />}
    </div>
  );
};

const Verdict: React.FC<{ ok: boolean; children: React.ReactNode }> = ({ ok, children }) => (
  <span
    className={`shrink-0 inline-flex items-center gap-1.5 text-xs font-semibold ${
      ok ? 'text-success-ink' : 'text-danger-ink'
    }`}
  >
    {ok ? (
      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
    ) : (
      <XCircle className="w-4 h-4" aria-hidden="true" />
    )}
    {children}
  </span>
);

const McqField: React.FC<QuestionAnswerFormProps> = ({ question, answer, onChange, revealed }) => (
  <div role="radiogroup" aria-label="Chọn một phương án" className="space-y-2.5 nb-reading-zone">
    {(question.options ?? []).map((opt, idx) => {
      const selected = answer.mcq === idx;
      const isKey = idx === question.correctIndex;
      let tone = selected
        ? 'bg-selected border-primary-ink font-semibold'
        : 'bg-surface border-line hover:border-line-strong';
      if (revealed) {
        tone = isKey
          ? 'bg-success-soft border-success font-semibold'
          : selected
            ? 'bg-danger-soft border-danger'
            : 'bg-surface border-line';
      }
      return (
        <button
          key={idx}
          type="button"
          role="radio"
          aria-checked={selected}
          disabled={revealed}
          onClick={() => onChange({ mcq: idx })}
          className={`w-full min-h-[52px] text-left px-4 py-3 rounded-lg border text-base leading-[1.55] flex items-start gap-3 text-ink transition-colors ${
            revealed ? 'cursor-default' : 'cursor-pointer'
          } ${tone}`}
        >
          <span
            className={`w-7 h-7 rounded-md border font-mono font-bold text-xs shrink-0 flex items-center justify-center ${
              selected && !revealed
                ? 'bg-primary border-primary text-white'
                : 'bg-canvas border-line text-ink'
            }`}
          >
            {'ABCD'[idx]}
          </span>
          <span className="pt-0.5 flex-1 min-w-0">
            <MathText text={opt} />
          </span>
          {revealed && isKey && <Verdict ok>Đáp án đúng</Verdict>}
          {revealed && selected && !isKey && <Verdict ok={false}>Bạn chọn</Verdict>}
        </button>
      );
    })}
  </div>
);

const TrueFalseField: React.FC<QuestionAnswerFormProps> = ({
  question,
  answer,
  onChange,
  revealed,
}) => (
  <div className="space-y-2 nb-reading-zone">
    <p className="text-xs text-ink-muted">
      Thang điểm: đúng 1 ý 0,1đ, 2 ý 0,25đ, 3 ý 0,5đ, 4 ý 1,0đ
    </p>
    <div className="rounded-lg border border-line divide-y divide-line">
      {(question.statements ?? []).map((st, idx) => {
        const cur = answer.tf?.[idx];
        const label = `Ý ${'abcd'[idx]}`;
        return (
          <div
            key={idx}
            role="radiogroup"
            aria-label={label}
            className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-base"
          >
            <div className="leading-[1.6] flex-1 min-w-0">
              {!/^[a-d][).]/i.test(st.text) && (
                <span className="font-semibold">{'abcd'[idx]}) </span>
              )}
              <MathText text={st.text} />
              {revealed && (
                <div className="mt-1">
                  <Verdict ok={cur === st.answer}>
                    Đáp án: {st.answer ? 'Đúng' : 'Sai'}
                    {cur === undefined ? ' (bỏ trống)' : ''}
                  </Verdict>
                </div>
              )}
            </div>
            <div className="flex gap-2 shrink-0">
              {[true, false].map((value) => (
                <button
                  key={String(value)}
                  type="button"
                  role="radio"
                  aria-checked={cur === value}
                  disabled={revealed}
                  onClick={() => onChange({ tf: { ...answer.tf, [idx]: value } })}
                  className={`nb-btn min-w-[72px] px-4 text-sm ${
                    cur === value ? 'nb-btn-primary' : 'nb-btn-soft'
                  }`}
                >
                  {value ? 'Đúng' : 'Sai'}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  </div>
);

const MatchField: React.FC<QuestionAnswerFormProps> = ({
  question,
  answer,
  onChange,
  revealed,
}) => {
  const [activeLeft, setActiveLeft] = useState<number | null>(null);
  const order = useMemo(() => getDeterministicShuffleOrder(question), [question]);
  const pairs = question.pairs ?? [];
  const chosen = answer.match ?? {};

  const pickRight = (right: number) => {
    const next = { ...chosen };
    const owner = pairs.findIndex((_, i) => chosen[i] === right);
    if (owner >= 0) delete next[owner];
    // Chưa chọn thẻ Cột I: chạm thẻ đã ghép để gỡ, chạm thẻ trống để ghép vào mục trống đầu tiên
    const target =
      activeLeft ?? (owner >= 0 ? -1 : pairs.findIndex((_, i) => chosen[i] === undefined));
    if (target >= 0) next[target] = right;
    setActiveLeft(null);
    onChange({ match: next });
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-ink-muted">
        Chạm một thẻ ở Cột I rồi chạm thẻ tương ứng ở Cột II. Chạm lại thẻ Cột II đã ghép để gỡ.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-ink-muted">Cột I</h3>
          {pairs.map((pair, i) => {
            const right = chosen[i];
            const picking = activeLeft === i;
            const ok = right === i;
            const tone = revealed
              ? ok
                ? 'bg-success-soft border-success'
                : 'bg-danger-soft border-danger'
              : picking
                ? 'bg-selected border-primary-ink'
                : 'bg-surface border-line hover:border-line-strong';
            return (
              <button
                key={i}
                type="button"
                disabled={revealed}
                aria-pressed={picking}
                onClick={() => setActiveLeft(picking ? null : i)}
                className={`w-full text-left p-3 rounded-lg border text-sm text-ink space-y-1 transition-colors ${
                  revealed ? 'cursor-default' : 'cursor-pointer'
                } ${tone}`}
              >
                <span className="flex items-center justify-between gap-2">
                  <PairTag index={i}>{i + 1}</PairTag>
                  <span className="text-xs font-semibold text-ink-muted">
                    {right !== undefined
                      ? `Ghép với ${'ABCDEF'[order.indexOf(right)]}`
                      : picking
                        ? 'Chọn thẻ bên Cột II'
                        : revealed
                          ? 'Bỏ trống'
                          : ''}
                  </span>
                </span>
                <span className="block font-medium">
                  <MathText text={pair.left} />
                </span>
                {revealed && !ok && (
                  <span className="block text-success-ink font-semibold">
                    Ghép đúng: <MathText text={pair.right} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-ink-muted">Cột II</h3>
          {order.map((right, pos) => {
            const owner = pairs.findIndex((_, i) => chosen[i] === right);
            return (
              <button
                key={right}
                type="button"
                disabled={revealed}
                onClick={() => pickRight(right)}
                className={`w-full text-left p-3 rounded-lg border text-sm text-ink space-y-1 bg-surface transition-colors ${
                  revealed ? 'cursor-default' : 'cursor-pointer'
                } ${
                  owner >= 0
                    ? 'border-line-strong'
                    : activeLeft !== null
                      ? 'border-dashed border-primary-ink'
                      : 'border-line hover:border-line-strong'
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-ink-muted">
                    {'ABCDEF'[pos]}
                  </span>
                  {owner >= 0 && <PairTag index={owner}>Mục {owner + 1}</PairTag>}
                </span>
                <span className="block">
                  <MathText text={pairs[right]?.right ?? ''} />
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const PairTag: React.FC<{ index: number; children: React.ReactNode }> = ({ index, children }) => (
  <span
    className={`inline-flex items-center px-2 py-0.5 rounded-md border border-line font-mono text-xs font-bold text-ink ${
      MATCH_PAIR_STYLES[index % MATCH_PAIR_STYLES.length].bg
    }`}
  >
    {children}
  </span>
);

const ShortField: React.FC<QuestionAnswerFormProps> = ({
  question,
  answer,
  onChange,
  revealed,
  onEnter,
}) => (
  <div className="space-y-2 nb-reading-zone">
    <label className="block space-y-1.5">
      <span className="text-sm font-semibold">Đáp số</span>
      <input
        type="text"
        autoComplete="off"
        disabled={revealed}
        value={answer.short ?? ''}
        onChange={(e) => onChange({ short: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onEnter?.();
        }}
        className="block w-full sm:max-w-[380px] min-h-[52px] px-4 rounded-lg bg-surface border border-line-strong font-mono text-lg font-bold text-ink"
      />
    </label>
    <p className="text-xs text-ink-muted">
      Dùng dấu phẩy hay dấu chấm thập phân đều được. Kiểm tra yêu cầu làm tròn và đơn vị.
    </p>
    {revealed && <Verdict ok>Đáp án chuẩn: {question.answer}</Verdict>}
  </div>
);
