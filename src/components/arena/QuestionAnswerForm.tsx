import React, { useId, useMemo, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import type { ArenaAnswer, ArenaQuestion } from '../../types/b00';
import { MATCH_PAIR_STYLES } from '../../data/arenaPresets';
import { countRightParts, getMatchRights, isMatchRight } from '../../utils/arenaGrading';
import { getDeterministicShuffleOrder, getStatementText, splitPassage } from '../../utils/arenaHelpers';
import { MathText } from '../MathText';
import { RichText } from '../RichText';
import { QuestionFigures } from './QuestionFigures';

interface QuestionAnswerFormProps {
  question: ArenaQuestion;
  answer: ArenaAnswer;
  onChange: (next: ArenaAnswer) => void;
  /** Hiện đáp án đúng và khóa nhập. */
  revealed: boolean;
  onEnter?: () => void;
  /** Phòng thi tự hiện ngữ liệu chung ở khung riêng. */
  hidePassage?: boolean;
  /** Phòng thi hiện hình của câu ở cột bên cạnh. */
  hideFigures?: boolean;
  /** Thang điểm ghi trên câu Đúng/Sai; mặc định theo kỳ thi của câu. */
  scoring?: 'vsat' | 'thpt';
}

/** Ngữ liệu chung; lời dặn cách làm bài lẫn trong đó do `QuestionAnswerForm` hiện riêng. */
export const PassageBlock: React.FC<{ question: ArenaQuestion }> = ({ question }) => {
  const { body } = splitPassage(question.passage);
  if (!body && !question.passageImageIds?.length) return null;
  return (
    <div className="space-y-3 max-w-[740px]">
      {body && (
        <div className="p-4 rounded-lg bg-canvas border border-line text-base leading-[1.68]">
          <RichText text={body} />
        </div>
      )}
      <QuestionFigures ids={question.passageImageIds} label="Hình của ngữ liệu" />
    </div>
  );
};

/** Ngữ liệu, câu hỏi và ô trả lời cho cả 4 dạng; dùng chung cho Luyện tập, Thi thử, Xem lại, Ôn lỗi. */
export const QuestionAnswerForm: React.FC<QuestionAnswerFormProps> = (props) => {
  const { question } = props;
  const { note } = splitPassage(question.passage);
  return (
    <div className="min-w-0 space-y-5">
      <div className="nb-reading-zone space-y-3">
        {!props.hidePassage && <PassageBlock question={question} />}
        {note && <p className="text-sm leading-[1.55] text-ink-muted">{note}</p>}
        <RichText
          text={question.question}
          as="h2"
          textClassName="font-semibold text-[17px] sm:text-[19px] leading-[1.55] text-ink"
        />
        {!props.hideFigures && (
          <QuestionFigures ids={question.imageIds} label="Hình của câu hỏi" />
        )}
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

const TF_SCALE_NOTE = {
  vsat: 'Thang V-SAT: đúng 1 ý 1đ, 2 ý 2đ, 3 ý 3đ, đủ 4 ý 6đ',
  thpt: 'Thang điểm: đúng 1 ý 0,1đ, 2 ý 0,25đ, 3 ý 0,5đ, 4 ý 1,0đ',
};

const TrueFalseField: React.FC<QuestionAnswerFormProps> = ({
  question,
  answer,
  onChange,
  revealed,
  scoring = question.exam === 'VSAT' ? 'vsat' : 'thpt',
}) => {
  // Cùng một câu có thể hiện hai lần trên trang, nên tên nhóm radio phải riêng cho từng bảng
  const groupId = useId();
  return (
    <div className="space-y-2 nb-reading-zone">
      <p className="text-xs text-ink-muted">{TF_SCALE_NOTE[scoring]}</p>
      <table className="w-full border-collapse border border-line text-base">
        <thead>
          <tr className="bg-canvas text-sm">
            <th scope="col" className="border border-line px-3 py-2 text-left font-semibold">
              Mệnh đề
            </th>
            {['Đúng', 'Sai'].map((h) => (
              <th
                key={h}
                scope="col"
                className="border border-line px-1 py-2 w-16 sm:w-20 text-center font-semibold"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(question.statements ?? []).map((st, idx) => {
            const cur = answer.tf?.[idx];
            return (
              <tr key={idx}>
                <th
                  scope="row"
                  className="border border-line px-3 py-3 text-left font-normal leading-[1.6] whitespace-pre-line"
                >
                  <span className="font-semibold">{'abcd'[idx]}) </span>
                  <MathText text={getStatementText(st.text, idx)} />
                  {revealed && (
                    <span className="block mt-1">
                      <Verdict ok={cur === st.answer}>
                        Đáp án: {st.answer ? 'Đúng' : 'Sai'}
                        {cur === undefined ? ' (bỏ trống)' : ''}
                      </Verdict>
                    </span>
                  )}
                </th>
                {[true, false].map((value) => (
                  <td
                    key={String(value)}
                    className={`border border-line p-0 ${
                      revealed && value === st.answer
                        ? 'bg-success-soft'
                        : cur !== value
                          ? ''
                          : revealed
                            ? 'bg-danger-soft'
                            : 'bg-selected'
                    }`}
                  >
                    <label
                      className={`flex items-center justify-center min-h-[56px] ${
                        revealed ? '' : 'cursor-pointer'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`${groupId}-${idx}`}
                        aria-label={`Ý ${'abcd'[idx]}: ${value ? 'Đúng' : 'Sai'}`}
                        checked={cur === value}
                        disabled={revealed}
                        onChange={() => onChange({ tf: { ...answer.tf, [idx]: value } })}
                        className="w-6 h-6 accent-(--primary)"
                      />
                    </label>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

const RIGHT_LABELS = 'abcdefghij';

const MatchField: React.FC<QuestionAnswerFormProps> = ({
  question,
  answer,
  onChange,
  revealed,
}) => {
  const [activeLeft, setActiveLeft] = useState<number | null>(null);
  const order = useMemo(() => getDeterministicShuffleOrder(question), [question]);
  const pairs = question.pairs ?? [];
  const rights = getMatchRights(question);
  const chosen = answer.match ?? {};
  const ownerOf = (right: number) => pairs.findIndex((_, i) => chosen[i] === right);

  /** Mỗi mục Cột II chỉ thuộc một mục Cột I: ghép lại thì gỡ khỏi chỗ cũ. */
  const assign = (left: number, right: number | null) => {
    const next = { ...chosen };
    const owner = right === null ? -1 : ownerOf(right);
    if (owner >= 0) delete next[owner];
    if (right === null) delete next[left];
    else next[left] = right;
    setActiveLeft(null);
    onChange({ match: next });
  };

  const pickRight = (right: number) => {
    const owner = ownerOf(right);
    // Chưa chọn mục Cột I: chạm thẻ đã ghép để gỡ, chạm thẻ trống để ghép vào mục trống đầu tiên
    if (activeLeft !== null) assign(activeLeft, right);
    else if (owner >= 0) assign(owner, null);
    else {
      const empty = pairs.findIndex((_, i) => chosen[i] === undefined);
      if (empty >= 0) assign(empty, right);
    }
  };

  return (
    <div className="@container space-y-3">
      {!revealed && (
        <p className="text-xs text-ink-muted">
          Chọn chữ cái ngay ở mỗi mục Cột I, hoặc chạm mục Cột I rồi chạm mục tương ứng ở Cột II.
        </p>
      )}
      <div className="grid grid-cols-1 @lg:grid-cols-2 gap-4">
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-ink-muted">Cột I</h3>
          {pairs.map((pair, i) => {
            const right = chosen[i];
            const picking = activeLeft === i;
            const ok = isMatchRight(question, answer, i);
            const tone = revealed
              ? ok
                ? 'bg-success-soft border-success'
                : 'bg-danger-soft border-danger'
              : picking
                ? 'bg-selected border-primary-ink'
                : right !== undefined
                  ? 'bg-surface border-line-strong'
                  : 'bg-surface border-line';
            const label = right === undefined ? '' : RIGHT_LABELS[order.indexOf(right)];
            return (
              <div key={i} className={`flex items-stretch gap-2 rounded-lg border text-sm text-ink ${tone}`}>
                <button
                  type="button"
                  disabled={revealed}
                  aria-pressed={picking}
                  onClick={() => setActiveLeft(picking ? null : i)}
                  className={`flex-1 min-w-0 text-left p-3 space-y-1 ${
                    revealed ? 'cursor-default' : 'cursor-pointer'
                  }`}
                >
                  <span className="flex items-start gap-2">
                    <PairTag index={i} filled={right !== undefined}>
                      {i + 1}
                    </PairTag>
                    <span className="font-medium min-w-0">
                      <MathText text={pair.left} />
                    </span>
                  </span>
                  {picking && <span className="block text-xs text-ink-muted">Chọn mục ở Cột II</span>}
                  {revealed && !ok && (
                    <span className="block text-success-ink font-semibold">
                      Ghép đúng: {RIGHT_LABELS[order.indexOf(i)]}) <MathText text={pair.right} />
                    </span>
                  )}
                </button>
                {revealed ? (
                  <span className="shrink-0 self-center pr-3 font-mono font-bold">
                    {label || <span className="font-sans text-xs font-semibold">Bỏ trống</span>}
                  </span>
                ) : (
                  <select
                    aria-label={`Mục ${i + 1} ghép với`}
                    value={right ?? ''}
                    onChange={(e) => assign(i, e.target.value === '' ? null : Number(e.target.value))}
                    className="shrink-0 self-center mr-2 w-[72px] px-2 rounded-md border border-line-strong bg-surface font-mono text-base font-bold"
                  >
                    <option value="">–</option>
                    {order.map((r, pos) => {
                      const owner = ownerOf(r);
                      return (
                        <option key={r} value={r}>
                          {RIGHT_LABELS[pos]}
                          {owner >= 0 && owner !== i ? ` (mục ${owner + 1})` : ''}
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>
            );
          })}
        </div>
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-ink-muted">Cột II</h3>
          {order.map((right, pos) => {
            const owner = ownerOf(right);
            return (
              <button
                key={right}
                type="button"
                disabled={revealed}
                onClick={() => pickRight(right)}
                className={`w-full text-left p-3 rounded-lg border text-sm text-ink flex items-start gap-2 transition-colors ${
                  revealed ? 'cursor-default' : 'cursor-pointer'
                } ${
                  owner >= 0
                    ? `border-line-strong ${MATCH_PAIR_STYLES[owner % MATCH_PAIR_STYLES.length].bg}`
                    : activeLeft !== null
                      ? 'bg-surface border-dashed border-primary-ink'
                      : 'bg-surface border-line hover:border-line-strong'
                }`}
              >
                <span className="font-mono font-bold">{RIGHT_LABELS[pos]})</span>
                <span className="flex-1 min-w-0">
                  <MathText text={rights[right] ?? ''} />
                </span>
                {owner >= 0 && (
                  <PairTag index={owner} filled>
                    Mục {owner + 1}
                  </PairTag>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const PairTag: React.FC<{ index: number; filled: boolean; children: React.ReactNode }> = ({
  index,
  filled,
  children,
}) => (
  <span
    className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-md border border-line-strong font-mono text-xs font-bold text-ink ${
      filled ? MATCH_PAIR_STYLES[index % MATCH_PAIR_STYLES.length].bg : 'bg-surface'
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
}) => {
  const right = countRightParts(question, answer) > 0;
  const tone = !revealed
    ? 'bg-surface border-line-strong'
    : right
      ? 'bg-success-soft border-success'
      : 'bg-danger-soft border-danger';
  return (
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
          className={`block w-full sm:max-w-[380px] min-h-[52px] px-4 rounded-lg border font-mono text-lg font-bold text-ink ${tone}`}
        />
      </label>
      <p className="text-xs text-ink-muted">
        Dùng dấu phẩy hay dấu chấm thập phân đều được. Kiểm tra yêu cầu làm tròn và đơn vị.
      </p>
      {revealed && (
        <p className="flex flex-wrap gap-x-4 gap-y-1">
          {!right && (
            <Verdict ok={false}>
              {answer.short?.trim() ? `Bạn nhập: ${answer.short.trim()}` : 'Bỏ trống'}
            </Verdict>
          )}
          <Verdict ok>Đáp án chuẩn: {question.answer}</Verdict>
        </p>
      )}
    </div>
  );
};
