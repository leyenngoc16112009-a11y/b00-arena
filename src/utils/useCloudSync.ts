import { useCallback, useEffect, useRef, useState } from 'react';
import type { PersistentConfig } from '../types/b00';
import { SyncPinError, UnreadableCloudPayloadError, normalizeSyncAccount } from './appsScript';
import {
  hasChunkTrace,
  pullFullPayload,
  pushFullPayload,
  readIndexChunk,
  writeIndexChunk,
} from './cloudChunks';
import { mergeCloudPayload } from './cloudSync';
import { normalizeAttemptState } from './examAttempts';
import { normalizeDraftState } from './examDrafts';
import type { ExamDoc, ExamLibrary } from './examLibrary';
import {
  coversIndex,
  mergeExamIndexes,
  readExamIndex,
  syncExams,
  type ExamIndex,
  type ExamSyncSummary,
} from './examSync';
import { syncProgress, type ProgressState } from './progressSync';
import { finishSyncLog, logSync, startSyncLog } from './syncLog';

export type CloudSyncStatus = 'idle' | 'pending' | 'syncing' | 'synced' | 'error';

type SyncPayload = Record<string, unknown>;

/** Còn thay đổi chưa đẩy lên; sống qua lần tải lại trang để lần mở sau đẩy bù. */
const PENDING_KEY = 'b00_sync_pending_v1';
const EDIT_DELAY_MS = 1_500;
/** Lật trang liên tục chỉ tạo tối đa một lượt sync mỗi khoảng này (hạn mức Apps Script). */
const MIN_BACKGROUND_GAP_MS = 10_000;
const REFRESH_AFTER_HIDDEN_MS = 30_000;
const RETRY_DELAYS_MS = [15_000, 60_000, 180_000];
/** Đang làm bài: gửi sau khi ngừng thao tác một nhịp, nhưng không hoãn quá lâu khi làm liên tục. */
const PROGRESS_DELAY_MS = 2_500;
const PROGRESS_MAX_WAIT_MS = 8_000;

/** `progress`: chỉ bài làm dở và lịch sử còn chờ gửi. */
type PendingKind = 'all' | 'progress' | null;

function readPending(): PendingKind {
  try {
    const raw = window.localStorage.getItem(PENDING_KEY);
    return raw === '1' ? 'all' : raw === 'p' ? 'progress' : null;
  } catch {
    return null;
  }
}

function writePending(pending: PendingKind): void {
  try {
    if (pending) window.localStorage.setItem(PENDING_KEY, pending === 'all' ? '1' : 'p');
    else window.localStorage.removeItem(PENDING_KEY);
  } catch {
    // Bộ nhớ đầy: phiên này vẫn sync bình thường, chỉ mất khả năng đẩy bù
  }
}

export function hasCloudSyncAccount(config: PersistentConfig): boolean {
  return Boolean(config.appsScriptUrl.trim() && config.syncUser.trim());
}

/** Đồng bộ chạy xong nhưng máy này còn thiếu đề hoặc chưa lưu được; thử lại ngay cũng vô ích. */
class SyncIncompleteError extends Error {}

function describeBroken(titles: string[]): string {
  if (titles.length === 0) return '';
  const names = titles.slice(0, 3).map((t) => `"${t}"`).join(', ');
  const more = titles.length > 3 ? ` và ${titles.length - 3} đề khác` : '';
  return `${titles.length} đề trên Cloud bị thiếu mảnh dữ liệu: ${names}${more}. Mở app trên máy đã nạp đề rồi bấm Force Sync để gửi lại.`;
}

function describeIndex(index: ExamIndex): string {
  const titles = Object.values(index.sets).map((e) => `"${e.t || 'câu lẻ'}"${e.bad ? ' (hỏng)' : ''}`);
  const removed = Object.keys(index.removed).length;
  return `${titles.length} gói${titles.length > 0 ? `: ${titles.join(', ')}` : ''}; ${removed} đề đã xóa`;
}

interface UseCloudSyncOptions {
  config: PersistentConfig;
  getPayload: () => SyncPayload;
  /** Áp dữ liệu từ cloud vào state của app. */
  applyPayload: (payload: SyncPayload) => void;
  /** Bài làm dở và lịch sử trên máy này, đọc đúng lúc gọi. */
  getProgress: () => ProgressState;
  applyProgress: (state: ProgressState) => void;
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
  const [diagnostics, setDiagnostics] = useState<string[]>([]);
  const summaryRef = useRef<ExamSyncSummary | null>(null);
  const [examProgress, setExamProgress] = useState('');

  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const editSeqRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const lastRunAtRef = useRef(0);
  const retryRef = useRef(0);
  const progressTimerRef = useRef<number | null>(null);
  /** Lần thao tác đầu tiên chưa gửi, để giới hạn thời gian hoãn. */
  const progressSinceRef = useRef(0);
  const progressQueuedRef = useRef(false);
  /** Lỗi của lượt đầy đủ gần nhất: lượt chỉ gửi tiến trình không được xóa nó đi. */
  const fullErrorRef = useRef('');

  const runExclusive = useCallback((task: () => Promise<void>, full = true): Promise<void> => {
    const run = queueRef.current.then(async () => {
      setStatus('syncing');
      startSyncLog();
      let failed = false;
      logSync(`Tài khoản: "${normalizeSyncAccount(optionsRef.current.config.syncUser)}"`);
      try {
        await task();
        if (full) {
          retryRef.current = 0;
          fullErrorRef.current = '';
        }
        setError(fullErrorRef.current);
        setStatus(fullErrorRef.current ? 'error' : readPending() ? 'pending' : 'synced');
        optionsRef.current.onSynced();
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Lỗi đồng bộ B00_AppSync.';
        failed = true;
        logSync(`LỖI: ${message}`);
        if (full) fullErrorRef.current = message;
        setError(message);
        setStatus('error');
        throw err;
      } finally {
        setExamProgress('');
        const lines = finishSyncLog();
        // Lượt gửi tiến trình êm xuôi thì giữ nhật ký của lượt đầy đủ
        if (full || failed) setDiagnostics(lines);
        if (full) lastRunAtRef.current = Date.now();
      }
    });
    queueRef.current = run.catch(() => undefined);
    return run;
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  /** Trả về true khi máy này còn tiến trình chưa gửi. */
  const runProgress = useCallback(
    async (config: PersistentConfig, write: boolean, remote?: SyncPayload | null) => {
      try {
        return await syncProgress({
          config,
          write,
          getLocal: () => optionsRef.current.getProgress(),
          onMerge: (state) => optionsRef.current.applyProgress(state),
          ...(remote
            ? {
                legacy: {
                  drafts: normalizeDraftState(remote.examDrafts),
                  attempts: normalizeAttemptState(remote.examAttempts),
                },
              }
            : {}),
        });
      } catch (err: unknown) {
        if (err instanceof SyncPinError) throw err;
        throw new Error(
          `Bài làm dở và lịch sử làm bài chưa đồng bộ: ${err instanceof Error ? err.message : 'lỗi không rõ'}`
        );
      }
    },
    []
  );

  /**
   * Đồng bộ từng đề sau khi payload chính đã xong. `issue` khác rỗng nghĩa là máy này chưa có đủ
   * đề, nơi gọi phải báo lỗi thay vì "Đã đồng bộ".
   */
  const runExams = useCallback(async (
    // Cấu hình lúc bắt đầu lượt: đổi tài khoản giữa chừng không được ghi lẫn sang tài khoản mới
    config: PersistentConfig,
    remote: SyncPayload | null,
    write: boolean
  ) => {
    const { getExamLibrary, mergeExams } = optionsRef.current;
    const mainIndex = readExamIndex(remote?.examSync);
    const backup = readExamIndex(await readIndexChunk(config));
    const index = mergeExamIndexes(mainIndex, backup);
    logSync(
      `Payload chính: ${!remote ? 'TRỐNG, Cloud chưa có dữ liệu của tài khoản này' : remote.examSync ? 'có examSync' : 'KHÔNG CÓ examSync'}`
    );
    logSync(`Danh sách trong payload chính: ${describeIndex(mainIndex)}`);
    logSync(`Danh sách dự phòng: ${describeIndex(backup)}`);
    const result = await syncExams({
      config,
      index,
      library: getExamLibrary(),
      write,
      onMerge: mergeExams,
      onProgress: setExamProgress,
    });
    // Cloud của bản app cũ chưa có danh sách dự phòng: ghi bù
    const backupStale = !coversIndex(backup, index);
    const patchIndex = result.patchIndex ?? (write && backupStale ? (i: ExamIndex) => i : null);
    if (patchIndex) {
      // Gửi đề có thể mất cả phút: đọc lại để không đè lên thay đổi máy khác vừa ghi
      const latest = await pullFullPayload(config);
      const nextIndex = patchIndex(
        mergeExamIndexes(
          readExamIndex(latest?.examSync),
          readExamIndex(await readIndexChunk(config))
        )
      );
      await writeIndexChunk(config, nextIndex);
      const local = optionsRef.current.getPayload();
      const payload = latest ? mergeCloudPayload(local, latest).payload : local;
      await pushFullPayload(config, {
        ...payload,
        examSync: nextIndex,
      });
      // Đọc lại để chắc máy khác sẽ thấy đề, thay vì tin là script đã lưu
      const [savedMain, savedBackup] = await Promise.all([
        pullFullPayload(config),
        readIndexChunk(config),
      ]);
      const mainKept = coversIndex(readExamIndex(savedMain?.examSync), nextIndex);
      const backupKept = coversIndex(readExamIndex(savedBackup), nextIndex);
      logSync(
        `Đọc lại sau khi ghi: payload chính ${mainKept ? 'ok' : 'KHÔNG GIỮ examSync'}, danh sách dự phòng ${backupKept ? 'ok' : 'KHÔNG KHỚP'}`
      );
      if (!mainKept && !backupKept) {
        throw new Error('Đã gửi đề nhưng Cloud không giữ danh sách đề, máy khác sẽ không thấy đề. Hãy thử đồng bộ lại.');
      }
      // Dọn rác không xong cũng không ảnh hưởng dữ liệu
      await result.cleanUp().catch(() => undefined);
    }
    summaryRef.current = result.summary;
    setExamSummary(result.summary);
    if (result.error) throw result.error;
    // Danh sách trống trong khi đã có máy từng gửi mảnh lên: đề còn trên Sheet mà không tìm ra được
    const { localCount, cloudCount } = result.summary;
    const lostIndex =
      localCount === 0 &&
      cloudCount === 0 &&
      Object.keys(index.sets).length + Object.keys(index.removed).length === 0 &&
      !remote?.overflow &&
      (await hasChunkTrace(config));
    if (lostIndex) logSync('Có dòng thử --b00x-probe nhưng không có danh sách đề nào');
    logSync(`Kết quả: ${localCount} đề trên máy, ${cloudCount} đề trong danh sách Cloud`);
    const issue = [
      await optionsRef.current.whenSaved(),
      describeBroken(result.summary.broken),
      lostIndex
        ? `Cloud của tài khoản "${normalizeSyncAccount(config.syncUser)}" có dữ liệu đề nhưng thiếu danh sách đề. Mở app bản mới trên máy đã nạp đề rồi bấm Force Sync, sau đó đồng bộ lại máy này.`
        : '',
    ]
      .filter(Boolean)
      .join(' ');
    return { needsUpload: result.needsUpload || (!write && backupStale), issue };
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
        // Dòng tiến trình độc lập với payload chính: gửi trước, và phần này lỗi không chặn phần kia
        const progressError = await runProgress(config, true, remote).then(
          () => null,
          (err: unknown) => err
        );
        await pushFullPayload(config, payload);
        const { issue } = await runExams(config, remote, true);
        if (progressError) throw progressError;
        if (editSeqRef.current === seqAtStart) writePending(null);
        if (issue) throw new SyncIncompleteError(issue);
      });
    },
    [clearTimer, runExams, runExclusive, runProgress]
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
            if (err instanceof SyncIncompleteError || err instanceof SyncPinError) return;
            const retryDelay = RETRY_DELAYS_MS[retryRef.current];
            retryRef.current += 1;
            if (retryDelay !== undefined && timerRef.current === null) schedule(retryDelay);
          }
        );
      }, delayMs);
    },
    [clearTimer, syncNow]
  );

  const pushProgress = useCallback(() => {
    if (progressTimerRef.current !== null) window.clearTimeout(progressTimerRef.current);
    progressTimerRef.current = null;
    progressSinceRef.current = 0;
    // Lượt đang chờ sẽ đọc bản mới nhất khi tới phiên
    if (progressQueuedRef.current) return;
    progressQueuedRef.current = true;
    runExclusive(async () => {
      progressQueuedRef.current = false;
      const seqAtStart = editSeqRef.current;
      await runProgress(optionsRef.current.config, true);
      if (editSeqRef.current === seqAtStart && readPending() === 'progress') writePending(null);
    }, false).catch((err: unknown) => {
      if (err instanceof SyncPinError) return;
      const retryDelay = RETRY_DELAYS_MS[retryRef.current];
      retryRef.current += 1;
      if (retryDelay !== undefined && timerRef.current === null) schedule(retryDelay);
    });
  }, [runExclusive, runProgress, schedule]);

  /** Gọi sau mỗi thao tác trong bài thi: chỉ gửi bài làm dở và lịch sử. */
  const requestProgressSync = useCallback(() => {
    editSeqRef.current += 1;
    if (readPending() !== 'all') writePending('progress');
    if (!hasCloudSyncAccount(optionsRef.current.config)) return;
    setStatus((prev) => (prev === 'syncing' ? prev : 'pending'));
    const now = Date.now();
    progressSinceRef.current ||= now;
    if (progressTimerRef.current !== null) window.clearTimeout(progressTimerRef.current);
    progressTimerRef.current = window.setTimeout(
      pushProgress,
      Math.max(0, Math.min(PROGRESS_DELAY_MS, progressSinceRef.current + PROGRESS_MAX_WAIT_MS - now))
    );
  }, [pushProgress]);

  /** Gọi sau mỗi thay đổi cần đồng bộ; nhiều lần gọi gần nhau được gộp thành một lượt. */
  const requestSync = useCallback(() => {
    editSeqRef.current += 1;
    writePending('all');
    if (!hasCloudSyncAccount(optionsRef.current.config)) return;
    setStatus((prev) => (prev === 'syncing' ? prev : 'pending'));
    if (timerRef.current !== null && retryRef.current === 0) return;
    retryRef.current = 0;
    schedule(
      Math.max(EDIT_DELAY_MS, lastRunAtRef.current + MIN_BACKGROUND_GAP_MS - Date.now())
    );
  }, [schedule]);

  /** Phần sau của hai kiểu chỉ tải về: tiến trình làm bài rồi tới đề. */
  const finishPull = useCallback(
    async (config: PersistentConfig, remote: SyncPayload | null) => {
      const progress = await runProgress(config, false, remote).then(
        (needsUpload) => ({ needsUpload, error: null as unknown }),
        (error: unknown) => ({ needsUpload: false, error })
      );
      const { needsUpload, issue } = await runExams(config, remote, false);
      if (needsUpload) {
        writePending('all');
        if (timerRef.current === null) schedule(EDIT_DELAY_MS);
      } else if (progress.needsUpload) requestProgressSync();
      if (progress.error) throw progress.error;
      if (issue) throw new SyncIncompleteError(issue);
    },
    [requestProgressSync, runExams, runProgress, schedule]
  );

  /** Chỉ đọc cloud và trộn vào máy này; có đề chưa lên cloud thì hẹn một lượt ghi. */
  const refresh = useCallback(
    () =>
      runExclusive(async () => {
        const { config, getPayload, applyPayload } = optionsRef.current;
        const remote = await pullFullPayload(config);
        if (remote) applyPayload(mergeCloudPayload(getPayload(), remote).patch);
        await finishPull(config, remote);
      }),
    [finishPull, runExclusive]
  );

  /** Nạp nguyên bản trên cloud (nút Pull). Trả về false khi cloud còn trống. */
  const pullAll = useCallback(async (): Promise<boolean> => {
    let found = false;
    await runExclusive(async () => {
      const { config } = optionsRef.current;
      const remote = await pullFullPayload(config);
      if (!remote) return;
      found = true;
      optionsRef.current.applyPayload(remote);
      await finishPull(config, remote);
    });
    return found;
  }, [finishPull, runExclusive]);

  // Mở app hoặc đổi tài khoản: lấy tiến độ mới nhất; còn thay đổi treo thì đẩy bù luôn
  const accountKey = enabled
    ? `${options.config.appsScriptUrl}|${options.config.syncUser}`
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
    const flush = () => {
      const pending = readPending();
      if (pending === 'all') schedule(0);
      // Chỉ vài yêu cầu nhỏ, kịp xong trước khi iPad ngưng tab
      if (progressTimerRef.current !== null || pending === 'progress') pushProgress();
      return pending !== null;
    };
    const resume = () => {
      if (!flush()) refresh().catch(() => undefined);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        // Chờ một nhịp để trình đọc PDF ghi xong trang cuối vào state
        window.setTimeout(flush, 120);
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
  }, [enabled, pushProgress, refresh, schedule]);

  useEffect(
    () => () => {
      clearTimer();
      if (progressTimerRef.current !== null) window.clearTimeout(progressTimerRef.current);
    },
    [clearTimer]
  );
  const getExamSummary = useCallback(() => summaryRef.current, []);

  return {
    status: enabled ? status : ('idle' as const),
    error,
    examSummary,
    /** Kết quả lượt vừa xong, đọc được ngay sau khi `syncNow` hoặc `pullAll` trả về. */
    getExamSummary,
    diagnostics,
    examProgress,
    requestSync,
    requestProgressSync,
    syncNow,
    pullAll,
  };
}
