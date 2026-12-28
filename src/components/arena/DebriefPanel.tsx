import React, { useState } from 'react';
import { CalendarCheck2, Check, ListRestart, Loader2, Pin, Save, Sparkles } from 'lucide-react';
import type { ArenaQuestion, ExamJournalEntry, LossCause, QuestionLayers } from '../../types/b00';
import { FORMAT_LABELS } from '../../data/arenaPresets';
import { loadCachedQuestionLayers } from '../../utils/aiCache';
import {
  LOSS_CAUSES,
  buildOfflineTakeaways,
  groupLossesByTopic,
  summarizeCauses,
} from '../../utils/examDebrief';
import { formatPoints } from '../../utils/vsatScoring';
import { MathText } from '../MathText';

const MAX_NOTE_LENGTH = 300;
const TOP_TOPICS = 5;

/** Gắn một trong 4 nguyên nhân; chạm lại nhãn đang chọn để bỏ. */
export const CausePicker: React.FC<{
  label: string;
  value?: LossCause;
  onChange: (cause: LossCause | undefined) => void;
}> = ({ label, value, onChange }) => (
  <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
    {LOSS_CAUSES.map((c) => (
      <button
        key={c.id}
        type="button"
        aria-pressed={value === c.id}
        onClick={() => onChange(value === c.id ? undefined : c.id)}
        className={`nb-btn px-2.5 text-xs ${value === c.id ? 'nb-btn-yellow' : 'nb-btn-soft'}`}
      >
        {value === c.id && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
        {c.label}
      </button>
    ))}
  </div>
);

/** Thanh tỉ lệ nguyên nhân; luôn có số và chữ, độ đậm chỉ để tách khúc. */
export const CauseBars: React.FC<{ losses: ExamJournalEntry['losses'] }> = ({ losses }) => {
  const shares = summarizeCauses(losses);
  const labelled = shares.reduce((sum, s) => sum + s.count, 0);
  if (labelled === 0) {
    return <p className="text-sm text-ink-muted">Chưa gắn nhãn nguyên nhân cho câu nào.</p>;
  }
  return (
    <>
      <ul className="space-y-2">
        {shares.map((s) => (
          <li key={s.cause} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-sm">
            <span>{s.label}</span>
            <span className="font-mono tabular-nums">
              {s.pct}% <span className="text-ink-muted">({s.count} câu)</span>
            </span>
            <span
              aria-hidden="true"
              className="col-span-2 h-2 rounded-full bg-line overflow-hidden"
            >
              <span className="block h-full bg-primary" style={{ width: `${s.pct}%` }} />
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-ink-muted">
        Tính trên {labelled}/{losses.length} câu đã gắn nhãn.
      </p>
    </>
  );
};

interface DebriefPanelProps {
  entry: ExamJournalEntry;
  byId: Map<string, ArenaQuestion>;
  /** Đề này đã được đẩy vào Study Planner. */
  pushed: boolean;
  onSetCause: (questionId: string, cause: LossCause | undefined) => void;
  onUpdateJournal: (entry: ExamJournalEntry) => void;
  onSaveLesson: (entry: ExamJournalEntry) => void;
  onPushRemediation: (entry: ExamJournalEntry) => void;
  onOpenPlanner: () => void;
  onOpenQuestion: (id: string) => void;
  onNotify: (msg: string) => void;
}

/** Đúc kết & rút kinh nghiệm: nguyên nhân, chuyên đề yếu, bài học, kế hoạch vá. */
export const DebriefPanel: React.FC<DebriefPanelProps> = ({
  entry,
  byId,
  pushed,
  onSetCause,
  onUpdateJournal,
  onSaveLesson,
  onPushRemediation,
  onOpenPlanner,
  onOpenQuestion,
  onNotify,
}) => {
  const [note, setNote] = useState(entry.note);
  const [aiBusy, setAiBusy] = useState(false);
  const topics = groupLossesByTopic(entry.losses);
  const labelled = entry.losses.filter((l) => l.cause).length;
  // Điểm mất hiển thị trên thang 150, kể cả khi đề không đủ 25 câu
  const scale = entry.rawMax > 0 ? 150 / entry.rawMax : 1;

  const getQuestion = (id: string): (ArenaQuestion & QuestionLayers) | undefined => {
    const q = byId.get(id);
    return q && { ...loadCachedQuestionLayers()[id], ...q };
  };

  const setTakeaways = (takeaways: string[], takeawaysByAi: boolean) =>
    onUpdateJournal({ ...entry, takeaways, takeawaysByAi, updatedAt: Date.now() });

  const askAi = async () => {
    setAiBusy(true);
    try {
      const res = await fetch('/api/exam-debrief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: entry.title,
          subject: entry.subject,
          score150: entry.score150,
          usedMinutes: Math.round(entry.usedSec / 60),
          timed: entry.timed,
          total: entry.total,
          losses: entry.losses.map((l) => {
            const q = getQuestion(l.questionId);
            return {
              no: l.no,
              format: FORMAT_LABELS[l.format],
              topic: l.topic,
              lost: l.lost,
              detail: l.detail,
              cause: LOSS_CAUSES.find((c) => c.id === l.cause)?.label,
              question: q?.question.slice(0, 300),
              theory: q?.theoryCore?.slice(0, 200),
              trap: q?.trapAlert?.slice(0, 200),
            };
          }),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { takeaways?: string[]; error?: string };
      if (!res.ok || !data.takeaways?.length) {
        throw new Error(data.error || 'AI chưa đúc kết được. Hãy thử lại.');
      }
      setTakeaways(data.takeaways, true);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Không kết nối được AI. Hãy thử lại.');
    } finally {
      setAiBusy(false);
    }
  };

  if (entry.losses.length === 0) {
    return (
      <section className="nb-card p-6 text-sm">
        <h2 className="text-base font-bold">Đúc kết & Rút kinh nghiệm</h2>
        <p className="mt-1">Bạn đạt trọn điểm đề này, không có lỗ hổng nào cần vá.</p>
      </section>
    );
  }

  return (
    <section className="nb-card divide-y divide-line">
      <div className="p-4 sm:p-6 space-y-2">
        <h2 className="text-lg font-bold">Đúc kết & Rút kinh nghiệm</h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-muted max-w-[60ch]">
            Đẩy 3 chuyên đề yếu nhất vào checklist hôm nay, rồi tự ôn lại sau 1, 3 và 7 ngày.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onPushRemediation(entry)}
              className={`nb-btn px-4 text-sm ${pushed ? 'nb-btn-soft' : 'nb-btn-primary'}`}
            >
              {pushed ? <ListRestart className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
              {pushed ? 'Lên lịch lại từ hôm nay' : 'Đẩy Kế Hoạch Vá Lỗ Hổng Vào Study Planner'}
            </button>
            {pushed && (
              <button
                type="button"
                onClick={onOpenPlanner}
                className="nb-btn nb-btn-primary px-4 text-sm"
              >
                <CalendarCheck2 className="w-4 h-4" />
                Đã đẩy, mở Study Planner
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-3">
          <h3 className="text-base font-bold">Chuyên đề mất điểm nhiều nhất</h3>
          <ol className="space-y-3">
            {topics.slice(0, TOP_TOPICS).map((t) => (
              <li key={t.key} className="text-sm">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold">{t.topic}</span>
                  <span className="font-mono tabular-nums text-danger-ink whitespace-nowrap">
                    −{formatPoints(Math.round(t.lost * scale * 100) / 100)}/150
                  </span>
                </div>
                <p className="text-xs text-ink-muted">
                  {[...new Set(t.items.map((i) => i.format))]
                    .map((f) => {
                      const n = t.items.filter((i) => i.format === f).length;
                      return `${FORMAT_LABELS[f]}: ${n} câu`;
                    })
                    .join(', ')}
                </p>
              </li>
            ))}
          </ol>
        </div>
        <div className="space-y-3">
          <h3 className="text-base font-bold">Nguyên nhân mất điểm</h3>
          <CauseBars losses={entry.losses} />
        </div>
      </div>

      <details open={labelled < entry.losses.length} className="p-4 sm:p-6">
        <summary className="min-h-[44px] flex items-center gap-2 text-base font-bold cursor-pointer">
          Gắn nguyên nhân cho từng câu
          <span className="font-mono text-sm font-normal text-ink-muted tabular-nums">
            {labelled}/{entry.losses.length}
          </span>
        </summary>
        <ul className="divide-y divide-line">
          {entry.losses.map((l) => (
            <li
              key={l.questionId}
              className="py-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
            >
              <button
                type="button"
                onClick={() => onOpenQuestion(l.questionId)}
                className="flex-1 basis-60 min-w-0 text-left text-sm cursor-pointer hover:text-primary-ink"
              >
                <span className="font-semibold underline underline-offset-4 decoration-line-strong">
                  Câu {l.no}
                </span>{' '}
                <span className="font-mono text-danger-ink tabular-nums">
                  −{formatPoints(l.lost)}
                </span>
                <span className="block text-xs text-ink-muted">
                  {l.topic}. {l.detail}
                </span>
              </button>
              <CausePicker
                label={`Nguyên nhân mất điểm câu ${l.no}`}
                value={l.cause}
                onChange={(cause) => onSetCause(l.questionId, cause)}
              />
            </li>
          ))}
        </ul>
      </details>

      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold">Những điều cần rút ra</h3>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={aiBusy}
              onClick={() => void askAi()}
              className="nb-btn nb-btn-soft px-3 text-sm disabled:opacity-60"
            >
              {aiBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              {aiBusy ? 'Đang đúc kết...' : 'AI Đúc Kết Bài Học Từ Đề Này'}
            </button>
            <button
              type="button"
              onClick={() => setTakeaways(buildOfflineTakeaways(entry, getQuestion), false)}
              className="nb-btn nb-btn-soft px-3 text-sm"
            >
              <ListRestart className="w-4 h-4" />
              Tổng hợp lại (offline)
            </button>
          </div>
        </div>
        {entry.takeaways.length > 0 ? (
          <ul className="nb-reading-zone list-disc pl-5 space-y-2">
            {entry.takeaways.map((t, i) => (
              <li key={i}>
                <MathText text={t} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">
            Chưa có bài học nào. Dùng AI hoặc bấm Tổng hợp lại để lấy từ lý thuyết, hack nhớ và bẫy
            của các câu sai.
          </p>
        )}
        {entry.takeawaysByAi && (
          <p className="text-xs text-ink-muted">Do AI viết, hãy đối chiếu lại với sách.</p>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const next = { ...entry, note: note.trim(), updatedAt: Date.now() };
            onUpdateJournal(next);
            onSaveLesson(next);
          }}
          className="space-y-2 max-w-[740px]"
        >
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">Tự chốt 1 câu nhắc mình cho đề sau</span>
            <textarea
              rows={2}
              maxLength={MAX_NOTE_LENGTH}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="block w-full px-3 py-2 rounded-md border border-line-strong bg-surface text-base resize-y"
            />
          </label>
          <button type="submit" className="nb-btn nb-btn-primary px-4 text-sm">
            <Save className="w-4 h-4" />
            Lưu vào Nhật Ký &amp; Cheat Sheet
          </button>
          <p className="text-xs text-ink-muted">
            Câu nhắc và các điều rút ra thành một thẻ #RútKinhNghiệm trong Cheat Sheet Hub.
          </p>
        </form>
      </div>
    </section>
  );
};
