import React, { useState } from 'react';
import type { ExamJournal, ExamJournalEntry } from '../../types/b00';
import { SUBJECT_FILTERS, type SubjectFilter } from '../../data/arenaPresets';
import { listJournal, summarizeCauses } from '../../utils/examDebrief';
import { formatPoints } from '../../utils/vsatScoring';
import { CauseBars } from '../arena/DebriefPanel';
import { MathText } from '../MathText';
import { SubjectBadge } from '../SubjectBadge';

/** Số đề vẽ trên biểu đồ; nhiều hơn thì nhãn điểm chen nhau trên iPad dọc. */
const CHART_EXAMS = 10;
const PAGE_SIZE = 5;

function formatDay(ms: number): string {
  return new Date(ms).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
}

/** Nhật Ký Đúc Kết Đề: điểm qua từng đề, lỗi hay lặp lại và bài học đã chốt. */
export const DebriefJournal: React.FC<{ journal: ExamJournal; onOpenExams: () => void }> = ({
  journal,
  onOpenExams,
}) => {
  const [subject, setSubject] = useState<SubjectFilter>('Tất cả');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const all = listJournal(journal);
  const entries = all.filter((e) => subject === 'Tất cả' || e.subject === subject);
  const losses = entries.flatMap((e) => e.losses);
  const top = summarizeCauses(losses).sort((a, b) => b.count - a.count)[0];

  if (all.length === 0) {
    return (
      <section className="nb-card p-4 sm:p-5 space-y-3">
        <h2 className="font-semibold text-lg text-ink">Nhật Ký Đúc Kết Đề</h2>
        <p className="text-sm text-ink-muted">
          Thi xong một đề, điểm và bài học rút ra sẽ được lưu ở đây.
        </p>
        <button type="button" onClick={onOpenExams} className="nb-btn nb-btn-soft px-4 text-sm">
          Vào phòng thi V-SAT
        </button>
      </section>
    );
  }

  return (
    <section className="nb-card p-4 sm:p-5 space-y-5">
      <div className="space-y-3">
        <h2 className="font-semibold text-lg text-ink">Nhật Ký Đúc Kết Đề</h2>
        <div role="group" aria-label="Lọc nhật ký theo môn" className="flex flex-wrap gap-2">
          {SUBJECT_FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              data-subject={s}
              aria-pressed={subject === s}
              onClick={() => {
                setSubject(s);
                setLimit(PAGE_SIZE);
              }}
              className={`nb-btn px-3 text-sm ${subject === s ? 'nb-btn-yellow' : 'nb-btn-soft'}`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {entries.length === 0 ? (
        <p className="text-sm text-ink-muted">Chưa thi đề {subject} nào.</p>
      ) : (
        <>
          <ScoreTrend entries={entries.slice(0, CHART_EXAMS).reverse()} />

          {losses.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">
                {top.count > 0
                  ? `Nguyên nhân hay gặp nhất: ${top.label} (${top.pct}%)`
                  : 'Nguyên nhân hay gặp nhất'}
              </h3>
              <CauseBars losses={losses} />
            </div>
          )}

          <ul className="divide-y divide-line border-t border-line">
            {entries.slice(0, limit).map((e) => (
              <li key={e.id} className="py-3 space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="text-sm font-semibold min-w-0">{e.title}</span>
                  <span className="font-mono text-sm tabular-nums">
                    <strong>{formatPoints(e.score150)}</strong>/150
                    {e.score10 !== null && ` | ${formatPoints(e.score10)}/10`}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
                  {e.subject && <SubjectBadge subject={e.subject} />}
                  <span>{formatDay(e.finishedAt)}</span>
                  <span>{Math.max(1, Math.round(e.usedSec / 60))} phút</span>
                  {!e.timed && <span>Không bấm giờ</span>}
                </div>
                {e.note && <p className="text-sm font-medium">Nhắc mình: {e.note}</p>}
                {e.takeaways.length > 0 && (
                  <details>
                    <summary className="min-h-[44px] flex items-center text-sm font-semibold text-primary-ink cursor-pointer">
                      {e.takeaways.length} điều rút ra
                    </summary>
                    <ul className="list-disc pl-5 space-y-1.5 text-sm leading-relaxed">
                      {e.takeaways.map((t, i) => (
                        <li key={i}>
                          <MathText text={t} />
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </li>
            ))}
          </ul>
          {entries.length > limit && (
            <button
              type="button"
              onClick={() => setLimit((n) => n + PAGE_SIZE)}
              className="nb-btn nb-btn-soft w-full px-4 text-sm"
            >
              Xem thêm {Math.min(PAGE_SIZE, entries.length - limit)} đề
            </button>
          )}
        </>
      )}
    </section>
  );
};

/** Cột điểm /150, đề cũ bên trái. Danh sách bên dưới là bản chữ của cùng dữ liệu. */
const ScoreTrend: React.FC<{ entries: ExamJournalEntry[] }> = ({ entries }) => {
  const first = entries[0];
  const last = entries[entries.length - 1];
  const delta = Math.round((last.score150 - first.score150) * 100) / 100;
  return (
    <figure className="space-y-2">
      <figcaption className="text-sm text-ink-muted">
        Điểm quy về thang 150, {entries.length} đề gần nhất
        {entries.length > 1 && (
          <>
            {' '}
            <strong className={delta >= 0 ? 'text-success-ink' : 'text-danger-ink'}>
              {delta >= 0 ? 'tăng' : 'giảm'} {formatPoints(Math.abs(delta))} điểm
            </strong>{' '}
            so với đề đầu
          </>
        )}
      </figcaption>
      <div aria-hidden="true" className="flex items-end gap-2 h-36 border-b border-line-strong">
        {entries.map((e) => (
          <div key={e.id} className="flex-1 max-w-16 h-full flex flex-col justify-end items-center">
            <span className="font-mono text-xs tabular-nums">{Math.round(e.score150)}</span>
            <div
              className="w-full rounded-t bg-primary"
              style={{ height: `${Math.max(2, (e.score150 / 150) * 80)}%` }}
            />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="flex gap-2">
        {entries.map((e) => (
          <span
            key={e.id}
            className="flex-1 max-w-16 text-center font-mono text-2xs text-ink-muted tabular-nums"
          >
            {formatDay(e.finishedAt)}
          </span>
        ))}
      </div>
    </figure>
  );
};
