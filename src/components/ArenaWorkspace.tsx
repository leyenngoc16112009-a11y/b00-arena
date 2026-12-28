import React, { useMemo, useState } from 'react';
import { BookOpenCheck, FilePlus2, Timer } from 'lucide-react';
import type {
  ArenaQuestion,
  ErrorLogEntry,
  ExamJournal,
  ExamSetMeta,
  FormulaFilter,
} from '../types/b00';
import type { ArenaPreset } from '../data/arenaPresets';
import { buildErrorLogInput } from '../utils/arenaGrading';
import { sortByImportOrder } from '../utils/examImportFiles';
import { loadExamSession, loadReviewSpot } from '../utils/examSession';
import type { PlannerLink } from '../utils/studyPlanner';
import { getDefaultVsatMinutes } from '../utils/vsatScoring';
import { AddExamPanel, type ExamSet } from './arena/AddExamPanel';
import type { QuestionActions } from './arena/ExplanationCard';
import { ExamMode } from './arena/ExamMode';
import type { DebriefActions } from './arena/ExamReport';
import { StudyMode } from './arena/StudyMode';

type ArenaView = 'practice' | 'exam' | 'add';

const VIEWS: { id: ArenaView; label: string; icon: React.ReactElement }[] = [
  { id: 'practice', label: 'Luyện tập sâu', icon: <BookOpenCheck /> },
  { id: 'exam', label: 'Phòng thi V-SAT', icon: <Timer /> },
  { id: 'add', label: 'Nạp đề', icon: <FilePlus2 /> },
];

interface ArenaWorkspaceProps extends DebriefActions {
  initialPreset?: ArenaPreset;
  questions: ArenaQuestion[];
  /** Môn, thời gian và ngày nạp của từng đề; đề nạp từ bản cũ không có. */
  examMetas: Record<string, ExamSetMeta>;
  journal: ExamJournal;
  /** Id câu có dòng chưa khắc phục trong Error Log. */
  loggedIds: ReadonlySet<string>;
  freeSlots: number;
  onAddQuestions: (items: ArenaQuestion[]) => void;
  onSaveExam: (items: ArenaQuestion[], meta: ExamSetMeta) => void;
  onDeleteExam: (title: string) => void;
  onOpenFormulaForSubject: (subject: FormulaFilter, query?: string) => void;
  onExamLockChange: (locked: boolean) => void;
  onStartSolving: () => void;
  onRecordErrorLog: (entry: Omit<ErrorLogEntry, 'id' | 'date' | 'synced'>) => void;
  onRecordErrorLogs: (entries: Omit<ErrorLogEntry, 'id' | 'date' | 'synced'>[]) => void;
  onOpenStudyLink: (link: PlannerLink) => void;
  onAnswerRecorded: (questionId: string, correct: boolean) => void;
  onNotify: (msg: string) => void;
}

export const ArenaWorkspace: React.FC<ArenaWorkspaceProps> = ({
  initialPreset,
  questions,
  examMetas,
  journal,
  loggedIds,
  freeSlots,
  onAddQuestions,
  onSaveExam,
  onDeleteExam,
  onOpenFormulaForSubject,
  onExamLockChange,
  onStartSolving,
  onRecordErrorLog,
  onRecordErrorLogs,
  onOpenStudyLink,
  onAnswerRecorded,
  onNotify,
  ...debrief
}) => {
  const [examRunning, setExamRunning] = useState(() => loadExamSession() !== null);
  const [view, setView] = useState<ArenaView>(
    // Rời phòng thi để ôn rồi quay lại thì mở đúng báo cáo đang xem dở
    examRunning || initialPreset?.exam || (!initialPreset && loadReviewSpot()) ? 'exam' : 'practice'
  );
  const [preset, setPreset] = useState<ArenaPreset | undefined>(initialPreset);
  const [presetNonce, setPresetNonce] = useState(0);

  /** Đề mới nạp nhất đứng đầu. */
  const { examSets, orderedQuestions } = useMemo(() => {
    const groups = new Map<string, ArenaQuestion[]>();
    questions.forEach((q) => {
      if (q.examTitle) groups.set(q.examTitle, [...(groups.get(q.examTitle) ?? []), q]);
    });
    const sets = Array.from(groups, ([title, items]): ExamSet => {
      const subject = items.every((q) => q.subject === items[0].subject) ? items[0].subject : null;
      const meta = examMetas[title] ?? {
        title,
        subject,
        minutes: getDefaultVsatMinutes(subject),
        createdAt: 0,
      };
      return { ...meta, count: items.length };
    }).sort((a, b) => b.createdAt - a.createdAt);
    return {
      examSets: sets,
      orderedQuestions: [
        ...[...groups.values()].flatMap(sortByImportOrder),
        ...questions.filter((q) => !q.examTitle),
      ],
    };
  }, [questions, examMetas]);
  const examTitles = useMemo(() => examSets.map((s) => s.title), [examSets]);

  const actions: QuestionActions = {
    loggedIds,
    onNotify,
    onOpenStudyLink,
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
          questions={orderedQuestions}
          examSets={examSets}
          journal={journal}
          onExamLockChange={handleLockChange}
          onStartSolving={onStartSolving}
          onAnswerRecorded={onAnswerRecorded}
          onRecordErrorLogs={onRecordErrorLogs}
          {...debrief}
          {...actions}
        />
      )}

      {view === 'add' && (
        <AddExamPanel
          examSets={examSets}
          questions={questions}
          freeSlots={freeSlots}
          onSave={onSaveExam}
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
