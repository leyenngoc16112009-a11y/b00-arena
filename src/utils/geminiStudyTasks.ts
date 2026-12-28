/** Các tác vụ AI khi học: công thức, khái niệm, Phá án, khởi động não, bài giảng video/XPS và trang PDF. */
import type {
  ArenaQuestion,
  ArenaQuestionFormat,
  B00Subject,
  BrainWarmupQuestion,
  ConceptLookupResult,
  DetectiveCase,
  FormulaItem,
  MicroLessonNote5,
} from '../types/b00';
import { runGemini, runGeminiJson, type GeminiSchema } from './geminiClient';
import { ANSWER_FIELDS, INT, STR, STR_LIST, list, readAnswerFields, text } from './geminiTasks';

const UNICODE_RULE =
  'Dùng ký hiệu Unicode (x², H₂SO₄, →, ⇌, °, ≠, ≤, ≥), tuyệt đối không dùng LaTeX $...$.';

/** Object có mọi trường bắt buộc, model viết theo đúng thứ tự khai báo. */
function objectOf(properties: Record<string, GeminiSchema>): GeminiSchema {
  const names = Object.keys(properties);
  return { type: 'OBJECT', properties, propertyOrdering: names, required: names };
}

const CARDS: GeminiSchema = { type: 'ARRAY', items: objectOf({ front: STR, back: STR }) };

const lines = (...parts: (string | false)[]): string => parts.filter(Boolean).join('\n');
const record = (v: unknown): Record<string, unknown> => (v ?? {}) as Record<string, unknown>;
const texts = (v: unknown, max: number): string[] =>
  list(v).map(text).filter(Boolean).slice(0, max);

function readCards(v: unknown, max: number): { front: string; back: string }[] {
  return list(v)
    .map((c) => ({ front: text(record(c).front), back: text(record(c).back) }))
    .filter((c) => c.front && c.back)
    .slice(0, max);
}

/* ---------- Giải thích công thức ---------- */

export async function askFormulaExplanation(
  f: Pick<FormulaItem, 'name' | 'subject' | 'topic' | 'formula' | 'units' | 'trap'>
): Promise<{ text: string; model: string }> {
  return runGemini({
    parts: [
      {
        text: lines(
          'Giải thích bản chất khoa học thật dễ hiểu, súc tích chuẩn ôn thi THPTQG & VSAT khối B00 cho công thức sau:',
          `- Tên: ${f.name.slice(0, 200)} (${f.subject}${f.topic ? ` · ${f.topic.slice(0, 120)}` : ''})`,
          `- Công thức: ${f.formula.slice(0, 600)}`,
          Boolean(f.units) && `- Chú thích đơn vị: ${f.units.slice(0, 300)}`,
          Boolean(f.trap) && `- Bẫy đề thi: ${f.trap.slice(0, 300)}`,
          `Trình bày ngắn gọn đúng 3 mục. ${UNICODE_RULE}`,
          '1. Bản chất gốc: Tại sao lại có công thức/chỉ số này?',
          '2. Ví dụ số liệu áp dụng nhanh (1–2 dòng, có kết quả cụ thể).',
          '3. Cách nhận diện & né bẫy đề thi trong 10 giây.'
        ),
      },
    ],
    system:
      'Bạn là giáo viên luyện thi khối B00 (Toán, Hóa học, Sinh học lớp 12 GDPT 2018 & VSAT). Giải thích chính xác tuyệt đối, trực quan, ngắn gọn dưới 180 từ bằng tiếng Việt.',
  });
}

/* ---------- Tra khái niệm ---------- */

export async function askConceptLookup(input: {
  term: string;
  subject: B00Subject;
  contextTitle: string;
}): Promise<{ concept: ConceptLookupResult; model: string }> {
  const { subject } = input;
  const term = input.term.trim().slice(0, 120);
  const { data, model } = await runGeminiJson({
    parts: [
      {
        text: lines(
          `Giải nghĩa nhanh khái niệm/thuật ngữ "${term}" trong môn ${subject} lớp 12 (khối B00 THPTQG & VSAT).`,
          Boolean(input.contextTitle) && `Bối cảnh đang học: ${input.contextTitle.slice(0, 160)}.`,
          `${UNICODE_RULE} Ngắn gọn, súc tích để nạp trực tiếp làm thẻ Anki.`
        ),
      },
    ],
    system:
      'Bạn là trợ lý học thuật khối B00 (Toán, Hóa, Sinh 12). Trả về JSON chính xác gồm định nghĩa ngắn, công thức/cơ chế cốt lõi, bẫy đề thi và mặt trước/sau thẻ Anki.',
    schema: objectOf({
      term: STR,
      definition: STR,
      mechanism: STR,
      examTrap: STR,
      ankiFront: STR,
      ankiBack: STR,
    }),
  });
  const definition = text(data.definition);
  const mechanism = text(data.mechanism);
  const examTrap = text(data.examTrap);
  // Kết quả được lưu cache, nên không nhận bản trống
  if (!definition) throw new Error('AI chưa giải nghĩa được khái niệm này. Hãy thử lại.');
  return {
    concept: {
      term: text(data.term) || term,
      subject,
      definition,
      mechanism,
      examTrap,
      ankiFront: text(data.ankiFront) || `${term} (${subject})`,
      ankiBack:
        text(data.ankiBack) ||
        `${definition}\nCơ chế/Công thức: ${mechanism}\n⚠️ Bẫy đề thi: ${examTrap}`,
    },
    model,
  };
}

/* ---------- Phá án ---------- */

const CASE_BRIEFS: Record<B00Subject, string> = {
  'Sinh học':
    'ca bệnh di truyền / phả hệ / đột biến Operon Lac / thí nghiệm sinh học phân tử lớp 12',
  'Hóa học':
    'chuỗi phản ứng hữu cơ (ester/peptit) hoặc sơ đồ thí nghiệm pin điện hóa / điện phân / chuẩn độ lớp 12',
  'Toán học':
    'bài toán thực tế tối ưu đạo hàm / tích phân diện tích–thể tích / xác suất có điều kiện & công thức Bayes lớp 12',
};

export async function askDetectiveCase(
  subject: B00Subject,
  topic: string
): Promise<{ caseStudy: DetectiveCase; model: string }> {
  const focus = topic.trim().slice(0, 140);
  const { data, model } = await runGeminiJson({
    parts: [
      {
        text: lines(
          `Tạo 1 hồ sơ phá án khoa học thực tiễn chuẩn đề thi THPTQG 2025+ & VSAT khối B00 môn ${subject}.`,
          `Dạng bài ưu tiên: ${CASE_BRIEFS[subject]}.`,
          Boolean(focus) && `Chủ đề trọng tâm học sinh yêu cầu: ${focus}.`,
          'Yêu cầu nghiêm ngặt:',
          `- ${UNICODE_RULE}`,
          '- Đưa ra 3–4 dữ kiện định lượng rõ ràng trong mục clues.',
          '- Tạo đúng 3 câu hỏi suy luận nối tiếp nhau (steps), mỗi câu có đúng 4 đáp án (options), lời giải thích ngắn gọn (explain), chỉ số đáp án đúng (answer từ 0 đến 3) và chỉ ra bẫy đề thi (trap).',
          '- Kèm 3–4 thuật ngữ / khái niệm cốt lõi (keywords) để học sinh tra nhanh và lưu Anki.'
        ),
      },
    ],
    system:
      'Bạn là chuyên gia ra đề thi đánh giá năng lực VSAT & THPTQG khối B00 (Toán, Hóa học, Sinh học 12 GDPT 2018). Luôn đảm bảo số liệu tính toán chính xác 100% và trả về JSON hợp lệ theo schema.',
    schema: objectOf({
      title: STR,
      topicTag: STR,
      story: STR,
      clues: STR_LIST,
      keywords: STR_LIST,
      steps: {
        type: 'ARRAY',
        items: objectOf({ q: STR, options: STR_LIST, explain: STR, answer: INT, trap: STR }),
      },
    }),
  });

  const rawSteps = list(data.steps).slice(0, 4);
  const steps = rawSteps.flatMap((raw) => {
    const s = record(raw);
    const choice = readAnswerFields('mcq4', { options: s.options, correctIndex: s.answer });
    const q = text(s.q);
    if (!q || !choice) return [];
    return [
      {
        q,
        options: choice.options ?? [],
        answer: choice.correctIndex ?? 0,
        explain: text(s.explain),
        trap: text(s.trap) || 'Đọc kỹ dữ kiện và điều kiện bài toán.',
      },
    ];
  });
  const title = text(data.title);
  // Các bước nối tiếp nhau, nên hỏng một bước là hỏng cả hồ sơ
  if (!title || steps.length === 0 || steps.length < rawSteps.length) {
    throw new Error('AI chưa tạo đủ dữ liệu cho hồ sơ phá án. Hãy thử lại.');
  }
  return {
    caseStudy: {
      id: `ai_case_${Date.now()}`,
      subject,
      topicTag: text(data.topicTag) || focus || subject,
      title,
      story: text(data.story),
      clues: texts(data.clues, 6),
      keywords: texts(data.keywords, 5),
      steps,
      aiGenerated: true,
    },
    model,
  };
}

/* ---------- Khởi động não ---------- */

export async function askBrainWarmup(subject: B00Subject): Promise<BrainWarmupQuestion[]> {
  const { data } = await runGeminiJson({
    parts: [
      {
        text: lines(
          `Tạo ĐÚNG 3 câu hỏi phản xạ nhanh khởi động não (mỗi câu giải trong 20–30 giây) chuẩn chương trình lớp 12 GDPT 2018 thi THPTQG & VSAT khối B00 môn ${subject}.`,
          'Yêu cầu:',
          '- Mỗi câu xoáy vào 1 kiến thức nền tảng hoặc bẫy lý thuyết cực hay gặp.',
          '- Có đúng 4 phương án ngắn gọn (options), giải thích siêu gọn 1–2 dòng (explain), chỉ số đáp án đúng (correctIndex từ 0 đến 3) và chỉ ra bẫy đề (trap).',
          `- ${UNICODE_RULE}`
        ),
      },
    ],
    system:
      'Bạn là huấn luyện viên phản xạ nhanh khối B00 (Toán, Hóa học, Sinh học 12). Trả về đúng JSON { "items": [...] } gồm 3 câu phản xạ siêu sắc, chính xác 100%.',
    schema: objectOf({
      items: {
        type: 'ARRAY',
        items: objectOf({
          question: STR,
          options: STR_LIST,
          explain: STR,
          correctIndex: INT,
          trap: STR,
        }),
      },
    }),
  });
  const ts = Date.now();
  const items = list(data.items)
    .slice(0, 3)
    .flatMap((raw, idx) => {
      const it = record(raw);
      const choice = readAnswerFields('mcq4', it);
      const question = text(it.question);
      if (!question || !choice) return [];
      return [
        {
          id: `warmup_${ts}_${idx}`,
          subject,
          question,
          options: choice.options ?? [],
          correctIndex: choice.correctIndex ?? 0,
          explain: text(it.explain),
          trap: text(it.trap) || 'Đọc kỹ từ khóa điều kiện bài toán.',
        },
      ];
    });
  if (items.length === 0) throw new Error('AI chưa tạo được câu phản xạ hợp lệ. Hãy thử lại.');
  return items;
}

/* ---------- Note 5 tầng & Anki từ video / khóa XPS ---------- */

export async function askLessonSummary(input: {
  subject: B00Subject;
  topic: string;
  lessonTitle: string;
  videoTitle: string;
  channelTitle: string;
  videoDescription?: string;
  extraTranscript: string;
}): Promise<{
  note5: MicroLessonNote5;
  ankiCards: { front: string; back: string }[];
  model: string;
}> {
  const videoTitle = input.videoTitle.trim().slice(0, 200);
  const channel = input.channelTitle.trim().slice(0, 120);
  const description = (input.videoDescription ?? '').trim().slice(0, 1800);
  const transcript = input.extraTranscript.trim().slice(0, 2600);

  const { data, model } = await runGeminiJson({
    parts: [
      {
        text: lines(
          `Hãy đóng gói bài giảng môn ${input.subject} (Chuyên đề: ${input.topic.slice(0, 160)} | Bài: ${input.lessonTitle.slice(0, 200)}) chuẩn ôn thi THPTQG 2025+ & VSAT khối B00 thành 2 phần JSON:`,
          Boolean(videoTitle) && `- Tiêu đề Video đang học: ${videoTitle}`,
          Boolean(channel) && `- Kênh giảng dạy: ${channel}`,
          Boolean(description) && `- Mô tả từ YouTube:\n${description}`,
          Boolean(transcript) && `- Nội dung phụ đề / ghi chú học sinh dán thêm:\n${transcript}`,
          'YÊU CẦU BẮT BUỘC:',
          '1) Phần note5 gồm đúng 5 tầng:',
          '   - overview: (1) Bức tranh tổng quan & Bản chất cốt lõi.',
          '   - mechanism: (2) Cơ chế / Quy luật & Công thức trọng tâm.',
          '   - problemTypes: (3) Phân dạng bài tập & Phương pháp giải nhanh.',
          '   - examTraps: (4) Các bẫy lý thuyết / tính toán hay gặp trong đề THPTQG / VSAT.',
          '   - threeLineTakeaway: (5) Tóm tắt đúng 3 dòng chốt hạ dễ thuộc.',
          `   * QUAN TRỌNG: Trong CẢ 5 tầng, hãy bọc các từ khóa cốt lõi, con số quan trọng và công thức bằng cặp thẻ <strong>...</strong> (chỉ dùng thẻ <strong>, không dùng HTML khác) để tính năng "👁️ Che từ khóa ôn bài" hoạt động ngay lập tức. ${UNICODE_RULE}`,
          '2) Phần ankiCards: tạo 6 thẻ Anki chất lượng cao (tối thiểu 5, tối đa 8 thẻ) gồm front (câu hỏi / khái niệm ngắn gọn) và back (bản chất, công thức & bẫy đề thi ngắn gọn, không dùng HTML).'
        ),
      },
    ],
    system:
      'Bạn là giáo viên luyện thi khối B00 (Toán, Hóa học, Sinh học 12 GDPT 2018 & VSAT). Soạn Note 5 tầng chuẩn xác, súc tích, bọc từ khóa trọng tâm trong thẻ <strong>...</strong> và sinh 5-8 thẻ Anki siêu chất lượng dưới dạng JSON hợp lệ.',
    schema: objectOf({
      note5: objectOf({
        overview: STR,
        mechanism: STR,
        problemTypes: STR,
        examTraps: STR,
        threeLineTakeaway: STR,
      }),
      ankiCards: CARDS,
    }),
  });

  const raw = record(data.note5);
  const layers = {
    overview: text(raw.overview),
    mechanism: text(raw.mechanism),
    problemTypes: text(raw.problemTypes),
    examTraps: text(raw.examTraps),
    threeLineTakeaway: text(raw.threeLineTakeaway),
  };
  // Note mới có thể ghi đè note cũ, nên thiếu tầng nào cũng không nhận
  if (Object.values(layers).some((v) => !v)) {
    throw new Error('AI chưa trả về đầy đủ Note 5 tầng. Hãy thử lại.');
  }
  return {
    note5: {
      ...layers,
      videoTitle: videoTitle || undefined,
      updatedAt: new Date().toLocaleString('vi-VN'),
    },
    ankiCards: readCards(data.ankiCards, 8),
    model,
  };
}

/* ---------- 5 câu luyện tập cho bài đang học ---------- */

const LESSON_FORMAT_RULES: Record<'all' | ArenaQuestionFormat, string> = {
  all: 'Tạo đúng 5 câu hỏi kết hợp đủ 4 dạng chuẩn B00: 2 câu mcq4 (options gồm 4 phương án, correctIndex 0..3), 1 câu tf4 (statements gồm 4 mệnh đề { text, answer }), 1 câu match (VSAT, pairs gồm 4 cặp { left, right }), 1 câu short (điền số, có answer và acceptedAnswers). Mỗi câu chỉ điền trường đáp án của đúng dạng đó.',
  mcq4: 'Tạo đúng 5 câu hỏi dạng mcq4 (mỗi câu có 4 phương án options và correctIndex 0..3).',
  tf4: 'Tạo đúng 5 câu hỏi dạng tf4 (mỗi câu có đúng 4 mệnh đề statements { text, answer: boolean }).',
  match:
    'Tạo đúng 5 câu hỏi dạng match chuẩn VSAT (mỗi câu có đúng 4 cặp pairs { left, right }).',
  short:
    'Tạo đúng 5 câu hỏi dạng short trả lời ngắn điền số (mỗi câu có answer và acceptedAnswers gồm cả dấu . và ,).',
};

export async function askLessonQuestions(input: {
  subject: B00Subject;
  topic: string;
  lessonTitle: string;
  format: 'all' | ArenaQuestionFormat;
  noteSummary: string;
}): Promise<ArenaQuestion[]> {
  const { subject, format: target } = input;
  const topic = input.topic.trim().slice(0, 140) || subject;
  const formats = Object.keys(ANSWER_FIELDS) as ArenaQuestionFormat[];
  const answerFields =
    target === 'all'
      ? Object.assign({}, ...formats.map((f) => ANSWER_FIELDS[f]))
      : ANSWER_FIELDS[target];
  const answerNames = Object.keys(answerFields);

  const { data } = await runGeminiJson({
    parts: [
      {
        text: lines(
          'Soạn đúng 5 câu hỏi luyện tập chất lượng cao chuẩn THPTQG 2025+ & VSAT khối B00 cho bài học:',
          `- Môn: ${subject} | Chuyên đề: ${topic} | Bài: ${input.lessonTitle.slice(0, 180)}`,
          Boolean(input.noteSummary) && `- Trọng tâm vừa học: ${input.noteSummary.slice(0, 900)}`,
          `- ${LESSON_FORMAT_RULES[target]}`,
          '- Đảm bảo đáp án chính xác tuyệt đối 100%, lời giải ngắn gọn chỉ rõ bẫy đề thi.',
          `- ${UNICODE_RULE}`
        ),
      },
    ],
    system:
      'Bạn là chuyên gia ra đề thi THPTQG 2025+ & VSAT khối B00 (Toán, Hóa học, Sinh học 12). Chỉ trả về JSON hợp lệ { "items": [...] } gồm đúng 5 câu hỏi chuẩn xác.',
    schema: objectOf({
      items: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            exam: { type: 'STRING', enum: ['THPTQG', 'VSAT'] },
            format: { type: 'STRING', enum: target === 'all' ? formats : [target] },
            question: STR,
            explanation: STR,
            hint: STR,
            ...answerFields,
          },
          // Giải xong rồi mới ghi đáp án; `options` là đề bài nên đứng trước
          propertyOrdering: [
            'exam',
            'format',
            'question',
            ...answerNames.filter((k) => k === 'options'),
            'explanation',
            ...answerNames.filter((k) => k !== 'options'),
            'hint',
          ],
          required: [
            'exam',
            'format',
            'question',
            'explanation',
            'hint',
            ...(target === 'all' ? [] : answerNames),
          ],
        },
      },
    }),
  });

  const ts = Date.now();
  const items = list(data.items)
    .slice(0, 5)
    .flatMap((raw, idx): ArenaQuestion[] => {
      const it = record(raw);
      const format = target === 'all' ? formats.find((f) => f === it.format) : target;
      const question = text(it.question);
      const answer = format && readAnswerFields(format, it);
      if (!format || !question || !answer) return [];
      return [
        {
          id: `micro_q_${ts}_${idx}`,
          exam: format === 'match' || it.exam === 'VSAT' ? 'VSAT' : 'THPTQG',
          subject,
          topic,
          format,
          question,
          hint: text(it.hint) || 'Đối chiếu lại Note 5 tầng vừa học.',
          explanation: text(it.explanation) || 'Xem lại bản chất & bẫy đề thi.',
          formulaHintQuery: topic.slice(0, 40),
          ...answer,
        },
      ];
    });
  if (items.length === 0) {
    throw new Error('AI chưa tạo được câu hỏi hợp lệ cho bài học này. Hãy thử lại.');
  }
  return items;
}

/* ---------- Trang PDF ---------- */

interface PdfPageInput {
  subject: B00Subject;
  title: string;
  page: number;
  text: string;
}

const quotePage = (input: PdfPageInput): string =>
  lines(
    `Nội dung trích từ trang ${input.page}:`,
    '"""',
    input.text.trim().slice(0, 7000),
    '"""',
    'Yêu cầu:',
    `- ${UNICODE_RULE}`
  );

export async function askPdfPageSummary(input: PdfPageInput) {
  const { data, model } = await runGeminiJson({
    parts: [
      {
        text: lines(
          `Hãy tóm tắt cô đọng chuẩn ôn thi THPTQG & VSAT khối B00 (môn ${input.subject}) cho trang ${input.page} của tài liệu "${input.title.slice(0, 160)}".`,
          quotePage(input),
          '- Tóm tắt đúng bản chất trong 3–5 gạch đầu dòng (keyPoints), chỉ ra 1–2 bẫy đề thi dễ sai nhất từ nội dung trang này (examTraps), rút ra 2–4 từ khóa cốt lõi (keywords), và tạo sẵn 2–3 thẻ Anki (ankiCards: front, back) để học sinh nạp 1 chạm.'
        ),
      },
    ],
    system:
      'Bạn là giáo viên luyện thi khối B00 (Toán, Hóa học, Sinh học 12 GDPT 2018 & VSAT). Tóm tắt siêu súc tích, chuẩn xác 100%, trả về JSON hợp lệ theo schema.',
    schema: objectOf({
      headline: STR,
      keyPoints: STR_LIST,
      examTraps: STR,
      keywords: STR_LIST,
      ankiCards: CARDS,
    }),
  });
  const keyPoints = texts(data.keyPoints, 6);
  if (keyPoints.length === 0) throw new Error('AI chưa tóm tắt được trang này. Hãy thử lại.');
  return {
    headline: text(data.headline) || `Tóm tắt trang ${input.page}`,
    keyPoints,
    examTraps: text(data.examTraps),
    keywords: texts(data.keywords, 6),
    ankiCards: readCards(data.ankiCards, 5),
    model,
  };
}

export async function askPdfPageQuiz(input: PdfPageInput): Promise<ArenaQuestion[]> {
  const { data } = await runGeminiJson({
    parts: [
      {
        text: lines(
          `Dựa trực tiếp vào nội dung trang ${input.page} của tài liệu "${input.title.slice(0, 160)}" (môn ${input.subject}), tạo ĐÚNG 3 câu hỏi trắc nghiệm ôn tập chuẩn THPTQG & VSAT khối B00.`,
          quotePage(input),
          '- Mỗi câu kiểm tra đúng kiến thức / công thức / dữ kiện xuất hiện ở trang này, tránh hỏi lan man ngoài trang.',
          '- Mỗi câu có: question, options (đúng 4 phương án), explanation (giải thích chính xác + chỉ ra bẫy đề), correctIndex (0..3), hint (gợi ý ngắn).'
        ),
      },
    ],
    system:
      'Bạn là chuyên gia biên soạn câu hỏi ôn tập khối B00 (Toán, Hóa học, Sinh học 12). Trả về JSON { "items": [...] } gồm đúng 3 câu trắc nghiệm chính xác 100%.',
    schema: objectOf({
      items: {
        type: 'ARRAY',
        items: objectOf({
          question: STR,
          options: STR_LIST,
          explanation: STR,
          correctIndex: INT,
          hint: STR,
        }),
      },
    }),
  });
  const ts = Date.now();
  const items = list(data.items)
    .slice(0, 3)
    .flatMap((raw, idx): ArenaQuestion[] => {
      const it = record(raw);
      const question = text(it.question);
      const answer = readAnswerFields('mcq4', it);
      if (!question || !answer) return [];
      return [
        {
          id: `pdfq_${ts}_${idx}`,
          exam: 'THPTQG',
          subject: input.subject,
          topic: `${input.title.slice(0, 60)} (Tr.${input.page})`,
          format: 'mcq4',
          question,
          hint: text(it.hint) || 'Xem lại dữ kiện chính trên trang PDF đang mở.',
          explanation: text(it.explanation),
          ...answer,
        },
      ];
    });
  if (items.length === 0) {
    throw new Error('AI chưa tạo được câu hỏi ôn tập từ trang này. Hãy thử lại.');
  }
  return items;
}
