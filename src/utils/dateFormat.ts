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
