import React, { useState } from 'react';
import type { B00Subject, FormulaItem, MemoryHack } from '../types/b00';

interface AddCheatFormProps {
  onAddFormula: (item: Omit<FormulaItem, 'id' | 'custom'>) => void;
  onAddHack: (hack: Omit<MemoryHack, 'id' | 'custom'>) => void;
  onDone: () => void;
}

const EMPTY = { title: '', topic: '', body: '', units: '', trap: '' };
const field = 'block w-full px-3 py-2 rounded-md border border-line bg-surface text-sm';

export const AddCheatForm: React.FC<AddCheatFormProps> = ({ onAddFormula, onAddHack, onDone }) => {
  const [kind, setKind] = useState<'formula' | 'hack'>('formula');
  const [subject, setSubject] = useState<B00Subject>('Toán học');
  const [values, setValues] = useState(EMPTY);
  const [error, setError] = useState('');

  const bind = (key: keyof typeof EMPTY) => ({
    value: values[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setValues((prev) => ({ ...prev, [key]: e.target.value })),
    className: field,
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const [title, body, topic] = [values.title.trim(), values.body.trim(), values.topic.trim()];
    if (!title || !body) {
      setError('Hãy nhập tên và nội dung.');
      return;
    }
    if (kind === 'formula') {
      onAddFormula({
        name: title,
        subject,
        topic: topic || 'Công thức tự thêm',
        formula: body,
        units: values.units.trim(),
        trap: values.trap.trim(),
      });
    } else {
      onAddHack({ title, subject, rule: body, topic: topic || undefined });
    }
    onDone();
  };

  return (
    <form onSubmit={submit} className="p-4 rounded-md bg-canvas border border-line space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Loại thẻ">
        {(['formula', 'hack'] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={`nb-btn px-4 text-sm ${kind === k ? 'nb-btn-yellow' : 'nb-btn-soft'}`}
          >
            {k === 'formula' ? 'Công thức' : 'Hack nhớ'}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Label text="Tên">
          <input {...bind('title')} />
        </Label>
        <Label text="Môn">
          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value as B00Subject)}
            className={field}
          >
            <option>Toán học</option>
            <option>Hóa học</option>
            <option>Sinh học</option>
          </select>
        </Label>
        <Label text="Chương (không bắt buộc)">
          <input {...bind('topic')} />
        </Label>
      </div>
      <Label
        text={
          kind === 'formula'
            ? 'Công thức, mỗi dòng "Nhãn: biểu thức", hỗ trợ LaTeX'
            : 'Quy tắc, câu vần hoặc liên tưởng'
        }
      >
        <textarea
          rows={3}
          placeholder={kind === 'formula' ? 'Thể tích tứ diện vuông: $$V = \\frac{1}{6}abc$$' : ''}
          {...bind('body')}
        />
      </Label>
      {kind === 'formula' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Label text="Chú thích đại lượng và đơn vị">
            <input {...bind('units')} />
          </Label>
          <Label text="Bẫy đề thi">
            <input {...bind('trap')} />
          </Label>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger-ink">
          {error}
        </p>
      )}
      <button type="submit" className="nb-btn nb-btn-primary px-5 text-sm">
        Lưu
      </button>
    </form>
  );
};

const Label: React.FC<{ text: string; children: React.ReactNode }> = ({ text, children }) => (
  <label className="block space-y-1">
    <span className="text-xs font-semibold text-ink-muted">{text}</span>
    {children}
  </label>
);
