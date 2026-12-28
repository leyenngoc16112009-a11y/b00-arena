/**
 * Đọc đề từ JSON (AI trả về hoặc người dùng dán) thành ArenaQuestion.
 * server.ts cũng import file này, nên chỉ được dùng `import type`.
 */
import type { ArenaQuestion, ArenaQuestionFormat, B00Subject } from '../types/b00';

export interface ExamDraft {
  question: ArenaQuestion;
  /** Không đọc được đáp án: người dùng phải chọn trước khi lưu. */
  answerMissing: boolean;
  /** Đề gốc không có đáp án, AI tự giải. */
  answerByAi: boolean;
  /** Nguồn ảnh chưa lưu: data URL, link, hoặc `img:N` trỏ vào tài liệu đang đọc. */
  pendingImages?: { question: string[]; passage: string[] };
  /** Số thứ tự câu trong đề gốc, để ghép ảnh từ file Word. */
  sourceNo?: number;
  /** JSON đánh dấu câu có hình (hasImage). */
  needsImage?: boolean;
  /** Nguồn của bảng Knowledge Pack: mảng knowledge_pack, hoặc trích từ các tầng của chính câu này. */
  knowledge?: 'pack' | 'extract';
}

export const UNSORTED_TOPIC = 'Chưa phân loại';
export const NO_EXPLANATION = 'Đề nhập chưa có lời giải chi tiết.';

export interface ParsedExam {
  title: string;
  drafts: ExamDraft[];
}

/** Khuôn một câu hỏi, dùng chung cho mọi prompt. */
export const QUESTION_TEMPLATE = `{
  "exam": "VSAT | THPTQG",
  "subject": "Toán học | Hóa học | Sinh học",
  "topic": "Tên chương ngắn gọn",
  "format": "mcq4 | tf4 | match | short",
  "passage": "Ngữ liệu dùng chung (bỏ qua nếu không có)",
  "passage_group": "Mã chung, ví dụ \"A\", cho các câu dùng cùng một ngữ liệu",
  "question": "Nội dung câu hỏi đầy đủ",
  "options": ["Phương án 1", "Phương án 2", "Phương án 3", "Phương án 4"],
  "statements": [{ "text": "Nội dung ý a", "answer": true }],
  "pairs": [{ "left": "Mục ở Cột I", "right": "Mục ghép ĐÚNG ở Cột II" }],
  "distractors": ["Mục nhiễu ở Cột II không ghép với mục nào"],
  "answer": "A | B | C | D với mcq4; đáp số với short",
  "answer_from_source": true,
  "hint": "Gợi ý hướng giải trong 1 câu",
  "explanation": "Lời giải chi tiết từng bước",
  "theory_core": "Nguyên lý hoặc công thức gốc áp dụng cho câu này, 1–3 câu",
  "memory_hack": "Mẹo nhớ nhanh: câu vần, quy tắc, liên tưởng",
  "trap_alert": "Lỗi sai thí sinh hay mắc nhất ở câu này và cách né"
}`;

const ITEM_TEMPLATE = `{
  "title": "Tên đề",
  "items": [
${QUESTION_TEMPLATE.replace(/^/gm, '    ')}
  ]
}`;

export const ITEM_RULES = [
  'Quy tắc bắt buộc:',
  '- Tách TẤT CẢ câu hỏi, giữ nguyên thứ tự và số liệu. Không bịa thêm câu, không tự sửa đề.',
  '- mcq4: đủ 4 "options" (không kèm chữ A/B/C/D ở đầu), "answer" là một chữ A–D.',
  '- tf4: đủ 4 "statements", mỗi ý có "answer" true/false.',
  '- match: "pairs" đã ghép đúng, mỗi phần tử { "left", "right" }. Đề V-SAT có 4 mục trái và 6 mục phải (a–f): 2 mục phải còn dư ghi vào "distractors".',
  '- Nhiều câu dùng chung một đoạn ngữ liệu hoặc hình: chép "passage" vào từng câu và đặt cùng một "passage_group".',
  '- Giữ nguyên các ký hiệu ảnh dạng ![](img:0) ở đúng câu hoặc ngữ liệu chứa nó.',
  '- short: "answer" là đáp số ngắn gọn, không kèm đơn vị.',
  '- Nếu đề có sẵn đáp án thì dùng đúng đáp án đó và đặt "answer_from_source": true. Nếu không có, tự giải cẩn thận và đặt "answer_from_source": false.',
  '- Mỗi câu phải có đủ explanation, theory_core, memory_hack, trap_alert, viết bằng tiếng Việt.',
  '- Công thức Toán viết LaTeX trong $...$; công thức hóa học dùng ký hiệu Unicode (H₂SO₄, Cu²⁺, →, ⇌).',
  '- Trong chuỗi JSON, mỗi dấu gạch chéo ngược của LaTeX phải viết đôi, ví dụ "$\\\\frac{1}{2}$".',
].join('\n');

export function buildExamExtractInstructions(subjectHint?: string): string {
  const subject = subjectHint || 'Toán học / Hóa học / Sinh học';
  return [
    `Bóc tách đề thi THPTQG 2025+ / VSAT khối B00 (môn: ${subject}) thành JSON đúng cấu trúc sau:`,
    ITEM_TEMPLATE,
    '',
    ITEM_RULES,
  ].join('\n');
}

export function buildExamJsonExtractPrompt(fileName?: string, subjectHint?: string): string {
  const hint =
    subjectHint && subjectHint !== 'Tất cả' && subjectHint !== 'Khác' ? subjectHint : undefined;
  return [
    'Bạn là chuyên gia bóc tách đề thi khối B00 (Toán, Hóa học, Sinh học 12).',
    fileName
      ? `Hãy đọc kỹ tài liệu "${fileName}".`
      : 'Hãy đọc kỹ file đề thi PDF / ảnh chụp đính kèm.',
    buildExamExtractInstructions(hint),
    '',
    'CHỈ trả về 1 khối JSON duy nhất, không thêm lời dẫn.',
  ].join('\n');
}

/** Prompt soạn hoặc bóc tách trọn một đề V-SAT 25 câu. */
export function buildVsatJsonPrompt(subjectHint?: string): string {
  const subject = subjectHint || 'Toán học / Hóa học / Sinh học';
  return [
    `Bạn là chuyên gia đề thi V-SAT khối B00, môn: ${subject}.`,
    'Hãy đọc đề đính kèm và chuyển thành JSON. Nếu tôi không đính kèm đề, hãy soạn một đề V-SAT mới.',
    'Cấu trúc chuẩn 25 câu, đúng thứ tự:',
    '- Phần I, câu 1–9: "tf4" (Đúng/Sai, mỗi câu 4 mệnh đề).',
    '- Phần II, câu 10–15: "mcq4" (4 chọn 1, có thể có cụm câu dùng chung ngữ liệu).',
    '- Phần III, câu 16–20: "match" (4 mục trái ghép với 6 mục phải).',
    '- Phần IV, câu 21–25: "short" (trả lời ngắn bằng số hoặc cụm từ).',
    'Mọi câu đặt "exam": "VSAT".',
    '',
    buildExamExtractInstructions(subjectHint),
    '',
    'CHỈ trả về 1 khối JSON duy nhất, không thêm lời dẫn.',
  ].join('\n');
}

/* ---------- Đọc JSON ---------- */

/** Lệnh LaTeX trùng với escape hợp lệ của JSON (\t, \n, \r). */
const AMBIGUOUS_LATEX =
  /^(?:text[a-z]*|times|theta|tan|tau|to|top|tfrac|triangle|therefore|neq|ne|neg|not|notin|nabla|rightarrow|rightleftharpoons|right|rho|rangle|rfloor|rceil|root)(?![a-zA-Z])/;

/**
 * AI hay viết LaTeX với một dấu `\`. `\frac` khi đó thành ký tự form-feed + "rac",
 * còn `\sqrt` làm JSON.parse báo lỗi. Hàm này nhân đôi đúng những dấu `\` thuộc LaTeX.
 */
export function repairLatexJson(raw: string): string {
  return raw.replace(/\\([\s\S])/g, (pair, ch: string, offset: number) => {
    if (ch === '\\' || ch === '"' || ch === '/') return pair;
    const rest = raw.slice(offset + 1, offset + 24);
    if (ch === 'u') return /^u[0-9a-fA-F]{4}/.test(rest) ? pair : `\\${pair}`;
    if (ch === 'n' || ch === 'r' || ch === 't') {
      return AMBIGUOUS_LATEX.test(rest) ? `\\${pair}` : pair;
    }
    return `\\${pair}`;
  });
}

export function parseLooseJson(raw: string): unknown {
  const text = raw.replace(/^\uFEFF/, '');
  const start = text.search(/[[{]/);
  const end = Math.max(text.lastIndexOf(']'), text.lastIndexOf('}'));
  if (start < 0 || end <= start) throw new Error('Không tìm thấy khối JSON trong nội dung.');
  return JSON.parse(repairLatexJson(text.slice(start, end + 1)));
}

export type Raw = Record<string, unknown>;

export function isRecord(v: unknown): v is Raw {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/** Giá trị đầu tiên có nội dung trong các tên trường tương đương. */
export function pick(it: Raw, ...keys: string[]): unknown {
  for (const k of keys) {
    const v = it[k];
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
}

export function pickText(it: Raw, ...keys: string[]): string {
  const v = pick(it, ...keys);
  if (v === undefined) return '';
  return (Array.isArray(v) ? v.map(String).join('\n') : String(v)).trim();
}

export function toKey(raw: unknown): string {
  return String(raw ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '');
}

const FORMAT_ALIASES: Record<ArenaQuestionFormat, string[]> = {
  mcq4: ['mcq4', 'mcq', 'choice', 'multiplechoice', 'singlechoice', 'tracnghiem', '4chon1'],
  tf4: ['tf4', 'tf', 'truefalse', 'dungsai', 'dungsai4y'],
  match: ['match', 'matching', 'ghepnoi', 'ghepcot', 'noicot'],
  short: ['short', 'shortanswer', 'numeric', 'dienso', 'traloingan', 'tuluanngan'],
};

const OPTION_KEYS = ['options', 'choices', 'phuong_an', 'lua_chon'];
const STATEMENT_KEYS = ['statements', 'items_tf', 'menh_de', 'cac_y'];
const PAIR_KEYS = ['pairs', 'matches', 'ghep_noi', 'cap_ghep'];
const ANSWER_KEYS = ['answer', 'ans', 'correct_answer', 'correctAnswer', 'correct', 'dap_an', 'key'];

function resolveFormat(it: Raw): ArenaQuestionFormat {
  // Dữ liệu đi kèm đáng tin hơn nhãn: AI hay gắn nhầm "mcq4" cho câu Đúng/Sai
  if (pick(it, ...STATEMENT_KEYS)) return 'tf4';
  if (pick(it, ...PAIR_KEYS) || (pick(it, 'lefts', 'left_items') && pick(it, 'rights', 'right_items'))) {
    return 'match';
  }
  if (pick(it, ...OPTION_KEYS)) return 'mcq4';
  const key = toKey(pick(it, 'format', 'type', 'dang', 'loai'));
  const hit = (Object.keys(FORMAT_ALIASES) as ArenaQuestionFormat[]).find((f) =>
    FORMAT_ALIASES[f].includes(key)
  );
  return hit ?? 'short';
}

export function resolveSubject(raw: unknown, fallback: B00Subject): B00Subject {
  const key = toKey(raw);
  if (/toan|math/.test(key)) return 'Toán học';
  if (/hoa|chem/.test(key)) return 'Hóa học';
  if (/sinh|bio/.test(key)) return 'Sinh học';
  return fallback;
}

export function parseBool(raw: unknown): boolean | undefined {
  if (typeof raw === 'boolean') return raw;
  const key = toKey(raw);
  if (['true', 't', 'd', 'dung', '1'].includes(key)) return true;
  if (['false', 'f', 's', 'sai', '0'].includes(key)) return false;
  return undefined;
}

function resolveOptions(raw: unknown): string[] {
  const list = (Array.isArray(raw) ? raw : isRecord(raw) ? Object.values(raw) : [])
    .slice(0, 4)
    .map((o) => (isRecord(o) ? pickText(o, 'text', 'content', 'value') : String(o ?? '').trim()));
  // Giao diện tự đánh chữ A–D nên bỏ tiền tố nếu mọi phương án đều có
  const prefixed =
    list.length > 1 &&
    list.every((o, i) => new RegExp(`^${'ABCD'[i]}\\s*[.):]\\s*\\S`, 'i').test(o));
  return prefixed ? list.map((o) => o.replace(/^[A-D]\s*[.):]\s*/i, '')) : list;
}

function resolveCorrectIndex(it: Raw, options: string[]): number | undefined {
  const inRange = (n: number) => (n >= 0 && n < options.length ? n : undefined);

  const index = pick(it, 'correctIndex', 'correct_index', 'answerIndex', 'answer_index');
  if (index !== undefined && /^\d+$/.test(String(index).trim())) return inRange(Number(index));

  const answer = String(index ?? pick(it, ...ANSWER_KEYS) ?? '').trim();
  if (!answer) return undefined;
  const exact = options.findIndex((o) => o.trim() === answer);
  if (exact >= 0) return exact;
  const letter = answer.match(/^(?:đáp án\s*)?([A-D])(?:\s*[.):].*)?$/is);
  if (letter) return inRange('ABCD'.indexOf(letter[1].toUpperCase()));
  if (/^[0-3]$/.test(answer)) return inRange(Number(answer));
  return undefined;
}

function resolveStatements(it: Raw): { text: string; answer: boolean | undefined }[] {
  const raw = pick(it, ...STATEMENT_KEYS);
  const list = (Array.isArray(raw) ? raw : isRecord(raw) ? Object.values(raw) : []).slice(0, 4);
  // Đáp án có thể nằm riêng: ["Đ","S",...], {a: true,...} hoặc "ĐSĐS"
  const shared = pick(it, ...ANSWER_KEYS, 'answers');
  const sharedList: unknown[] = Array.isArray(shared)
    ? shared
    : isRecord(shared)
      ? Object.values(shared)
      : typeof shared === 'string'
        ? (shared.match(/đúng|sai|true|false/gi) ?? shared.replace(/[^đsdtf]/gi, '').split(''))
        : [];
  return list.map((s, i) =>
    isRecord(s)
      ? {
          text: pickText(s, 'text', 'statement', 't', 'content', 'noi_dung'),
          answer: parseBool(pick(s, 'answer', 'ans', 'correct', 'isTrue', 'is_true', 'dap_an') ?? sharedList[i]),
        }
      : { text: String(s ?? '').trim(), answer: parseBool(sharedList[i]) }
  );
}

function resolvePairs(raw: unknown): { left: string; right: string }[] {
  if (isRecord(raw)) {
    return Object.entries(raw).map(([left, right]) => ({ left, right: String(right ?? '') }));
  }
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 6).map((p) =>
    Array.isArray(p)
      ? { left: String(p[0] ?? ''), right: String(p[1] ?? '') }
      : isRecord(p)
        ? {
            left: pickText(p, 'left', 'col1', 'l', 'cot_1', 'cot1'),
            right: pickText(p, 'right', 'col2', 'r', 'cot_2', 'cot2'),
          }
        : { left: String(p ?? ''), right: '' }
  );
}

function toStringList(raw: unknown): string[] {
  return (Array.isArray(raw) ? raw : isRecord(raw) ? Object.values(raw) : raw ? [raw] : [])
    .map((v) => (isRecord(v) ? pickText(v, 'text', 'content', 'src', 'url') : String(v ?? '')).trim())
    .filter(Boolean);
}

/**
 * Hai cách ghi dạng ghép nối: `pairs` + `distractors`, hoặc `lefts` + `rights` + đáp án
 * "1-c, 2-a". Cách sau giữ được thứ tự a–f của đề gốc.
 */
function resolveMatch(
  it: Raw
): Pick<ArenaQuestion, 'pairs' | 'extraRights' | 'rightOrder'> & { missing: boolean } {
  const lefts = toStringList(pick(it, 'lefts', 'left_items')).slice(0, 6);
  const rights = toStringList(pick(it, 'rights', 'right_items')).slice(0, 6);
  if (lefts.length === 0 || rights.length === 0) {
    const extraRights = toStringList(pick(it, 'distractors', 'extra_rights', 'extraRights', 'nhieu'));
    return {
      pairs: resolvePairs(pick(it, ...PAIR_KEYS)),
      ...(extraRights.length > 0 ? { extraRights: extraRights.slice(0, 4) } : {}),
      missing: false,
    };
  }
  const key = new Map(
    Array.from(pickText(it, ...ANSWER_KEYS).matchAll(/([1-6])\s*[-–:.)=>→]*\s*([a-f])(?![a-z])/gi), (m) => [
      Number(m[1]) - 1,
      'abcdef'.indexOf(m[2].toLowerCase()),
    ])
  );
  const missing = lefts.some((_, i) => rights[key.get(i) ?? -1] === undefined);
  const target = lefts.map((_, i) => (missing ? i : (key.get(i) as number)));
  const extras = rights.map((_, i) => i).filter((i) => !target.includes(i));
  // Vị trí mới: các cặp đứng trước, mục nhiễu sau. Đáp án dùng lại thì không giữ được thứ tự gốc
  const layout = [...target, ...extras];
  return {
    pairs: lefts.map((left, i) => ({ left, right: rights[target[i]] ?? '' })),
    ...(extras.length > 0 ? { extraRights: extras.map((i) => rights[i]) } : {}),
    ...(new Set(layout).size === rights.length && layout.length === rights.length
      ? { rightOrder: rights.map((_, i) => layout.indexOf(i)) }
      : {}),
    missing,
  };
}

export function buildAcceptedShortAnswers(answer: string, extra?: unknown): string[] {
  const list = [answer, ...(Array.isArray(extra) ? extra.map((v) => String(v ?? '')) : [])]
    .map((s) => s.trim())
    .filter(Boolean);
  const expanded = new Set<string>();
  list.forEach((item) => {
    expanded.add(item);
    expanded.add(item.replace(/\./g, ','));
    expanded.add(item.replace(/,/g, '.'));
  });
  return Array.from(expanded);
}

function toDraft(
  it: Raw,
  idx: number,
  batch: string,
  fallbackSubject: B00Subject
): ExamDraft | null {
  const text = pickText(it, 'question', 'q', 'prompt', 'stem', 'cau_hoi', 'content', 'noi_dung');
  if (!text) return null;

  const format = resolveFormat(it);
  const question: ArenaQuestion = {
    // Luôn cấp id mới: hai file cùng đánh số "1, 2, 3" sẽ không đè lịch ôn của nhau
    id: `${batch}_${idx}`,
    exam: /vsat/.test(toKey(it.exam)) ? 'VSAT' : 'THPTQG',
    subject: resolveSubject(pick(it, 'subject', 'mon', 'mon_hoc'), fallbackSubject),
    topic: (pickText(it, 'topic', 'chapter', 'chuyen_de', 'chuong') || UNSORTED_TOPIC).slice(0, 120),
    format,
    question: text,
    hint: pickText(it, 'hint', 'goiY', 'goi_y') || 'Đọc kỹ dữ kiện đề bài và đối chiếu công thức.',
    explanation:
      pickText(it, 'explanation', 'exp', 'explain', 'solution', 'loi_giai', 'giai_thich') ||
      NO_EXPLANATION,
  };

  const optional = {
    passage: pickText(it, 'passage', 'context', 'ngu_lieu'),
    theoryCore: pickText(it, 'theory_core', 'theoryCore', 'theory', 'ly_thuyet'),
    memoryHack: pickText(it, 'memory_hack', 'memoryHack', 'hack', 'meo_nho', 'hack_nho'),
    trapAlert: pickText(it, 'trap_alert', 'trapAlert', 'trap', 'bay', 'bay_de_thi').replace(
      /^⚠️?\s*Bẫy đề thi:\s*/i,
      ''
    ),
  };
  (Object.keys(optional) as (keyof typeof optional)[]).forEach((k) => {
    if (optional[k]) question[k] = optional[k];
  });

  const group = pickText(it, 'passage_group', 'passageGroup');
  if (group) question.passageGroup = `${batch}_${group}`;

  let answerMissing = false;
  if (format === 'mcq4') {
    question.options = resolveOptions(pick(it, ...OPTION_KEYS));
    question.correctIndex = resolveCorrectIndex(it, question.options);
    answerMissing = question.correctIndex === undefined;
  } else if (format === 'tf4') {
    const statements = resolveStatements(it);
    answerMissing = statements.some((s) => s.answer === undefined);
    question.statements = statements.map((s) => ({ text: s.text, answer: s.answer ?? false }));
  } else if (format === 'match') {
    const { missing, ...match } = resolveMatch(it);
    Object.assign(question, match);
    answerMissing = missing;
  } else {
    question.answer = pickText(it, ...ANSWER_KEYS);
    question.acceptedAnswers = buildAcceptedShortAnswers(
      question.answer,
      pick(it, 'acceptedAnswers', 'accepted_answers')
    );
  }

  const pendingImages = {
    question: toStringList(pick(it, 'images', 'image', 'hinh_anh')),
    passage: toStringList(pick(it, 'passage_images', 'passageImages')),
  };
  const needsImage = parseBool(pick(it, 'hasImage', 'has_image', 'co_hinh')) === true;
  return {
    question,
    answerMissing,
    sourceNo:
      Number(pickText(it, 'number', 'no', 'num', 'stt', 'so_cau').match(/\d+/)?.[0]) || idx + 1,
    ...(needsImage ? { needsImage } : {}),
    answerByAi: pick(it, 'answer_from_source', 'answerFromSource') === false,
    ...(pendingImages.question.length + pendingImages.passage.length > 0 ? { pendingImages } : {}),
  };
}

/**
 * Gom câu dùng chung ngữ liệu: câu trong nhóm mà thiếu ngữ liệu thì lấy của câu đầu nhóm;
 * câu liền nhau có ngữ liệu giống hệt nhau cũng thành một nhóm.
 */
function linkPassages(drafts: ExamDraft[]): ExamDraft[] {
  const first = new Map<string, ExamDraft>();
  drafts.forEach((d, i) => {
    const q = d.question;
    const prev = drafts[i - 1]?.question;
    if (!q.passageGroup && q.passage && prev?.passage === q.passage) {
      prev.passageGroup ??= prev.id;
      q.passageGroup = prev.passageGroup;
    }
    if (!q.passageGroup) return;
    const head = first.get(q.passageGroup);
    if (!head) {
      first.set(q.passageGroup, d);
      return;
    }
    if (!q.passage && head.question.passage) q.passage = head.question.passage;
    const headImages = head.pendingImages?.passage ?? [];
    if (headImages.length > 0 && !d.pendingImages?.passage.length) {
      d.pendingImages = { question: d.pendingImages?.question ?? [], passage: headImages };
    }
  });
  return drafts;
}

/** Nhận mảng câu hỏi, hoặc object bọc ngoài với `items` / `questions` / `data`. */
export function normalizeExamItems(parsed: unknown, fallbackSubject: B00Subject): ParsedExam {
  const root = isRecord(parsed) ? parsed : {};
  const wrapped = pick(root, 'items', 'questions', 'data', 'cau_hoi');
  const list: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(wrapped)
      ? wrapped
      : [parsed];

  const batch = `imp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  return {
    title: pickText(root, 'title', 'exam_title', 'examTitle', 'ten_de').slice(0, 80),
    drafts: linkPassages(
      list
        .filter(isRecord)
        .map((it, idx) => toDraft(it, idx, batch, fallbackSubject))
        .filter((d): d is ExamDraft => d !== null)
    ),
  };
}

/** Câu có hình theo đề gốc nhưng chưa gắn ảnh nào. */
export function isImagePending({ question: q, needsImage }: ExamDraft): boolean {
  return Boolean(needsImage && !q.imageIds?.length && !q.passageImageIds?.length);
}

/** Lý do câu chưa thể lưu vào ngân hàng; mảng rỗng nghĩa là hợp lệ. */
export function getDraftIssues({ question: q, answerMissing }: ExamDraft): string[] {
  const issues: string[] = [];
  if (!q.question.trim()) issues.push('Thiếu nội dung câu hỏi.');
  if (q.format === 'mcq4') {
    if ((q.options ?? []).length < 4 || q.options?.some((o) => !o.trim())) {
      issues.push('Chưa đủ 4 phương án.');
    }
    if (q.correctIndex === undefined) issues.push('Chưa có đáp án đúng.');
  } else if (q.format === 'tf4') {
    if ((q.statements ?? []).length < 4 || q.statements?.some((s) => !s.text.trim())) {
      issues.push('Chưa đủ 4 ý Đúng/Sai.');
    }
    if (answerMissing) issues.push('Có ý chưa rõ Đúng hay Sai.');
  } else if (q.format === 'match') {
    if ((q.pairs ?? []).length < 2 || q.pairs?.some((p) => !p.left.trim() || !p.right.trim())) {
      issues.push('Cặp ghép nối còn thiếu nội dung.');
    }
    if (answerMissing) issues.push('Chưa có đáp án ghép nối.');
  } else if (!q.answer?.trim()) {
    issues.push('Chưa có đáp số.');
  }
  return issues;
}

/* ---------- AI giải câu thiếu đáp án ---------- */

/** Lời giải AI trả về cho một câu, chưa kiểm tra. */
export interface AiSolution {
  /** "B" với mcq4, "1-c, 2-a" với match, đáp số với short; rỗng là không giải được. */
  answer: string;
  /** Đáp án 4 ý của tf4. */
  tfAnswers: unknown[];
  explanation: string;
  theoryCore: string;
  memoryHack: string;
  trapAlert: string;
}

export function isAnswerMissing({ question: q, answerMissing }: ExamDraft): boolean {
  if (q.format === 'mcq4') return q.correctIndex === undefined;
  if (q.format === 'short') return !q.answer?.trim();
  return answerMissing;
}

/** Đề bài đã đủ nội dung, cùng lắm chỉ thiếu đáp án. */
export function hasCompleteBody({ question }: ExamDraft): boolean {
  const answered = { ...question, correctIndex: 0, answer: '0' };
  return getDraftIssues({ question: answered, answerMissing: false, answerByAi: false }).length === 0;
}

export function needsAiSolution(draft: ExamDraft): boolean {
  const q = draft.question;
  return (
    isAnswerMissing(draft) ||
    q.explanation === NO_EXPLANATION ||
    !q.theoryCore ||
    !q.memoryHack ||
    !q.trapAlert
  );
}

/** Hai cột của câu ghép nối theo thứ tự in trong đề (1–4 và a–f). */
export function getMatchColumns(q: ArenaQuestion): { lefts: string[]; rights: string[] } {
  const layout = [...(q.pairs ?? []).map((p) => p.right), ...(q.extraRights ?? [])];
  const ordered =
    q.rightOrder?.length === layout.length ? q.rightOrder.map((i) => layout[i]) : layout;
  return {
    lefts: (q.pairs ?? []).map((p) => p.left),
    rights: ordered.filter((r) => r.trim()),
  };
}

/** Đáp án AI đổi sang trường của câu; null nếu thiếu hoặc không hợp lệ. */
function toAnswerPatch(q: ArenaQuestion, s: AiSolution): Partial<ArenaQuestion> | null {
  if (q.format === 'mcq4') {
    const correctIndex = resolveCorrectIndex({ answer: s.answer }, q.options ?? []);
    return correctIndex === undefined ? null : { correctIndex };
  }
  if (q.format === 'tf4') {
    const statements = q.statements ?? [];
    const answers = s.tfAnswers.map(parseBool);
    if (answers.length !== statements.length || answers.includes(undefined)) return null;
    return { statements: statements.map((st, i) => ({ ...st, answer: answers[i] === true })) };
  }
  if (q.format === 'match') {
    const { missing, ...match } = resolveMatch({ ...getMatchColumns(q), answer: s.answer });
    return missing ? null : { extraRights: undefined, rightOrder: undefined, ...match };
  }
  return s.answer ? { answer: s.answer, acceptedAnswers: buildAcceptedShortAnswers(s.answer) } : null;
}

/**
 * Điền đáp án và các tầng giải thích còn trống. Đáp án có sẵn và phần người dùng đã viết được
 * giữ nguyên; AI không ra đáp án thì trả lại câu như cũ.
 */
export function applyAiSolution(draft: ExamDraft, s: AiSolution): ExamDraft {
  const missing = isAnswerMissing(draft);
  const patch = missing ? toAnswerPatch(draft.question, s) : {};
  if (!patch) return draft;
  const question: ArenaQuestion = { ...draft.question, ...patch };
  if (question.explanation === NO_EXPLANATION && s.explanation) question.explanation = s.explanation;
  question.theoryCore ||= s.theoryCore || undefined;
  question.memoryHack ||= s.memoryHack || undefined;
  question.trapAlert ||= s.trapAlert || undefined;
  return missing
    ? { ...draft, question, answerMissing: false, answerByAi: true }
    : { ...draft, question };
}
