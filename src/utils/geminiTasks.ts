/** Các tác vụ AI ngắn của Đấu trường, Đúc kết đề và Feynman. */
import type { ArenaQuestion, B00Subject, QuestionLayers } from '../types/b00';
import { buildAcceptedShortAnswers } from './examImport';
import { runGemini, runGeminiJson, type GeminiPart, type GeminiSchema } from './geminiClient';

const TEACHER =
  'Bạn là giáo viên luyện thi khối B00. Chính xác tuyệt đối, ngắn gọn, chỉ trả về JSON theo schema.';
export const FORMULA_RULE =
  'Công thức Toán viết LaTeX trong $...$ với dấu gạch chéo ngược viết đôi trong JSON; công thức hóa học dùng Unicode.';

export const STR: GeminiSchema = { type: 'STRING' };
export const STR_LIST: GeminiSchema = { type: 'ARRAY', items: STR };
export const INT: GeminiSchema = { type: 'INTEGER' };

export const text = (v: unknown): string => String(v ?? '').trim();
export const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/* ---------- Feynman & Hỏi đáp trọng tâm ---------- */

const PERSONAS: Record<string, string> = {
  clueless:
    'Đóng vai "Bạn Ngáo Ngơ" mới học lớp 12, hỏi ngược lại thật ngây thơ và đời thường để học sinh tự giảng lại bản chất dễ hiểu nhất.',
  exam_pro:
    'Đóng vai giám khảo VSAT/THPTQG chấm chặt câu chữ, chỉ rõ lỗi diễn đạt hoặc lỗ hổng tư duy.',
  clinical:
    'Đóng vai bác sĩ/kỹ sư ứng dụng khối B00, liên hệ kiến thức với thực tiễn y sinh hoặc phòng thí nghiệm.',
};
const DEFAULT_PERSONA =
  'Đóng vai thợ săn bẫy đề thi THPTQG & VSAT, chuyên đặt câu hỏi ngắn xoáy thẳng vào bản chất và bẫy đề kinh điển.';

const MODES = {
  feynman:
    'Chế độ FEYNMAN ("Bạn Ngáo Ngơ"): Chấm độ dễ hiểu & chính xác lời giảng của học sinh (/10), chỉ ra 1 lỗ hổng nhỏ nhất nếu có, rồi hỏi ngược lại đúng 1 câu ngây thơ để đào sâu bản chất.',
  core_qa:
    'Chế độ HỎI ĐÁP TRỌNG TÂM (không bắt học sinh viết dài dòng): Nếu học sinh vừa trả lời, chấm nhanh Đúng/Chưa đủ trong 1–2 dòng + chốt 1 Key Rule chống bẫy đề thi, rồi chủ động đặt ngay ĐÚNG 1 câu hỏi ngắn (1–2 câu) xoáy vào bản chất hoặc bẫy đề thi tiếp theo.',
};

export async function askFeynmanCoach(input: {
  mode: 'core_qa' | 'feynman';
  subject: B00Subject;
  topic: string;
  persona: string;
  message: string;
  history: { role: 'user' | 'assistant'; text: string }[];
}): Promise<string> {
  const history = input.history
    .slice(-6)
    .map((m) => `- ${m.role === 'user' ? 'Học sinh' : 'Gia sư'}: ${m.text.slice(0, 400)}`);
  const reply = await runGemini({
    parts: [
      {
        text: [
          ...(history.length > 0 ? ['Lịch sử gần nhất:', ...history] : []),
          `Môn: ${input.subject} | Chuyên đề: ${input.topic}`,
          `Học sinh vừa nhắn: ${input.message.slice(0, 900)}`,
        ].join('\n'),
      },
    ],
    system: `${PERSONAS[input.persona] ?? DEFAULT_PERSONA} ${MODES[input.mode]} Trả lời bằng tiếng Việt súc tích dưới 140 từ, dùng ký hiệu Unicode (x², H₂SO₄, →, ⇌), tuyệt đối không dùng LaTeX $...$.`,
  });
  return reply.text;
}

/* ---------- Đúc kết đề ---------- */

export async function askExamTakeaways(summary: object): Promise<string[]> {
  const { data } = await runGeminiJson({
    parts: [
      {
        text: [
          'Dưới đây là kết quả một đề V-SAT (thang 150) và các câu học sinh mất điểm, kèm chuyên đề, phần sai và nguyên nhân tự gắn.',
          'Viết 3 đến 5 bài học (takeaways) bằng tiếng Việt để học sinh không lặp lại lỗi ở đề sau:',
          '- Mỗi bài học 1–2 câu, nêu đúng kiến thức hoặc bẫy cụ thể trong các câu này và việc cần làm. Nhắc số câu liên quan.',
          '- Ưu tiên chuyên đề mất nhiều điểm nhất và lỗi lặp lại. Phần Đúng/Sai: sai 1 ý mất 3 trên 6 điểm.',
          '- Không khuyên chung chung kiểu "cần ôn kỹ hơn", không bịa câu không có trong dữ liệu.',
          FORMULA_RULE,
          '',
          JSON.stringify(summary).slice(0, 24_000),
        ].join('\n'),
      },
    ],
    system: TEACHER,
    schema: { type: 'OBJECT', properties: { takeaways: STR_LIST }, required: ['takeaways'] },
  });
  const takeaways = list(data.takeaways).map(text).filter(Boolean).slice(0, 5);
  if (takeaways.length === 0) throw new Error('AI chưa đúc kết được bài học. Hãy thử lại.');
  return takeaways;
}

/* ---------- 4 tầng giải thích cho câu đã có đáp án ---------- */

export async function askQuestionLayers(
  q: ArenaQuestion,
  images: GeminiPart[]
): Promise<QuestionLayers> {
  // Đủ dữ kiện và đáp án thì AI mới chỉ đúng bẫy, không phải đoán
  const context = JSON.stringify({
    subject: q.subject,
    topic: q.topic,
    passage: q.passage,
    question: q.question,
    options: q.options,
    correctIndex: q.correctIndex,
    statements: q.statements,
    pairs: q.pairs,
    distractors: q.extraRights,
    answer: q.answer,
    explanation: q.explanation,
  }).slice(0, 8000);

  const { data } = await runGeminiJson({
    parts: [
      ...images,
      {
        text: [
          'Dựa vào câu hỏi và đáp án đúng dưới đây (correctIndex tính từ 0), viết 4 phần bằng tiếng Việt:',
          '- detailed_solution: lời giải chi tiết từng bước ngắn gọn dẫn tới đúng đáp án đã cho. Câu Đúng/Sai giải thích từng ý a, b, c, d; câu ghép nối giải thích từng cặp. Mỗi bước một dòng. Nếu thấy đáp án đã cho mâu thuẫn với phép giải, nói rõ ở dòng đầu.',
          '- theory_core: nguyên lý hoặc công thức gốc áp dụng cho câu này, 1–3 câu.',
          '- memory_hack: mẹo nhớ nhanh (câu vần, quy tắc, liên tưởng), tối đa 2 câu, phải đúng kiến thức.',
          '- trap_alert: lỗi sai thí sinh hay mắc nhất ở đúng câu này (đơn vị, phủ định, điều kiện, ngoại lệ) và cách né, tối đa 2 câu. Viết HOA 1–3 từ khóa của bẫy.',
          FORMULA_RULE,
          '',
          context,
        ].join('\n'),
      },
    ],
    system: TEACHER,
    schema: {
      type: 'OBJECT',
      properties: { detailed_solution: STR, theory_core: STR, memory_hack: STR, trap_alert: STR },
      propertyOrdering: ['detailed_solution', 'theory_core', 'memory_hack', 'trap_alert'],
      required: ['detailed_solution', 'theory_core', 'memory_hack', 'trap_alert'],
    },
  });
  const layers = {
    detailedSolution: text(data.detailed_solution),
    theoryCore: text(data.theory_core),
    memoryHack: text(data.memory_hack),
    trapAlert: text(data.trap_alert),
  };
  if (!layers.memoryHack || !layers.trapAlert) {
    throw new Error('AI chưa tạo đủ Hack nhớ và Bẫy. Hãy thử lại.');
  }
  return layers;
}

/* ---------- Câu biến thể cùng bẫy ---------- */

export type VariantSource = Pick<ArenaQuestion, 'subject' | 'topic' | 'format' | 'question'> &
  Partial<Pick<ArenaQuestion, 'exam' | 'explanation' | 'formulaHintQuery'>>;

const VARIANT_FORMAT_RULES: Record<ArenaQuestion['format'], string> = {
  mcq4: 'Giữ nguyên dạng mcq4: gồm options (đúng 4 phương án) và correctIndex (0..3).',
  tf4: 'Giữ nguyên dạng tf4: gồm statements (đúng 4 mệnh đề, không ghi a), b), c), d) ở đầu, kèm answer true/false).',
  match: 'Giữ nguyên dạng match (VSAT): gồm pairs (đúng 4 cặp { left, right }).',
  short:
    'Giữ nguyên dạng short (Trả lời ngắn): gồm answer (1 giá trị số rút gọn) và acceptedAnswers.',
};

/** Schema trường đáp án của từng dạng câu. */
export const ANSWER_FIELDS: Record<ArenaQuestion['format'], Record<string, GeminiSchema>> = {
  mcq4: { options: STR_LIST, correctIndex: INT },
  tf4: {
    statements: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { text: STR, answer: { type: 'BOOLEAN' } },
        required: ['text', 'answer'],
      },
    },
  },
  match: {
    pairs: {
      type: 'ARRAY',
      items: { type: 'OBJECT', properties: { left: STR, right: STR }, required: ['left', 'right'] },
    },
  },
  short: { answer: STR, acceptedAnswers: STR_LIST },
};

/** Đọc trường đáp án AI trả về; thiếu hoặc sai thì trả `null` chứ không đoán đáp án. */
export function readAnswerFields(
  format: ArenaQuestion['format'],
  data: Record<string, unknown>
): Partial<ArenaQuestion> | null {
  if (format === 'mcq4') {
    const options = list(data.options).map(text).slice(0, 4);
    const correctIndex = Number(data.correctIndex ?? NaN);
    return options.length === 4 && options.every(Boolean) && [0, 1, 2, 3].includes(correctIndex)
      ? { options, correctIndex }
      : null;
  }
  if (format === 'tf4') {
    const statements = list(data.statements)
      .slice(0, 4)
      .map((s) => {
        const o = (s ?? {}) as Record<string, unknown>;
        return { text: text(o.text), answer: o.answer === true };
      });
    return statements.length === 4 && statements.every((s) => s.text) ? { statements } : null;
  }
  if (format === 'match') {
    const pairs = list(data.pairs)
      .slice(0, 6)
      .map((p) => {
        const o = (p ?? {}) as Record<string, unknown>;
        return { left: text(o.left), right: text(o.right) };
      });
    return pairs.length >= 2 && pairs.every((p) => p.left && p.right) ? { pairs } : null;
  }
  const answer = text(data.answer);
  return answer
    ? { answer, acceptedAnswers: buildAcceptedShortAnswers(answer, data.acceptedAnswers) }
    : null;
}

export async function askVariantQuestion(src: VariantSource): Promise<ArenaQuestion> {
  const original = src.question.trim().slice(0, 600);
  if (!original) throw new Error('Thiếu nội dung câu gốc để tạo câu biến thể.');
  const { format, subject } = src;
  const exam = src.exam ?? 'THPTQG';
  const topic = (src.topic || subject).slice(0, 120);
  const trap = (src.explanation ?? '').trim().slice(0, 500);
  const fields = ANSWER_FIELDS[format];

  const { data } = await runGeminiJson({
    parts: [
      {
        text: [
          `Tạo ĐÚNG 1 câu hỏi biến thể MỚI hoàn toàn cho khối B00 môn ${subject} (${exam}, chuyên đề: ${topic}).`,
          `Câu học sinh vừa làm sai: "${original}"`,
          ...(trap ? [`Bẫy kiến thức / lời giải gốc cần giữ nguyên bản chất: "${trap}"`] : []),
          'Yêu cầu nghiêm ngặt:',
          `- ${VARIANT_FORMAT_RULES[format]}`,
          '- GIỮ NGUYÊN cái bẫy tư duy cốt lõi của câu gốc nhưng BẮT BUỘC đổi số liệu, hợp chất, hoặc bối cảnh thực tiễn để học sinh không thể học vẹt đáp án cũ.',
          '- Kiểm tra tính toán 2 lần để đảm bảo đáp án chính xác 100%.',
          '- Dùng ký hiệu Unicode (x², H₂SO₄, →, ⇌, °), tuyệt đối không dùng LaTeX $...$.',
        ].join('\n'),
      },
    ],
    system:
      'Bạn là chuyên gia biên soạn câu hỏi biến thể luyện bẫy thi THPTQG 2025+ & VSAT khối B00 (Toán, Hóa, Sinh 12). Trả về đúng 1 object JSON hợp lệ theo schema.',
    schema: {
      type: 'OBJECT',
      properties: { passage: STR, question: STR, explanation: STR, hint: STR, ...fields },
      // Giải xong rồi mới ghi đáp án; `options` là đề bài nên đứng trước
      propertyOrdering: [
        'passage',
        'question',
        ...(format === 'mcq4' ? ['options'] : []),
        'explanation',
        ...Object.keys(fields).filter((k) => k !== 'options'),
        'hint',
      ],
      required: ['question', 'explanation', 'hint', ...Object.keys(fields)],
    },
  });

  const question = text(data.question);
  const answerFields = readAnswerFields(format, data);
  if (!question || !answerFields) {
    throw new Error('AI chưa tạo đủ dữ liệu cho câu biến thể. Hãy thử lại.');
  }
  const variant: ArenaQuestion = {
    id: `var_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    exam,
    subject,
    topic,
    format,
    question,
    hint: text(data.hint) || 'Chú ý tránh lặp lại bẫy tư duy của câu gốc.',
    explanation: text(data.explanation),
    formulaHintQuery: (src.formulaHintQuery || topic).slice(0, 40),
    isVariant: true,
    ...answerFields,
  };
  if (text(data.passage)) variant.passage = text(data.passage);
  return variant;
}
