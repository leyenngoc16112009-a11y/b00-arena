import React from 'react';
import { CircleAlert, CircleCheck, CloudOff, CloudUpload, Loader2, RefreshCw } from 'lucide-react';
import type { ExamSyncSummary } from '../utils/examSync';
import type { CloudSyncStatus } from '../utils/useCloudSync';

export const SYNC_STATUS_VIEW: Record<
  CloudSyncStatus,
  { label: string; icon: React.ElementType; tone: string; dot: string }
> = {
  idle: { label: 'Chưa bật đồng bộ', icon: CloudOff, tone: 'text-ink-muted', dot: 'bg-ink-muted' },
  pending: { label: 'Chờ đồng bộ', icon: CloudUpload, tone: 'text-warn-ink', dot: 'bg-warn' },
  syncing: { label: 'Đang đồng bộ', icon: Loader2, tone: 'text-primary-ink', dot: 'bg-warn' },
  synced: { label: 'Đã đồng bộ', icon: CircleCheck, tone: 'text-success-ink', dot: 'bg-success' },
  error: { label: 'Lỗi đồng bộ', icon: CircleAlert, tone: 'text-danger-ink', dot: 'bg-danger' },
};

interface ProgressCounts {
  drafts: number;
  attempts: number;
}

/** " · 2 nháp · 5 bài đã làm"; phần nào bằng 0 thì bỏ. */
function describeCounts({ drafts, attempts }: ProgressCounts): string {
  return [
    drafts > 0 ? ` · ${drafts} nháp` : '',
    attempts > 0 ? ` · ${attempts} bài đã làm` : '',
  ].join('');
}

/** "Đã đồng bộ · 6 đề thi", kèm số đề vừa tải về nếu có. */
export function describeSynced(summary: ExamSyncSummary | null): string {
  if (!summary) return SYNC_STATUS_VIEW.synced.label;
  const fresh = summary.downloaded > 0 ? ` (vừa tải về ${summary.downloaded} đề)` : '';
  return `Đã đồng bộ · ${summary.localCount} đề thi${fresh}`;
}

interface ExamSyncStatusProps {
  status: CloudSyncStatus;
  summary: ExamSyncSummary | null;
  counts: ProgressCounts;
  progress: string;
  error: string;
  /** Nhật ký của lượt đồng bộ gần nhất. */
  diagnostics: string[];
}

function describeExamSync({ status, summary, counts, progress, error }: ExamSyncStatusProps): string {
  if (status === 'idle' && !summary) {
    return 'Đề mới chỉ lưu trên máy này. Nhập Apps Script URL và tài khoản để đồng bộ.';
  }
  if (status === 'error') return `Chưa đồng bộ xong: ${error}`;
  if (status === 'syncing') return `${progress || 'Đang đối chiếu với Cloud'}…`;
  if (status === 'pending') return 'Có thay đổi chưa đồng bộ, app sẽ tự gửi lên Cloud sau ít giây.';
  if (!summary) return 'Đang chờ đối chiếu đề với Cloud.';
  const time = new Date(summary.at).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${describeSynced(summary)}${describeCounts(counts)} lúc ${time}. Cloud đang có ${summary.cloudCount} đề.`;
}

/** Dòng trạng thái đồng bộ bộ đề, dùng ở Đấu Trường, Cài đặt và hộp Đồng bộ. */
export const ExamSyncStatus: React.FC<ExamSyncStatusProps> = (props) => {
  const { status, summary } = props;
  const { icon: Icon, tone } = SYNC_STATUS_VIEW[status];
  return (
    <div role="status" className="flex items-start gap-2 text-sm leading-relaxed">
      <Icon
        aria-hidden="true"
        className={`w-4 h-4 mt-1 shrink-0 ${tone} ${status === 'syncing' ? 'animate-spin motion-reduce:animate-none' : ''}`}
      />
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className={tone}>{describeExamSync(props)}</p>
        {summary !== null && summary.noRoom > 0 && (
          <p className="text-warn-ink">
            {summary.noRoom} đề trên Cloud chưa tải về vì kho câu trên máy này đã đầy. Xóa bớt đề cũ
            rồi đồng bộ lại; lưu ý xóa đề là xóa trên mọi máy.
          </p>
        )}
        {props.diagnostics.length > 0 && (
          <details>
            <summary className="flex items-center min-h-[44px] text-ink-muted underline cursor-pointer">
              Chi tiết chẩn đoán
            </summary>
            <pre className="max-h-64 overflow-auto rounded-md border border-line bg-canvas p-3 font-mono text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">
              {props.diagnostics.join('\n')}
            </pre>
          </details>
        )}
      </div>
    </div>
  );
};

interface SyncStatusControlProps {
  status: CloudSyncStatus;
  lastSyncAt?: string;
  examCount?: number;
  counts: ProgressCounts;
  error: string;
  onOpenDetails: () => void;
  onForceSync: () => void;
}

/** Trạng thái đồng bộ + nút Force Sync trên Header. Màn hình hẹp gộp cả hai vào một nút. */
export const SyncStatusControl: React.FC<SyncStatusControlProps> = ({
  status,
  lastSyncAt,
  examCount,
  counts,
  error,
  onOpenDetails,
  onForceSync,
}) => {
  const view = SYNC_STATUS_VIEW[status];
  const Icon = view.icon;
  const busy = status === 'syncing';
  const text =
    status === 'synced' && examCount !== undefined
      ? `${view.label} · ${examCount} đề thi${counts.drafts > 0 ? ` · ${counts.drafts} nháp` : ''}`
      : view.label;
  const label = status === 'synced' && examCount !== undefined
      ? `${view.label} · ${examCount} đề thi${describeCounts(counts)}${lastSyncAt ? ` lúc ${lastSyncAt}` : ''}`
      : text;
  const icon = (
    <Icon
      aria-hidden="true"
      className={`w-4 h-4 shrink-0 ${view.tone} ${busy ? 'animate-spin motion-reduce:animate-none' : ''}`}
    />
  );

  return (
    <div className="flex items-center rounded-lg border border-line bg-surface">
      <button
        type="button"
        onClick={onOpenDetails}
        title={error || label}
        aria-label={`${label}. Mở chi tiết đồng bộ`}
        className="max-md:!hidden h-11 px-3 rounded-l-lg inline-flex items-center gap-2 text-sm font-medium whitespace-nowrap hover:bg-sunken cursor-pointer"
      >
        {icon}
        <span className={view.tone}>{text}</span>
        {status === 'synced' && lastSyncAt && (
          <span className="max-lg:hidden font-mono text-2xs tabular-nums text-ink-muted">
            {lastSyncAt}
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={onForceSync}
        disabled={busy}
        title="Force Sync: đồng bộ ngay"
        aria-label={`Force Sync. Trạng thái: ${label}`}
        className="h-11 px-3 rounded-lg md:rounded-l-none md:border-l md:border-line inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-sunken disabled:cursor-wait cursor-pointer"
      >
        <span className="md:hidden">{icon}</span>
        <RefreshCw aria-hidden="true" className="w-4 h-4 max-md:hidden" />
      </button>
      <span role="status" className="sr-only">
        {status === 'error' ? `${view.label}: ${error}` : text}
      </span>
    </div>
  );
};
