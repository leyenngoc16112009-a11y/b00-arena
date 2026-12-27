/** Tách nội dung thành phần hiện và phần che cho chế độ Blurting / Active Recall. */

export interface RecallPiece {
  text: string;
  masked: boolean;
}

export interface FormulaRecallPart {
  /** Vế trái kèm dấu quan hệ; rỗng nếu công thức không có quan hệ để tách. */
  left: string;
  right: string;
}

/** Dấu quan hệ ở lại vế trái; `\xrightarrow` mang điều kiện phản ứng nên bị che cùng vế phải. */
const RELATION =
  /^(?:=|>|<|\\iff|\\Longrightarrow|\\Rightarrow|\\longrightarrow|\\rightarrow|\\rightleftharpoons)(?![a-zA-Z])/;
const EQUATION_GAP = /^,\s*(?:\\qquad|\\quad|\\;)\s*/;

/** Gọi `visit` tại mỗi vị trí nằm ngoài mọi {...} và \left...\right; trả về vị trí đầu tiên khớp. */
function findTopLevel(tex: string, from: number, visit: (rest: string) => boolean): number {
  let depth = 0;
  for (let i = from; i < tex.length; i++) {
    const rest = tex.slice(i);
    if (depth === 0 && visit(rest)) return i;
    const command = rest.match(/^\\(?:[a-zA-Z]+|[\s\S])/)?.[0];
    if (command) {
      if (command === '\\left' || command === '\\begin') depth++;
      else if (command === '\\right' || command === '\\end') depth--;
      i += command.length - 1;
    } else if (tex[i] === '{') depth++;
    else if (tex[i] === '}') depth--;
  }
  return -1;
}

export function splitFormulaForRecall(tex: string): FormulaRecallPart[] {
  const equations: string[] = [];
  let start = 0;
  for (;;) {
    const gap = findTopLevel(tex, start, (rest) => EQUATION_GAP.test(rest));
    if (gap < 0) break;
    equations.push(tex.slice(start, gap));
    start = gap + (tex.slice(gap).match(EQUATION_GAP)?.[0].length ?? 1);
  }
  equations.push(tex.slice(start));

  return equations.map((eq) => {
    const at = findTopLevel(
      eq,
      0,
      (rest) => RELATION.test(rest) || rest.startsWith('\\xrightarrow')
    );
    if (at <= 0) return { left: '', right: eq.trim() };
    const cut = at + (eq.slice(at).match(RELATION)?.[0].length ?? 0);
    return { left: eq.slice(0, cut).trim(), right: eq.slice(cut).trim() };
  });
}

/** Cắt chuỗi tại các vị trí khớp `re`, bỏ qua phần nằm trong $...$. */
function maskMatches(text: string, re: RegExp): RecallPiece[] {
  const pieces: RecallPiece[] = [];
  text.split(/(\$[^$]+\$)/).forEach((chunk) => {
    if (chunk.startsWith('$')) {
      pieces.push({ text: chunk, masked: false });
      return;
    }
    let last = 0;
    for (const m of chunk.matchAll(re)) {
      pieces.push({ text: chunk.slice(last, m.index), masked: false });
      pieces.push({ text: m[0], masked: true });
      last = m.index + m[0].length;
    }
    pieces.push({ text: chunk.slice(last), masked: false });
  });
  return pieces.filter((p) => p.text);
}

/** Vế phải của từng mệnh đề: "A = B; C dùng D" -> che B và D. */
export function maskRightSides(text: string): RecallPiece[] {
  const pieces: RecallPiece[] = [];
  // Giữ dấu ngắt mệnh đề ở phần hiện
  const clauses = text.split(/((?:\s\|\s)|;\s+|[.!?]\s+(?=\p{Lu})|[.!?]$)/u);
  let masked = false;
  clauses.forEach((clause, i) => {
    if (!clause) return;
    const m = i % 2 === 0 ? clause.match(/^([\s\S]+?(?:\s[=⇒→]|:|\s(?:là|dùng|có|luôn|chỉ)(?=\s)))\s+([\s\S]+)$/u) : null;
    if (!m) {
      pieces.push({ text: clause, masked: false });
      return;
    }
    masked = true;
    pieces.push({ text: `${m[1]} `, masked: false }, { text: m[2], masked: true });
  });
  return masked ? pieces : maskKeywords(text);
}

/** Viết tắt chuyên môn không phải từ khóa của bẫy. */
const NOT_KEYWORD = 'OH|DNA|RNA|NST|VSAT|THPTQG|ADH|CLTN|ATP|GDPT|BPT';
const CAPS_KEYWORD = new RegExp(
  `(?<![\\p{L}\\p{N}])(?!(?:${NOT_KEYWORD})(?![\\p{L}\\p{N}]))\\p{Lu}{2,}(?:\\s+(?!(?:${NOT_KEYWORD})(?![\\p{L}\\p{N}]))\\p{Lu}{2,})*(?![\\p{L}\\p{N}])`,
  'gu'
);

/** Từ khóa bẫy là các cụm VIẾT HOA; không có thì che nửa sau của câu. */
export function maskKeywords(text: string): RecallPiece[] {
  const byCaps = maskMatches(text, CAPS_KEYWORD);
  if (byCaps.some((p) => p.masked)) return byCaps;
  const tokens = text.split(/(\$[^$]+\$|\s+)/).filter(Boolean);
  const half = Math.ceil(tokens.length / 2);
  return [
    { text: tokens.slice(0, half).join(''), masked: false },
    { text: tokens.slice(half).join(''), masked: true },
  ].filter((p) => p.text.trim());
}
