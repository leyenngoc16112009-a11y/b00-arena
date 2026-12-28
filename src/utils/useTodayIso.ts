import { useEffect, useState } from 'react';
import { getLocalTodayIso } from './dateFormat';

/** Ngày hôm nay theo giờ máy, tự đổi lúc 00:00 kể cả khi app mở qua đêm hoặc máy vừa thức dậy. */
export function useTodayIso(): string {
  const [today, setToday] = useState(getLocalTodayIso);
  useEffect(() => {
    const check = () => setToday(getLocalTodayIso());
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const timer = window.setTimeout(check, midnight.getTime() - now.getTime() + 500);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [today]);
  return today;
}
