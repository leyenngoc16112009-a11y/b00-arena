import type { ArenaQuestion, QuestionLayers } from '../types/b00';
import { saveQuestionLayersToCache } from './aiCache';
import { blobToDataUrl, loadExamImage } from './examImages';
import { NO_EXPLANATION } from './examImport';

/** Ảnh gửi kèm để AI giải câu có hình; giới hạn để request không quá nặng. */
const MAX_IMAGES = 3;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

/** Câu còn thiếu tầng giải thích nào không, tính cả phần AI đã sinh. */
export function isMissingLayers(q: ArenaQuestion, ai: QuestionLayers | undefined): boolean {
  return (
    !(q.theoryCore || ai?.theoryCore) ||
    !(q.memoryHack || ai?.memoryHack) ||
    !(q.trapAlert || ai?.trapAlert) ||
    (q.explanation === NO_EXPLANATION && !ai?.detailedSolution)
  );
}

/** Gọi AI sinh đủ các tầng giải thích và lưu cache. */
export async function generateQuestionLayers(q: ArenaQuestion): Promise<QuestionLayers> {
  const ids = [...(q.passageImageIds ?? []), ...(q.imageIds ?? [])].slice(0, MAX_IMAGES);
  const blobs = await Promise.all(ids.map((id) => loadExamImage(id).catch(() => null)));
  const images = await Promise.all(
    blobs
      .filter((b): b is Blob => b !== null && b.size <= MAX_IMAGE_BYTES)
      .map(async (b) => ({ mimeType: b.type, dataBase64: await blobToDataUrl(b) }))
  );
  const res = await fetch('/api/question-layers', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: q, images }),
  });
  const data = (await res.json().catch(() => ({}))) as { layers?: QuestionLayers; error?: string };
  if (!res.ok || !data.layers) throw new Error(data.error || 'AI chưa trả về nội dung.');
  saveQuestionLayersToCache(q.id, data.layers);
  return data.layers;
}
