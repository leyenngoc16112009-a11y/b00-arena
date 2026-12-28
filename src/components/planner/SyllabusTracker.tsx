import React, { useState } from 'react';
import type { B00Subject, ErrorLogEntry, PlannerProgressState } from '../../types/b00';
import { WARMUP_SUBJECTS } from '../../data/hubData';
import { SYLLABUS_TOPICS, SYLLABUS_WEIGHT_NOTE } from '../../data/syllabus';
import { MASTERY_LABELS, type MasteryLevel, type TopicMastery } from '../../utils/examDebrief';
import {
  countErrorsByTopic,
  getTopicTheoryLink,
  sortTopicsByMastery,
  type PlannerLink,
} from '../../utils/studyPlanner';

const MASTERY_TONES: Record<MasteryLevel, string> = {
  solid: 'text-success-ink',
  review: 'text-warn-ink',
  alert: 'text-danger-ink',
};

interface SyllabusTrackerProps {
  /** Độ vững theo điểm các đề đã thi; chuyên đề chưa gặp thì không có. */
  mastery: Record<string, TopicMastery>;
  progress: PlannerProgressState;
  errorLogs: ErrorLogEntry[];
  onToggle: (topicId: string) => void;
  onOpenLink: (link: PlannerLink) => void;
}

export const SyllabusTracker: React.FC<SyllabusTrackerProps> = ({
  mastery,
  progress,
  errorLogs,
  onToggle,
  onOpenLink,
}) => {
  const [subject, setSubject] = useState<B00Subject>('Toán học');
  const errors = countErrorsByTopic(errorLogs.filter((log) => !log.resolved));
  const topics = sortTopicsByMastery(
    SYLLABUS_TOPICS.filter((topic) => topic.subject === subject),
    mastery
  );
  const coveredPct = topics.reduce(
    (sum, topic) => sum + (progress.syllabus[topic.id]?.done ? topic.weight : 0),
    0
  );

  return (
    <section data-subject={subject} className="nb-card p-4 sm:p-5 space-y-3">
      <h2 className="font-semibold text-lg text-ink">Syllabus theo trọng số</h2>
      <div role="group" aria-label="Chọn môn xem Syllabus" className="flex flex-wrap gap-2">
        {WARMUP_SUBJECTS.map((item) => (
          <button
            key={item}
            type="button"
            data-subject={item}
            aria-pressed={subject === item}
            onClick={() => setSubject(item)}
            className={`nb-btn px-3 text-sm ${subject === item ? 'nb-btn-yellow' : 'nb-btn-soft'}`}
          >
            {item}
          </button>
        ))}
      </div>
      <div>
        <p className="text-sm text-ink-muted mb-1.5">
          Đã ôn{' '}
          <span className="font-mono tabular-nums font-semibold text-ink">~{coveredPct}%</span>{' '}
          trọng số {subject}
        </p>
        <div
          role="progressbar"
          aria-label={`Trọng số ${subject} đã ôn`}
          aria-valuenow={coveredPct}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-1.5 rounded-full bg-line overflow-hidden"
        >
          <div className="h-full bg-subject" style={{ width: `${coveredPct}%` }} />
        </div>
      </div>
      <ul className="divide-y divide-line">
        {topics.map((topic) => (
          <li key={topic.id} className="flex items-center gap-2">
            <label className="flex-1 min-w-0 min-h-11 py-2 flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(progress.syllabus[topic.id]?.done)}
                onChange={() => onToggle(topic.id)}
                className="mt-0.5 w-5 h-5 shrink-0 accent-primary cursor-pointer"
              />
              <span className="min-w-0 text-sm text-ink">
                {topic.name}
                {mastery[topic.id] && (
                  <span
                    className={`block text-xs font-semibold ${MASTERY_TONES[mastery[topic.id].level]}`}
                  >
                    {MASTERY_LABELS[mastery[topic.id].level]}, đạt{' '}
                    <span className="font-mono tabular-nums">{mastery[topic.id].pct}%</span> qua{' '}
                    {mastery[topic.id].exams} đề
                  </span>
                )}
                {errors[topic.id] > 0 && (
                  <span className="block text-xs font-medium text-danger-ink">
                    {errors[topic.id]} lỗi đang mở
                  </span>
                )}
              </span>
            </label>
            <span className="font-mono text-sm tabular-nums text-ink-muted shrink-0">
              ~{topic.weight}%
            </span>
            <button
              type="button"
              onClick={() => onOpenLink(getTopicTheoryLink(topic))}
              aria-label={`Ôn ${topic.name}`}
              className="px-2 rounded-lg text-sm font-semibold text-primary-ink hover:bg-sunken cursor-pointer shrink-0"
            >
              Ôn
            </button>
          </li>
        ))}
      </ul>
      <p className="text-xs text-ink-muted">
        {SYLLABUS_WEIGHT_NOTE} Chương yếu theo 3 đề gần nhất được xếp lên đầu.
      </p>
    </section>
  );
};
