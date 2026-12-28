import type { ArenaQuestion } from '../types/b00';
import type { PaletteGroup } from '../components/arena/QuestionPalette';
import { VSAT_PARTS } from './vsatScoring';

export function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Thứ tự hiển thị Cột II: theo đề gốc nếu có, nếu không thì xáo cố định theo id câu. */
export function getDeterministicShuffleOrder(q: ArenaQuestion): number[] {
  const n = (q.pairs?.length ?? 0) + (q.extraRights?.length ?? 0);
  const indices = Array.from({ length: n }, (_, i) => i);
  if (q.rightOrder?.length === n && indices.every((i) => q.rightOrder?.includes(i))) {
    return q.rightOrder;
  }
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

/** Cụm câu liền nhau cùng dạng, đặt tên theo 4 phần của đề V-SAT. */
export function buildPartGroups(questions: (ArenaQuestion | undefined)[]): PaletteGroup[] {
  const groups: PaletteGroup[] = [];
  questions.forEach((q, i) => {
    const prev = i > 0 ? questions[i - 1] : undefined;
    if (i > 0 && (!q || !prev || q.format === prev.format)) {
      groups[groups.length - 1].to = i;
      return;
    }
    const part = VSAT_PARTS.find((p) => p.format === q?.format);
    groups.push({ label: part ? `Phần ${part.roman} · ${part.name}` : 'Câu hỏi', from: i, to: i });
  });
  // Đề trộn dạng lung tung thì chia cụm chỉ thêm rối
  return groups.length <= VSAT_PARTS.length ? groups : [];
}

/** Dải câu liền nhau dùng chung ngữ liệu với câu ở vị trí idx; null nếu câu đứng riêng. */
export function getPassageRange(
  questions: (ArenaQuestion | undefined)[],
  idx: number
): { from: number; to: number } | null {
  const group = questions[idx]?.passageGroup;
  if (!group) return null;
  let from = idx;
  let to = idx;
  while (questions[from - 1]?.passageGroup === group) from -= 1;
  while (questions[to + 1]?.passageGroup === group) to += 1;
  return to > from ? { from, to } : null;
}
