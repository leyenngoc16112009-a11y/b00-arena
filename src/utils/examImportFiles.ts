/** Phần nhập đề chỉ chạy trên trình duyệt: gắn ảnh vào câu, đoán môn. */
import type { ArenaQuestion, B00Subject } from '../types/b00';
import { loadExamImage, saveExamImageFromSource } from './examImages';
import { isImagePending, type ExamDraft } from './examImport';
import { normalizeSearchText } from './textHelpers';
import { extractImages, type QuestionFigureSource } from './vsatTextParser';

const SUBJECT_IN_NAME: [B00Subject, RegExp][] = [
  ['Toán học', /\btoan\b|math/],
  ['Hóa học', /\bhoa( hoc)?\b|chem/],
  ['Sinh học', /\bsinh( hoc)?\b|bio/],
];
const SUBJECT_WORDS: [B00Subject, RegExp][] = [
  ['Toán học', /ham so|dao ham|tich phan|xac suat|mat phang|phuong trinh|vecto|do thi|\\int|\\sqrt/g],
  ['Hóa học', /\bmol\b|dung dich|phan ung|ester|kim loai|\bacid\b|\bion\b|chat ran|hop chat|ket tua/g],
  ['Sinh học', /\bgene?\b|allele|quan the|te bao|\bnst\b|nhiem sac the|\bloai\b|sinh vat|dot bien|di truyen/g],
];

/** Tên file và tên đề đáng tin nhất; không có thì đếm từ khóa trong nội dung. */
export function guessExamSubject(name: string, content: string): B00Subject {
  const title = normalizeSearchText(name.replace(/[_-]+/g, ' '));
  const named = SUBJECT_IN_NAME.filter(([, re]) => re.test(title));
  if (named.length === 1) return named[0][0];
  const text = normalizeSearchText(content);
  const scores = SUBJECT_WORDS.map(([subject, re]) => ({
    subject,
    score: text.match(re)?.length ?? 0,
  }));
  return scores.reduce((best, s) => (s.score > best.score ? s : best)).subject;
}

/** Rút ký hiệu ảnh `![](...)` còn nằm trong chữ (AI trả về) thành danh sách ảnh của câu. */
function pullImageTokens(draft: ExamDraft): ExamDraft {
  const question: ArenaQuestion = { ...draft.question };
  const images = [...(draft.pendingImages?.question ?? [])];
  const passage = [...(draft.pendingImages?.passage ?? [])];
  const clean = (text: string) => {
    const got = extractImages(text);
    images.push(...got.images);
    return got.images.length > 0 || text.includes('![') ? got.text : text;
  };
  question.question = clean(question.question);
  if (question.passage) {
    const got = extractImages(question.passage);
    passage.push(...got.images);
    question.passage = got.text;
  }
  question.options = question.options?.map(clean);
  question.statements = question.statements?.map((s) => ({ ...s, text: clean(s.text) }));
  question.pairs = question.pairs?.map((p) => ({ left: clean(p.left), right: clean(p.right) }));
  return { ...draft, question, pendingImages: { question: images, passage } };
}

/**
 * Lưu ảnh của các câu vào IndexedDB và gắn id vào câu. `saved` nhớ ảnh đã lưu để ngữ liệu
 * dùng chung chỉ lưu một lần, kể cả khi đọc lại cùng tài liệu bằng AI.
 */
export async function attachDraftImages(
  drafts: ExamDraft[],
  documentImages: string[],
  saved: Map<string, string>
): Promise<{ drafts: ExamDraft[]; failed: number }> {
  const failed = new Set<string>();
  const toIds = async (sources: string[]): Promise<string[]> => {
    const ids: string[] = [];
    for (const raw of new Set(sources)) {
      const src = raw.startsWith('img:') ? (documentImages[Number(raw.slice(4))] ?? '') : raw;
      if (!src) continue;
      let id = saved.get(src);
      // Ảnh có thể đã bị gỡ trong bản xem trước
      if (id && !(await loadExamImage(id).catch(() => null))) id = undefined;
      if (!id && !failed.has(src)) {
        try {
          id = await saveExamImageFromSource(src);
          saved.set(src, id);
        } catch {
          failed.add(src);
        }
      }
      if (id) ids.push(id);
    }
    return ids;
  };

  const out: ExamDraft[] = [];
  for (const raw of drafts) {
    const { pendingImages, question, ...rest } = pullImageTokens(raw);
    const imageIds = await toIds(pendingImages?.question ?? []);
    const passageImageIds = await toIds(pendingImages?.passage ?? []);
    out.push({
      ...rest,
      question: {
        ...question,
        ...(imageIds.length > 0 ? { imageIds } : {}),
        ...(passageImageIds.length > 0 ? { passageImageIds } : {}),
      },
    });
  }
  return { drafts: out, failed: failed.size };
}

function getWords(text: string): Set<string> {
  return new Set(normalizeSearchText(text).match(/[a-z0-9]{2,}/g) ?? []);
}

function getDraftWords({ question: q }: ExamDraft): Set<string> {
  return getWords(
    [
      q.question,
      ...(q.options ?? []),
      ...(q.statements ?? []).map((s) => s.text),
      ...(q.pairs ?? []).flatMap((p) => [p.left, p.right]),
    ].join(' ')
  );
}

/**
 * Tìm câu trong file Word ứng với từng câu đang thiếu ảnh. Khớp theo số thứ tự; đề đánh số lại
 * ở mỗi phần thì có nhiều câu cùng số, khi đó chọn câu giống nội dung nhất. Bản xem trước có
 * nhiều đề thì chỉ ghép cho đề giống file Word nhất.
 */
export function matchDocumentFigures(
  drafts: ExamDraft[],
  figures: QuestionFigureSource[]
): Map<string, QuestionFigureSource> {
  const sources = figures.map((figure) => ({ figure, words: getWords(figure.text) }));
  const batches = new Map<string, { score: number; hits: [string, QuestionFigureSource][] }>();
  drafts.filter(isImagePending).forEach((d) => {
    const no = d.sourceNo ?? 0;
    const sameNo = sources.filter((s) => s.figure.no === no);
    const candidates = sameNo.length > 0 ? sameNo : sources.slice(no - 1, no);
    const words = getDraftWords(d);
    const best = candidates
      .map((s) => ({
        figure: s.figure,
        score: [...words].filter((w) => s.words.has(w)).length / Math.max(1, words.size),
      }))
      .sort((a, b) => b.score - a.score)[0];
    if (!best) return;
    const key = d.question.id.replace(/_\d+$/, '');
    const batch = batches.get(key) ?? { score: 0, hits: [] };
    batch.score += best.score;
    batch.hits.push([d.question.id, best.figure]);
    batches.set(key, batch);
  });
  const [closest] = [...batches.values()].sort(
    (a, b) => b.score / b.hits.length - a.score / a.hits.length
  );
  return new Map(closest?.hits ?? []);
}

export function collectImageIds(questions: ArenaQuestion[]): Set<string> {
  return new Set(questions.flatMap((q) => [...(q.imageIds ?? []), ...(q.passageImageIds ?? [])]));
}

/** Id do bộ nhập đề cấp có dạng `imp_<thời điểm>_<số thứ tự>`; sửa câu lỗi lưu sau vẫn về đúng chỗ. */
export function sortByImportOrder(questions: ArenaQuestion[]): ArenaQuestion[] {
  const parse = (id: string) => /^(imp_[^_]+)_(\d+)$/.exec(id);
  if (!questions.every((q) => parse(q.id))) return questions;
  return [...questions].sort((a, b) => {
    const [, batchA, noA] = parse(a.id) as RegExpExecArray;
    const [, batchB, noB] = parse(b.id) as RegExpExecArray;
    return batchA === batchB ? Number(noA) - Number(noB) : batchA < batchB ? -1 : 1;
  });
}
