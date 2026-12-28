/** Gói 'b00-pack-v2' xuất từ Claude: đọc JSON (kể cả chia nhiều phần) và nạp kiến thức vào Cheat Sheet Hub. */
import type { ArenaQuestion, B00Subject, MemoryHack } from '../types/b00';
import { OTHER_CHAPTER, resolveHubChapter } from '../data/cheatSheet';
import { SYLLABUS_TOPICS } from '../data/syllabus';
import {
  ITEM_RULES,
  QUESTION_TEMPLATE,
  isRecord,
  normalizeExamItems,
  parseLooseJson,
  pick,
  pickText,
  resolveSubject,
  toKey,
  type ExamDraft,
  type ParsedExam,
  type Raw,
} from './examImport';
import { normalizeSearchText } from './textHelpers';

export const PACK_SCHEMA_VERSION = 'b00-pack-v2';

export type KnowledgeKind = 'theory' | 'hack' | 'trap';

/** Một mục trong bảng Knowledge Pack, chưa nạp vào Hub. */
export interface KnowledgeItem {
  id: string;
  kind: KnowledgeKind;
  subject: B00Subject;
  /** Tên chương đang có trong Hub. */
  chapter: string;
  title: string;
  content: string;
  /** Có khi mục được trích từ một câu trong đề. */
  questionId?: string;
}

export interface ParsedPack extends ParsedExam {
  /** Tên file, để đặt tên khi JSON không ghi tên đề. */
  sourceName: string;
  /** Id ghi trong file; rỗng khi file không có. */
  fileId: string;
  knowledge: KnowledgeItem[];
  minutes: number | null;
}

/* ---------- Tách nhiều khối JSON ---------- */

/** Vị trí ngay sau ngoặc đóng của khối bắt đầu tại `start`; -1 nếu khối bị cắt dở. */
function findBlockEnd(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') depth += 1;
    else if (ch === '}' || ch === ']') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/** Đọc mọi khối JSON trong nội dung dán, bỏ qua lời dẫn và dấu ``` xen giữa. */
export function parseJsonBlocks(raw: string): unknown[] {
  const text = raw.replace(/\uFEFF/g, '').replace(/^[ \t]*```[\w-]*[ \t]*$/gm, '');
  try {
    // Một khối duy nhất, hoặc một khối bị ngắt giữa chừng rồi dán nối liền
    return [parseLooseJson(text)];
  } catch (whole: unknown) {
    const blocks: unknown[] = [];
    let pos = text.search(/[[{]/);
    while (pos >= 0) {
      // Ngoặc trong lời dẫn, ví dụ "[Phần 1/2]", không mở đầu bằng cú pháp JSON
      const looksJson = /^(?:\{\s*"|\[\s*[{\]])/.test(text.slice(pos, pos + 200));
      const end = looksJson ? findBlockEnd(text, pos) : pos + 1;
      if (end < 0) {
        throw new Error(
          `khối JSON thứ ${blocks.length + 1} bị cắt giữa chừng, hãy nhờ Claude xuất nốt phần còn lại rồi dán gộp`
        );
      }
      if (looksJson) blocks.push(parseLooseJson(text.slice(pos, end)));
      const next = text.slice(end).search(/[[{]/);
      pos = next < 0 ? -1 : end + next;
    }
    if (blocks.length === 0) throw whole;
    return blocks;
  }
}

/* ---------- Đọc gói ---------- */

const QUESTION_KEYS = ['question', 'q', 'prompt', 'stem', 'cau_hoi'];
const PACK_KEYS = ['knowledge_pack', 'knowledgePack', 'knowledge'];
const LAYERS: { kind: KnowledgeKind; keys: string[] }[] = [
  { kind: 'theory', keys: ['theory_core', 'theoryCore'] },
  { kind: 'hack', keys: ['memory_hack', 'memoryHack'] },
  { kind: 'trap', keys: ['trap_alert', 'trapAlert'] },
];

function resolveKind(raw: unknown): KnowledgeKind | undefined {
  const key = toKey(raw);
  if (/hack|^meo|mnemonic/.test(key)) return 'hack';
  if (/trap|^bay|pitfall/.test(key)) return 'trap';
  if (/theory|lythuyet|congthuc|formula|concept|khainiem/.test(key)) return 'theory';
  return undefined;
}

function getKind(it: Raw): KnowledgeKind | undefined {
  return resolveKind(pick(it, 'type', 'kind', 'loai', 'category'));
}

function isKnowledgeRaw(it: Raw): boolean {
  return pick(it, ...QUESTION_KEYS) === undefined && getKind(it) !== undefined;
}

interface PackPart {
  id: string;
  title: string;
  minutes: number;
  subject: unknown;
  exam: string;
  questions: Raw[];
  knowledge: Raw[];
}

function readPart(root: unknown): PackPart {
  const list = (value: unknown): Raw[] => (Array.isArray(value) ? value.filter(isRecord) : []);
  if (Array.isArray(root)) {
    const items = list(root);
    return {
      id: '',
      title: '',
      minutes: 0,
      subject: undefined,
      exam: '',
      questions: items.filter((it) => !isKnowledgeRaw(it)),
      knowledge: items.filter(isKnowledgeRaw),
    };
  }
  const outer = isRecord(root) ? root : {};
  // Format cũ dùng `exam: "VSAT"` ở từng câu, chỉ gói v2 mới có `exam` là object
  const nested = isRecord(outer.exam);
  const exam = nested ? (outer.exam as Raw) : outer;
  const itemKeys = ['questions', 'items', 'data', 'cau_hoi'];
  const wrapped = [exam, outer]
    .map((r) => pick(r, ...itemKeys))
    .find((v): v is unknown[] => Array.isArray(v));
  const isPack = nested || toKey(outer.schemaVersion) === toKey(PACK_SCHEMA_VERSION);
  const text = (...keys: string[]) => pickText(exam, ...keys) || pickText(outer, ...keys);
  const single = pick(outer, ...QUESTION_KEYS) !== undefined;
  return {
    // Một câu đứng riêng thì `id` là số câu, không phải id đề
    id: single ? '' : text('examId', 'exam_id', 'id'),
    title: text('title', 'exam_title', 'examTitle', 'ten_de'),
    minutes: Number(text('minutes', 'durationMinutes', 'duration_minutes', 'duration', 'thoi_gian').match(/\d+/)?.[0]) || 0,
    subject: pick(exam, 'subject', 'mon', 'mon_hoc') ?? pick(outer, 'subject', 'mon', 'mon_hoc'),
    exam: isPack ? pickText(exam, 'exam', 'type', 'examType', 'exam_type', 'ky_thi') || 'VSAT' : '',
    questions: wrapped ? list(wrapped) : single ? [outer] : [],
    knowledge: list(pick(outer, ...PACK_KEYS) ?? pick(exam, ...PACK_KEYS)),
  };
}

const TITLE_LENGTH = 70;

/** Lấy tiêu đề từ dòng đầu của nội dung, không cắt giữa một công thức $...$. */
function makeTitle(content: string): string {
  const line = content.split('\n')[0].replace(/^[\s•*-]+/, '').trim();
  if (line.length <= TITLE_LENGTH) return line;
  let cut = line.slice(0, TITLE_LENGTH);
  cut = cut.slice(0, Math.max(cut.lastIndexOf(' '), 20));
  if ((cut.match(/\$/g)?.length ?? 0) % 2 === 1) cut = cut.slice(0, cut.lastIndexOf('$'));
  return cut.trim().length >= 10 ? `${cut.trim()}…` : line;
}

function toKnowledge(it: Raw, id: string, fallbackSubject: B00Subject): KnowledgeItem[] {
  const subject = resolveSubject(pick(it, 'subject', 'mon', 'mon_hoc'), fallbackSubject);
  const chapterRaw = pickText(it, 'chapter', 'topic', 'chuong', 'chuyen_de');
  const title = pickText(it, 'title', 'name', 'tieu_de', 'ten');
  const make = (kind: KnowledgeKind, content: string, suffix = ''): KnowledgeItem[] => {
    const text = kind === 'trap' ? content.replace(/^⚠️?\s*Bẫy đề thi:\s*/i, '') : content;
    if (!text) return [];
    return [
      {
        id: `${id}${suffix}`,
        kind,
        subject,
        chapter: resolveHubChapter(subject, chapterRaw, `${title} ${text}`),
        title: title || makeTitle(text),
        content: text,
      },
    ];
  };
  const main = pickText(it, 'content', 'body', 'rule', 'text', 'noi_dung', 'detail');
  return [
    ...make(getKind(it) ?? 'theory', main),
    ...LAYERS.flatMap(({ kind, keys }) => make(kind, pickText(it, ...keys), `:${kind}`)),
  ];
}

/** Hai phần Claude xuất nối tiếp hay lặp lại câu cuối của phần trước. */
function dropRepeats(items: Raw[]): Raw[] {
  const seen = new Set<string>();
  return items.filter((it) => {
    const key = JSON.stringify(it);
    return !seen.has(key) && Boolean(seen.add(key));
  });
}

/** "Đề 05 - phần 2" và "de-05_phan-1" về cùng một tên gốc với phần còn lại của đề. */
function getPartBase(name: string): string {
  return toKey(
    normalizeSearchText(name).replace(/(?:^|[\s_(\[-]+)(?:phan|part)[\s_-]*\d+(?:\s*\/\s*\d+)?[\s)\]]*$/, '')
  );
}

interface PackGroup {
  sourceName: string;
  base: string;
  title: string;
  id: string;
  parts: PackPart[];
}

/**
 * Đọc cả format cũ lẫn 'b00-pack-v2'. Mỗi đề ra một gói riêng; chỉ các phần của cùng một đề
 * (cùng file hoặc file "phần 1", "phần 2", và không khác tên hay id) mới được nối lại.
 */
export function parseExamPacks(
  sources: { name: string; text: string }[],
  guessSubject: (name: string, content: string) => B00Subject
): ParsedPack[] {
  const groups: PackGroup[] = [];
  sources.forEach(({ name, text }) => {
    const base = getPartBase(name);
    parseJsonBlocks(text)
      .map(readPart)
      .forEach((part) => {
        const title = getPartBase(part.title);
        const group = groups
          .filter(
            (g) =>
              g.base === base &&
              (!title || !g.title || g.title === title) &&
              (!part.id || !g.id || g.id === part.id)
          )
          .at(-1);
        if (!group) {
          groups.push({ sourceName: name, base, title, id: part.id, parts: [part] });
          return;
        }
        group.parts.push(part);
        group.title ||= title;
        group.id ||= part.id;
      });
  });
  return groups.map((g) => buildPack(g, guessSubject));
}

function buildPack(
  { parts, sourceName, id }: PackGroup,
  guessSubject: (name: string, content: string) => B00Subject
): ParsedPack {
  const title = parts.find((p) => p.title)?.title ?? '';
  const subject = resolveSubject(
    parts.find((p) => p.subject)?.subject,
    guessSubject(`${sourceName} ${title}`, JSON.stringify(parts))
  );
  const questions = dropRepeats(
    parts.flatMap((p) =>
      p.questions.map((q) => ({
        ...q,
        subject: pick(q, 'subject', 'mon', 'mon_hoc') ?? p.subject,
        exam: pick(q, 'exam') ?? p.exam,
      }))
    )
  );
  const batch = `kp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const knowledge = dropRepeats(
    parts.flatMap((p) =>
      p.knowledge.map((k) => ({ ...k, subject: pick(k, 'subject', 'mon', 'mon_hoc') ?? p.subject }))
    )
  ).flatMap((it, i) => toKnowledge(it, `${batch}_${i}`, subject));
  const exam = normalizeExamItems(questions, subject);
  return {
    sourceName,
    fileId: id,
    title: title.slice(0, 80),
    minutes: parts.find((p) => p.minutes)?.minutes ?? null,
    drafts: exam.drafts.map((d) => ({
      ...d,
      knowledge: knowledge.length > 0 ? 'pack' : 'extract',
    })),
    knowledge,
  };
}

/* ---------- Chọn và nạp vào Hub ---------- */

/** Lý thuyết, hack, bẫy viết sẵn trong từng câu, dùng khi JSON không có knowledge_pack. */
export function extractKnowledge(drafts: ExamDraft[]): KnowledgeItem[] {
  return drafts
    .filter((d) => d.knowledge === 'extract')
    .flatMap(({ question: q }) => {
      const make = (kind: KnowledgeKind, content?: string): KnowledgeItem[] =>
        content?.trim()
          ? [
              {
                id: `${q.id}:${kind}`,
                kind,
                subject: q.subject,
                chapter: resolveHubChapter(q.subject, q.topic, `${q.question} ${content}`),
                title: makeTitle(content.trim()),
                content: content.trim(),
                questionId: q.id,
              },
            ]
          : [];
      return [
        ...make('theory', q.theoryCore),
        ...make('hack', q.memoryHack),
        ...make('trap', q.trapAlert),
      ];
    });
}

function contentKey(text: string): string {
  return normalizeSearchText(text).replace(/\s+/g, ' ').replace(/[\s.!…]+$/, '');
}

function titleKey(subject: B00Subject, kind: KnowledgeKind, title: string): string {
  return `${subject}|${kind}|${contentKey(title)}`;
}

/** Id các mục trùng tiêu đề (cùng môn, cùng loại) hoặc trùng nội dung với Hub hay mục đứng trước. */
export function findDuplicateKnowledge(
  items: KnowledgeItem[],
  hacks: MemoryHack[],
  questions: ArenaQuestion[]
): Set<string> {
  const titles = new Set<string>();
  const contents = new Set<string>();
  hacks.forEach((h) => {
    if (h.kind !== 'lesson') titles.add(titleKey(h.subject, h.kind ?? 'hack', h.title));
    contents.add(contentKey(h.rule));
  });
  questions.forEach((q) => {
    if (q.knowledgeCurated) return;
    [q.memoryHack, q.trapAlert].forEach((text) => text && contents.add(contentKey(text)));
  });
  const duplicates = new Set<string>();
  items.forEach((it) => {
    const title = titleKey(it.subject, it.kind, it.title);
    const content = contentKey(it.content);
    if (titles.has(title) || contents.has(content)) duplicates.add(it.id);
    titles.add(title);
    contents.add(content);
  });
  return duplicates;
}

export function toHubCards(items: KnowledgeItem[]): MemoryHack[] {
  return items.map((it) => ({
    id: `pack_${it.id}`,
    title: it.title,
    subject: it.subject,
    topic: it.chapter,
    rule: it.content,
    ...(it.kind === 'hack' ? {} : { kind: it.kind }),
    ...(it.questionId ? { sourceQuestionId: it.questionId } : {}),
    custom: true,
  }));
}

/* ---------- Prompt ---------- */

/** Hướng dẫn cho Claude Project; tên chương lấy thẳng từ Hub để kiến thức vào đúng chỗ. */
export function buildPackPrompt(): string {
  const chapters = (['Toán học', 'Hóa học', 'Sinh học'] as const).map(
    (subject) =>
      `- ${subject}: ${SYLLABUS_TOPICS.filter((t) => t.subject === subject)
        .map((t) => `"${t.name}"`)
        .join('; ')}`
  );
  return [
    'Bạn là chuyên gia bóc tách đề thi khối B00 (Toán, Hóa học, Sinh học 12) cho app B00 Arena.',
    `Mỗi khi tôi gửi một đề (Word, PDF hoặc ảnh), hãy trả về JSON theo schema "${PACK_SCHEMA_VERSION}":`,
    `{
  "schemaVersion": "${PACK_SCHEMA_VERSION}",
  "exam": {
    "title": "Tên đề",
    "subject": "Toán học | Hóa học | Sinh học",
    "minutes": 60,
    "questions": [ CÂU_HỎI, ... ]
  },
  "knowledge_pack": [
    {
      "subject": "Toán học | Hóa học | Sinh học",
      "chapter": "Tên chương trong danh sách bên dưới",
      "type": "theory | hack | trap",
      "title": "Tiêu đề ngắn, riêng biệt, dưới 70 ký tự",
      "content": "Nội dung đầy đủ, tự hiểu được khi không có đề"
    }
  ]
}`,
    '',
    'Mỗi CÂU_HỎI có cấu trúc:',
    QUESTION_TEMPLATE.replace('{\n', '{\n  "number": 1,\n  "hasImage": false,\n'),
    '',
    // Claude không nhận được token ảnh của app, câu có hình được đánh dấu bằng hasImage
    ITEM_RULES.split('\n')
      .filter((line) => !line.includes('![]('))
      .join('\n'),
    '- "number" là số thứ tự câu in trong đề gốc.',
    '- Câu có hình, đồ thị, sơ đồ hoặc bảng dạng ảnh (kể cả hình của ngữ liệu): đặt "hasImage": true. Không mô tả hình thay cho đề; tôi sẽ ghép ảnh từ file .docx gốc.',
    '',
    'Quy tắc cho knowledge_pack:',
    '- Chắt lọc 8–20 mục đáng nhớ nhất của cả đề: "theory" là lý thuyết hoặc công thức gốc, "hack" là mẹo nhớ nhanh, "trap" là bẫy đề thi.',
    '- Viết thành kiến thức tổng quát, không nhắc "câu 5" hay đáp án của đề. Không lặp mục trùng ý.',
    `- "chapter" chép đúng nguyên văn một tên dưới đây; không khớp chương nào thì ghi "${OTHER_CHAPTER}".`,
    ...chapters,
    '',
    'Nếu đề quá dài cho một lần trả lời, chia thành 2 khối JSON hoàn chỉnh, mỗi khối đều có schemaVersion, exam và knowledge_pack của riêng phần đó. Không ngắt giữa một khối.',
    'CHỈ trả về JSON trong khối code, không thêm lời dẫn.',
  ].join('\n');
}
