/** Tách ảnh nhúng trong file .docx gốc và ghép vào đúng câu của đề đã có. */
import type { ArenaQuestion } from '../types/b00';
import { readDocx } from './examDocument';
import { compressExamImage } from './examImages';
import { normalizeSearchText } from './textHelpers';
import { scanDocumentImages, type DocumentImage, type DocumentQuestion } from './vsatTextParser';

/** Nơi gắn ảnh: `q:<id câu>`, `p:<passageGroup>`, hoặc rỗng là bỏ qua. */
export type ImageTarget = string;

export interface DocxImage {
  /** Ảnh đã nén. */
  blob: Blob;
  /** Nơi dò được theo số câu; rỗng khi không có. */
  target: ImageTarget;
  /** Số câu đọc được trong file Word. */
  no?: number;
  inSolution: boolean;
}

export interface DocxImages {
  images: DocxImage[];
  /** Số hình WMF/EMF không hiển thị được trên web, và các câu chứa chúng. */
  unsupported: number;
  unsupportedNos: number[];
}

export interface ImageProposal {
  target: ImageTarget;
  /** Vì sao chọn hoặc bỏ qua, hiện cạnh ảnh để người dùng kiểm tra. */
  reason: string;
}

const questionTarget = (q: ArenaQuestion): ImageTarget => `q:${q.id}`;
const passageTarget = (group: string): ImageTarget => `p:${group}`;

function getWords(text: string): Set<string> {
  return new Set(normalizeSearchText(text).match(/[a-z0-9]{2,}/g) ?? []);
}

function getQuestionWords(q: ArenaQuestion): Set<string> {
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
 * Tìm câu của đề ứng với từng câu trong file Word. Số câu là duy nhất ở cả hai bên thì khớp theo
 * số; đề đánh số lại ở mỗi phần thì chọn câu giống nội dung nhất trong các câu cùng số hoặc
 * cùng vị trí.
 */
function linkQuestions(
  sources: DocumentQuestion[],
  questions: ArenaQuestion[]
): (ArenaQuestion | undefined)[] {
  const noOf = (q: ArenaQuestion, i: number) => q.sourceNo ?? i + 1;
  return sources.map((source, at) => {
    const sameNo = questions.filter((q, i) => noOf(q, i) === source.no);
    const repeated = sources.filter((s) => s.no === source.no).length > 1;
    if (!repeated && sameNo.length <= 1) return sameNo[0];
    const words = getWords(source.text);
    const score = (q: ArenaQuestion) => {
      const own = [...getQuestionWords(q)];
      return own.filter((w) => words.has(w)).length / Math.max(1, own.length);
    };
    const nearby = questions[at];
    const candidates = new Set([...(nearby ? [nearby] : []), ...sameNo]);
    return [...candidates].sort((a, b) => score(b) - score(a))[0];
  });
}

function getPassages(questions: ArenaQuestion[]): Map<string, string> {
  return new Map(
    questions.flatMap((q) =>
      q.passageGroup && q.passage ? [[q.passageGroup, q.passage] as const] : []
    )
  );
}

function resolveTarget(
  image: DocumentImage,
  links: (ArenaQuestion | undefined)[],
  sources: DocumentQuestion[]
): ImageTarget {
  if (image.passageKey) return passageTarget(image.passageKey);
  if (image.range) {
    // Đề đánh số lại ở mỗi phần: chỉ xét các câu đứng sau ngữ liệu
    const { from, to, next } = image.range;
    const inRange = links.filter(
      (_, i) => i >= next && sources[i].no >= from && sources[i].no <= to
    );
    const linked = inRange.filter((q) => q !== undefined);
    const group = linked.find((q) => q.passageGroup)?.passageGroup;
    if (group) return passageTarget(group);
    return linked[0] ? questionTarget(linked[0]) : '';
  }
  const question = image.question === undefined ? undefined : links[image.question];
  return question ? questionTarget(question) : '';
}

export async function readDocxImages(file: File, questions: ArenaQuestion[]): Promise<DocxImages> {
  const doc = await readDocx(file);
  const scan = scanDocumentImages(doc.lines, getPassages(questions));
  const links = linkQuestions(scan.questions, questions);
  const images: DocxImage[] = [];
  const unsupportedNos = new Set<number>();
  const compress = async (src: string) =>
    compressExamImage(await (await fetch(src)).blob(), true);
  for (const found of scan.images) {
    const no =
      found.range?.from ??
      (found.question === undefined ? undefined : scan.questions[found.question].no);
    if (!found.src.startsWith('img:')) {
      if (no !== undefined && !found.inSolution) unsupportedNos.add(no);
      continue;
    }
    images.push({
      blob: await compress(doc.images[Number(found.src.slice(4))]),
      target: resolveTarget(found, links, scan.questions),
      no,
      inSolution: found.inSolution,
    });
  }
  for (const src of doc.looseImages ?? []) {
    images.push({ blob: await compress(src), target: '', inSolution: false });
  }
  return { images, unsupported: doc.unsupportedImages, unsupportedNos: [...unsupportedNos] };
}

function isOccupied(target: ImageTarget, questions: ArenaQuestion[]): boolean {
  return questions.some(
    (q) =>
      (target === questionTarget(q) && q.imageIds?.length) ||
      (q.passageGroup && target === passageTarget(q.passageGroup) && q.passageImageIds?.length)
  );
}

/**
 * Tầng 1: theo số câu dò được. Tầng 2: ảnh không dò được số câu thì ghép lần lượt vào các câu
 * `hasImage` còn thiếu ảnh. `replace` nghĩa là ảnh đang có sẽ bị gỡ, nên coi như đề chưa có ảnh.
 */
export function proposeTargets(
  images: DocxImage[],
  questions: ArenaQuestion[],
  replace: boolean
): ImageProposal[] {
  const usable = (img: DocxImage) =>
    img.target !== '' && !img.inSolution && (replace || !isOccupied(img.target, questions));
  const taken = new Set(images.filter(usable).map((img) => img.target));
  const waiting = questions.filter(
    (q) =>
      q.hasImage &&
      !taken.has(questionTarget(q)) &&
      !(q.passageGroup && taken.has(passageTarget(q.passageGroup))) &&
      (replace || (!q.imageIds?.length && !q.passageImageIds?.length))
  );
  return images.map((img): ImageProposal => {
    const where = img.no === undefined ? '' : ` câu ${img.no}`;
    if (img.inSolution) {
      return { target: '', reason: `Nằm trong đáp án, lời giải${where} nên không gắn vào đề bài.` };
    }
    if (usable(img) && img.target.startsWith('p:')) {
      return { target: img.target, reason: 'Nằm trong ngữ liệu chung, hiện cho cả cụm câu.' };
    }
    if (usable(img)) return { target: img.target, reason: `Theo số câu trong file Word:${where}.` };
    if (img.target) return { target: '', reason: 'Nơi này đã có ảnh nên bỏ qua để không gắn trùng.' };
    if (img.no !== undefined) return { target: '', reason: `Đề không có${where} của file Word.` };
    const next = waiting.shift();
    return next
      ? { target: questionTarget(next), reason: 'Không rõ số câu, ghép theo thứ tự câu còn thiếu ảnh.' }
      : { target: '', reason: 'Không rõ số câu và không còn câu nào chờ ảnh.' };
  });
}

/** Gắn các id ảnh vào một câu; ngữ liệu chung được gắn cho mọi câu trong cụm. */
export function applyImages(
  question: ArenaQuestion,
  assigned: ReadonlyMap<ImageTarget, string[]>,
  replace: boolean
): ArenaQuestion {
  const { imageIds = [], passageImageIds = [], ...rest } = question;
  const own = [...(replace ? [] : imageIds), ...(assigned.get(questionTarget(question)) ?? [])];
  const shared = [
    ...(replace ? [] : passageImageIds),
    ...((question.passageGroup && assigned.get(passageTarget(question.passageGroup))) || []),
  ];
  return {
    ...rest,
    ...(own.length > 0 ? { imageIds: own } : {}),
    ...(shared.length > 0 ? { passageImageIds: shared } : {}),
  };
}

export interface TargetOption {
  target: ImageTarget;
  label: string;
  /** Đoạn đầu đề bài hoặc ngữ liệu, để đối chiếu với ảnh. */
  text: string;
}

export function listTargets(questions: ArenaQuestion[]): {
  questions: TargetOption[];
  passages: TargetOption[];
} {
  const groups = new Map<string, number[]>();
  questions.forEach((q, i) => {
    if (q.passageGroup) groups.set(q.passageGroup, [...(groups.get(q.passageGroup) ?? []), i]);
  });
  return {
    questions: questions.map((q, i) => ({
      target: questionTarget(q),
      label:
        q.sourceNo && q.sourceNo !== i + 1
          ? `Câu ${i + 1} (đề gốc: câu ${q.sourceNo})`
          : `Câu ${i + 1}`,
      text: q.question,
    })),
    passages: Array.from(groups, ([group, at]) => ({
      target: passageTarget(group),
      label: `Ngữ liệu chung câu ${at.map((i) => i + 1).join(', ')}`,
      text: questions[at[0]].passage ?? questions[at[0]].question,
    })),
  };
}
