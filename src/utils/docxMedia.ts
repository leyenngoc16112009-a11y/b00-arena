/** Đọc thẳng word/media/ để lấy lại những ảnh mà mammoth bỏ sót (nhóm hình, khung vẽ, sơ đồ). */
import type JSZip from 'jszip';

const SIGNATURES: [prefix: string, type: string][] = [
  ['iVBORw0KGgo', 'image/png'],
  ['/9j/', 'image/jpeg'],
  ['R0lGOD', 'image/gif'],
  ['UklGR', 'image/webp'],
  ['Qk', 'image/bmp'],
];

/**
 * Nhận dạng ảnh theo byte đầu, vì đuôi file hoặc kiểu khai báo trong Word có thể sai.
 * Trả về null nếu trình duyệt không hiển thị được (WMF, EMF, TIFF...).
 */
export function detectWebImage(base64: string, nameOrType: string): string | null {
  const known = SIGNATURES.find(([prefix]) => base64.startsWith(prefix));
  return known?.[1] ?? (/svg(?:\+xml)?$/i.test(nameOrType) ? 'image/svg+xml' : null);
}

function getRelationId(el: Element): string | undefined {
  return Array.from(el.attributes).find(
    (a) => /relationships$/.test(a.namespaceURI ?? '') && /^(?:embed|id)$/.test(a.localName)
  )?.value;
}

function getAncestors(el: Element): Element[] {
  const out: Element[] = [];
  for (let at = el.parentElement; at; at = at.parentElement) out.push(at);
  return out;
}

/** Id quan hệ -> đường dẫn trong file nén. */
async function readRelations(zip: JSZip, path: string): Promise<Map<string, string>> {
  const xml = await zip.file(path)?.async('string');
  if (!xml) return new Map();
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  return new Map(
    Array.from(doc.getElementsByTagNameNS('*', 'Relationship'))
      .filter((r) => r.getAttribute('TargetMode') !== 'External')
      .map((r) => [
        r.getAttribute('Id') ?? '',
        new URL(r.getAttribute('Target') ?? '', 'http://docx/word/').pathname.slice(1),
      ])
  );
}

export interface RescuedImages {
  /** Ảnh đã được chèn token `![](img:N)` vào đúng đoạn văn của `doc`, N đếm từ `firstIndex`. */
  placed: string[];
  /** Ảnh không có vị trí trong văn bản. */
  loose: string[];
}

/** `known` là base64 của các ảnh mammoth đã đọc được. */
export async function rescueMissedImages(
  zip: JSZip,
  doc: Document,
  wordNs: string,
  known: ReadonlySet<string>,
  firstIndex: number
): Promise<RescuedImages> {
  const media = new Map<string, { base64: string; type: string | null }>();
  for (const file of zip.file(/^word\/media\//)) {
    const base64 = await file.async('base64');
    media.set(file.name, { base64, type: detectWebImage(base64, file.name) });
  }
  const isMissed = (path: string) => {
    const file = media.get(path);
    return Boolean(file?.type) && !known.has(file?.base64 ?? '');
  };
  if (![...media.keys()].some(isMissed)) return { placed: [], loose: [] };

  const relations = await readRelations(zip, 'word/_rels/document.xml.rels');
  const mentioned = new Set<string>();
  /** Gom theo khung vẽ: một hình có thể kèm bản SVG hoặc bản dự phòng của chính nó. */
  const drawings = new Map<Element, Set<string>>();
  for (const el of Array.from(doc.getElementsByTagName('*'))) {
    const path = relations.get(getRelationId(el) ?? '');
    if (!path || !media.has(path)) continue;
    mentioned.add(path);
    if (!['blip', 'imagedata', 'svgBlip'].includes(el.localName)) continue;
    const ancestors = getAncestors(el);
    // Phần đã xóa khi bật Track Changes không thuộc đề
    if (ancestors.some((a) => a.localName === 'del' || a.localName === 'moveFrom')) continue;
    const outermost = [...ancestors].reverse();
    const root =
      outermost.find((a) => a.localName === 'AlternateContent') ??
      outermost.find((a) => ['drawing', 'pict', 'object'].includes(a.localName));
    if (!root) continue;
    const paths = drawings.get(root) ?? new Set<string>();
    const png = el.localName === 'svgBlip' && ancestors.find((a) => a.localName === 'blip');
    const pngPath = png && relations.get(getRelationId(png) ?? '');
    if (!pngPath || !media.get(pngPath)?.type) paths.add(path);
    drawings.set(root, paths);
  }

  const toDataUrl = (path: string) => {
    const file = media.get(path);
    return `data:${file?.type};base64,${file?.base64}`;
  };
  const placed: string[] = [];
  drawings.forEach((paths, root) => {
    if ([...paths].some((p) => known.has(media.get(p)?.base64 ?? ''))) return;
    const missed = [...paths].filter(isMissed);
    const paragraph = getAncestors(root).find((a) => a.localName === 'p');
    if (missed.length === 0 || !paragraph) return;
    // Bản dự phòng WMF/EMF của hình này không còn cần tới
    Array.from(root.getElementsByTagNameNS('*', 'imagedata')).forEach((el) => el.remove());
    const run = doc.createElementNS(wordNs, 'w:r');
    const text = doc.createElementNS(wordNs, 'w:t');
    text.textContent = missed
      .map((path) => `![](img:${firstIndex + placed.push(toDataUrl(path)) - 1})`)
      .join(' ');
    run.appendChild(text);
    const child = Array.from(paragraph.children).find((c) => c.contains(root));
    child?.after(run);
  });

  // Logo ở đầu trang, chân trang và dấu đầu dòng dạng ảnh không phải hình của đề
  for (const { name } of zip.file(/^word\/_rels\/(?!document\.xml).*\.rels$/)) {
    (await readRelations(zip, name)).forEach((path) => mentioned.add(path));
  }
  const loose = [...media.keys()].filter((p) => !mentioned.has(p) && isMissed(p)).map(toDataUrl);
  return { placed, loose };
}
