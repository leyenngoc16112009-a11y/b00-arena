/**
 * Nơi lưu kho đề trên máy. Mặc định là localStorage; khi localStorage đầy thì cả kho chuyển hẳn
 * sang IndexedDB, nơi Safari cho nhiều chỗ hơn. Ảnh của đề luôn nằm ở IndexedDB riêng (examImages).
 */
import type { ExamLibrary } from './examLibrary';
import { onStorageFull, retryFailedWrites, setStorageIssue } from './localStore';

const QUESTIONS_KEY = 'b00_custom_arena_questions_v1';
const METAS_KEY = 'b00_exam_sets_v1';
const REMOVED_KEY = 'b00_exam_sets_removed_v1';
/** `idb` khi kho đề đã chuyển đi, để biết là thiếu dữ liệu nếu IndexedDB không mở được. */
const PLACE_KEY = 'b00_exam_store_v1';

const DB_NAME = 'b00_exam_library_db';
const STORE = 'library';
const RECORD = 'current';
/** Safari có lúc treo khi mở IndexedDB; không để app trắng màn hình vì vậy. */
const OPEN_TIMEOUT_MS = 4_000;

let place: 'local' | 'idb' = 'local';
/** Kho đề nằm ở IndexedDB nhưng không đọc được: không ghi gì để khỏi đè mất đề. */
let blocked = false;
let loaded: ExamLibrary | null = null;
let latest: ExamLibrary | null = null;
let saved: ExamLibrary | null = null;
let queue: Promise<void> = Promise.resolve();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Không mở được kho đề.'));
  });
}

async function readRecord(): Promise<ExamLibrary | null> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(RECORD);
      req.onsuccess = () => {
        const value = req.result as ExamLibrary | undefined;
        resolve(value && Array.isArray(value.questions) ? value : null);
      };
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

async function writeRecord(lib: ExamLibrary): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(lib, RECORD);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(window.localStorage.getItem(key) ?? 'null') as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}

/** Gọi một lần trước khi dựng app. */
export async function loadExamStore(): Promise<void> {
  try {
    loaded = await Promise.race([
      readRecord(),
      new Promise<never>((_, reject) =>
        window.setTimeout(() => reject(new Error('timeout')), OPEN_TIMEOUT_MS)
      ),
    ]);
    if (loaded) place = 'idb';
  } catch {
    if (!isMoved()) return;
    blocked = true;
    setStorageIssue(
      'exams',
      'Không mở được kho đề trên máy này. Đề vẫn còn, hãy đóng hẳn app rồi mở lại; đề mới lúc này chưa được lưu.'
    );
  }
}

export function getStoredExamLibrary(): ExamLibrary {
  return (
    loaded ?? {
      questions: readJson(QUESTIONS_KEY, []),
      metas: readJson(METAS_KEY, {}),
      removed: readJson(REMOVED_KEY, {}),
    }
  );
}

function writeLocal(lib: ExamLibrary): boolean {
  try {
    window.localStorage.setItem(REMOVED_KEY, JSON.stringify(lib.removed));
    window.localStorage.setItem(METAS_KEY, JSON.stringify(lib.metas));
    window.localStorage.setItem(QUESTIONS_KEY, JSON.stringify(lib.questions));
    return true;
  } catch {
    return false;
  }
}

/** Chỉ gọi sau khi IndexedDB đã ghi xong: trả chỗ trong localStorage cho các dữ liệu khác. */
function releaseLocal(): void {
  try {
    window.localStorage.setItem(QUESTIONS_KEY, '[]');
    window.localStorage.setItem(PLACE_KEY, 'idb');
  } catch {
    // Bản trong IndexedDB vẫn được ưu tiên khi mở app
  }
}

function isMoved(): boolean {
  try {
    return window.localStorage.getItem(PLACE_KEY) === 'idb';
  } catch {
    return false;
  }
}

async function flush(forceMove: boolean): Promise<void> {
  const lib = latest;
  if (!lib || blocked) return;
  // Tab khác của app có thể vừa chuyển kho đề đi
  if (place === 'local' && isMoved()) place = 'idb';
  const moving = place === 'local' && forceMove;
  if (lib === saved && !moving) return;
  if (place === 'local' && !moving && writeLocal(lib)) {
    saved = lib;
    setStorageIssue('exams', '');
    return;
  }
  try {
    await writeRecord(lib);
    saved = lib;
    if (place === 'local') {
      place = 'idb';
      releaseLocal();
      void navigator.storage?.persist?.().catch(() => undefined);
    }
    setStorageIssue('exams', '');
  } catch {
    // Chuyển chỗ không được nhưng bản trong localStorage vẫn đủ thì đề chưa mất gì
    if (lib === saved) return;
    setStorageIssue(
      'exams',
      'Bộ nhớ trình duyệt đã đầy, đề thi mới chưa được lưu trên máy này. Hãy xóa bớt đề cũ hoặc giải phóng dung lượng máy.'
    );
  }
}

function enqueue(forceMove: boolean): Promise<void> {
  queue = queue.then(async () => {
    await flush(forceMove);
    if (forceMove) retryFailedWrites();
  });
  return queue;
}

export function saveExamLibrary(lib: ExamLibrary): void {
  latest = lib;
  void enqueue(false);
}

/** Chờ mọi lượt ghi kho đề đang chạy. */
export function whenExamStoreSettled(): Promise<void> {
  return queue;
}

// Dữ liệu khác không còn chỗ: dời kho đề, thường là phần lớn nhất, sang IndexedDB
onStorageFull(() => void enqueue(true));
