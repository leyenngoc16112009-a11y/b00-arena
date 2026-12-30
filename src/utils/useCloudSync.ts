import { useCallback, useEffect, useRef, useState } from 'react';
import type { PersistentConfig } from '../types/b00';
import { UnreadableCloudPayloadError } from './appsScript';
import { pullFullPayload, pushFullPayload } from './cloudChunks';
import { mergeCloudPayload } from './cloudSync';
import type { ExamDoc, ExamLibrary } from './examLibrary';
import { readExamIndex, syncExams, type ExamSyncSummary } from './examSync';

export type CloudSyncStatus = 'idle' | 'pending' | 'syncing' | 'synced' | 'error';

type SyncPayload = Record<string, unknown>;

/** Còn thay đổi chưa đẩy lên; sống qua lần tải lại trang để lần mở sau đẩy bù. */
const PENDING_KEY = 'b00_sync_pending_v1';
const EDIT_DELAY_MS = 1_500;
/** Lật trang liên tục chỉ tạo tối đa một lượt sync mỗi khoảng này (hạn mức Apps Script). */
const MIN_BACKGROUND_GAP_MS = 10_000;
const REFRESH_AFTER_HIDDEN_MS = 30_000;
const RETRY_DELAYS_MS = [15_000, 60_000, 180_000];

function readPending(): boolean {
  try {
    return window.localStorage.getItem(PENDING_KEY) === '1';
  } catch {
    return false;
  }
}

function writePending(pending: boolean): void {
  try {
    if (pending) window.localStorage.setItem(PENDING_KEY, '1');
    else window.localStorage.removeItem(PENDING_KEY);
  } catch {
    // Bộ nhớ đầy: phiên này vẫn sync bình thường, chỉ mất khả năng đẩy bù
  }
}

export function hasCloudSyncAccount(config: PersistentConfig): boolean {
  return Boolean(config.appsScriptUrl && config.syncUser && config.syncPin);
}

/** Đồng bộ chạy xong nhưng máy này còn thiếu đề hoặc chưa lưu được; thử lại ngay cũng vô ích. */
class SyncIncompleteError extends Error {}

function describeBroken(titles: string[]): string {
  if (titles.length === 0) return '';
  const names = titles.slice(0, 3).map((t) => `"${t}"`).join(', ');
  const more = titles.length > 3 ? ` và ${titles.length - 3} đề khác` : '';
  return `${titles.length} đề trên Cloud bị thiếu mảnh dữ liệu: ${names}${more}. Mở app trên máy đã nạp đề rồi bấm Force Sync để gửi lại.`;
}

interface UseCloudSyncOptions {
  config: PersistentConfig;
  getPayload: () => SyncPayload;
  /** Áp dữ liệu từ cloud vào state của app. */
  applyPayload: (payload: SyncPayload) => void;
  getExamLibrary: () => ExamLibrary;
  /** Trộn đề tải từ cloud vào kho đề của app. */
  mergeExams: (docs: ExamDoc[], removed: Record<string, number>) => void;
  /** Chờ dữ liệu vừa tải ghi xong xuống máy; trả về lỗi lưu trữ, rỗng khi đã lưu đủ. */
  whenSaved: () => Promise<string>;
  onSynced: () => void;
}

/**
 * Đồng bộ hai chiều với B00_AppSync. Mỗi lượt là đọc cloud -> trộn -> ghi, chạy tuần tự
 * để hai lượt không bao giờ đè nhau.
 */
export function useCloudSync(options: UseCloudSyncOptions) {
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  const enabled = hasCloudSyncAccount(options.config);
  const [status, setStatus] = useState<CloudSyncStatus>(() => (readPending() ? 'pending' : 'idle'));
  const [error, setError] = useState('');
  const [examSummary, setExamSummary] = useState<ExamSyncSummary | null>(null);
  const summaryRef = useRef<ExamSyncSummary | null>(null);
  const [examProgress, setExamProgress] = useState('');

  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const editSeqRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const lastRunAtRef = useRef(0);
  const retryRef = useRef(0);

  const runExclusive = useCallback((task: () => Promise<void>): Promise<void> => {
    const run = queueRef.current.then(async () => {
      setStatus('syncing');
      try {
        await task();
        retryRef.current = 0;
        setError('');
        setStatus(readPending() ? 'pending' : 'synced');
        optionsRef.current.onSynced();
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Lỗi đồng bộ B00_AppSync.');
        setStatus('error');
        throw err;
      } finally {
        setExamProgress('');
        lastRunAtRef.current = Date.now();
      }
    });
    queueRef.current = run.catch(() => undefined);
    return run;
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  /**
   * Đồng bộ từng đề sau khi payload chính đã xong. `issue` khác rỗng nghĩa là máy này chưa có đủ
   * đề, nơi gọi phải báo lỗi thay vì "Đã đồng bộ".
   */
  const runExams = useCallback(async (remote: SyncPayload | null, write: boolean) => {
    const { config, getExamLibrary, mergeExams } = optionsRef.current;
    const result = await syncExams({
      config,
      index: readExamIndex(remote?.examSync),
      library: getExamLibrary(),
      write,
      onMerge: mergeExams,
      onProgress: setExamProgress,
    });
    if (result.patchIndex) {
      // Gửi đề có thể mất cả phút: đọc lại để không đè lên thay đổi máy khác vừa ghi
      const latest = await pullFullPayload(config);
      const local = optionsRef.current.getPayload();
      const payload = latest ? mergeCloudPayload(local, latest).payload : local;
      await pushFullPayload(config, {
        ...payload,
        examSync: result.patchIndex(readExamIndex(latest?.examSync)),
      });
      // Dọn rác không xong cũng không ảnh hưởng dữ liệu
      await result.cleanUp().catch(() => undefined);
    }
    summaryRef.current = result.summary;
    setExamSummary(result.summary);
    if (result.error) throw result.error;
    const issue = [await optionsRef.current.whenSaved(), describeBroken(result.summary.broken)]
      .filter(Boolean)
      .join(' ');
    return { needsUpload: result.needsUpload, issue };
  }, []);

  /** Đọc cloud -> trộn -> ghi. `overwriteUnreadable` chỉ dùng khi người học chủ động bấm. */
  const syncNow = useCallback(
    (overwriteUnreadable = false): Promise<void> => {
      clearTimer();
      return runExclusive(async () => {
        const { config } = optionsRef.current;
        const seqAtStart = editSeqRef.current;
        const remote = await pullFullPayload(config).catch((err: unknown) => {
          if (overwriteUnreadable && err instanceof UnreadableCloudPayloadError) return null;
          throw err;
        });
        let payload = optionsRef.current.getPayload();
        if (remote) {
          const merged = mergeCloudPayload(payload, remote);
          optionsRef.current.applyPayload(merged.patch);
          payload = merged.payload;
        }
        await pushFullPayload(config, payload);
        const { issue } = await runExams(remote, true);
        if (editSeqRef.current === seqAtStart) writePending(false);
        if (issue) throw new SyncIncompleteError(issue);
      });
    },
    [clearTimer, runExams, runExclusive]
  );

  const schedule = useCallback(
    (delayMs: number) => {
      clearTimer();
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        const seqAtStart = editSeqRef.current;
        syncNow().then(
          () => {
            if (editSeqRef.current !== seqAtStart && timerRef.current === null) {
              schedule(MIN_BACKGROUND_GAP_MS);
            }
          },
          (err: unknown) => {
            if (err instanceof SyncIncompleteError) return;
            const retryDelay = RETRY_DELAYS_MS[retryRef.current];
            retryRef.current += 1;
            if (retryDelay !== undefined && timerRef.current === null) schedule(retryDelay);
          }
        );
      }, delayMs);
    },
    [clearTimer, syncNow]
  );

  /** Gọi sau mỗi thay đổi cần đồng bộ; nhiều lần gọi gần nhau được gộp thành một lượt. */
  const requestSync = useCallback(() => {
    editSeqRef.current += 1;
    writePending(true);
    if (!hasCloudSyncAccount(optionsRef.current.config)) return;
    setStatus((prev) => (prev === 'syncing' ? prev : 'pending'));
    if (timerRef.current !== null && retryRef.current === 0) return;
    retryRef.current = 0;
    schedule(
      Math.max(EDIT_DELAY_MS, lastRunAtRef.current + MIN_BACKGROUND_GAP_MS - Date.now())
    );
  }, [schedule]);

  /** Chỉ đọc cloud và trộn vào máy này; có đề chưa lên cloud thì hẹn một lượt ghi. */
  const refresh = useCallback(
    () =>
      runExclusive(async () => {
        const { config, getPayload, applyPayload } = optionsRef.current;
        const remote = await pullFullPayload(config);
        if (remote) applyPayload(mergeCloudPayload(getPayload(), remote).patch);
        const { needsUpload, issue } = await runExams(remote, false);
        if (needsUpload) {
          writePending(true);
          if (timerRef.current === null) schedule(EDIT_DELAY_MS);
        }
        if (issue) throw new SyncIncompleteError(issue);
      }),
    [runExams, runExclusive, schedule]
  );

  /** Nạp nguyên bản trên cloud (nút Pull). Trả về false khi cloud còn trống. */
  const pullAll = useCallback(async (): Promise<boolean> => {
    let found = false;
    await runExclusive(async () => {
      const remote = await pullFullPayload(optionsRef.current.config);
      if (!remote) return;
      found = true;
      optionsRef.current.applyPayload(remote);
      const { needsUpload, issue } = await runExams(remote, false);
      if (needsUpload) {
        writePending(true);
        if (timerRef.current === null) schedule(EDIT_DELAY_MS);
      }
      if (issue) throw new SyncIncompleteError(issue);
    });
    return found;
  }, [runExams, runExclusive, schedule]);

  // Mở app hoặc đổi tài khoản: lấy tiến độ mới nhất; còn thay đổi treo thì đẩy bù luôn
  const accountKey = enabled
    ? `${options.config.appsScriptUrl}|${options.config.syncUser}|${options.config.syncPin}`
    : '';
  useEffect(() => {
    if (!accountKey) return;
    const timer = window.setTimeout(() => {
      (readPending() ? syncNow() : refresh()).catch(() => undefined);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [accountKey, refresh, syncNow]);

  // Rời app: đẩy ngay phần đang chờ. Quay lại hoặc có mạng: lấy bản mới
  useEffect(() => {
    if (!enabled) return;
    let hiddenAt = 0;
    const resume = () => {
      if (readPending()) schedule(0);
      else refresh().catch(() => undefined);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        // Chờ một nhịp để trình đọc PDF ghi xong trang cuối vào state
        window.setTimeout(() => {
          if (readPending()) schedule(0);
        }, 120);
      } else if (hiddenAt && Date.now() - hiddenAt > REFRESH_AFTER_HIDDEN_MS) {
        resume();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', resume);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', resume);
    };
  }, [enabled, refresh, schedule]);

  useEffect(() => clearTimer, [clearTimer]);
  const getExamSummary = useCallback(() => summaryRef.current, []);

  return {
    status: enabled ? status : ('idle' as const),
    error,
    examSummary,
    /** Kết quả lượt vừa xong, đọc được ngay sau khi `syncNow` hoặc `pullAll` trả về. */
    getExamSummary,
    examProgress,
    requestSync,
    syncNow,
    pullAll,
  };
}
