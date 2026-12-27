import React, { useMemo, useState } from 'react';
import { BookOpenCheck, FilePlus2, Timer } from 'lucide-react';
import type { ArenaQuestion, ErrorLogEntry, FormulaFilter } from '../types/b00';
import type { ArenaPreset } from '../data/arenaPresets';
import { buildErrorLogInput } from '../utils/arenaGrading';
import { loadExamSession } from '../utils/examSession';
import { AddExamPanel, type ExamSet } from './arena/AddExamPanel';
import type { QuestionActions } from './arena/ExplanationCard';
import { ExamMode } from './arena/ExamMode';
import { StudyMode } from './arena/StudyMode';

type ArenaView = 'practice' | 'exam' | 'add';

const VIEWS: { id: ArenaView; label: string; icon: React.ReactElement }[] = [
  { id: 'practice', label: 'Luyện tập sâu', icon: <BookOpenCheck /> },
  { id: 'exam', label: 'Thi thử bấm giờ', icon: <Timer /> },
  { id: 'add', label: 'Thêm đề', icon: <FilePlus2 /> },
];

interface ArenaWorkspaceProps {
  initialPreset?: ArenaPreset;
  questions: ArenaQuestion[];
  /** Id câu có dòng chưa khắc phục trong Error Log. */
  loggedIds: ReadonlySet<string>;
  freeSlots: number;
  onAddQuestions: (items: ArenaQuestion[]) => void;
  onDeleteExam: (title: string) => void;
  onOpenFormulaForSubject: (subject: FormulaFilter, query?: string) => void;
  onExamLockChange: (locked: boolean) => void;
  onStartSolving: () => void;
  onRecordErrorLog: (entry: Omit<ErrorLogEntry, 'id' | 'date' | 'synced'>) => void;
  onAnswerRecorded: (questionId: string, correct: boolean) => void;
  onNotify: (msg: string) => void;
}

export const ArenaWorkspace: React.FC<ArenaWorkspaceProps> = ({
  initialPreset,
  questions,
  loggedIds,
  freeSlots,
  onAddQuestions,
  onDeleteExam,
  onOpenFormulaForSubject,
  onExamLockChange,
  onStartSolving,
  onRecordErrorLog,
  onAnswerRecorded,
  onNotify,
}) => {
  const [examRunning, setExamRunning] = useState(() => loadExamSession() !== null);
  const [view, setView] = useState<ArenaView>(
    examRunning || initialPreset?.exam ? 'exam' : 'practice'
  );
  const [preset, setPreset] = useState<ArenaPreset | undefined>(initialPreset);
  const [presetNonce, setPresetNonce] = useState(0);

  const examSets = useMemo<ExamSet[]>(() => {
    const counts = new Map<string, number>();
    questions.forEach((q) => {
      if (q.examTitle) counts.set(q.examTitle, (counts.get(q.examTitle) ?? 0) + 1);
    });
    return Array.from(counts, ([title, count]) => ({ title, count }));
  }, [questions]);
  const examTitles = useMemo(() => examSets.map((s) => s.title), [examSets]);

  const actions: QuestionActions = {
    loggedIds,
    onNotify,
    onLogQuestion: (question, detail) => {
      onRecordErrorLog(buildErrorLogInput(question, detail));
      onNotify('Đã lưu câu vào Error Log, hẹn ôn lại theo lịch 1–3–7 ngày.');
    },
  };

  const handleLockChange = React.useCallback(
    (locked: boolean) => {
      setExamRunning(locked);
      onExamLockChange(locked);
    },
    [onExamLockChange]
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Đấu Trường B00</h1>
        {!examRunning && (
          <div role="tablist" aria-label="Chế độ" className="flex flex-wrap gap-2">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={view === v.id}
                onClick={() => setView(v.id)}
                className={`nb-btn px-4 text-sm ${view === v.id ? 'nb-btn-yellow' : 'nb-btn-soft'}`}
              >
                <span aria-hidden="true" className="[&>svg]:w-4 [&>svg]:h-4">
                  {v.icon}
                </span>
                {v.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Ẩn thay vì unmount để bài đang luyện không mất khi ghé tab khác trong Đấu Trường */}
      <div hidden={view !== 'practice'}>
        <StudyMode
          key={`study-${presetNonce}`}
          active={view === 'practice'}
          preset={preset?.exam ? undefined : preset}
          questions={questions}
          examTitles={examTitles}
          onOpenFormulaForSubject={onOpenFormulaForSubject}
          onStartSolving={onStartSolving}
          onAddQuestions={onAddQuestions}
          onGraded={(question, result, confidence) => {
            onAnswerRecorded(question.id, result.correct);
            if (!result.correct) {
              onRecordErrorLog(buildErrorLogInput(question, result.detail, confidence));
              onNotify('Chưa trọn điểm. Câu này đã vào Error Log và lịch ôn 1–3–7 ngày.');
            }
          }}
          {...actions}
        />
      </div>

      {view === 'exam' && (
        <ExamMode
          key={`exam-${presetNonce}`}
          preset={preset?.exam ? preset : undefined}
          questions={questions}
          examTitles={examTitles}
          onExamLockChange={handleLockChange}
          onStartSolving={onStartSolving}
          onAnswerRecorded={onAnswerRecorded}
          {...actions}
        />
      )}

      {view === 'add' && (
        <AddExamPanel
          examSets={examSets}
          freeSlots={freeSlots}
          onSave={onAddQuestions}
          onDeleteExam={onDeleteExam}
          onOpenExam={(examTitle, mode) => {
            setPreset({ exam: mode === 'exam', examTitle });
            setPresetNonce((n) => n + 1);
            setView(mode);
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
