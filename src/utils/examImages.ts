/** Ảnh minh họa của đề, lưu trong IndexedDB vì base64 sẽ làm tràn localStorage. */
const DB_NAME = 'b00_exam_images_db';
const STORE = 'images';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Không mở được kho ảnh của đề.'));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T> | void
): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error ?? new Error('Lỗi đọc/ghi kho ảnh của đề.'));
      tx.onabort = () => reject(tx.error ?? new Error('Bộ nhớ trình duyệt đã đầy, không lưu được ảnh.'));
    });
  } finally {
    db.close();
  }
}

export async function saveExamImage(blob: Blob): Promise<string> {
  const id = `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  await withStore('readwrite', (store) => void store.put(blob, id));
  return id;
}

export async function loadExamImage(id: string): Promise<Blob | null> {
  const blob = await withStore<unknown>('readonly', (store) => store.get(id));
  return blob instanceof Blob ? blob : null;
}

export async function deleteExamImages(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await withStore('readwrite', (store) => ids.forEach((id) => store.delete(id)));
}

/** Nhận data URL hoặc link ảnh; ném lỗi nếu không tải được. */
export async function saveExamImageFromSource(src: string): Promise<string> {
  const res = await fetch(src);
  const blob = await res.blob();
  if (!res.ok || !blob.type.startsWith('image/')) throw new Error('Không tải được ảnh.');
  return saveExamImage(blob);
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Không đọc được tệp.'));
    reader.readAsDataURL(blob);
  });
}
