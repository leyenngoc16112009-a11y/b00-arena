import React from 'react';
import { CircleAlert, CircleCheck, CloudOff, CloudUpload, Loader2, RefreshCw } from 'lucide-react';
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

interface SyncStatusControlProps {
  status: CloudSyncStatus;
  lastSyncAt?: string;
  error: string;
  onOpenDetails: () => void;
  onForceSync: () => void;
}

/** Trạng thái đồng bộ + nút Force Sync trên Header. Màn hình hẹp gộp cả hai vào một nút. */
export const SyncStatusControl: React.FC<SyncStatusControlProps> = ({
  status,
  lastSyncAt,
  error,
  onOpenDetails,
  onForceSync,
}) => {
  const view = SYNC_STATUS_VIEW[status];
  const Icon = view.icon;
  const busy = status === 'syncing';
  const label =
    status === 'synced' && lastSyncAt ? `${view.label} lúc ${lastSyncAt}` : view.label;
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
        <span className={view.tone}>{view.label}</span>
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
        {status === 'error' ? `${view.label}: ${error}` : view.label}
      </span>
    </div>
  );
};
