import type { ArenaQuestion, QuestionLayers } from '../types/b00';
import { saveQuestionLayersToCache } from './aiCache';
import { blobToDataUrl, loadExamImage } from './examImages';
import { NO_EXPLANATION } from './examImport';
import type { GeminiPart } from './geminiClient';
import { askQuestionLayers } from './geminiTasks';

/** Ảnh gửi kèm để AI giải câu có hình; giới hạn để request không quá nặng. */
const MAX_IMAGES = 3;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const GEMINI_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

/** Câu còn thiếu tầng giải thích nào không, tính cả phần AI đã sinh. */
export function isMissingLayers(q: ArenaQuestion, ai: QuestionLayers | undefined): boolean {
  return (
    !(q.theoryCore || ai?.theoryCore) ||
    !(q.memoryHack || ai?.memoryHack) ||
    !(q.trapAlert || ai?.trapAlert) ||
    (q.explanation === NO_EXPLANATION && !ai?.detailedSolution)
  );
}

/** Ảnh của câu ở dạng gửi được cho Gemini; `skipped` là số ảnh không gửi được. */
export async function loadQuestionImages(
  q: ArenaQuestion
): Promise<{ parts: GeminiPart[]; skipped: number }> {
  const ids = [...(q.passageImageIds ?? []), ...(q.imageIds ?? [])];
  const blobs = await Promise.all(
    ids.slice(0, MAX_IMAGES).map((id) => loadExamImage(id).catch(() => null))
  );
  const parts = await Promise.all(
    blobs
      .filter(
        (b): b is Blob => b !== null && b.size <= MAX_IMAGE_BYTES && GEMINI_IMAGE_TYPES.has(b.type)
      )
      .map(async (b): Promise<GeminiPart> => {
        const url = await blobToDataUrl(b);
        return { inlineData: { mimeType: b.type, data: url.slice(url.indexOf(',') + 1) } };
      })
  );
  return { parts, skipped: ids.length - parts.length };
}

/** Gọi AI sinh đủ các tầng giải thích và lưu cache. */
export async function generateQuestionLayers(q: ArenaQuestion): Promise<QuestionLayers> {
  const layers = await askQuestionLayers(q, (await loadQuestionImages(q)).parts);
  saveQuestionLayersToCache(q.id, layers);
  return layers;
}
