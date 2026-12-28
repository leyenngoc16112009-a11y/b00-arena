import React from 'react';
import { formatVnDay } from '../../utils/dateFormat';
import { formatPoints } from '../../utils/vsatScoring';

export interface ScorePoint {
  id: string;
  score150: number;
  finishedAt: number;
}

/** Cột điểm /150, bài cũ bên trái. Danh sách đi kèm là bản chữ của cùng dữ liệu. */
export const ScoreTrend: React.FC<{ entries: ScorePoint[] }> = ({ entries }) => {
  const first = entries[0];
  const last = entries[entries.length - 1];
  const delta = Math.round((last.score150 - first.score150) * 100) / 100;
  return (
    <figure className="space-y-2">
      <figcaption className="text-sm text-ink-muted">
        Điểm quy về thang 150, {entries.length} bài gần nhất
        {entries.length > 1 && (
          <>
            {' '}
            <strong
              className={
                delta > 0 ? 'text-success-ink' : delta < 0 ? 'text-danger-ink' : 'text-ink'
              }
            >
              {delta === 0
                ? 'không đổi'
                : `${delta > 0 ? 'tăng' : 'giảm'} ${formatPoints(Math.abs(delta))} điểm`}
            </strong>{' '}
            so với bài đầu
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
            {formatVnDay(e.finishedAt)}
          </span>
        ))}
      </div>
    </figure>
  );
};
