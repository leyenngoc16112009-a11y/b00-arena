/**
 * Đồng bộ đề tự nạp qua B00_AppSync.
 *
 * Payload chính chỉ mang chỉ mục nhỏ `examSync`; nội dung mỗi đề và mỗi ảnh là một gói riêng
 * (utils/cloudChunks). Mỗi lượt chỉ tải và gửi những đề có mã nội dung khác nhau.
 */
import type { PersistentConfig } from '../types/b00';
import {
  ChunkMissingError,
  clearChunked,
  ensureChunkSupport,
  isChunkRef,
  readChunked,
  readJsonChunked,
  writeChunked,
  writeJsonChunked,
  type ChunkRef,
} from './cloudChunks';
import {
  compressExamImage,
  deleteExamImages,
  loadExamImage,
  putExamImage,
} from './examImages';
import { collectImageIds } from './examImportFiles';
import {
  LOOSE_DOC_ID,
  MAX_CUSTOM_QUESTIONS,
  capRemoved,
  combineDocs,
  hashDoc,
  hashText,
  mergeLibrary,
  toDocs,
  type ExamDoc,
  type ExamLibrary,
} from './examLibrary';

interface ImageRef extends ChunkRef {
  /** Kiểu MIME. */
  m: string;
}

interface ExamEntry {
  /** Mã nội dung của đề. */
  h: string;
  r: ChunkRef;
  /** Số câu. */
  q: number;
  /** Tên đề, để báo lỗi khi chưa tải được nội dung. */
  t: string;
  /** Lúc gửi lên, để chọn giữa hai bản danh sách; đề gửi từ bản app cũ không có. */
  u?: number;
  /** Một máy đọc thấy thiếu mảnh; máy còn giữ đề sẽ gửi lại. */
  bad?: 1;
}

export interface ExamIndex {
  sets: Record<string, ExamEntry>;
  removed: Record<string, number>;
}

export interface ExamSyncSummary {
  /** Số bộ đề đang có trên Cloud. */
  cloudCount: number;
  /** Số bộ đề dùng được trên máy này sau lượt đồng bộ. */
  localCount: number;
  /** Số bộ đề vừa tải về trong lượt này. */
  downloaded: number;
  /** Đề chưa tải về vì kho câu trên máy này đã đầy. */
  noRoom: number;
  /** Tên các đề mà máy này chưa có đủ chữ hoặc ảnh vì Cloud thiếu mảnh. */
  broken: string[];
  at: number;
}

/** Ghi nhớ riêng của máy này để không tải hay gửi lại thứ đã xong, kể cả khi bị ngắt giữa chừng. */
interface LocalSyncState {
  account: string;
  /** Mã của bản trên máy và bản trên Cloud ở lần đối chiếu gần nhất. */
  docs: Record<string, { local: string; cloud: string }>;
  images: Record<string, ImageRef>;
  /** Ảnh chưa tải xong: vị trí trên Cloud, đề chứa nó và bản của đề đã cho biết vị trí đó. */
  want: Record<string, { ref: ImageRef; exam: string; from: string }>;
}

const STATE_KEY = 'b00_exam_sync_v1';

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function loadState(config: PersistentConfig): LocalSyncState {
  const account = `${config.appsScriptUrl}|${config.syncUser}`;
  try {
    const saved = JSON.parse(window.localStorage.getItem(STATE_KEY) ?? 'null');
    if (isRecord(saved) && saved.account === account) {
      return { docs: {}, images: {}, want: {}, ...saved, account };
    }
  } catch {
    // Hỏng thì đối chiếu lại từ đầu
  }
  return { account, docs: {}, images: {}, want: {} };
}

function saveState(state: LocalSyncState): void {
  try {
    window.localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // Bộ nhớ đầy: lượt sau đối chiếu lại, không mất dữ liệu
  }
}

export function readExamIndex(raw: unknown): ExamIndex {
  const source = isRecord(raw) ? raw : {};
  const sets: Record<string, ExamEntry> = {};
  Object.entries(isRecord(source.sets) ? source.sets : {}).forEach(([id, e]) => {
    if (isRecord(e) && typeof e.h === 'string' && isChunkRef(e.r)) {
      sets[id] = {
        h: e.h,
        r: e.r,
        q: Number(e.q) || 0,
        t: String(e.t ?? ''),
        ...(Number(e.u) > 0 ? { u: Number(e.u) } : {}),
        ...(e.bad ? { bad: 1 as const } : {}),
      };
    }
  });
  const removed: Record<string, number> = {};
  Object.entries(isRecord(source.removed) ? source.removed : {}).forEach(([id, at]) => {
    if (Number(at) > 0) removed[id] = Number(at);
  });
  return { sets, removed };
}

const refKey = (ref: ChunkRef) => `${ref.h}.${ref.s}`;
const docKey = (id: string) => `e${hashText(id)}`;
const imageKey = (id: string) => `i${hashText(id)}`;

/**
 * Gộp danh sách trong payload chính với bản dự phòng. Payload chính được ưu tiên; bản dự phòng bù
 * đề bị thiếu, hoặc thắng khi chắc chắn được gửi sau.
 */
export function mergeExamIndexes(main: ExamIndex, backup: ExamIndex): ExamIndex {
  const removed = capRemoved({ ...backup.removed, ...main.removed });
  const sets = { ...backup.sets, ...main.sets };
  Object.entries(backup.sets).forEach(([id, entry]) => {
    const mine = main.sets[id];
    if (mine?.u && entry.u && entry.u > mine.u) sets[id] = entry;
  });
  return {
    sets: Object.fromEntries(Object.entries(sets).filter(([id]) => !(id in removed))),
    removed,
  };
}

/** `copy` có đủ mọi đề của `index`, trỏ đúng cùng các gói. */
export function coversIndex(copy: ExamIndex, index: ExamIndex): boolean {
  return Object.entries(index.sets).every(([id, entry]) => {
    const other = copy.sets[id];
    return other && refKey(other.r) === refKey(entry.r) && other.bad === entry.bad;
  });
}

function parseDoc(id: string, raw: Record<string, unknown>): {
  doc: ExamDoc;
  images: Record<string, ImageRef>;
} {
  const questions = Array.isArray(raw.questions) ? raw.questions : [];
  const images: Record<string, ImageRef> = {};
  Object.entries(isRecord(raw.images) ? raw.images : {}).forEach(([imgId, ref]) => {
    if (isChunkRef(ref)) images[imgId] = ref as ImageRef;
  });
  const meta = isRecord(raw.meta) && typeof raw.meta.title === 'string' ? raw.meta : null;
  if (!meta && id !== LOOSE_DOC_ID) throw new ChunkMissingError('Đề trên Cloud không có thông tin đề.');
  return {
    doc: {
      id,
      meta: meta as ExamDoc['meta'],
      questions: questions.filter((q) => isRecord(q) && typeof q.id === 'string'),
    },
    images,
  };
}

export interface ExamSyncOptions {
  config: PersistentConfig;
  /** Trường `examSync` của payload trên Cloud. */
  index: ExamIndex;
  library: ExamLibrary;
  /** false: chỉ tải về, không ghi gì lên Cloud. */
  write: boolean;
  /** Trộn vào state của app ngay khi tải xong từng đề. */
  onMerge: (docs: ExamDoc[], removed: Record<string, number>) => void;
  onProgress: (text: string) => void;
}

export interface ExamSyncResult {
  /** Áp thay đổi của lượt này lên bản chỉ mục mới nhất; null khi không có gì cần ghi. */
  patchIndex: ((latest: ExamIndex) => ExamIndex) | null;
  /** Còn đề trên máy này chưa có trên Cloud. */
  needsUpload: boolean;
  summary: ExamSyncSummary;
  /** Dọn các gói của đề đã xóa; chỉ gọi sau khi chỉ mục mới đã lưu. */
  cleanUp: () => Promise<void>;
  error: Error | null;
}

export async function syncExams(options: ExamSyncOptions): Promise<ExamSyncResult> {
  const { config, write, onMerge, onProgress } = options;
  const state = loadState(config);
  const { index } = options;
  const sets = { ...index.sets };
  const touched = new Set<string>();
  const cloudDocs = new Map<string, ReturnType<typeof parseDoc>>();
  let error: Error | null = null;
  const fail = (err: unknown) => {
    error ??= err instanceof Error ? err : new Error('Lỗi đồng bộ đề thi.');
  };
  const markBad = (id: string) => {
    if (!sets[id] || sets[id].bad) return;
    sets[id] = { ...sets[id], bad: 1 };
    touched.add(id);
  };

  let library = options.library;
  const merge = (docs: ExamDoc[]) => {
    const next = mergeLibrary(library, docs, index.removed);
    const kept = collectImageIds(next.questions);
    const dropped = [...collectImageIds(library.questions)].filter((id) => !kept.has(id));
    if (dropped.length > 0) void deleteExamImages(dropped).catch(() => undefined);
    library = next;
    onMerge(docs, index.removed);
  };

  /* ---------- Tải về ---------- */

  if (Object.keys(index.removed).some((id) => !(id in library.removed))) merge([]);

  const localDocs = () => new Map(toDocs(library).map((d) => [d.id, d]));
  const before = localDocs();
  const downloads = Object.entries(sets).filter(([id, entry]) => {
    if (id in index.removed || id in library.removed) return false;
    const local = before.get(id);
    // Đề bị báo hỏng có khi chỉ thiếu một ảnh: máy chưa có đề thì vẫn thử tải phần đọc được
    if (!local) return true;
    const h = hashDoc(local);
    const base = state.docs[id];
    if (h === entry.h) state.docs[id] = { local: h, cloud: h };
    if (entry.bad) return false;
    // Đề vừa được máy khác gửi lại: vị trí ảnh có thể đã đổi
    if (Object.values(state.want).some((w) => w.exam === id && w.from !== refKey(entry.r))) return true;
    return h !== entry.h && !(base?.local === h && base.cloud === entry.h);
  });

  let noRoom = 0;
  for (const [i, [id, entry]] of downloads.entries()) {
    // Đề trùng tên vừa trộn trước đó đã thắng đề này
    if (id in library.removed) continue;
    const replaced = library.questions.filter((q) => q.examTitle && q.examTitle === entry.t).length;
    if (
      !before.has(id) &&
      library.questions.length - replaced + entry.q > MAX_CUSTOM_QUESTIONS
    ) {
      if (id !== LOOSE_DOC_ID) noRoom += 1;
      continue;
    }
    onProgress(`Đang tải đề ${i + 1}/${downloads.length} từ Cloud`);
    try {
      const got = parseDoc(id, await readJsonChunked(config, docKey(id), entry.r));
      cloudDocs.set(id, got);
      Object.entries(got.images).forEach(([imgId, ref]) => {
        state.want[imgId] = { ref, exam: id, from: refKey(entry.r) };
      });
      merge([got.doc]);
      const mine = localDocs().get(id);
      // Bản của máy này mới hơn Cloud thì chưa ghi nhớ, để lượt có quyền ghi gửi lên
      if (mine && hashDoc(combineDocs(mine, got.doc)) === entry.h) {
        state.docs[id] = { local: hashDoc(mine), cloud: entry.h };
      }
      saveState(state);
    } catch (err: unknown) {
      if (err instanceof ChunkMissingError) markBad(id);
      else {
        fail(err);
        break;
      }
    }
  }

  const usedImages = collectImageIds(library.questions);
  const wanted = Object.entries(state.want);
  for (const [i, [imgId, { ref, exam }]] of wanted.entries()) {
    if (error) break;
    if (!usedImages.has(imgId)) {
      delete state.want[imgId];
      continue;
    }
    if (sets[exam]?.bad && !cloudDocs.has(exam)) continue;
    try {
      if (!(await loadExamImage(imgId))) {
        onProgress(`Đang tải ảnh ${i + 1}/${wanted.length} từ Cloud`);
        const bytes = await readChunked(config, imageKey(imgId), ref);
        await putExamImage(imgId, new Blob([bytes as BlobPart], { type: ref.m }));
      }
      state.images[imgId] = ref;
      delete state.want[imgId];
      saveState(state);
    } catch (err: unknown) {
      if (err instanceof ChunkMissingError) markBad(exam);
      else fail(err);
    }
  }

  /* ---------- Gửi lên ---------- */

  // Tính sau khi tải: đề bị bản trùng tên mới hơn thay thế cũng phải gỡ khỏi Cloud
  const removed = capRemoved({ ...index.removed, ...library.removed });

  const uploads = [...localDocs().values()].flatMap((local) => {
    const entry = sets[local.id];
    const localHash = hashDoc(local);
    const base = state.docs[local.id];
    const cloud = cloudDocs.get(local.id);
    if (entry && !entry.bad) {
      if (localHash === entry.h) return [];
      if (!cloud && base?.local === localHash && base.cloud === entry.h) return [];
      // Chưa đọc được bản trên Cloud thì không ghi đè, kẻo mất bản mới hơn của máy khác
      if (!cloud) return [];
    }
    // Máy thiếu ảnh không vá được gói hỏng, để dành cho máy còn đủ ảnh
    if (entry?.bad && Object.values(state.want).some((w) => w.exam === local.id)) return [];
    const doc = cloud ? combineDocs(local, cloud.doc) : local;
    const h = hashDoc(doc);
    if (entry && !entry.bad && h === entry.h) return [];
    return [{ doc, h, localHash, entry, cloudImages: cloud?.images ?? {} }];
  });

  const staleIds = Object.keys(index.sets).filter((id) => id in removed);
  const removedChanged = Object.keys(removed).some((id) => !(id in index.removed));

  if (write && !error && uploads.length > 0) {
    try {
      await ensureChunkSupport(config);
      for (const [i, { doc, h, localHash, entry, cloudImages }] of uploads.entries()) {
        onProgress(`Đang đẩy đề ${i + 1}/${uploads.length} lên Cloud`);
        const images: Record<string, ImageRef> = { ...cloudImages };
        for (const imgId of collectImageIds(doc.questions)) {
          const known = entry?.bad ? undefined : (state.images[imgId] ?? images[imgId]);
          if (known) {
            images[imgId] = known;
            continue;
          }
          const original = await loadExamImage(imgId);
          if (!original) continue;
          const blob = await compressExamImage(original);
          if (blob !== original) await putExamImage(imgId, blob);
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const ref = await writeChunked(config, imageKey(imgId), 0, bytes);
          images[imgId] = { ...ref, m: blob.type || 'image/png' };
          state.images[imgId] = images[imgId];
          saveState(state);
        }
        const r = await writeJsonChunked(config, docKey(doc.id), entry ? 1 - entry.r.s : 0, {
          meta: doc.meta,
          questions: doc.questions,
          images,
        });
        sets[doc.id] = { h, r, q: doc.questions.length, t: doc.meta?.title ?? '', u: Date.now() };
        touched.add(doc.id);
        state.docs[doc.id] = { local: localHash, cloud: h };
      }
    } catch (err: unknown) {
      fail(err);
    }
  }

  staleIds.forEach((id) => {
    delete sets[id];
    delete state.docs[id];
  });
  saveState(state);

  const changed = touched.size > 0 || staleIds.length > 0 || removedChanged;
  const liveIds = Object.keys(sets).filter((id) => id !== LOOSE_DOC_ID);
  const onDevice = new Set(localDocs().keys());
  onDevice.delete(LOOSE_DOC_ID);
  return {
    patchIndex:
      write && changed
        ? (latest) => {
            const all = capRemoved({ ...latest.removed, ...removed });
            const merged = { ...latest.sets };
            touched.forEach((id) => {
              // Máy khác vừa gửi lại đề này thì nhận xét "hỏng" về bản cũ không còn đúng
              const resent =
                sets[id]?.bad &&
                latest.sets[id] &&
                refKey(latest.sets[id].r) !== refKey(sets[id].r);
              if (sets[id] && !resent) merged[id] = sets[id];
            });
            return {
              sets: Object.fromEntries(Object.entries(merged).filter(([id]) => !(id in all))),
              removed: all,
            };
          }
        : null,
    needsUpload: !write && (uploads.length > 0 || changed),
    summary: {
      cloudCount: liveIds.length,
      noRoom,
      localCount: onDevice.size,
      downloaded: [...cloudDocs.keys()].filter((id) => onDevice.has(id)).length,
      broken: liveIds
        .filter(
          (id) =>
            sets[id].bad &&
            (!onDevice.has(id) || Object.values(state.want).some((w) => w.exam === id))
        )
        .map((id) => sets[id].t),
      at: Date.now(),
    },
    cleanUp: async () => {
      const inUse = collectImageIds(library.questions);
      for (const id of staleIds) {
        const { r } = index.sets[id];
        const images = await readJsonChunked(config, docKey(id), r)
          .then((raw) => parseDoc(id, raw).images)
          .catch(() => ({}) as Record<string, ImageRef>);
        await clearChunked(config, docKey(id), r);
        for (const [imgId, ref] of Object.entries(images)) {
          if (inUse.has(imgId)) continue;
          await clearChunked(config, imageKey(imgId), ref);
          delete state.images[imgId];
        }
      }
      saveState(state);
    },
    error,
  };
}
