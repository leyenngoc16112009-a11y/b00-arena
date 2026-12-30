import React, { useMemo, useState } from 'react';
import { BookOpenCheck, FilePlus2, Timer } from 'lucide-react';
import type {
  ArenaQuestion,
  ErrorLogEntry,
  ExamAttempt,
  ExamJournal,
  ExamSetMeta,
  FormulaFilter,
  MemoryHack,
} from '../types/b00';
import type { ArenaPreset } from '../data/arenaPresets';
import { buildErrorLogInput } from '../utils/arenaGrading';
import { buildHistoryRows } from '../utils/examAttempts';
import { deleteExamImages } from '../utils/examImages';
import { collectImageIds, sortByImportOrder } from '../utils/examImportFiles';
import { loadExamSession, loadReviewSpot } from '../utils/examSession';
import type { PlannerLink } from '../utils/studyPlanner';
import { getDefaultVsatMinutes } from '../utils/vsatScoring';
import { AddExamPanel, type ExamSet } from './arena/AddExamPanel';
import type { QuestionActions } from './arena/ExplanationCard';
import { ExamHistory } from './arena/ExamHistory';
import { ExamMode } from './arena/ExamMode';
import type { DebriefActions } from './arena/ExamReport';
import type { AttachImages } from './arena/ExamSetup';
import { StudyMode } from './arena/StudyMode';

type ArenaView = 'practice' | 'exam' | 'add';

const VIEWS: { id: ArenaView; label: string; icon: React.ReactElement }[] = [
  { id: 'practice', label: 'Luyện tập sâu', icon: <BookOpenCheck /> },
  { id: 'exam', label: 'Phòng thi V-SAT', icon: <Timer /> },
  { id: 'add', label: 'Nạp đề', icon: <FilePlus2 /> },
];

export type ArenaSection = 'arena' | 'history';

interface ArenaWorkspaceProps extends DebriefActions {
  /** Hai tab dùng chung một workspace để bài đang luyện không mất khi ghé Lịch sử. */
  section: ArenaSection;
  onSectionChange: (section: ArenaSection) => void;
  attempts: ExamAttempt[];
  onSaveAttempt: (attempt: ExamAttempt) => void;
  onDeleteAttempt: (id: string) => void;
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
  /** Dòng trạng thái đồng bộ đề lên Cloud. */
  syncStatus: React.ReactNode;
  /** Hẹn một lượt Cloud Sync sau khi lưu hoặc xóa bài làm dở. */
  onProgressChange: () => void;
  /** Thẻ đang có trong Cheat Sheet Hub, để Knowledge Pack không nạp trùng. */
  hacks: MemoryHack[];
  onSaveKnowledge: (hacks: MemoryHack[]) => void;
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
  section,
  onSectionChange,
  attempts,
  onSaveAttempt,
  onDeleteAttempt,
  initialPreset,
  questions,
  examMetas,
  journal,
  loggedIds,
  freeSlots,
  onAddQuestions,
  onSaveExam,
  onDeleteExam,
  syncStatus,
  onProgressChange,
  hacks,
  onSaveKnowledge,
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
  const [view, setView] = useState<ArenaView>(() => {
    // Rời phòng thi để ôn rồi quay lại thì mở đúng báo cáo đang xem dở
    const spot = initialPreset ? null : loadReviewSpot();
    const reviewing = spot !== null && spot.from !== 'history';
    return examRunning || initialPreset?.exam || reviewing ? 'exam' : 'practice';
  });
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

  const byId = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);
  const history = useMemo(
    () => buildHistoryRows(attempts, journal, byId),
    [attempts, journal, byId]
  );

  const openExam = (next: ArenaPreset, mode: ArenaView) => {
    setPreset(next);
    setPresetNonce((n) => n + 1);
    setView(mode);
    onSectionChange('arena');
  };

  /** Lưu lại trọn đề với ảnh mới gắn, nhờ vậy Cloud Sync nhận ra đề vừa đổi. */
  const attachExamImages: AttachImages = (title, apply) => {
    const set = examSets.find((s) => s.title === title);
    if (!set) return;
    const { count: _count, ...meta } = set;
    const before = questions.filter((q) => q.examTitle === title);
    const after = before.map(apply);
    const inUse = collectImageIds([...questions.filter((q) => q.examTitle !== title), ...after]);
    const dropped = [...collectImageIds(before)].filter((id) => !inUse.has(id));
    void deleteExamImages(dropped).catch(() => undefined);
    onSaveExam(after, meta);
    onNotify(`Đã gắn ảnh vào "${title}". Ảnh sẽ lên Cloud ở lượt đồng bộ kế tiếp.`);
  };

  const actions: QuestionActions = {
    loggedIds,
    onNotify,
    onOpenStudyLink,
    onLogQuestion: (question, detail, answer) => {
      onRecordErrorLog(buildErrorLogInput(question, detail, answer));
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
        <h1 className="text-xl font-bold">
          {section === 'history' ? 'Lịch sử làm bài' : 'Đấu Trường B00'}
        </h1>
        {!examRunning && section === 'arena' && (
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
      <div hidden={section !== 'arena' || view !== 'practice'}>
        <StudyMode
          key={`study-${presetNonce}`}
          active={section === 'arena' && view === 'practice'}
          preset={preset?.exam ? undefined : preset}
          questions={questions}
          examTitles={examTitles}
          onOpenFormulaForSubject={onOpenFormulaForSubject}
          onStartSolving={onStartSolving}
          onAddQuestions={onAddQuestions}
          onGraded={(question, result, answer, confidence) => {
            onAnswerRecorded(question.id, result.correct);
            if (!result.correct) {
              onRecordErrorLog(buildErrorLogInput(question, result.detail, answer, confidence));
              onNotify('Chưa trọn điểm. Câu này đã vào Error Log và lịch ôn 1–3–7 ngày.');
            }
          }}
          {...actions}
        />
      </div>

      {section === 'history' && (
        <ExamHistory
          rows={history}
          byId={byId}
          journal={journal}
          locked={examRunning}
          onOpenExams={() => {
            setView('exam');
            onSectionChange('arena');
          }}
          onRetake={({ title, questionIds }) =>
            openExam({ exam: true, retake: { title, questionIds } }, 'exam')
          }
          onDelete={onDeleteAttempt}
          {...debrief}
          {...actions}
        />
      )}

      {section === 'arena' && view === 'exam' && (
        <ExamMode
          key={`exam-${presetNonce}`}
          preset={preset?.exam ? preset : undefined}
          questions={orderedQuestions}
          examSets={examSets}
          journal={journal}
          history={history}
          onDeleteExam={onDeleteExam}
          onAttachImages={attachExamImages}
          onSaveAttempt={onSaveAttempt}
          onOpenHistory={() => onSectionChange('history')}
          onProgressChange={onProgressChange}
          onExamLockChange={handleLockChange}
          onStartSolving={onStartSolving}
          onAnswerRecorded={onAnswerRecorded}
          onRecordErrorLogs={onRecordErrorLogs}
          {...debrief}
          {...actions}
        />
      )}

      {section === 'arena' && view === 'add' && (
        <AddExamPanel
          examSets={examSets}
          questions={questions}
          freeSlots={freeSlots}
          onSave={onSaveExam}
          onDeleteExam={onDeleteExam}
          syncStatus={syncStatus}
          hacks={hacks}
          onSaveKnowledge={onSaveKnowledge}
          onOpenExam={(examTitle, mode) => openExam({ exam: mode === 'exam', examTitle }, mode)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
