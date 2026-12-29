/** Tách ảnh nhúng trong file .docx gốc và ghép vào đúng câu của đề đã có. */
import type { ArenaQuestion } from '../types/b00';
import { readDocx } from './examDocument';
import { compressExamImage } from './examImages';
import { normalizeSearchText } from './textHelpers';
import { scanDocumentImages, type DocumentImage, type DocumentQuestion } from './vsatTextParser';

/** Nơi gắn ảnh: `q:<id câu>` hoặc `p:<passageGroup>`. */
export type ImageTarget = string;

export interface DocxImage {
  /** Ảnh đã nén. */
  blob: Blob;
  /** Nơi dò được theo số câu; nhiều phần tử khi ảnh dùng chung cho một cụm câu. */
  targets: ImageTarget[];
  /** Các số câu đọc được trong file Word. */
  nos: number[];
  inSolution: boolean;
  /** Đoạn chữ ngay phía trên ảnh trong file Word. */
  above: string;
}

export interface DocxImages {
  images: DocxImage[];
  /** Số icon quá nhỏ đã bỏ qua. */
  icons: number;
  /** Số hình WMF/EMF không hiển thị được trên web, và các câu chứa chúng. */
  unsupported: number;
  unsupportedNos: number[];
}

export interface ImageProposal {
  targets: ImageTarget[];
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

function resolveTargets(
  image: DocumentImage,
  links: (ArenaQuestion | undefined)[],
  sources: DocumentQuestion[],
  questions: ArenaQuestion[]
): ImageTarget[] {
  if (image.range) {
    const { nos, next } = image.range;
    const linked = nos.flatMap((no) => {
      // Đề đánh số lại ở mỗi phần: lấy câu đầu tiên mang số này sau ngữ liệu
      const at = sources.findIndex((s, i) => i >= next && s.no === no);
      if (at >= 0) return links[at] ?? [];
      const sameNo = questions.filter((q, i) => (q.sourceNo ?? i + 1) === no);
      return sameNo.length === 1 ? sameNo : [];
    });
    const found = [...new Set(linked)];
    const group = found[0]?.passageGroup;
    // Chỉ dùng ngữ liệu chung khi nhóm của đề đúng bằng cụm câu ghi trong file Word
    const sameGroup =
      group !== undefined &&
      found.every((q) => q.passageGroup === group) &&
      questions.filter((q) => q.passageGroup === group).length === found.length;
    return sameGroup ? [passageTarget(group)] : found.map(questionTarget);
  }
  if (image.passageKey) return [passageTarget(image.passageKey)];
  const question = image.question === undefined ? undefined : links[image.question];
  return question ? [questionTarget(question)] : [];
}

/** Ảnh có cả hai cạnh nhỏ hơn mức này là icon trang trí. */
const MIN_IMAGE_SIDE = 35;

async function isTinyIcon(src: string): Promise<boolean> {
  const img = new Image();
  img.src = src;
  try {
    await img.decode();
  } catch {
    return false;
  }
  // SVG không khai báo kích thước thì có thể báo 0
  return (
    img.naturalWidth > 0 &&
    img.naturalHeight > 0 &&
    img.naturalWidth < MIN_IMAGE_SIDE &&
    img.naturalHeight < MIN_IMAGE_SIDE
  );
}

export async function readDocxImages(file: File, questions: ArenaQuestion[]): Promise<DocxImages> {
  const doc = await readDocx(file);
  const scan = scanDocumentImages(doc.lines, getPassages(questions));
  const links = linkQuestions(scan.questions, questions);
  const images: DocxImage[] = [];
  const unsupportedNos = new Set<number>();
  let icons = 0;
  const add = async (src: string, place: Omit<DocxImage, 'blob'>) => {
    if (await isTinyIcon(src)) icons += 1;
    else {
      const blob = await compressExamImage(await (await fetch(src)).blob(), true);
      images.push({ blob, ...place });
    }
  };
  for (const found of scan.images) {
    const nos =
      found.range?.nos ??
      (found.question === undefined ? [] : [scan.questions[found.question].no]);
    if (!found.src.startsWith('img:')) {
      if (!found.inSolution) nos.forEach((no) => unsupportedNos.add(no));
      continue;
    }
    await add(doc.images[Number(found.src.slice(4))], {
      targets: resolveTargets(found, links, scan.questions, questions),
      nos,
      inSolution: found.inSolution,
      above: found.above,
    });
  }
  for (const src of doc.looseImages ?? []) {
    await add(src, { targets: [], nos: [], inSolution: false, above: '' });
  }
  return { images, icons, unsupported: doc.unsupportedImages, unsupportedNos: [...unsupportedNos] };
}

function isOccupied(target: ImageTarget, questions: ArenaQuestion[]): boolean {
  return questions.some(
    (q) =>
      (target === questionTarget(q) && q.imageIds?.length) ||
      (q.passageGroup && target === passageTarget(q.passageGroup) && q.passageImageIds?.length)
  );
}

/**
 * Tầng 1: theo mốc câu dò được phía trên ảnh. Tầng 2: ảnh không dò được mốc nào thì ghép lần lượt
 * vào các câu `hasImage` còn thiếu ảnh. `replace` nghĩa là ảnh đang có sẽ bị gỡ, nên coi như đề
 * chưa có ảnh.
 */
export function proposeTargets(
  images: DocxImage[],
  questions: ArenaQuestion[],
  replace: boolean
): ImageProposal[] {
  const usable = images.map((img) =>
    img.inSolution ? [] : img.targets.filter((t) => replace || !isOccupied(t, questions))
  );
  const taken = new Set(usable.flat());
  const waiting = questions.filter(
    (q) =>
      q.hasImage &&
      !taken.has(questionTarget(q)) &&
      !(q.passageGroup && taken.has(passageTarget(q.passageGroup))) &&
      (replace || (!q.imageIds?.length && !q.passageImageIds?.length))
  );
  return images.map((img, i): ImageProposal => {
    const where = img.nos.length === 0 ? '' : ` câu ${img.nos.join(', ')}`;
    if (img.inSolution) {
      return { targets: [], reason: `Nằm trong đáp án, lời giải${where} nên không gắn vào đề bài.` };
    }
    const targets = usable[i];
    if (targets.length > 0) {
      if (img.nos.length > 1) return { targets, reason: `Dùng chung cho cụm${where} trong file Word.` };
      return {
        targets,
        reason: where
          ? `Dò ngược lên gặp mốc${where} trong file Word.`
          : 'Nằm trong ngữ liệu chung, hiện cho cả cụm câu.',
      };
    }
    if (img.targets.length > 0) {
      return { targets, reason: 'Nơi này đã có ảnh nên bỏ qua để không gắn trùng.' };
    }
    if (where) return { targets, reason: `Đề không có${where} của file Word.` };
    const next = waiting.shift();
    return next
      ? {
          targets: [questionTarget(next)],
          reason: 'Không rõ số câu, ghép theo thứ tự câu còn thiếu ảnh. Hãy kiểm tra lại.',
        }
      : { targets, reason: 'Không rõ số câu và không còn câu nào chờ ảnh.' };
  });
}

/** Gắn các id ảnh vào một câu; ngữ liệu chung được gắn cho mọi câu trong cụm. */
export function applyImages(
  question: ArenaQuestion,
  assigned: ReadonlyMap<ImageTarget, string[]>,
  replace: boolean
): ArenaQuestion {
  const { imageIds = [], passageImageIds = [], ...rest } = question;
  const shared = [
    ...(replace ? [] : passageImageIds),
    ...((question.passageGroup && assigned.get(passageTarget(question.passageGroup))) || []),
  ];
  // Ảnh đã hiện cùng ngữ liệu chung thì không lặp lại ở câu
  const own = [
    ...(replace ? [] : imageIds),
    ...(assigned.get(questionTarget(question)) ?? []).filter((id) => !shared.includes(id)),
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
