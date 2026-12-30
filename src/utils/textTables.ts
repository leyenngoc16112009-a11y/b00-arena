/**
 * Bảng nằm trong chữ của đề. Mỗi hàng là một dòng `| ô | ô |`, nên đề vẫn lưu, đồng bộ và sửa được
 * như chữ thường. Ô gộp ghi `<<` (thuộc ô bên trái) hoặc `^^` (thuộc ô phía trên).
 */
const LEFT = '<<';
const UP = '^^';

export interface TableCell {
  text: string;
  rowSpan: number;
  colSpan: number;
}

export interface TextTable {
  rows: TableCell[][];
  /** Số hàng đầu là tiêu đề. */
  headRows: number;
}

export type TextBlock = { type: 'text'; text: string } | { type: 'table'; table: TextTable };

/** Vị trí các dấu | nằm ngoài $...$ và không bị escape. */
function findPipes(line: string): number[] {
  const out: number[] = [];
  let inMath = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\') i += 1;
    else if (line[i] === '$') inMath = !inMath;
    else if (line[i] === '|' && !inMath) out.push(i);
  }
  // Dấu $ lẻ là chữ thường, không phải công thức
  return inMath ? Array.from(line.matchAll(/(?<!\\)\|/g), (m) => m.index) : out;
}

function splitAt(line: string, pipes: number[]): string[] {
  const cells = [...pipes, line.length].map((end, i) =>
    line.slice(i === 0 ? 0 : pipes[i - 1] + 1, end)
  );
  if (pipes[0] === 0) cells.shift();
  if (pipes.at(-1) === line.length - 1) cells.pop();
  return cells.map((c) => c.replace(/\\\|/g, '|').replace(/\s*<br\s*\/?>\s*/gi, '\n').trim());
}

/** Tách ô của một hàng bảng Markdown. */
export function splitTableRow(line: string): string[] {
  const body = line.trim();
  return splitAt(body, findPipes(body));
}

export function isSeparatorRow(cells: string[]): boolean {
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

/** Dấu | phải có khoảng trắng hai bên, để không nhầm với |x|, P(A|B) hay kiểu gen AB|ab. */
function readLooseRow(raw: string): string[] | null {
  const line = raw.trim();
  const pipes = findPipes(line).filter(
    (i) => /^\s?$/.test(line[i - 1] ?? '') && /^\s?$/.test(line[i + 1] ?? '')
  );
  const cells = pipes.length > 0 ? splitAt(line, pipes) : [];
  return cells.length > 1 ? cells : null;
}

export function formatTableRow(cells: string[]): string {
  const escaped = cells.map((cell) => {
    const pipes = new Set(findPipes(cell));
    return Array.from({ length: cell.length }, (_, i) => (pipes.has(i) ? '\\|' : cell[i]))
      .join('')
      .replace(/\s*\n\s*/g, ' <br> ');
  });
  return `| ${escaped.join(' | ')} |`;
}

/** Trải các ô của `<table>` ra lưới đủ cột, phần bị gộp thành dấu `<<` hoặc `^^`. */
export function toTableGrid(
  rows: { text: string; rowSpan: number; colSpan: number }[][]
): string[][] {
  const grid: string[][] = rows.map(() => []);
  rows.forEach((row, r) => {
    let c = 0;
    row.forEach((cell) => {
      while (grid[r][c] !== undefined) c += 1;
      for (let y = 0; y < Math.max(1, cell.rowSpan) && r + y < rows.length; y++) {
        for (let x = 0; x < Math.max(1, cell.colSpan); x++) {
          grid[r + y][c + x] = y > 0 ? UP : x > 0 ? LEFT : cell.text;
        }
      }
      c += Math.max(1, cell.colSpan);
    });
  });
  const width = Math.max(0, ...grid.map((row) => row.length));
  return grid.map((row) => Array.from({ length: width }, (_, i) => row[i] ?? ''));
}

function readMergedGrid(grid: string[][]): TextTable {
  const width = Math.max(...grid.map((row) => row.length));
  const owners: { cell: TableCell; r: number; c: number }[][] = [];
  const rows = grid.map((row, r) => {
    owners[r] = [];
    const cells: TableCell[] = [];
    for (let c = 0; c < width; c++) {
      const text = row[c] ?? '';
      const owner =
        text === LEFT ? owners[r][c - 1] : text === UP ? owners[r - 1]?.[c] : undefined;
      if (owner) {
        owner.cell.rowSpan = Math.max(owner.cell.rowSpan, r - owner.r + 1);
        owner.cell.colSpan = Math.max(owner.cell.colSpan, c - owner.c + 1);
        owners[r][c] = owner;
        continue;
      }
      const cell = { text: text === LEFT || text === UP ? '' : text, rowSpan: 1, colSpan: 1 };
      owners[r][c] = { cell, r, c };
      cells.push(cell);
    }
    return cells;
  });
  const deepest = Math.max(...rows[0].map((c) => c.rowSpan));
  const grouped = rows[0].some((c) => c.colSpan > 1);
  return { rows, headRows: Math.min(grid.length - 1, Math.max(deepest, grouped ? 2 : 1)) };
}

/** Chia đều `width` cột cho `count` ô; null nếu không chia hết. */
function shareColumns(count: number, width: number): number | null {
  return count > 0 && width % count === 0 ? width / count : null;
}

/**
 * Đề nạp từ bản app cũ đã mất ô gộp: hàng tiêu đề có ít ô hơn hàng dữ liệu. Chỉ suy ra ô gộp ở
 * tiêu đề; hàng dữ liệu thiếu ô thì để trống ở cuối, vì đoán sai sẽ làm lệch số liệu.
 */
function inferHeader(grid: string[][]): TextTable {
  const width = Math.max(...grid.map((row) => row.length));
  const rows = grid.map((row) =>
    Array.from({ length: width }, (_, i): TableCell => ({ text: row[i] ?? '', rowSpan: 1, colSpan: 1 }))
  );
  const plain: TextTable = { rows, headRows: grid.length > 1 ? 1 : 0 };
  const lead = grid.findIndex((row) => row.length === width);
  const head = grid[0].map((text): TableCell => ({ text, rowSpan: 1, colSpan: 1 }));

  if (lead === 1) {
    const even = shareColumns(head.length, width);
    const afterFirst = shareColumns(head.length - 1, width - 1);
    if (even === null && afterFirst === null) return plain;
    head.forEach((cell, i) => {
      cell.colSpan = even ?? (i === 0 ? 1 : (afterFirst ?? 1));
    });
    return { rows: [head, ...rows.slice(1)], headRows: Math.min(2, grid.length - 1) };
  }
  if (lead === 2) {
    // Cột vắng ở hàng 2 là các ô đầu của hàng 1 kéo xuống
    const tall = width - grid[1].length;
    const share = shareColumns(head.length - tall, grid[1].length);
    if (share === null) return plain;
    head.forEach((cell, i) => {
      if (i < tall) cell.rowSpan = 2;
      else cell.colSpan = share;
    });
    return { rows: [head, rows[1].slice(0, grid[1].length), ...rows.slice(2)], headRows: 2 };
  }
  return plain;
}

function toTable(grid: string[][]): TextTable {
  const merged = grid.some((row) => row.some((c) => c === LEFT || c === UP));
  return merged ? readMergedGrid(grid) : inferHeader(grid);
}

/** Dòng mở hoặc đóng một khối $$...$$ nhiều dòng; dấu | bên trong là vạch của ma trận. */
function opensMath(line: string): boolean {
  return (line.match(/\$\$/g) ?? []).length % 2 === 1;
}

/** Tách chữ thành các đoạn thường và các bảng, giữ đúng thứ tự. */
export function splitTextTables(text: string): TextBlock[] {
  if (!text.includes('|')) return text ? [{ type: 'text', text }] : [];
  const lines = text.split('\n');
  const blocks: TextBlock[] = [];
  let plain: string[] = [];
  const flush = () => {
    const joined = plain.join('\n').trim();
    if (joined) blocks.push({ type: 'text', text: joined });
    plain = [];
  };
  let inDisplayMath = false;
  for (let i = 0; i < lines.length; ) {
    let end = i;
    if (!inDisplayMath) {
      while (end < lines.length && !opensMath(lines[end]) && findPipes(lines[end]).length > 0) {
        end += 1;
      }
    }
    const run = lines.slice(i, end);
    // Có dòng |---|---| thì chắc chắn là bảng, kể cả khi dấu | viết sát chữ
    const strict = run.some((l) => isSeparatorRow(splitTableRow(l)));
    const grid: string[][] = [];
    for (const line of run) {
      const cells = strict ? splitTableRow(line) : readLooseRow(line);
      if (!cells) break;
      grid.push(cells);
    }
    const fenced = /^\s*\| .* \|\s*$/.test(lines[i]);
    if (grid.length > 1 || (grid.length === 1 && fenced)) {
      flush();
      const data = grid.filter((cells) => !isSeparatorRow(cells));
      if (data.length > 0) blocks.push({ type: 'table', table: toTable(data) });
      i += grid.length;
      continue;
    }
    if (opensMath(lines[i])) inDisplayMath = !inDisplayMath;
    plain.push(lines[i]);
    i += 1;
  }
  flush();
  return blocks;
}

/** Bản một dòng một hàng, không có dấu gộp ô, cho nơi chỉ hiện được chữ (Anki, sổ lỗi). */
export function flattenTables(text: string): string {
  return splitTextTables(text)
    .map((b) =>
      b.type === 'text'
        ? b.text
        : b.table.rows
            .map((row) => row.map((c) => c.text.replace(/\n/g, ' ')).join(' | '))
            .join('\n')
    )
    .join('\n');
}
