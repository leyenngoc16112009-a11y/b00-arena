import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ArenaQuestion,
  ErrorLogEntry,
  ExamAttempt,
  ExamJournal,
  ExamJournalEntry,
  ExamSession,
} from '../../types/b00';
import type { ArenaPreset } from '../../data/arenaPresets';
import { loadCachedQuestionLayers } from '../../utils/aiCache';
import { buildErrorLogInput, countAnsweredParts, gradeQuestion } from '../../utils/arenaGrading';
import { buildJournalEntry, buildOfflineTakeaways } from '../../utils/examDebrief';
import {
  loadExamAttempts,
  loadExamSession,
  loadReviewSpot,
  pushExamAttempt,
  saveExamSession,
  saveReviewSpot,
} from '../../utils/examSession';
import { scoreVsatQuestion } from '../../utils/vsatScoring';
import type { ExamSet } from './AddExamPanel';
import { ExamReport, type DebriefActions } from './ExamReport';
import { ExamRunner } from './ExamRunner';
import { ExamSetup } from './ExamSetup';
import type { QuestionActions } from './ExplanationCard';

interface ExamModeProps extends QuestionActions, DebriefActions {
  preset?: ArenaPreset;
  questions: ArenaQuestion[];
  examSets: ExamSet[];
  journal: ExamJournal;
  onExamLockChange: (locked: boolean) => void;
  onStartSolving?: () => void;
  /** Ghi nhận từng câu đã trả lời khi nộp bài. */
  onAnswerRecorded: (questionId: string, correct: boolean) => void;
  onRecordErrorLogs: (entries: Omit<ErrorLogEntry, 'id' | 'date' | 'synced'>[]) => void;
}

/** Phòng thi: cấu hình -> làm bài -> kết quả và đúc kết. */
export const ExamMode: React.FC<ExamModeProps> = ({
  preset,
  questions,
  examSets,
  journal,
  onExamLockChange,
  onStartSolving,
  onAnswerRecorded,
  onRecordErrorLogs,
  ...actions
}) => {
  const [session, setSession] = useState<ExamSession | null>(loadExamSession);
  const [attempts, setAttempts] = useState<ExamAttempt[]>(loadExamAttempts);
  const [reviewId, setReviewId] = useState<string | null>(() =>
    preset ? null : (loadReviewSpot()?.attemptId ?? null)
  );
  const byId = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);
  const finishedRef = useRef<string | null>(null);

  useEffect(() => saveExamSession(session), [session]);

  // Không mở khóa khi unmount: chuyển tab giữa giờ thi thì vẫn chưa được tra công thức
  const running = session !== null;
  useEffect(() => onExamLockChange(running), [running, onExamLockChange]);

  const { onUpdateJournal } = actions;
  const finish = useCallback(
    (final: ExamSession) => {
      if (finishedRef.current === final.id) return;
      finishedRef.current = final.id;
      let score = 0;
      const mistakes: Omit<ErrorLogEntry, 'id' | 'date' | 'synced'>[] = [];
      final.questionIds.forEach((id) => {
        const q = byId.get(id);
        if (!q) return;
        const answer = final.answers[id];
        const result = gradeQuestion(q, answer);
        score += result.earned;
        // Câu bỏ trống không phải lỗi kiến thức nên không tự vào Error Log và lịch ôn
        if (countAnsweredParts(q, answer) === 0) return;
        onAnswerRecorded(id, result.correct);
        if (!result.correct) {
          mistakes.push({
            ...buildErrorLogInput(q, `${result.detail}, ${scoreVsatQuestion(q, answer)}/6đ`),
            examTitle: final.title,
          });
        }
      });
      const timed = final.timed !== false;
      const finishedAt = Math.min(Date.now(), final.deadline);
      const attempt: ExamAttempt = {
        id: final.id,
        title: final.title,
        questionIds: final.questionIds,
        answers: final.answers,
        flagged: final.flagged,
        secondsById: final.secondsById,
        finishedAt,
        // Tự luyện có thể nghỉ giữa chừng, nên chỉ tính thời gian thật sự ở trong bài
        usedSec: timed
          ? Math.round((finishedAt - final.startedAt) / 1000)
          : Object.values(final.secondsById).reduce((sum, s) => sum + s, 0),
        score: Number(score.toFixed(2)),
        timed,
      };
      const entry = buildJournalEntry(attempt, byId);
      const cached = loadCachedQuestionLayers();
      onUpdateJournal({
        ...entry,
        takeaways: buildOfflineTakeaways(entry, (id) => {
          const q = byId.get(id);
          return q && { ...cached[id], ...q };
        }),
      });
      if (mistakes.length > 0) onRecordErrorLogs(mistakes);
      setAttempts(pushExamAttempt(attempt));
      saveReviewSpot({ attemptId: attempt.id, tab: 'summary', filter: 'all', questionId: '' });
      setSession(null);
      setReviewId(attempt.id);
      window.scrollTo({ top: 0 });
    },
    [byId, onAnswerRecorded, onRecordErrorLogs, onUpdateJournal]
  );

  const review = attempts.find((a) => a.id === reviewId);
  // Bài làm trước khi có nhật ký: dựng lại từ đáp án đã lưu
  const reviewEntry = useMemo<ExamJournalEntry | null>(
    () => (review ? (journal[review.id] ?? buildJournalEntry(review, byId)) : null),
    [review, journal, byId]
  );

  if (session) {
    return (
      <ExamRunner
        key={session.id}
        session={session}
        byId={byId}
        onChange={setSession}
        onFinish={finish}
      />
    );
  }

  if (review && reviewEntry) {
    return (
      <ExamReport
        key={review.id}
        attempt={review}
        entry={reviewEntry}
        byId={byId}
        onBack={() => {
          saveReviewSpot(null);
          setReviewId(null);
        }}
        {...actions}
      />
    );
  }

  return (
    <ExamSetup
      preset={preset}
      questions={questions}
      examSets={examSets}
      attempts={attempts}
      journal={journal}
      onReview={setReviewId}
      onStart={(picked, title, minutes) => {
        const now = Date.now();
        setSession({
          id: `exam_${now}`,
          title,
          questionIds: picked.map((q) => q.id),
          answers: {},
          flagged: [],
          secondsById: {},
          currentIdx: 0,
          startedAt: now,
          timed: minutes !== null,
          deadline: minutes === null ? Number.MAX_SAFE_INTEGER : now + minutes * 60_000,
        });
        onStartSolving?.();
        window.scrollTo({ top: 0 });
      }}
    />
  );
};
