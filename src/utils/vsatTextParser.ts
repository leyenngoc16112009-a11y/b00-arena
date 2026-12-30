/**
 * Tách đề theo quy tắc, không cần mạng: "Phần I–IV", "Câu N.", "A.", "a)", bảng Đúng/Sai,
 * bảng Ghép nối, đáp án ngay dưới câu hoặc gom ở cuối file.
 * Kết quả là object thô, đi tiếp qua normalizeExamItems giống đề nhập JSON.
 */
import type { ArenaQuestionFormat } from '../types/b00';
import { normalizeSearchText } from './textHelpers';
import { formatTableRow } from './textTables';

export type ExamLine =
  | { kind: 'text'; text: string }
  | {
      kind: 'row';
      table: number;
      cells: string[];
      /** Có khi là bảng số liệu: đủ mọi cột, ô gộp ghi theo quy ước của textTables. */
      grid?: string[];
    };

type TextField = 'explanation' | 'theory' | 'hack' | 'trap' | 'hint' | 'topic';
type Field = 'stem' | 'answer' | TextField;

interface Block {
  num: number;
  part: number;
  hint?: ArenaQuestionFormat;
  stem: string[];
  options: string[];
  markedOption?: number;
  statements: { text: string; answer?: boolean }[];
  lefts: string[];
  rights: string[];
  answer: string[];
  texts: Record<TextField, string[]>;
  passage?: Passage;
}

interface Passage {
  key: string;
  from: number;
  to: number;
  part: number;
  lines: string[];
}

const PART_RE = /^ph[ầa]n\s+(iv|i{1,3}|[1-4])(?![\p{L}\d])[\s.:)–-]*(.*)$/iu;
const QUESTION_RE = /^(?:c[âa]u|question|b[àa]i)(?:\s+h[ỏo]i)?\s*(\d{1,3})\s*(?:[([][^)\]]{0,24}[)\]])?\s*[.:)\]–-]?\s*(.*)$/isu;
const RANGE_RE = /c[âa]u(?:\s+h[ỏo]i)?\s*(?:số\s*|từ\s*)?(\d{1,3})\s*(?:đến|tới|và|,|-|–)\s*(?:c[âa]u\s*)?(\d{1,3})/iu;
const RANGE_INTRO_RE = /^[[(]?\s*(?:đọc|dựa|sử dụng|dùng|cho|ngữ liệu|đoạn|thông tin|trả lời|từ|c[âa]u\s*\d+\s*(?:đến|tới|-|–)\s*(?:c[âa]u\s*)?\d+)/iu;
const KEY_HEADER_RE = /^(?:bảng\s+)?(?:đáp\s*án|hướng dẫn giải|lời giải)(?:\s+(?:chi tiết|tham khảo|và\s.*|đề\s.*|phần\s.*))?\s*[:.]?$/iu;

const FIELD_MARKERS: [Field, RegExp][] = [
  ['answer', /^(?:đáp\s*án(?:\s+(?:đúng|chuẩn))?|đ\.?\s?a|answer|key)\s*[:.]\s*(.*)$/isu],
  ['explanation', /^(?:lời giải(?: chi tiết)?|giải thích(?: chi tiết)?|hướng dẫn(?: giải)?|giải)\s*(?:[:.]\s*(.*))?$/isu],
  ['theory', /^lý thuyết(?: gốc)?\s*:\s*(.*)$/isu],
  ['hack', /^(?:hack|mẹo)(?: nhớ)?(?: nhanh)?\s*:\s*(.*)$/isu],
  ['trap', /^(?:⚠️?\s*)?bẫy(?: đề thi)?\s*:\s*(.*)$/isu],
  ['hint', /^gợi ý\s*:\s*(.*)$/isu],
  ['topic', /^(?:chuyên đề|chủ đề|chương)\s*:\s*(.*)$/isu],
];

const VSAT_PART_FORMATS: (ArenaQuestionFormat | undefined)[] = [undefined, 'tf4', 'mcq4', 'match', 'short'];

function cleanLine(text: string): string {
  return text
    .replace(/^#{1,6}\s+/, '')
    .replace(/^>\s?/, '')
    .replace(/^[-*•]\s+(?=\S)/, '')
    .replace(/\*\*/g, '')
    .trim();
}

function stripMarks(text: string): string {
  return text.replace(/[⟪⟫]/g, '').replace(/\s*\n\s*/g, '\n').trim();
}

function partFormat(title: string, order: number): ArenaQuestionFormat | undefined {
  const t = title.toLowerCase();
  if (/đúng.*sai/.test(t)) return 'tf4';
  if (/ghép|nối cột|nối các/.test(t)) return 'match';
  if (/trả lời ngắn|điền/.test(t)) return 'short';
  if (/trắc nghiệm|lựa chọn|phương án/.test(t)) return 'mcq4';
  return VSAT_PART_FORMATS[order];
}

function parseTruth(raw: string): boolean | undefined {
  const t = raw.trim().toLowerCase().replace(/[.,;]$/, '');
  if (/^(?:đúng|đ|true|t)$/.test(t)) return true;
  if (/^(?:sai|s|false|f)$/.test(t)) return false;
  return undefined;
}

/** "ĐSĐS", "Đ, S, Đ, S", "a) Đúng b) Sai..." -> 4 giá trị; null nếu không đủ. */
function parseTruthList(raw: string): boolean[] | null {
  const text = raw.toLowerCase().replace(/(?:^|[\s,;|])[a-d]\s*[).:–-]\s*/g, ' ');
  const hits = text.match(/đúng|sai|true|false/g) ?? text.replace(/[^đs]/g, '').split('');
  if (hits.length < 4) return null;
  return hits.slice(0, 4).map((h) => h === 'đúng' || h === 'true' || h === 'đ');
}

/** "1-c, 2-a, 3-f, 4-b" -> {1: 2, 2: 0, ...} (vị trí a–f). */
function parseMatchKey(raw: string): Map<number, number> {
  const out = new Map<number, number>();
  for (const m of raw.matchAll(/([1-6])\s*(?:[-–→:.)=]|->|nối với)*\s*([a-f])(?![\p{L}])/giu)) {
    out.set(Number(m[1]), 'abcdef'.indexOf(m[2].toLowerCase()));
  }
  return out;
}

/** Cả chuỗi chỉ là đáp án (không phải lời giải) thì trả lại, nếu không thì null. */
function asBareAnswer(raw: string, format: ArenaQuestionFormat): string | null {
  const t = stripMarks(raw).replace(/^đáp\s*án\s*[:.]?\s*/i, '').trim();
  if (!t) return null;
  if (format === 'mcq4') return /^[A-D]\.?$/i.test(t) ? t[0].toUpperCase() : null;
  if (format === 'tf4') return t.length <= 60 && parseTruthList(t) ? t : null;
  if (format === 'match') return t.length <= 60 && parseMatchKey(t).size >= 2 ? t : null;
  return t.length <= 24 ? t : null;
}

function formatOf(b: Block): ArenaQuestionFormat {
  if (b.options.length >= 2) return 'mcq4';
  if (b.lefts.length >= 2 && b.rights.length >= 2) return 'match';
  if (b.statements.length >= 3) return 'tf4';
  return b.hint ?? 'short';
}

/**
 * Tách "A. ... B. ... C. ... D. ..." trên một dòng, nối tiếp phương án đã có.
 * Trả về false nếu dòng này không mở phương án mới.
 */
function readOptions(b: Block, line: string): boolean {
  const re = /(^|\s)([*⟪]*)([A-D])⟫?\s*[.)]⟫?\s*/g;
  // Đề bài và đủ 4 phương án chung một dòng: phần trước "A." thuộc về đề bài
  const letters = Array.from(line.matchAll(re), (m) => m[3]).join('');
  const inline = b.options.length === 0 && letters === 'ABCD';
  const marks: { start: number; end: number; marked: boolean }[] = [];
  for (const m of line.matchAll(re)) {
    if (m[3] !== 'ABCD'[b.options.length + marks.length]) continue;
    if (marks.length === 0 && !inline && line.slice(0, m.index).trim() !== '') break;
    marks.push({ start: m.index, end: m.index + m[0].length, marked: /[*⟪]/.test(m[2]) });
  }
  if (marks.length === 0) return false;
  const before = stripMarks(line.slice(0, marks[0].start));
  if (before) b.stem.push(before);
  marks.forEach((mark, i) => {
    if (mark.marked) b.markedOption = b.markedOption === undefined ? b.options.length : -1;
    b.options.push(line.slice(mark.end, marks[i + 1]?.start).trim());
  });
  return true;
}

class ExamTextParser {
  private blocks: Block[] = [];
  private passages: Passage[] = [];
  private current: Block | null = null;
  private field: Field = 'stem';
  private passage: Passage | null = null;
  private part = 0;
  private partHint: ArenaQuestionFormat | undefined;
  /** Đã gặp tiêu đề "Đáp án" / "Lời giải": "Câu N" trùng số sẽ bổ sung cho câu cũ. */
  private inKey = false;
  private keyHasParts = false;
  private table = { id: -1, trueCol: -1, falseCol: -1 };
  private numberRow: number[] | null = null;
  title = '';

  parse(lines: ExamLine[]): Block[] {
    lines.forEach((line) => {
      if (line.kind === 'row') this.row(line.table, line.cells, line.grid);
      else this.text(cleanLine(line.text));
    });
    return this.blocks;
  }

  private text(line: string): void {
    if (!line) return;
    const plain = stripMarks(line);

    const part = plain.match(PART_RE);
    if (part && plain.length < 220) {
      const roman = part[1].toLowerCase();
      this.part = { i: 1, ii: 2, iii: 3, iv: 4 }[roman] ?? Number(roman);
      this.partHint = partFormat(part[2], this.part);
      if (this.inKey) this.keyHasParts = true;
      else this.current = null;
      this.passage = null;
      return;
    }

    if (this.blocks.length > 0 && KEY_HEADER_RE.test(plain)) {
      this.inKey = true;
      this.keyHasParts = false;
      this.passage = null;
      this.field = 'explanation';
      return;
    }

    const range = plain.match(RANGE_RE);
    if (range && RANGE_INTRO_RE.test(plain) && Number(range[2]) > Number(range[1]) && !this.inKey) {
      const rest = plain.slice((range.index ?? 0) + range[0].length).replace(/^[\s.,:;)\]–-]+/, '');
      this.passage = {
        key: `p${this.part}-${range[1]}`,
        from: Number(range[1]),
        to: Number(range[2]),
        part: this.part,
        lines: rest ? [rest] : [],
      };
      this.passages.push(this.passage);
      this.current = null;
      return;
    }

    const question = line.replace(/^⟪(.*?)⟫/, '$1').match(QUESTION_RE);
    if (question) {
      this.openQuestion(Number(question[1]), question[2].trim());
      return;
    }

    if (this.inKey && this.readInlineKey(plain)) return;

    if (this.passage && !this.current) {
      this.passage.lines.push(plain);
      return;
    }
    if (!this.current) {
      if (!this.title && this.blocks.length === 0 && plain.length <= 120) this.title = plain;
      return;
    }
    this.body(this.current, line);
  }

  private findForKey(num: number): Block | undefined {
    if (this.keyHasParts) return this.blocks.find((b) => b.part === this.part && b.num === num);
    const same = this.blocks.filter((b) => b.num === num);
    return same.length === 1 ? same[0] : undefined;
  }

  private openQuestion(num: number, rest: string): void {
    if (this.inKey) {
      const target = this.findForKey(num);
      if (target) {
        this.current = target;
        this.keyEntry(target, rest);
        return;
      }
      this.inKey = false;
    }
    const passage = this.passages.find(
      (p) => p.part === this.part && num >= p.from && num <= p.to
    );
    const block: Block = {
      num,
      part: this.part,
      hint: this.partHint,
      stem: [],
      options: [],
      statements: [],
      lefts: [],
      rights: [],
      answer: [],
      texts: { explanation: [], theory: [], hack: [], trap: [], hint: [], topic: [] },
      passage,
    };
    this.blocks.push(block);
    this.current = block;
    this.passage = null;
    this.field = 'stem';
    if (rest) this.body(block, rest);
  }

  /** Nội dung sau "Câu N" trong phần đáp án cuối đề. */
  private keyEntry(b: Block, rest: string): void {
    this.field = 'explanation';
    if (!rest) return;
    const bare = asBareAnswer(rest, formatOf(b));
    if (bare) {
      b.answer = [bare];
      return;
    }
    this.body(b, rest);
  }

  /** "1.A 2.B 3.C" trên một dòng, hoặc "16: 1-c, 2-a...". */
  private readInlineKey(line: string): boolean {
    const pairs = Array.from(line.matchAll(/(?:^|[\s,;|])(\d{1,3})\s*[.:)–-]?\s*([A-D])(?=$|[\s,;|.])/g));
    if (pairs.length >= 3) {
      pairs.forEach((m) => {
        const b = this.findForKey(Number(m[1]));
        if (b) b.answer = [m[2]];
      });
      return true;
    }
    const single = line.match(/^(\d{1,3})\s*[.:)–-]\s*(.+)$/);
    const target = single && this.findForKey(Number(single[1]));
    const bare = target && asBareAnswer(single[2], formatOf(target));
    if (!target || !bare) return false;
    target.answer = [bare];
    this.current = target;
    this.field = 'explanation';
    return true;
  }

  private body(b: Block, line: string): void {
    const plain = stripMarks(line);
    for (const [field, re] of FIELD_MARKERS) {
      const m = plain.match(re);
      if (m) {
        this.field = field;
        if (m[1]?.trim()) this.append(b, m[1].trim());
        return;
      }
    }
    if (this.field !== 'stem') {
      this.append(b, plain);
      return;
    }

    const matching = b.hint === 'match' || b.lefts.length > 0;
    if (!matching) {
      if (b.statements.length === 0 && readOptions(b, line)) return;
      const st = plain.match(/^([a-d])\s*[).]\s*(.+)$/s);
      if (st && b.options.length === 0 && st[1] === 'abcd'[b.statements.length]) {
        this.addStatement(b, st[2]);
        return;
      }
    } else if (this.readMatchPiece(b, plain)) {
      return;
    }

    if (b.options.length > 0) b.options[b.options.length - 1] += `\n${plain}`;
    else if (b.statements.length > 0) b.statements[b.statements.length - 1].text += `\n${plain}`;
    else b.stem.push(plain);
  }

  private append(b: Block, text: string): void {
    if (this.field === 'answer') b.answer.push(text);
    else if (this.field !== 'stem') b.texts[this.field].push(text);
  }

  private addStatement(b: Block, raw: string, answer?: boolean): void {
    const tail = raw.match(/\s*[[(]\s*(đúng|sai|đ|s)\s*[\])]\s*\.?$/i);
    b.statements.push({
      text: (tail ? raw.slice(0, tail.index) : raw).trim(),
      answer: answer ?? (tail ? parseTruth(tail[1]) : undefined),
    });
  }

  private readMatchPiece(b: Block, piece: string): boolean {
    const m = piece.match(/^([1-6a-f])\s*[).:]\s*(.+)$/is);
    if (!m) return false;
    const isLeft = /\d/.test(m[1]);
    const list = isLeft ? b.lefts : b.rights;
    const pos = isLeft ? Number(m[1]) - 1 : 'abcdef'.indexOf(m[1].toLowerCase());
    if (pos !== list.length) return false;
    list.push(m[2].trim());
    return true;
  }

  private row(table: number, rawCells: string[], grid?: string[]): void {
    const cells = rawCells.map((c) => stripMarks(cleanLine(c)));
    const asText = () =>
      grid
        ? formatTableRow(grid.map((c) => stripMarks(cleanLine(c))))
        : cells.filter(Boolean).join(' | ');
    if (table !== this.table.id) {
      this.table = { id: table, trueCol: -1, falseCol: -1 };
      this.numberRow = null;
    }
    if (this.inKey && this.keyRow(cells)) return;

    // Cả đề đặt trong bảng, hoặc phương án A–D xếp trong bảng: đọc như dòng chữ
    if (cells.some((c) => QUESTION_RE.test(c) && /^c[âa]u\s*\d/i.test(c)) || cells.length === 1) {
      rawCells.forEach((c) => c.split('\n').forEach((l) => this.text(cleanLine(l))));
      return;
    }
    const b = this.current;
    if (!b) {
      if (this.passage) this.passage.lines.push(asText());
      return;
    }
    if (this.field !== 'stem') {
      this.append(b, this.field === 'answer' ? cells.filter(Boolean).join(' | ') : asText());
      return;
    }

    const trueCol = cells.findIndex((c) => /^(?:đúng|đ)$/i.test(c));
    const falseCol = cells.findIndex((c) => /^(?:sai|s)$/i.test(c));
    if (trueCol >= 0 && falseCol >= 0) {
      this.table = { id: table, trueCol, falseCol };
      return;
    }
    if (this.table.trueCol >= 0) {
      this.trueFalseRow(b, cells);
      return;
    }

    const filled = cells.filter(Boolean);
    if (filled.length > 0 && /^A\s*[.)]/.test(filled[0].replace(/^\*/, ''))) {
      readOptions(b, rawCells.map((c) => cleanLine(c).replace(/\n/g, ' ')).join('  '));
      return;
    }
    if (b.options.length > 0 && /^[B-D]\s*[.)]/.test(filled[0] ?? '')) {
      readOptions(b, rawCells.map((c) => cleanLine(c).replace(/\n/g, ' ')).join('  '));
      return;
    }

    if (b.hint === 'match' || b.lefts.length > 0 || filled.some((c) => /^cột\s/i.test(c))) {
      if (this.matchRow(b, cells)) return;
    }
    b.stem.push(asText());
  }

  private trueFalseRow(b: Block, cells: string[]): void {
    const { trueCol, falseCol } = this.table;
    const content = cells.slice(0, Math.min(trueCol, falseCol)).filter(Boolean).join(' ');
    const text = content.replace(/^[a-d]\s*[).]?\s+/i, '').trim();
    if (!text) return;
    const inTrue = Boolean(cells[trueCol]?.replace(/[☐□○]/g, '').trim());
    const inFalse = Boolean(cells[falseCol]?.replace(/[☐□○]/g, '').trim());
    this.addStatement(b, text, inTrue !== inFalse ? inTrue : undefined);
  }

  private matchRow(b: Block, cells: string[]): boolean {
    b.hint = 'match';
    if (cells.filter(Boolean).every((c) => /^(?:cột\b.*|stt|a|b|i|ii)$/isu.test(c))) return true;
    // Nhãn "1" và "a" có thể nằm ở ô riêng: ghép với ô kế tiếp
    const pieces: string[] = [];
    cells.forEach((cell) => {
      const last = pieces[pieces.length - 1];
      if (last && /^[1-6a-f]\s*[).:]?$/i.test(last)) {
        pieces[pieces.length - 1] = `${last.replace(/[).:\s]+$/, '')}) ${cell}`;
      } else if (/^[1-6a-f]\s*[).:]?$/i.test(cell)) {
        pieces.push(cell);
      } else {
        cell.split('\n').forEach((piece) => pieces.push(piece.trim()));
      }
    });
    const read = pieces.filter((p) => p && this.readMatchPiece(b, p)).length;
    if (read > 0) return true;
    // Bảng không đánh nhãn: ô đầu là Cột I, ô cuối là Cột II
    if (cells.length !== 2) return false;
    if (cells[0]) b.lefts.push(cells[0]);
    if (cells[1]) b.rights.push(cells[1]);
    return true;
  }

  /** Bảng đáp án: hàng số câu + hàng đáp án, hoặc từng cặp cột "Câu | Đáp án". */
  private keyRow(cells: string[]): boolean {
    const nums = cells.map((c) => Number(c.match(/^(?:c[âa]u\s*)?(\d{1,3})\.?$/i)?.[1] ?? NaN));
    if (this.numberRow) {
      const row = this.numberRow;
      this.numberRow = null;
      let hit = false;
      cells.forEach((c, i) => {
        const b = Number.isNaN(row[i]) ? undefined : this.findForKey(row[i]);
        const bare = b && asBareAnswer(c, formatOf(b));
        if (b && bare) {
          b.answer = [bare];
          hit = true;
        }
      });
      if (hit) return true;
    }
    if (nums.filter((n) => !Number.isNaN(n)).length >= Math.max(2, cells.length - 1)) {
      this.numberRow = nums;
      return true;
    }
    let hit = false;
    nums.forEach((n, i) => {
      const b = Number.isNaN(n) ? undefined : this.findForKey(n);
      const bare = b && asBareAnswer(cells[i + 1] ?? '', formatOf(b));
      if (b && bare) {
        b.answer = [bare];
        hit = true;
      }
    });
    return hit || cells.some((c) => /^(?:c[âa]u|đáp\s*án)$/i.test(c));
  }
}

const IMAGE_TOKEN = /!\[[^\]]*\]\(([^)]*)\)/g;

/** Gỡ token ảnh khỏi chữ và gom nguồn ảnh. */
export function extractImages(text: string): { text: string; images: string[] } {
  const images: string[] = [];
  const stripped = text
    .replace(IMAGE_TOKEN, (_, src: string) => {
      if (src !== 'unsupported') images.push(src);
      return ' ';
    })
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
  return { text: stripped, images };
}

function toRawItem(b: Block, exam: string): Record<string, unknown> {
  const format = formatOf(b);
  const answerText = b.answer.join(' ').trim();
  const explanation = b.texts.explanation.join('\n').trim();
  const images: string[] = [];
  const clean = (value: string) => {
    const got = extractImages(value);
    images.push(...got.images);
    return got.text;
  };

  const passage = b.passage && extractImages(b.passage.lines.join('\n'));
  const item: Record<string, unknown> = {
    exam,
    topic: b.texts.topic.join(' ').trim(),
    format,
    question: clean(b.stem.join('\n')) || DEFAULT_STEM[format],
    explanation: extractImages(explanation).text,
    theory_core: b.texts.theory.join('\n'),
    memory_hack: b.texts.hack.join('\n'),
    trap_alert: b.texts.trap.join('\n'),
    hint: b.texts.hint.join('\n'),
    passage: passage?.text,
    passage_group: b.passage?.key,
    passage_images: passage?.images,
  };

  if (format === 'mcq4') {
    item.options = b.options.map((o, i) => {
      const before = images.length;
      const text = clean(o);
      return text || (images.length > before ? `Hình ${'ABCD'[i]}` : '');
    });
    const letter =
      answerText.match(/(?:^|\s|:)([A-D])(?=$|[\s.,)])/)?.[1] ??
      explanation.match(/(?:chọn|đáp án)\s*(?:đáp án\s*)?:?\s*([A-D])(?![\p{L}])/iu)?.[1]?.toUpperCase() ??
      'ABCD'[b.markedOption ?? -1];
    item.answer = letter ?? '';
  } else if (format === 'tf4') {
    const fromKey = parseTruthList(answerText);
    const explained = Array.from(
      explanation.matchAll(/^\s*[a-d]\s*[).:]\s*(đúng|sai)(?![\p{L}])/gimu),
      (m) => m[1].toLowerCase() === 'đúng'
    );
    item.statements = b.statements.slice(0, 4).map((s, i) => ({
      text: clean(s.text),
      answer: fromKey?.[i] ?? s.answer ?? (explained.length === 4 ? explained[i] : undefined),
    }));
  } else if (format === 'match') {
    item.lefts = b.lefts.map(clean);
    item.rights = b.rights.map(clean);
    item.answer = Array.from(
      parseMatchKey(answerText).size > 0 ? parseMatchKey(answerText) : parseMatchKey(explanation),
      ([left, right]) => `${left}-${'abcdef'[right]}`
    ).join(', ');
  } else {
    item.answer = answerText.replace(/\.$/, '');
  }
  item.images = images;
  return item;
}

const DEFAULT_STEM: Record<ArenaQuestionFormat, string> = {
  tf4: 'Mỗi mệnh đề sau đúng hay sai?',
  mcq4: '',
  match: 'Ghép mỗi mục ở cột bên trái với một mục phù hợp ở cột bên phải.',
  short: '',
};

export interface ParsedExamText {
  title: string;
  items: Record<string, unknown>[];
}

export function parseExamLines(lines: ExamLine[]): ParsedExamText {
  const parser = new ExamTextParser();
  const blocks = parser.parse(lines);
  const allText = lines.map((l) => (l.kind === 'text' ? l.text : l.cells.join(' '))).join(' ');
  const exam = /tốt nghiệp|thpt\s*qg|thptqg/i.test(allText) && !/v-?\s?sat/i.test(allText) ? 'THPTQG' : 'VSAT';
  return {
    title: extractImages(parser.title).text,
    items: blocks.map((b) => toRawItem(b, exam)).filter((it) => it.question),
  };
}

/** Một câu trong tài liệu, theo thứ tự xuất hiện. */
export interface DocumentQuestion {
  no: number;
  /** Chữ của câu, để đối chiếu khi các phần của đề đánh số lại từ 1. */
  text: string;
}

export interface DocumentImage {
  /** Nguồn trong token ảnh: `img:N`, hoặc `unsupported`. */
  src: string;
  /** Vị trí trong `questions` của mốc "Câu X" / "Bài X" gần nhất phía trên. */
  question?: number;
  /** Ảnh dùng chung cho các câu số `nos`, tìm từ vị trí `next` trong `questions`. */
  range?: { nos: number[]; next: number };
  /** Ảnh thuộc ngữ liệu có khóa này trong `passages`. */
  passageKey?: string;
  /** Ảnh nằm trong phần đáp án hoặc lời giải. */
  inSolution: boolean;
  /** Đoạn chữ gần nhất phía trên ảnh, để người dùng đối chiếu. */
  above: string;
}

type LineMark =
  | { kind: 'question'; at: number }
  | { kind: 'range'; nos: number[]; next: number }
  | { kind: 'passage'; key: string }
  /** Tiêu đề phần: ảnh phía dưới không thuộc câu của phần trước. */
  | { kind: 'part' };

interface ScannedLine {
  text: string;
  /** Các dòng trong cùng một hàng của bảng tính là một khối. */
  block: number;
  images: string[];
  mark?: LineMark;
  inSolution: boolean;
}

function toPlainKey(text: string): string {
  return normalizeSearchText(text).replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Dòng ngắn hơn mức này dễ trùng ngẫu nhiên với ngữ liệu. */
const MIN_PASSAGE_LINE = 40;
/** Số khối chữ tối đa dò ngược từ một ảnh. */
const MAX_SCAN_BLOCKS = 15;
/** Khoảng dài hơn là lời dặn của cả phần ("từ câu 1 đến câu 18"), không phải cụm chung ngữ liệu. */
const MAX_GROUP_SIZE = 12;

const GROUP_RE = /c[âa]u(?:\s+h[ỏo]i)?\s*:?\s*(?:số\s*|từ\s*)?(\d{1,3}(?:\s*(?:đến|tới|và|[,;–—-])\s*(?:c[âa]u\s*)?\d{1,3})+)(?!\d|[.,]\d)/iu;
/** Chữ đứng ngay trước danh sách "câu 10, 11" cho biết đây là cụm câu chứ không phải nhắc lại câu cũ. */
const GROUP_LEAD_RE = /(?:[([]|(?:^|\s)(?:từ|các|cho|trả lời|làm|nhóm|cụm|chùm)(?:\s+các)?(?:\s+c[âa]u\s+h[ỏo]i)?(?:\s+từ)?)\s*$/iu;
const PART_NOTE_RE = /^thí sinh (?:trả lời|làm)/iu;

/** "10, 11 và 12" hoặc "10 đến 12" -> [10, 11, 12]; null nếu số không tăng dần. */
function expandNumbers(list: string): number[] | null {
  const nos: number[] = [];
  for (const m of list.matchAll(/(đến|tới|[–—-])?\s*(?:c[âa]u\s*)?(\d{1,3})/giu)) {
    const no = Number(m[2]);
    const last = nos.at(-1);
    if (last !== undefined && no <= last) return null;
    for (let n = m[1] && last !== undefined ? last + 1 : no; n <= no; n++) nos.push(n);
  }
  return nos.length > 1 ? nos : null;
}

/** Cụm câu ghi trong dòng; `nextNo` là số của mốc "Câu X" kế tiếp phía dưới. */
function readGroup(plain: string, nextNo: number | undefined): number[] | null {
  const m = GROUP_RE.exec(plain);
  const nos = m && expandNumbers(m[1]);
  if (!m || !nos) return null;
  const before = plain.slice(0, m.index);
  if (/^[[(\s]*$/.test(before)) {
    // "Câu 10 - 12 g sắt..." là đề của câu 10: khi đó mốc kế tiếp là câu 11, không phải câu 10
    return nextNo === undefined || nextNo === nos[0] || nextNo > nos[nos.length - 1] ? nos : null;
  }
  if (QUESTION_RE.test(plain)) return null;
  const spans = /đến|tới|[–—-]/iu.test(m[1]);
  return spans || GROUP_LEAD_RE.test(before) || RANGE_INTRO_RE.test(plain) ? nos : null;
}

/** Đánh dấu mốc câu, cụm câu, ngữ liệu và phần lời giải trên từng dòng của tài liệu. */
function markLines(
  source: ExamLine[],
  passages: ReadonlyMap<string, string>
): { lines: ScannedLine[]; questions: DocumentQuestion[] } {
  const lines = source.flatMap((l, block) =>
    (l.kind === 'text' ? [l.text] : l.cells.flatMap((c) => c.split('\n'))).map(
      (raw): ScannedLine => ({
        text: stripMarks(
          cleanLine(raw.normalize('NFC').replace(IMAGE_TOKEN, ' ').replace(/[ \t]{2,}/g, ' '))
        ),
        block,
        images: Array.from(raw.matchAll(IMAGE_TOKEN), (m) => m[1]),
        inSolution: false,
      })
    )
  );
  const nextNos: (number | undefined)[] = [];
  for (let i = lines.length - 1, next: number | undefined; i >= 0; i--) {
    nextNos[i] = next;
    const hit = lines[i].text.match(QUESTION_RE);
    if (hit) next = Number(hit[1]);
  }

  const questions: DocumentQuestion[] = [];
  const passageKeys = Array.from(passages, ([key, text]) => ({ key, text: toPlainKey(text) }));
  const seen = new Set<string>();
  const seenPassages = new Set<string>();
  let part = 0;
  let inKey = false;
  let keyHasParts = false;
  let inSolution = false;
  let current: DocumentQuestion | undefined;

  /** Lời giải có thể nằm ngay dưới từng câu: số kế tiếp chưa gặp nghĩa là đề còn tiếp tục. */
  const isNextNo = (no: number) =>
    no === (questions.at(-1)?.no ?? 0) + 1 && !seen.has(`${part}:${no}`);

  const openQuestion = (no: number): LineMark => {
    const id = `${part}:${no}`;
    const solved =
      inKey && !isNextNo(no) && (keyHasParts ? seen.has(id) : questions.some((q) => q.no === no));
    inSolution = solved;
    if (solved) {
      current = undefined;
      return { kind: 'question', at: questions.map((q) => q.no).lastIndexOf(no) };
    }
    inKey = false;
    seen.add(id);
    current = { no, text: '' };
    return { kind: 'question', at: questions.push(current) - 1 };
  };

  const readLine = (plain: string, nextNo: number | undefined): LineMark | undefined => {
    const partMark = plain.length < 220 ? plain.match(PART_RE) : null;
    if (partMark) {
      const roman = partMark[1].toLowerCase();
      part = { i: 1, ii: 2, iii: 3, iv: 4 }[roman] ?? Number(roman);
      if (inKey) keyHasParts = true;
      inSolution = inKey;
      current = undefined;
      return { kind: 'part' };
    }
    if (questions.length > 0 && KEY_HEADER_RE.test(plain)) {
      inKey = true;
      keyHasParts = false;
      inSolution = true;
      return undefined;
    }
    const nos = readGroup(plain, nextNo);
    const isNew = (from: number) =>
      inKey ? isNextNo(from) : !inSolution || from > (questions.at(-1)?.no ?? 0);
    if (nos && isNew(nos[0])) {
      inSolution = false;
      current = undefined;
      return PART_NOTE_RE.test(plain) || nos.length > MAX_GROUP_SIZE
        ? { kind: 'part' }
        : { kind: 'range', nos, next: questions.length };
    }
    const question = plain.match(QUESTION_RE);
    let mark: LineMark | undefined;
    if (question) mark = openQuestion(Number(question[1]));
    else {
      const key = toPlainKey(plain);
      const passage =
        key.length >= MIN_PASSAGE_LINE ? passageKeys.find((p) => p.text.includes(key)) : undefined;
      // Lời giải có thể chép lại ngữ liệu, nên trong đó chỉ tính lần gặp đầu tiên
      if (passage && !(inKey && seenPassages.has(passage.key))) {
        seenPassages.add(passage.key);
        inSolution = false;
        current = undefined;
        return { kind: 'passage', key: passage.key };
      }
    }
    if (FIELD_MARKERS.some(([field, re]) => field !== 'topic' && re.test(plain))) inSolution = true;
    if (current && !inSolution) current.text += ` ${question ? question[2] : plain}`;
    return mark;
  };

  lines.forEach((line, i) => {
    if (line.text) line.mark = readLine(line.text, nextNos[i]);
    line.inSolution = inSolution;
  });
  return { lines, questions };
}

/** Dò ngược từ dòng chứa ảnh lên trên, dừng ở mốc câu hoặc cụm câu đầu tiên gặp phải. */
function scanUpwards(lines: ScannedLine[], at: number): Omit<DocumentImage, 'src'> {
  const { block, inSolution } = lines[at];
  let above = '';
  let passageKey: string | undefined;
  let blocks = 0;
  let lastBlock = block;
  for (let i = at; i >= 0; i--) {
    const line = lines[i];
    if (line.block !== block && lines[i + 1]?.block === block && passageKey === undefined) {
      // Bảng dàn trang đặt hình ở ô trái, "Câu X" ở ô phải của cùng một hàng
      for (let k = at + 1; lines[k]?.block === block; k++) {
        const { mark, text } = lines[k];
        if (mark?.kind === 'question') {
          return { question: mark.at, inSolution: lines[k].inSolution, above: text };
        }
      }
    }
    if (!line.text) continue;
    if (line.block !== lastBlock) {
      lastBlock = line.block;
      blocks += 1;
      if (blocks > MAX_SCAN_BLOCKS) break;
    }
    above ||= line.text;
    const { mark } = line;
    if (mark?.kind === 'range') {
      return { range: { nos: mark.nos, next: mark.next }, inSolution, above };
    }
    if (mark?.kind === 'passage') passageKey ??= mark.key;
    else if (mark?.kind === 'part') break;
    else if (mark && passageKey === undefined) return { question: mark.at, inSolution, above };
    else if (mark) break;
  }
  return { passageKey, inSolution, above };
}

/**
 * Tìm câu cho từng ảnh trong tài liệu bằng cách dò ngược từ ảnh lên trên. `lines` là danh sách
 * phẳng của HTML do mammoth xuất ra, ảnh nằm trong dòng dưới dạng token `![](img:N)`.
 * `passages` là ngữ liệu đã biết của đề, để nhận ra đoạn không ghi "từ câu X đến câu Y".
 */
export function scanDocumentImages(
  source: ExamLine[],
  passages: ReadonlyMap<string, string> = new Map()
): { questions: DocumentQuestion[]; images: DocumentImage[] } {
  const { lines, questions } = markLines(source, passages);
  return {
    questions,
    images: lines.flatMap((line, i) => {
      if (line.images.length === 0) return [];
      const place = scanUpwards(lines, i);
      return line.images.map((src) => ({ src, ...place }));
    }),
  };
}

/** Bản chữ của tài liệu để gửi AI chuẩn hóa; giữ token ảnh để gắn lại đúng câu. */
export function examLinesToText(lines: ExamLine[]): string {
  return lines
    .map((l) =>
      stripMarks(l.kind === 'text' ? l.text : formatTableRow(l.grid ?? l.cells))
    )
    .join('\n');
}
