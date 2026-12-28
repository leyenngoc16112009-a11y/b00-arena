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

/** 300KB tính trên chuỗi base64, dạng ảnh được gửi lên Cloud. */
const MAX_IMAGE_BYTES = (300 * 1024 * 3) / 4;
const MAX_IMAGE_WIDTH = 1000;
const JPEG_QUALITY = 0.75;

/**
 * Thu nhỏ ảnh quá nặng thành JPEG; ảnh nhẹ hoặc trình duyệt không vẽ được thì giữ nguyên.
 * `always`: nén cả ảnh nhẹ, chỉ giữ bản gốc khi nó vừa khổ và còn nhẹ hơn bản JPEG.
 */
export async function compressExamImage(blob: Blob, always = false): Promise<Blob> {
  if (!always && blob.size <= MAX_IMAGE_BYTES) return blob;
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_IMAGE_WIDTH / img.naturalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return blob;
    // JPEG không có nền trong suốt: hình nét đen sẽ mất hút nếu không lót trắng
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const small = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY)
    );
    const oversized = always && scale < 1;
    return small && (oversized || small.size < blob.size) ? small : blob;
  } catch {
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const storedListeners = new Set<(id: string) => void>();

/** Báo khi một ảnh vừa được tải từ Cloud về, để câu đang mở hiện ảnh ngay. */
export function onExamImageStored(listener: (id: string) => void): () => void {
  storedListeners.add(listener);
  return () => void storedListeners.delete(listener);
}

export async function putExamImage(id: string, blob: Blob): Promise<void> {
  await withStore('readwrite', (store) => void store.put(blob, id));
  storedListeners.forEach((listener) => listener(id));
}

export function createExamImageId(): string {
  return `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function saveExamImage(blob: Blob): Promise<string> {
  const id = createExamImageId();
  const compact = await compressExamImage(blob);
  await withStore('readwrite', (store) => void store.put(compact, id));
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
