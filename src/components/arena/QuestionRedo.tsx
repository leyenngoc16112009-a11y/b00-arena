import React, { useState } from 'react';
import { CheckCircle2, EyeOff, XCircle } from 'lucide-react';
import type { ArenaAnswer, ArenaQuestion } from '../../types/b00';
import { getIncompleteNotice, gradeQuestion, type GradeResult } from '../../utils/arenaGrading';
import { ExplanationCard, type QuestionActions } from './ExplanationCard';
import { QuestionAnswerForm } from './QuestionAnswerForm';

export const ResultLine: React.FC<{ result: GradeResult }> = ({ result }) => (
  <p
    role="status"
    className={`flex items-center gap-2 text-base font-bold ${
      result.correct ? 'text-success-ink' : 'text-danger-ink'
    }`}
  >
    {result.correct ? (
      <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
    ) : (
      <XCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
    )}
    {result.correct ? 'Chính xác' : 'Chưa trọn điểm'}: {String(result.earned).replace('.', ',')}/1đ.{' '}
    {result.detail}
  </p>
);

interface QuestionRedoProps extends QuestionActions {
  question: ArenaQuestion;
  /** Chỉ gọi ở lần kiểm tra đầu tiên; các lần che đáp án làm lại không tính vào lịch ôn. */
  onFirstCheck?: (result: GradeResult) => void;
  /** Nút phụ cạnh nút chính, ví dụ "Câu tiếp theo" sau khi đã kiểm tra. */
  renderNext?: (checked: boolean) => React.ReactNode;
}

/** Tự giải lại từ đầu: đáp án cũ và lời giải bị che cho tới khi bấm Kiểm tra. */
export const QuestionRedo: React.FC<QuestionRedoProps> = ({
  question,
  onFirstCheck,
  renderNext,
  ...actions
}) => {
  const [answer, setAnswer] = useState<ArenaAnswer>({});
  const [result, setResult] = useState<GradeResult | null>(null);
  const [checkedOnce, setCheckedOnce] = useState(false);

  const check = () => {
    const notice = getIncompleteNotice(question, answer);
    if (notice) {
      actions.onNotify(notice);
      return;
    }
    const graded = gradeQuestion(question, answer);
    setResult(graded);
    if (!checkedOnce) {
      setCheckedOnce(true);
      onFirstCheck?.(graded);
    }
  };

  return (
    <div className="space-y-5">
      <QuestionAnswerForm
        question={question}
        answer={answer}
        onChange={setAnswer}
        revealed={result !== null}
        onEnter={check}
      />
      {result && (
        <>
          <ResultLine result={result} />
          <ExplanationCard question={question} detail={result.detail} answer={answer} {...actions} />
        </>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {result ? (
          <button
            type="button"
            onClick={() => {
              setAnswer({});
              setResult(null);
            }}
            className="nb-btn nb-btn-soft px-4 text-sm"
          >
            <EyeOff className="w-4 h-4" />
            Che đáp án &amp; Làm lại
          </button>
        ) : (
          <button type="button" onClick={check} className="nb-btn nb-btn-primary px-5 text-sm">
            Kiểm tra
          </button>
        )}
        {renderNext?.(result !== null)}
      </div>
    </div>
  );
};
