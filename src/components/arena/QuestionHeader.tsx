import React from 'react';
import type { ArenaQuestion } from '../../types/b00';
import { FORMAT_LABELS } from '../../data/arenaPresets';
import { SubjectBadge } from '../SubjectBadge';

/** Dòng thông tin của câu, chừa chỗ bên phải cho đồng hồ và nút. */
export const QuestionHeader: React.FC<{
  question: ArenaQuestion;
  index: number;
  total: number;
  children?: React.ReactNode;
}> = ({ question, index, total, children }) => (
  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-line">
    <div className="space-y-1 min-w-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
        <span className="font-mono text-sm font-bold text-ink tabular-nums">
          Câu {index + 1}/{total}
        </span>
        <SubjectBadge subject={question.subject} />
        <span>{question.exam}</span>
        <span>{FORMAT_LABELS[question.format]}</span>
        {question.isVariant && <span>Biến thể cùng bẫy</span>}
      </div>
      <p className="text-xs text-ink-muted">{question.topic}</p>
    </div>
    <div className="flex flex-wrap items-center gap-2">{children}</div>
  </div>
);
