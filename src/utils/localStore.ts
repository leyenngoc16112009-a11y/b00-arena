/**
 * Ghi localStorage mà không nuốt lỗi. Safari trên iPad chỉ cho khoảng 5 MB: khi đầy, mục chưa ghi
 * được giữ lại để ghi bù sau khi kho đề đã dời sang IndexedDB, và app hiện cảnh báo đỏ.
 */
const FULL_MESSAGE =
  'Bộ nhớ trình duyệt đã đầy, thay đổi mới chưa được lưu trên máy này. Đừng đóng app; hãy đồng bộ lên Cloud rồi xóa bớt đề cũ.';

const failed = new Map<string, string>();
const issues = new Map<string, string>();
const listeners = new Set<() => void>();
let snapshot = '';
let relieve: (() => void) | null = null;

/** Đặt hoặc gỡ (`''`) một cảnh báo lưu trữ. */
export function setStorageIssue(source: string, message: string): void {
  if (message) issues.set(source, message);
  else issues.delete(source);
  const next = [...new Set(issues.values())].join(' ');
  if (next === snapshot) return;
  snapshot = next;
  listeners.forEach((notify) => notify());
}

/** Cảnh báo đang có; rỗng khi mọi thứ đã lưu được. */
export function getStorageIssue(): string {
  return snapshot;
}

export function subscribeStorageIssue(notify: () => void): () => void {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

/** `handler` tìm cách giải phóng chỗ rồi gọi `retryFailedWrites`. */
export function onStorageFull(handler: () => void): void {
  relieve = handler;
}

function tryWrite(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Trả về false khi chưa ghi được. */
export function saveLocal(key: string, value: string): boolean {
  if (tryWrite(key, value)) {
    if (failed.delete(key) && failed.size === 0) setStorageIssue('local', '');
    return true;
  }
  failed.set(key, value);
  if (relieve) relieve();
  else setStorageIssue('local', FULL_MESSAGE);
  return false;
}

/** Xóa hẳn một mục, kể cả bản đang chờ ghi bù. */
export function removeLocal(key: string): void {
  if (failed.delete(key) && failed.size === 0) setStorageIssue('local', '');
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Trình duyệt chặn storage thì cũng không có gì để xóa
  }
}

/** Ghi bù các mục đã lỗi; còn mục nào chưa ghi được thì hiện cảnh báo. */
export function retryFailedWrites(): void {
  failed.forEach((value, key) => {
    if (tryWrite(key, value)) failed.delete(key);
  });
  setStorageIssue('local', failed.size > 0 ? FULL_MESSAGE : '');
}
