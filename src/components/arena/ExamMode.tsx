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
import { formatVnDateTime } from '../../utils/dateFormat';
import { describeDelta, withScoreSummary, type HistoryRow } from '../../utils/examAttempts';
import { buildJournalEntry, buildOfflineTakeaways } from '../../utils/examDebrief';
import {
  autosaveDraft,
  draftToSession,
  getSessionExamId,
  removeDraft,
  saveDraft,
  useExamDrafts,
} from '../../utils/examDrafts';
import {
  loadExamSession,
  loadReviewSpot,
  saveExamSession,
  saveReviewSpot,
} from '../../utils/examSession';
import { scoreVsatQuestion } from '../../utils/vsatScoring';
import type { ExamSet } from './AddExamPanel';
import { ExamReport, type DebriefActions } from './ExamReport';
import { ExamRunner } from './ExamRunner';
import { ExamSetup, type AttachImages } from './ExamSetup';
import type { QuestionActions } from './ExplanationCard';

interface ExamModeProps extends QuestionActions, DebriefActions {
  preset?: ArenaPreset;
  questions: ArenaQuestion[];
  examSets: ExamSet[];
  journal: ExamJournal;
  /** Lịch sử làm bài, lượt mới nhất đứng đầu. */
  history: HistoryRow[];
  onDeleteExam: (title: string) => void;
  onAttachImages: AttachImages;
  onSaveAttempt: (attempt: ExamAttempt) => void;
  onOpenHistory: () => void;
  onRequestSync: () => void;
  onExamLockChange: (locked: boolean) => void;
  onStartSolving?: () => void;
  /** Ghi nhận từng câu đã trả lời khi nộp bài. */
  onAnswerRecorded: (questionId: string, correct: boolean) => void;
  onRecordErrorLogs: (entries: Omit<ErrorLogEntry, 'id' | 'date' | 'synced'>[]) => void;
}

export function describeAttempt(row: HistoryRow): string {
  return [`Lần ${row.no}`, `nộp lúc ${formatVnDateTime(row.attempt.finishedAt)}`, describeDelta(row)]
    .filter(Boolean)
    .join(', ');
}

/** Phòng thi: cấu hình -> làm bài -> kết quả và đúc kết. */
export const ExamMode: React.FC<ExamModeProps> = ({
  preset,
  questions,
  examSets,
  journal,
  history,
  onDeleteExam,
  onAttachImages,
  onSaveAttempt,
  onOpenHistory,
  onRequestSync,
  onExamLockChange,
  onStartSolving,
  onAnswerRecorded,
  onRecordErrorLogs,
  ...actions
}) => {
  const [session, setSession] = useState<ExamSession | null>(loadExamSession);
  const [reviewId, setReviewId] = useState<string | null>(() => {
    const spot = preset ? null : loadReviewSpot();
    return spot && spot.from !== 'history' ? spot.attemptId : null;
  });
  const byId = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);
  const finishedRef = useRef<string | null>(null);
  const drafts = useExamDrafts();
  /** Đề vừa dừng, để màn chọn đề mở đúng thẻ làm dở của nó. */
  const [pausedExamId, setPausedExamId] = useState<string | null>(null);

  // Mọi thay đổi (đáp án, cờ, chuyển câu) đều ghi ngay, F5 hay đóng tab không mất bài
  useEffect(() => {
    saveExamSession(session);
    if (session) autosaveDraft(session);
  }, [session]);

  // Không mở khóa khi unmount: chuyển tab giữa giờ thi thì vẫn chưa được tra công thức
  const running = session !== null;
  useEffect(() => onExamLockChange(running), [running, onExamLockChange]);

  const { onUpdateJournal, onNotify } = actions;
  const pause = useCallback(
    (current: ExamSession) => {
      const saved = saveDraft(current);
      setPausedExamId(getSessionExamId(current));
      setSession(null);
      onRequestSync();
      onNotify(
        saved
          ? 'Đã dừng đồng hồ và lưu bài làm dở.'
          : 'Bộ nhớ trình duyệt đã đầy: bài làm dở sẽ mất nếu tải lại trang. Hãy xóa bớt đề cũ.'
      );
      window.scrollTo({ top: 0 });
    },
    [onNotify, onRequestSync]
  );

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
            ...buildErrorLogInput(q, `${result.detail}, ${scoreVsatQuestion(q, answer)}/6đ`, answer),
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
      onSaveAttempt(withScoreSummary(attempt, entry, byId));
      saveReviewSpot({ attemptId: attempt.id, tab: 'summary', filter: 'all', questionId: '' });
      removeDraft(getSessionExamId(final));
      setSession(null);
      setReviewId(attempt.id);
      window.scrollTo({ top: 0 });
    },
    [byId, onAnswerRecorded, onRecordErrorLogs, onSaveAttempt, onUpdateJournal]
  );

  const reviewRow = history.find((r) => r.attempt.id === reviewId);
  const review = reviewRow?.attempt;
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
        onPause={pause}
        actions={actions}
      />
    );
  }

  if (reviewRow && review && reviewEntry) {
    return (
      <ExamReport
        key={review.id}
        attempt={review}
        entry={reviewEntry}
        byId={byId}
        subtitle={describeAttempt(reviewRow)}
        backLabel="Về danh sách đề"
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
      history={history}
      onDeleteExam={onDeleteExam}
      onAttachImages={onAttachImages}
      onReview={setReviewId}
      onOpenHistory={onOpenHistory}
      drafts={drafts}
      // Vào từ danh sách đề thì theo đề đã chọn, còn lại ưu tiên bài làm dở gần nhất
      focusDraftId={pausedExamId ?? (preset ? undefined : drafts[0]?.examId)}
      onResume={(draft) => {
        setSession(draftToSession(draft));
        onStartSolving?.();
        window.scrollTo({ top: 0 });
      }}
      onStart={({ examId, picked, title, minutes, allowCheck }) => {
        const now = Date.now();
        if (drafts.some((d) => d.examId === examId)) {
          removeDraft(examId);
          onRequestSync();
        }
        setSession({
          id: `exam_${now}`,
          examId,
          allowCheck,
          checked: [],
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
