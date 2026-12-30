/**
 * Lưu dữ liệu lớn lên B00_AppSync dù mỗi ô Google Sheets chỉ chứa 50.000 ký tự.
 *
 * Mỗi gói được nén gzip, đổi sang base64 rồi cắt thành mảnh; mỗi mảnh đi bằng action
 * saveSyncData/getSyncData sẵn có dưới một tài khoản phụ, nên chiếm một dòng riêng trên Sheet.
 */
import type { PersistentConfig } from '../types/b00';
import {
  AppsScriptRejectedError,
  UnreadableCloudPayloadError,
  normalizeSyncAccount,
  pullCloudPayload,
  pushCloudPayload,
} from './appsScript';
import { hashText } from './examLibrary';
import { logSync } from './syncLog';

/** Trần cho cả JSON của một ô, đã tính phần vỏ bọc quanh mảnh. */
export const MAX_CELL_CHARS = 40_000;
const CHUNK_DATA_CHARS = MAX_CELL_CHARS - 300;
const PARALLEL_READS = 4;
const SUPPORT_KEY = 'b00_sync_chunk_ok_v1';

/** Vị trí một gói trên Cloud. Ghi luân phiên hai khe để máy đang đọc không gặp gói dở dang. */
export interface ChunkRef {
  h: string;
  n: number;
  s: number;
}

/** Apps Script đang dùng không giữ được mảnh dữ liệu dưới tài khoản phụ. */
export class ChunkUnsupportedError extends Error {}
/** Gói trên Cloud thiếu mảnh hoặc sai nội dung. */
export class ChunkMissingError extends Error {}

export function isChunkRef(raw: unknown): raw is ChunkRef {
  const r = raw as ChunkRef | null;
  return Boolean(
    r && typeof r === 'object' && typeof r.h === 'string' && Number.isInteger(r.n) && r.n > 0 && Number.isInteger(r.s)
  );
}

function partConfig(config: PersistentConfig, key: string, slot: number, part: number) {
  return { ...config, syncUser: `${normalizeSyncAccount(config.syncUser)}--b00x-${key}-${slot}-${part}` };
}

/* ---------- Nén và mã hóa ---------- */

/** Safari trước 16.4 không có hai lớp nén này. */
function requireCompression(): void {
  if (typeof CompressionStream === 'undefined' || typeof DecompressionStream === 'undefined') {
    throw new Error('Trình duyệt này quá cũ để đồng bộ đề thi. Hãy cập nhật iPadOS lên 16.4 trở lên.');
  }
}

async function pipe(bytes: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream as ReadableWritablePair);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** JSON -> gzip -> base64. */
export async function packJson(value: unknown): Promise<string> {
  requireCompression();
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return toBase64(await pipe(bytes, new CompressionStream('gzip')));
}

export async function unpackJson(text: string): Promise<unknown> {
  requireCompression();
  const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(await pipe(bytes, new DecompressionStream('gzip'))));
}

/* ---------- Dòng đơn có tên cố định ---------- */

/** `broken`: dòng có trên Sheet nhưng JSON hỏng. */
export async function readRow(
  config: PersistentConfig,
  key: string
): Promise<{ row: Record<string, unknown> | null; broken: boolean }> {
  try {
    const row = await pullCloudPayload(partConfig(config, key, 0, 0));
    return { row: row?.k === key ? row : null, broken: false };
  } catch (err: unknown) {
    if (!(err instanceof UnreadableCloudPayloadError)) throw err;
    logSync(`Dòng ${key}: HỎNG`);
    return { row: null, broken: true };
  }
}

export async function writeRow(
  config: PersistentConfig,
  key: string,
  fields: Record<string, unknown>
): Promise<void> {
  await pushCloudPayload(partConfig(config, key, 0, 0), { b00x: 1, k: key, ...fields });
}

/* ---------- Ghi và đọc một gói ---------- */

export async function writeChunked(
  config: PersistentConfig,
  key: string,
  slot: number,
  bytes: Uint8Array
): Promise<ChunkRef> {
  requireCompression();
  const text = toBase64(await pipe(bytes, new CompressionStream('gzip')));
  const h = hashText(text);
  const n = Math.ceil(text.length / CHUNK_DATA_CHARS);
  // Ghi lần lượt: script có thể không khóa Sheet khi nhiều lệnh ghi đến cùng lúc
  for (let i = 0; i < n; i++) {
    const d = text.slice(i * CHUNK_DATA_CHARS, (i + 1) * CHUNK_DATA_CHARS);
    await pushCloudPayload(partConfig(config, key, slot, i), { b00x: 1, k: key, h, i, n, d });
  }
  return { h, n, s: slot };
}

export async function readChunked(
  config: PersistentConfig,
  key: string,
  ref: ChunkRef
): Promise<Uint8Array> {
  requireCompression();
  const missing = () => new ChunkMissingError('Dữ liệu trên Cloud bị thiếu mảnh.');
  const parts: string[] = [];
  for (let start = 0; start < ref.n; start += PARALLEL_READS) {
    const count = Math.min(PARALLEL_READS, ref.n - start);
    parts.push(
      ...(await Promise.all(
        Array.from({ length: count }, async (_, j) => {
          const i = start + j;
          const name = `Mảnh ${key}-${ref.s}-${i} (${i + 1}/${ref.n})`;
          const got = await pullCloudPayload(partConfig(config, key, ref.s, i)).catch(
            (err: unknown) => {
              if (err instanceof UnreadableCloudPayloadError) return null;
              logSync(`${name}: LỖI ${err instanceof Error ? err.message : 'không rõ'}`);
              throw err;
            }
          );
          if (!got || got.k !== key || got.h !== ref.h || got.i !== i || typeof got.d !== 'string') {
            logSync(`${name}: ${!got ? 'KHÔNG CÓ' : got.k ? 'SAI PHIÊN BẢN' : 'ĐÃ XÓA TRỐNG'}`);
            throw missing();
          }
          logSync(`${name}: ok`);
          return got.d;
        })
      ))
    );
  }
  const text = parts.join('');
  if (hashText(text) !== ref.h) throw missing();
  const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  return pipe(bytes, new DecompressionStream('gzip'));
}

export async function writeJsonChunked(
  config: PersistentConfig,
  key: string,
  slot: number,
  value: unknown
): Promise<ChunkRef> {
  return writeChunked(config, key, slot, new TextEncoder().encode(JSON.stringify(value)));
}

export async function readJsonChunked(
  config: PersistentConfig,
  key: string,
  ref: ChunkRef
): Promise<Record<string, unknown>> {
  return JSON.parse(new TextDecoder().decode(await readChunked(config, key, ref)));
}

/** Thay các mảnh không còn dùng bằng ô gần như trống để Sheet không phình ra. */
export async function clearChunked(
  config: PersistentConfig,
  key: string,
  ref: ChunkRef
): Promise<void> {
  for (let i = 0; i < ref.n; i++) {
    await pushCloudPayload(partConfig(config, key, ref.s, i), { b00x: 1 });
  }
}

/* ---------- Danh sách đề ---------- */

const INDEX_KEY = 'index';

/**
 * Bản thứ hai của danh sách đề, nằm ở dòng riêng ngoài payload chính. Script hoặc bản app cũ làm
 * rơi trường `examSync` thì máy mới vẫn biết Cloud đang có những đề nào.
 */
export async function readIndexChunk(config: PersistentConfig): Promise<unknown> {
  const got = await pullCloudPayload(partConfig(config, INDEX_KEY, 0, 0)).catch((err: unknown) => {
    // Script chưa nâng cấp không đọc được dòng này
    if (err instanceof AppsScriptRejectedError || err instanceof UnreadableCloudPayloadError) {
      logSync(`Danh sách dự phòng: LỖI ${err.message}`);
      return null;
    }
    throw err;
  });
  if (!got || got.k !== INDEX_KEY || typeof got.d !== 'string') return null;
  requireCompression();
  try {
    return await unpackJson(got.d);
  } catch {
    logSync('Danh sách dự phòng: HỎNG, sẽ được ghi lại');
    return null;
  }
}

export async function writeIndexChunk(config: PersistentConfig, index: unknown): Promise<void> {
  await ensureChunkSupport(config);
  const d = await packJson(index);
  if (d.length > CHUNK_DATA_CHARS) throw new Error('Danh sách đề quá dài. Hãy xóa bớt đề cũ.');
  await writeRow(config, INDEX_KEY, { d });
}

/** Tài khoản này từng có máy gửi mảnh lên: `ensureChunkSupport` luôn để lại dòng thử. */
export async function hasChunkTrace(config: PersistentConfig): Promise<boolean> {
  const probe = await pullCloudPayload(partConfig(config, 'probe', 0, 0)).catch((err: unknown) => {
    if (err instanceof AppsScriptRejectedError || err instanceof UnreadableCloudPayloadError) {
      return null;
    }
    throw err;
  });
  return probe?.b00x === 1;
}

/* ---------- Thử script trước khi ghi ---------- */

/**
 * Thử một lần cho mỗi tài khoản: script phải tách được các tài khoản phụ và giữ đủ một ô
 * 40.000 ký tự. Script bỏ qua tên tài khoản sẽ để mảnh đè lên dữ liệu chính, nên phải đọc
 * thử trước rồi mới ghi.
 */
export async function ensureChunkSupport(config: PersistentConfig): Promise<void> {
  const target = `${config.appsScriptUrl}|${config.syncUser}`;
  try {
    if (window.localStorage.getItem(SUPPORT_KEY) === target) return;
  } catch {
    // Không đọc được storage thì thử lại từ đầu
  }
  const unsupported = (reason: string) =>
    new ChunkUnsupportedError(
      `Apps Script chưa lưu được đề thi (${reason}). Vào Cài đặt, bấm "Copy mã nâng cấp Apps Script" rồi Deploy lại.`
    );
  const first = partConfig(config, 'probe', 0, 0);
  const second = partConfig(config, 'probe', 0, 1);
  try {
    const existing = await pullCloudPayload(first);
    if (existing && existing.b00x !== 1) throw unsupported('script không tách dữ liệu theo tài khoản');
    const sample = 'A'.repeat(CHUNK_DATA_CHARS);
    await pushCloudPayload(first, { b00x: 1, d: sample });
    await pushCloudPayload(second, { b00x: 1, d: 'B' });
    if ((await pullCloudPayload(first))?.d !== sample) {
      throw unsupported('đọc lại không khớp dữ liệu vừa ghi');
    }
    await pushCloudPayload(first, { b00x: 1 });
    await pushCloudPayload(second, { b00x: 1 });
  } catch (err: unknown) {
    if (err instanceof AppsScriptRejectedError || err instanceof UnreadableCloudPayloadError) {
      throw unsupported(err.message);
    }
    throw err;
  }
  try {
    window.localStorage.setItem(SUPPORT_KEY, target);
  } catch {
    // Bộ nhớ đầy: lần sau thử lại
  }
}

/* ---------- Payload chính ---------- */

type SyncPayload = Record<string, unknown>;

/** Chỉ mục của phần payload chính đã dời sang mảnh vì không vừa một ô. */
interface OverflowEntry {
  c: string;
  r: ChunkRef;
}

const OVERFLOW_DOC_KEY = 'main';

function readOverflow(payload: SyncPayload | null): OverflowEntry | null {
  const raw = payload?.overflow as OverflowEntry | undefined;
  return raw && typeof raw === 'object' && isChunkRef(raw.r) ? raw : null;
}

/** Đọc payload chính, ghép lại phần đã dời sang mảnh. */
export async function pullFullPayload(config: PersistentConfig): Promise<SyncPayload | null> {
  for (let attempt = 0; ; attempt++) {
    const payload = await pullCloudPayload(config);
    const overflow = readOverflow(payload);
    if (!payload || !overflow) return payload;
    try {
      return { ...(await readJsonChunked(config, OVERFLOW_DOC_KEY, overflow.r)), ...payload };
    } catch (err: unknown) {
      if (!(err instanceof ChunkMissingError)) throw err;
      // Máy khác có thể vừa ghi đè đúng lúc đang đọc: lấy lại chỉ mục mới một lần
      if (attempt > 0) {
        throw new UnreadableCloudPayloadError(
          'Bản lưu trên B00_AppSync bị thiếu mảnh. Bấm Force Sync để ghi lại từ máy này.'
        );
      }
    }
  }
}

/** Ghi payload chính; các trường lớn nhất được dời sang mảnh nếu cả gói không vừa một ô. */
export async function pushFullPayload(config: PersistentConfig, payload: SyncPayload): Promise<void> {
  const { overflow: _previous, ...full } = payload;
  const previous = readOverflow(payload);
  let size = JSON.stringify(full).length;
  if (size <= MAX_CELL_CHARS) return pushCloudPayload(config, full);

  const main: SyncPayload = { ...full };
  const moved: SyncPayload = {};
  const bySize = Object.entries(full)
    .filter(([key]) => key !== 'examSync')
    .map(([key, value]) => ({ key, chars: (JSON.stringify(value) ?? '').length }))
    .sort((a, b) => b.chars - a.chars);
  for (const { key, chars } of bySize) {
    if (size <= MAX_CELL_CHARS - 200) break;
    moved[key] = main[key];
    delete main[key];
    size -= chars + key.length + 4;
  }

  const c = hashText(JSON.stringify(moved));
  let ref = previous?.c === c ? previous.r : null;
  if (!ref) {
    try {
      await ensureChunkSupport(config);
    } catch (err: unknown) {
      // Script cũ không nhận mảnh: gửi nguyên gói như trước, script tự báo nếu tràn ô
      if (err instanceof ChunkUnsupportedError) return pushCloudPayload(config, full);
      throw err;
    }
    ref = await writeJsonChunked(config, OVERFLOW_DOC_KEY, previous ? 1 - previous.r.s : 0, moved);
  }
  await pushCloudPayload(config, { ...main, overflow: { c, r: ref } });
}
