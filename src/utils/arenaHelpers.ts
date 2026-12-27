import type { ArenaQuestion } from '../types/b00';

export function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function getDeterministicShuffleOrder(q: ArenaQuestion): number[] {
  const n = q.pairs?.length ?? 0;
  const indices = Array.from({ length: n }, (_, i) => i);
  if (n <= 1) return indices;
  let seed = 0;
  for (let i = 0; i < q.id.length; i++) {
    seed = (seed * 31 + q.id.charCodeAt(i)) >>> 0;
  }
  for (let i = n - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  if (indices.every((v, i) => v === i)) {
    const first = indices.shift()!;
    indices.push(first);
  }
  return indices;
}
