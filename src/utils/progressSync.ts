/**
 * Đồng bộ bài đang làm dở và lịch sử làm bài ở dòng riêng `--b00x-prog-0-0`, tách khỏi payload
 * chính: gửi được sau mỗi câu trả lời mà không phải đọc ghi lại toàn bộ dữ liệu.
 *
 * Phần nào vừa thì nằm ngay trong dòng này; phần quá lớn được cắt mảnh như đề thi.
 */
import type { ExamAttemptState, ExamDraftState, PersistentConfig } from '../types/b00';
import {
  ChunkMissingError,
  MAX_CELL_CHARS,
  ensureChunkSupport,
  isChunkRef,
  packJson,
  readJsonChunked,
  readRow,
  unpackJson,
  writeJsonChunked,
  writeRow,
  type ChunkRef,
} from './cloudChunks';
import { buildAttemptSyncPayload, mergeAttemptStates, normalizeAttemptState } from './examAttempts';
import { mergeDraftStates, normalizeDraftState } from './examDrafts';
import { logSync } from './syncLog';

const ROW_KEY = 'prog';
const DRAFTS_KEY = 'progdrafts';
const HISTORY_KEY = 'proghistory';
/** Chừa chỗ cho phần vỏ JSON của dòng. */
const INLINE_BUDGET = MAX_CELL_CHARS - 1_000;
const MAX_WRITE_ATTEMPTS = 3;

export interface ProgressState {
  drafts: ExamDraftState;
  attempts: ExamAttemptState;
}

/** Nội dung nằm ngay trong dòng (`d`) hoặc ở các mảnh riêng (`r`). */
interface StoredPart {
  d?: string;
  r?: ChunkRef;
}

interface CloudProgress extends ProgressState {
  /** Mã của lần ghi, để biết dòng đọc lại có đúng là dòng vừa ghi. */
  v: string;
  draftsPart: StoredPart;
  historyPart: StoredPart;
  damaged: boolean;
}

function toPart(raw: unknown): StoredPart {
  const part = (raw ?? {}) as StoredPart;
  if (typeof part.d === 'string') return { d: part.d };
  return isChunkRef(part.r) ? { r: part.r } : {};
}

async function readCloudProgress(config: PersistentConfig): Promise<CloudProgress | null> {
  for (let attempt = 0; ; attempt++) {
    const { row, broken } = await readRow(config, ROW_KEY);
    if (!row && !broken) return null;
    let damaged = broken;
    const read = async (key: string, part: StoredPart): Promise<unknown> => {
      try {
        if (part.d !== undefined) return await unpackJson(part.d);
        if (part.r) return await readJsonChunked(config, key, part.r);
      } catch (err: unknown) {
        if (part.r && !(err instanceof ChunkMissingError)) throw err;
      }
      damaged = true;
      return null;
    };
    const draftsPart = toPart(row?.drafts);
    const historyPart = toPart(row?.history);
    const drafts = normalizeDraftState(await read(DRAFTS_KEY, draftsPart));
    const attempts = normalizeAttemptState(await read(HISTORY_KEY, historyPart));
    // Máy khác có thể vừa ghi đè mảnh đúng lúc đang đọc: đọc lại một lần
    if (damaged && attempt === 0) continue;
    return { v: String(row?.v ?? ''), drafts, attempts, draftsPart, historyPart, damaged };
  }
}

function mergeProgress(a: ProgressState, b: ProgressState): ProgressState {
  return {
    drafts: normalizeDraftState(mergeDraftStates(a.drafts, b.drafts)),
    attempts: mergeAttemptStates(a.attempts, b.attempts),
  };
}

function sameDrafts(a: ExamDraftState, b: ExamDraftState): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Bài đã nộp không đổi nữa, nên chỉ cần so id. */
export function hasAllAttempts(cloud: ExamAttemptState, merged: ExamAttemptState): boolean {
  const ids = new Set(cloud.items.map((a) => a.id));
  return (
    merged.items.every((a) => ids.has(a.id)) &&
    Object.keys(merged.removed).every((id) => id in cloud.removed)
  );
}

const nextSlot = (part: StoredPart | undefined) => (part?.r ? 1 - part.r.s : 0);

async function writeCloudProgress(
  config: PersistentConfig,
  state: ProgressState,
  cloud: CloudProgress | null,
  keepHistory: boolean
): Promise<string> {
  await ensureChunkSupport(config);
  let budget = INLINE_BUDGET;
  const store = async (key: string, value: unknown, previous?: StoredPart): Promise<StoredPart> => {
    const d = await packJson(value);
    if (d.length <= budget) {
      budget -= d.length;
      return { d };
    }
    return { r: await writeJsonChunked(config, key, nextSlot(previous), value) };
  };
  // Nháp đổi liên tục nên được ưu tiên nằm trong dòng, để mỗi lượt chỉ tốn một lệnh ghi
  const drafts = await store(DRAFTS_KEY, state.drafts, cloud?.draftsPart);
  const history =
    keepHistory && cloud?.historyPart.r
      ? cloud.historyPart
      : await store(HISTORY_KEY, buildAttemptSyncPayload(state.attempts), cloud?.historyPart);
  const v = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  await writeRow(config, ROW_KEY, { v, drafts, history });
  return v;
}

export interface ProgressSyncOptions {
  config: PersistentConfig;
  /** Bản trên máy này, gồm cả thay đổi vừa có trong lúc đang đồng bộ. */
  getLocal: () => ProgressState;
  /** Bản trong payload chính, do các máy chạy app cũ ghi. */
  legacy?: ProgressState;
  /** false: chỉ tải về, không ghi gì lên Cloud. */
  write: boolean;
  onMerge: (state: ProgressState) => void;
}

/**
 * Đọc -> trộn -> ghi. Chỉ ghi khi bản đã trộn có thứ Cloud chưa có, nên máy mới còn trống không
 * bao giờ đè lên Cloud. Trả về true khi máy này còn phần chưa gửi.
 */
export async function syncProgress(options: ProgressSyncOptions): Promise<boolean> {
  const { config, getLocal, legacy, write, onMerge } = options;
  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
    const cloud = await readCloudProgress(config);
    let merged = getLocal();
    if (legacy) merged = mergeProgress(merged, legacy);
    if (cloud) merged = mergeProgress(merged, cloud);
    merged = { ...merged, drafts: normalizeDraftState(merged.drafts) };
    onMerge(merged);

    const count = (s: ProgressState) => `${s.drafts.items.length} nháp, ${s.attempts.items.length} bài đã làm`;
    logSync(
      `Tiến trình trên Cloud: ${cloud ? `${count(cloud)}${cloud.damaged ? ' (THIẾU MẢNH)' : ''}` : 'chưa có'}; sau khi trộn: ${count(merged)}`
    );

    const hasData =
      merged.drafts.items.length +
        merged.attempts.items.length +
        Object.keys(merged.drafts.removed).length +
        Object.keys(merged.attempts.removed).length >
      0;
    if (cloud?.damaged && !hasData) {
      throw new Error(
        'dữ liệu trên Cloud bị thiếu mảnh. Mở app trên máy đã làm bài rồi bấm Force Sync để gửi lại.'
      );
    }
    const historyDone = cloud
      ? !cloud.damaged && hasAllAttempts(cloud.attempts, merged.attempts)
      : false;
    const upToDate = cloud ? historyDone && sameDrafts(cloud.drafts, merged.drafts) : !hasData;
    if (upToDate) return false;
    if (!write) return true;

    const v = await writeCloudProgress(config, merged, cloud, historyDone);
    // Máy khác có thể ghi chen vào: đọc lại, không thấy đúng bản của mình thì trộn lại từ đầu
    if ((await readRow(config, ROW_KEY)).row?.v === v) {
      logSync('Tiến trình: đã ghi và đọc lại khớp');
      return false;
    }
    logSync('Tiến trình: đọc lại không khớp, thử lại');
  }
  throw new Error('Cloud không giữ được bản vừa gửi. Hãy thử đồng bộ lại.');
}
