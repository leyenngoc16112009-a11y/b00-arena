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

const RANGE_NOTE = /^(?:(?:hãy\s+)?trả lời\s+(?:các\s+)?(?:c[âa]u(?:\s+hỏi)?\s+)?)?(?:từ\s+)?c[âa]u\s*\d+\s*(?:đến|tới|-|–)\s*(?:c[âa]u\s*)?\d+\W*$/iu;
const HOW_TO_ANSWER =
  /^(?:(?:hãy\s+)?(?:ghi|đánh)\s+dấu|(?:hãy\s+)?chọn\s+(?:đúng|một phương án|phương án)|(?:mỗi câu(?: hỏi)?,?\s+|trong mỗi [^,.]{1,40},\s+)?thí sinh\s+(?:hãy\s+|chỉ\s+|cần\s+)?(?:ghi|đánh|trả lời|chọn|làm|điền|viết|tô|khoanh|nối|ghép)|học sinh\s+(?:ghi|đánh) dấu)/iu;
/** Dài hơn mức này thì có thể đã kèm dữ kiện của đề. */
const MAX_NOTE_CHARS = 240;

/** Tách lời dặn cách làm bài ("thí sinh ghi dấu X vào cột...") khỏi ngữ liệu thật. */
export function splitPassage(passage: string | undefined): { note: string; body: string } {
  const notes: string[] = [];
  const body: string[] = [];
  (passage ?? '')
    .normalize('NFC')
    // Phần cụt còn lại khi tách "Từ câu 1 đến câu 9, ..."
    .replace(/^[\s,;:)\]]+/, '')
    .split('\n')
    .forEach((line) => {
      const text = line.trim();
      const isNote =
        text.length <= MAX_NOTE_CHARS && (RANGE_NOTE.test(text) || HOW_TO_ANSWER.test(text));
      (isNote ? notes : body).push(isNote ? text : line);
    });
  const note = notes.join(' ');
  return { note: note.charAt(0).toUpperCase() + note.slice(1), body: body.join('\n').trim() };
}

const LONG_PASSAGE_CHARS = 280;

/** Ngữ liệu đủ dài để đáng một cột riêng. */
export function isLongPassage(body: string): boolean {
  return body.length >= LONG_PASSAGE_CHARS || body.split('\n').length >= 5;
}

/**
 * Nhãn "a)" luôn do giao diện viết. Bỏ nhãn và số thứ tự sẵn có trong đề ("a) 1. F1..."), nhưng
 * không đụng tới số liệu như "2.10^3" hay "1,5 mol".
 */
export function getStatementText(text: string, idx: number): string {
  const body = text.replace(/^\s*[a-d]\s*[).]\s*/i, '');
  const m = body.match(/^\s*(\d{1,2})\s*[.)](\s*)(?=\S)/);
  if (!m) return body;
  const rest = body.slice(m[0].length);
  return m[2] || (Number(m[1]) === idx + 1 && /^\p{L}/u.test(rest)) ? rest : body;
}

/** Dải câu liền nhau dùng chung ngữ liệu với câu ở vị trí idx; null nếu câu đứng riêng. */
export function getPassageRange(
  questions: (ArenaQuestion | undefined)[],
  idx: number
): { from: number; to: number } | null {
  const group = questions[idx]?.passageGroup;
  if (!group) return null;
  // Lời dặn chung của cả phần không phải ngữ liệu, các câu trong phần vẫn là câu riêng
  const { passage, passageImageIds } = questions[idx] ?? {};
  if (passage && !splitPassage(passage).body && !passageImageIds?.length) return null;
  let from = idx;
  let to = idx;
  while (questions[from - 1]?.passageGroup === group) from -= 1;
  while (questions[to + 1]?.passageGroup === group) to += 1;
  return to > from ? { from, to } : null;
}
