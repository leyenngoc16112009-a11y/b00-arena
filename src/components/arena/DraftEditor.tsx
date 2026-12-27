import React from 'react';
import { Trash2 } from 'lucide-react';
import type { ArenaQuestion, B00Subject } from '../../types/b00';
import { FORMAT_LABELS } from '../../data/arenaPresets';
import { buildAcceptedShortAnswers, getDraftIssues, type ExamDraft } from '../../utils/examImport';
import { MathText } from '../MathText';
import { SubjectBadge } from '../SubjectBadge';

const field = 'block w-full px-3 py-2 rounded-md border border-line bg-surface text-sm';

interface DraftEditorProps {
  index: number;
  draft: ExamDraft;
  onChange: (next: ExamDraft) => void;
  onRemove: () => void;
}

/** Một câu trong bảng xem trước: tóm tắt đã render công thức, mở ra để sửa nhanh. */
export const DraftEditor: React.FC<DraftEditorProps> = ({ index, draft, onChange, onRemove }) => {
  const { question: q } = draft;
  const issues = getDraftIssues(draft);
  const set = (patch: Partial<ArenaQuestion>, answered = false) =>
    onChange({
      ...draft,
      question: { ...q, ...patch },
      answerMissing: answered ? false : draft.answerMissing,
      answerByAi: answered ? false : draft.answerByAi,
    });

  return (
    <li className="nb-card-sm">
      <details open={issues.length > 0 ? true : undefined}>
        <summary className="px-4 py-3 cursor-pointer space-y-1.5">
          <span className="inline-flex flex-wrap items-center gap-2 text-xs text-ink-muted align-middle">
            <span className="font-mono text-sm font-bold text-ink">Câu {index + 1}</span>
            <SubjectBadge subject={q.subject} />
            <span>{FORMAT_LABELS[q.format]}</span>
            <span>{q.topic}</span>
            {issues.length > 0 ? (
              <strong className="text-danger-ink">Cần sửa: {issues.join(' ')}</strong>
            ) : (
              draft.answerByAi && (
                <strong className="text-warn-ink">Đề không có đáp án, AI tự giải: hãy kiểm tra</strong>
              )
            )}
          </span>
          <span className="block text-sm text-ink line-clamp-3">
            <MathText text={q.question} />
          </span>
        </summary>

        <div className="px-4 pb-4 pt-3 border-t border-line space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Môn">
              <select
                value={q.subject}
                onChange={(e) => set({ subject: e.target.value as B00Subject })}
                className={field}
              >
                <option>Toán học</option>
                <option>Hóa học</option>
                <option>Sinh học</option>
              </select>
            </Field>
            <Field label="Kỳ thi">
              <select
                value={q.exam}
                onChange={(e) => set({ exam: e.target.value as ArenaQuestion['exam'] })}
                className={field}
              >
                <option>VSAT</option>
                <option>THPTQG</option>
              </select>
            </Field>
            <Field label="Chương">
              <input value={q.topic} onChange={(e) => set({ topic: e.target.value })} className={field} />
            </Field>
          </div>

          {q.passage !== undefined && (
            <TextField label="Ngữ liệu" value={q.passage} onChange={(passage) => set({ passage })} />
          )}
          <TextField
            label="Câu hỏi"
            value={q.question}
            onChange={(question) => set({ question })}
            preview
          />

          {q.format === 'mcq4' && (
            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-ink-muted mb-1">
                Phương án (chọn nút tròn ở đáp án đúng)
              </legend>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-2">
                  <label className="w-14 min-h-[44px] flex items-center gap-2 font-mono text-sm font-bold cursor-pointer">
                    <input
                      type="radio"
                      name={`key-${q.id}`}
                      checked={q.correctIndex === i}
                      onChange={() => set({ correctIndex: i }, true)}
                      className="w-5 h-5 accent-(--primary)"
                    />
                    {'ABCD'[i]}
                  </label>
                  <input
                    aria-label={`Phương án ${'ABCD'[i]}`}
                    value={q.options?.[i] ?? ''}
                    onChange={(e) =>
                      set({
                        options: [0, 1, 2, 3].map((k) =>
                          k === i ? e.target.value : (q.options?.[k] ?? '')
                        ),
                      })
                    }
                    className={field}
                  />
                </div>
              ))}
            </fieldset>
          )}

          {q.format === 'tf4' && (
            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-ink-muted mb-1">4 ý Đúng/Sai</legend>
              {[0, 1, 2, 3].map((i) => {
                const update = (patch: { text?: string; answer?: boolean }, answered = false) =>
                  set(
                    {
                      statements: [0, 1, 2, 3].map((k) => ({
                        ...(q.statements?.[k] ?? { text: '', answer: false }),
                        ...(k === i ? patch : {}),
                      })),
                    },
                    answered
                  );
                return (
                  <div key={i} className="flex items-center gap-2">
                    <span className="w-5 font-mono text-sm font-bold">{'abcd'[i]}</span>
                    <input
                      aria-label={`Nội dung ý ${'abcd'[i]}`}
                      value={q.statements?.[i]?.text ?? ''}
                      onChange={(e) => update({ text: e.target.value })}
                      className={field}
                    />
                    <select
                      aria-label={`Đáp án ý ${'abcd'[i]}`}
                      value={q.statements?.[i]?.answer ? 'true' : 'false'}
                      onChange={(e) => update({ answer: e.target.value === 'true' })}
                      className="px-2 rounded-md border border-line bg-surface text-sm font-semibold"
                    >
                      <option value="true">Đúng</option>
                      <option value="false">Sai</option>
                    </select>
                  </div>
                );
              })}
              {draft.answerMissing && (
                <button
                  type="button"
                  onClick={() => onChange({ ...draft, answerMissing: false })}
                  className="nb-btn nb-btn-soft px-3 text-sm"
                >
                  Đã kiểm tra, đáp án 4 ý trên là đúng
                </button>
              )}
            </fieldset>
          )}

          {q.format === 'match' && (
            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-ink-muted mb-1">
                Các cặp ghép đúng (Cột I và Cột II)
              </legend>
              {(q.pairs ?? []).map((pair, i) => (
                <div key={i} className="grid grid-cols-2 gap-2">
                  {(['left', 'right'] as const).map((side) => (
                    <input
                      key={side}
                      aria-label={`Cặp ${i + 1}, ${side === 'left' ? 'Cột I' : 'Cột II'}`}
                      value={pair[side]}
                      onChange={(e) =>
                        set({
                          pairs: q.pairs?.map((p, k) =>
                            k === i ? { ...p, [side]: e.target.value } : p
                          ),
                        })
                      }
                      className={field}
                    />
                  ))}
                </div>
              ))}
              <button
                type="button"
                onClick={() => set({ pairs: [...(q.pairs ?? []), { left: '', right: '' }] })}
                disabled={(q.pairs?.length ?? 0) >= 6}
                className="nb-btn nb-btn-soft px-3 text-sm disabled:opacity-45"
              >
                Thêm cặp
              </button>
            </fieldset>
          )}

          {q.format === 'short' && (
            <Field label="Đáp số">
              <input
                value={q.answer ?? ''}
                onChange={(e) =>
                  set(
                    {
                      answer: e.target.value,
                      acceptedAnswers: buildAcceptedShortAnswers(e.target.value),
                    },
                    true
                  )
                }
                className={`${field} font-mono`}
              />
            </Field>
          )}

          <TextField
            label="Lời giải chi tiết"
            value={q.explanation}
            onChange={(explanation) => set({ explanation })}
          />
          <TextField
            label="Lý thuyết gốc"
            value={q.theoryCore ?? ''}
            onChange={(theoryCore) => set({ theoryCore })}
          />
          <TextField
            label="Hack nhớ nhanh"
            value={q.memoryHack ?? ''}
            onChange={(memoryHack) => set({ memoryHack })}
          />
          <TextField
            label="Bẫy đề thi"
            value={q.trapAlert ?? ''}
            onChange={(trapAlert) => set({ trapAlert })}
          />

          <button
            type="button"
            onClick={onRemove}
            className="nb-btn nb-btn-soft px-3 text-sm !text-danger-ink"
          >
            <Trash2 className="w-4 h-4" />
            Bỏ câu này
          </button>
        </div>
      </details>
    </li>
  );
};

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block space-y-1">
    <span className="text-xs font-semibold text-ink-muted">{label}</span>
    {children}
  </label>
);

const TextField: React.FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  preview?: boolean;
}> = ({ label, value, onChange, preview }) => (
  <div className="space-y-1">
    <Field label={label}>
      <textarea
        rows={Math.min(6, Math.max(2, Math.ceil(value.length / 80)))}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={field}
      />
    </Field>
    {preview && value.includes('$') && (
      <p className="text-sm px-3 py-2 rounded-md bg-canvas whitespace-pre-line">
        <MathText text={value} />
      </p>
    )}
  </div>
);
