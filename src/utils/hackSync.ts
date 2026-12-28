/** Mẹo tự thêm và thẻ Knowledge Pack đã nạp: trộn theo id để máy này không đè mất thẻ của máy kia. */
import type { MemoryHack } from '../types/b00';
import { capRemoved } from './examLibrary';

export interface HackState {
  items: MemoryHack[];
  /** Id thẻ đã xóa -> thời điểm xóa. */
  removed: Record<string, number>;
}

export function normalizeHackState(items: unknown, removed: unknown): HackState {
  return {
    items: Array.isArray(items)
      ? items.filter((h): h is MemoryHack => Boolean(h) && typeof h.id === 'string')
      : [],
    removed:
      removed && typeof removed === 'object' && !Array.isArray(removed)
        ? (removed as Record<string, number>)
        : {},
  };
}

/** Thẻ lưu lại sau khi xóa thì được giữ. */
function dropRemoved(state: HackState): HackState {
  return {
    items: state.items.filter((h) => !(state.removed[h.id] >= (h.updatedAt ?? 0))),
    removed: capRemoved(state.removed),
  };
}

export function addHacks(state: HackState, hacks: MemoryHack[]): HackState {
  const ids = new Set(hacks.map((h) => h.id));
  const updatedAt = Date.now();
  return {
    ...state,
    items: [...hacks.map((h) => ({ ...h, updatedAt })), ...state.items.filter((h) => !ids.has(h.id))],
  };
}

export function removeHack(state: HackState, id: string): HackState {
  return dropRemoved({ ...state, removed: { ...state.removed, [id]: Date.now() } });
}

export function mergeHackStates(local: HackState, incoming: HackState): HackState {
  const theirs = new Map(incoming.items.map((h) => [h.id, h]));
  const mine = new Set(local.items.map((h) => h.id));
  const removed = { ...local.removed };
  Object.entries(incoming.removed).forEach(([id, at]) => {
    removed[id] = Math.max(removed[id] ?? 0, Number(at) || 0);
  });
  return dropRemoved({
    items: [
      ...local.items.map((h) => {
        const other = theirs.get(h.id);
        return other && (other.updatedAt ?? 0) > (h.updatedAt ?? 0) ? other : h;
      }),
      ...incoming.items.filter((h) => !mine.has(h.id)),
    ],
    removed,
  });
}
