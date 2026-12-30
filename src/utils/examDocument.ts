/** Đọc .docx và .md thành danh sách dòng chung cho bộ tách đề (vsatTextParser). */
import { detectWebImage, rescueMissedImages } from './docxMedia';
import { replaceOmmlWithLatex } from './ommlToLatex';
import { isSeparatorRow, splitTableRow, toTableGrid } from './textTables';
import type { ExamLine } from './vsatTextParser';

const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

export interface ExamDocument {
  lines: ExamLine[];
  /** Nguồn ảnh theo token `![](img:N)` trong nội dung. */
  images: string[];
  /** Số ảnh/công thức không hiển thị được trên web. */
  unsupportedImages: number;
  /** Ảnh có trong file Word nhưng không rõ nằm ở đâu trong văn bản. */
  looseImages?: string[];
}

const SUP: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '−': '⁻', '–': '⁻', n: 'ⁿ',
};
const SUB: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
};

function toScript(text: string, map: Record<string, string>, mark: string): string {
  const chars = Array.from(text.trim());
  if (chars.length === 0) return '';
  if (chars.every((c) => map[c])) return chars.map((c) => map[c]).join('');
  return `${mark}${chars.length > 1 ? `{${text.trim()}}` : text.trim()}`;
}

/* ---------- Word ---------- */

function toLetters(n: number): string {
  return String.fromCharCode(97 + ((n - 1) % 26));
}

function toRoman(n: number): string {
  const table: [number, string][] = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let rest = n;
  return table.reduce((out, [value, mark]) => {
    while (rest >= value) {
      out += mark;
      rest -= value;
    }
    return out;
  }, '');
}

function formatNumber(n: number, format: string): string {
  if (format === 'lowerLetter') return toLetters(n);
  if (format === 'upperLetter') return toLetters(n).toUpperCase();
  if (format === 'upperRoman') return toRoman(n);
  if (format === 'lowerRoman') return toRoman(n).toLowerCase();
  return String(n);
}

/**
 * Viết số thứ tự tự động của Word ("Câu 1.", "A.", "a)") thành chữ thật.
 * mammoth đổi chúng thành <ol> và làm mất nhãn, trong khi bộ tách đề dựa vào nhãn.
 */
function materializeNumbering(doc: Document, numbering: Document): void {
  const w = (el: Element | Document, name: string) =>
    Array.from(el.getElementsByTagNameNS(WORD_NS, name));
  const val = (el?: Element | null) => el?.getAttributeNS(WORD_NS, 'val') ?? '';

  const abstracts = new Map(
    w(numbering, 'abstractNum').map((a) => [
      a.getAttributeNS(WORD_NS, 'abstractNumId') ?? '',
      new Map(
        w(a, 'lvl').map((lvl) => [
          Number(lvl.getAttributeNS(WORD_NS, 'ilvl')),
          {
            format: val(w(lvl, 'numFmt')[0]),
            text: val(w(lvl, 'lvlText')[0]),
            start: Number(val(w(lvl, 'start')[0]) || 1),
          },
        ])
      ),
    ])
  );
  const nums = new Map(
    w(numbering, 'num').map((n) => [
      n.getAttributeNS(WORD_NS, 'numId') ?? '',
      abstracts.get(val(w(n, 'abstractNumId')[0])),
    ])
  );
  const counters = new Map<string, number[]>();

  w(doc, 'numPr').forEach((numPr) => {
    const paragraph = numPr.parentElement?.parentElement;
    if (paragraph?.localName !== 'p') return;
    const numId = val(w(numPr, 'numId')[0]);
    const level = Number(val(w(numPr, 'ilvl')[0]) || 0);
    const levels = nums.get(numId);
    const def = levels?.get(level);
    if (!levels || !def) return;
    const counts = counters.get(numId) ?? [];
    counts[level] = (counts[level] ?? def.start - 1) + 1;
    counts.length = level + 1;
    counters.set(numId, counts);
    numPr.remove();
    if (def.format === 'bullet' || def.format === 'none') return;

    const label = def.text.replace(/%(\d)/g, (_, d: string) => {
      const i = Number(d) - 1;
      return formatNumber(counts[i] ?? 1, levels.get(i)?.format ?? 'decimal');
    });
    const run = doc.createElementNS(WORD_NS, 'w:r');
    const text = doc.createElementNS(WORD_NS, 'w:t');
    text.setAttribute('xml:space', 'preserve');
    text.textContent = `${label} `;
    run.appendChild(text);
    const pPr = Array.from(paragraph.children).find((c) => c.localName === 'pPr');
    if (pPr) pPr.after(run);
    else paragraph.prepend(run);
  });
}

function inlineText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/\s+/g, ' ');
  if (!(node instanceof Element)) return '';
  const inner = () => Array.from(node.childNodes, inlineText).join('');
  switch (node.tagName) {
    case 'BR':
      return '\n';
    case 'IMG':
      return ` ![](${node.getAttribute('src') ?? ''}) `;
    case 'SUP':
      return toScript(inner(), SUP, '^');
    case 'SUB':
      return toScript(inner(), SUB, '_');
    case 'U': {
      const text = inner();
      return text.trim() ? `⟪${text}⟫` : text;
    }
    case 'P':
    case 'LI':
    case 'DIV':
      return `${inner()}\n`;
    default:
      return inner();
  }
}

function pushTextLines(out: ExamLine[], text: string): void {
  text.split('\n').forEach((line) => {
    if (line.trim()) out.push({ kind: 'text', text: line.trim() });
  });
}

const isImageOnly = (text: string) => text.replace(/!\[[^\]]*\]\([^)]*\)/g, '').trim() === '';

/** Bảng số liệu có hàng chứa từ hai ô chữ; còn lại là bảng dàn trang (chữ một bên, hình một bên). */
function readTable(el: HTMLTableElement, table: number): ExamLine[] {
  const rows = Array.from(el.rows, (row) =>
    Array.from(row.cells, (cell) => ({
      text: inlineText(cell).trim(),
      rowSpan: cell.rowSpan,
      colSpan: cell.colSpan,
    }))
  );
  const isData = rows.some((row) => row.filter((c) => !isImageOnly(c.text)).length > 1);
  const grid = isData ? toTableGrid(rows) : [];
  return rows.map((row, i) => ({
    kind: 'row',
    table,
    cells: row.map((c) => c.text),
    ...(isData ? { grid: grid[i] } : {}),
  }));
}

function htmlToLines(html: string): ExamLine[] {
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  const out: ExamLine[] = [];
  let table = 0;
  const visit = (el: Element) => {
    if (el.tagName === 'TABLE') {
      table += 1;
      out.push(...readTable(el as HTMLTableElement, table));
    } else if (el.tagName === 'OL' || el.tagName === 'UL') {
      Array.from(el.children).forEach(visit);
    } else {
      pushTextLines(out, inlineText(el));
    }
  };
  Array.from(body.children).forEach(visit);
  return out;
}

export async function readDocx(file: Blob): Promise<ExamDocument> {
  const [{ default: JSZip }, { default: mammoth }] = await Promise.all([
    import('jszip'),
    import('mammoth'),
  ]);
  const zip = await JSZip.loadAsync(await file.arrayBuffer()).catch(() => {
    throw new Error('Không mở được file Word. Hãy lưu lại ở định dạng .docx (không phải .doc).');
  });
  const readXml = async (path: string) => {
    const xml = await zip.file(path)?.async('string');
    return xml ? new DOMParser().parseFromString(xml, 'application/xml') : null;
  };
  const doc = await readXml('word/document.xml');
  if (!doc) throw new Error('File này không phải tài liệu Word hợp lệ.');
  replaceOmmlWithLatex(doc, WORD_NS);
  const numbering = await readXml('word/numbering.xml');
  if (numbering) materializeNumbering(doc, numbering);

  const convert = async () => {
    zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
    const images: string[] = [];
    const known = new Set<string>();
    let unsupportedImages = 0;
    const { value } = await mammoth.convertToHtml(
      { arrayBuffer: await zip.generateAsync({ type: 'arraybuffer' }) },
      {
        styleMap: ['u => u'],
        convertImage: mammoth.images.imgElement(async (image) => {
          const base64 = await image.readAsBase64String();
          const type = detectWebImage(base64, image.contentType);
          if (!type) {
            unsupportedImages += 1;
            return { src: 'unsupported' };
          }
          known.add(base64);
          images.push(`data:${type};base64,${base64}`);
          return { src: `img:${images.length - 1}` };
        }),
      }
    );
    return { html: value, images, known, unsupportedImages };
  };

  let result = await convert();
  const { placed, loose } = await rescueMissedImages(
    zip,
    doc,
    WORD_NS,
    result.known,
    result.images.length
  );
  // Ảnh bị sót đã có token trong văn bản: đọc lại để chúng nằm đúng câu
  if (placed.length > 0) result = await convert();
  return {
    lines: htmlToLines(result.html),
    images: [...result.images, ...placed],
    unsupportedImages: result.unsupportedImages,
    looseImages: loose,
  };
}

/* ---------- Markdown ---------- */

export function readMarkdown(raw: string): ExamDocument {
  const images: string[] = [];
  const text = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/!\[[^\]]*\]\((data:image\/[^)\s]+|https?:\/\/[^)\s]+)[^)]*\)/g, (_, src: string) => {
      images.push(src);
      return `![](img:${images.length - 1})`;
    })
    .replace(/<sup>(.*?)<\/sup>/gi, (_, s: string) => toScript(s, SUP, '^'))
    .replace(/<sub>(.*?)<\/sub>/gi, (_, s: string) => toScript(s, SUB, '_'))
    .replace(/<u>(.*?)<\/u>/gi, '⟪$1⟫');

  const lines: ExamLine[] = [];
  let table = 0;
  let inTable = false;
  text.split('\n').forEach((line) => {
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (!inTable) table += 1;
      inTable = true;
      const cells = splitTableRow(line);
      if (!isSeparatorRow(cells)) lines.push({ kind: 'row', table, cells, grid: cells });
      return;
    }
    inTable = false;
    pushTextLines(lines, line.replace(/<br\s*\/?>/gi, '\n'));
  });
  return { lines, images, unsupportedImages: 0 };
}
