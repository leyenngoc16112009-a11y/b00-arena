import type { CalendarEventItem } from '../types/b00';

export function getDaysUntil(dateStr?: string): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.ceil((target.getTime() - today.getTime()) / 86400000));
}

export function formatCalendarEventDate(ev: CalendarEventItem): string {
  const startDate = new Date(ev.start);
  if (Number.isNaN(startDate.getTime())) return ev.start;
  const dayStr = startDate.toLocaleDateString('vi-VN', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  });
  if (ev.allDay) return `${dayStr} · Cả ngày`;
  const startTime = startDate.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
  if (ev.end) {
    const endDate = new Date(ev.end);
    if (!Number.isNaN(endDate.getTime())) {
      const endTime = endDate.toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      });
      return `${dayStr} · ${startTime}–${endTime}`;
    }
  }
  return `${dayStr} · ${startTime}`;
}

function toIsoDate(d: Date): string {
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Ngày hôm nay theo giờ máy (không phải UTC), để 0h–7h sáng ở Việt Nam không bị lùi một ngày. */
export function getLocalTodayIso(): string {
  return toIsoDate(new Date());
}

/** Chỉ nhận ngày YYYY-MM-DD có thật (loại 2027-02-30). */
export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00`);
  return !Number.isNaN(d.getTime()) && toIsoDate(d) === value;
}

export function shiftIsoDate(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

/** Số ngày từ `from` đến `to`; âm nếu `to` đứng trước. */
export function diffIsoDays(from: string, to: string): number {
  const ms = new Date(`${to}T00:00:00`).getTime() - new Date(`${from}T00:00:00`).getTime();
  return Math.round(ms / 86400000);
}

export function formatIsoDateVi(iso: string): string {
  return iso.split('-').reverse().join('/');
}

/** Giờ nộp bài luôn hiện theo UTC+7, kể cả khi máy đặt múi giờ khác. */
const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh';

/** 2026-12-28T14:05:00.000+07:00 */
export function toVnIsoString(ms: number): string {
  return new Date(ms + 7 * 3_600_000).toISOString().replace('Z', '+07:00');
}

/** 28/12 */
export function formatVnDay(ms: number): string {
  return new Date(ms)
    .toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', timeZone: VN_TIME_ZONE })
    .replace('-', '/');
}

/** 14:05 28/12/2026 */
export function formatVnDateTime(ms: number): string {
  const date = new Date(ms);
  const time = date.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: VN_TIME_ZONE,
  });
  const day = date.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: VN_TIME_ZONE,
  });
  return `${time} ${day}`;
}
