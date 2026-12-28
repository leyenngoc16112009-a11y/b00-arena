import type {
  ArenaQuestion,
  B00Subject,
  ConceptLookupResult,
  FormulaAiExplanation,
  QuestionLayers,
} from '../types/b00';
import { getLocalTodayIso, isValidIsoDate, shiftIsoDate } from './dateFormat';

export const AI_CACHE_STORAGE_KEY = 'b00_ai_cache_v1';
const LAYERS_PREFIX = 'layers::';
export const GEMINI_PRO_APP_URL = 'https://gemini.google.com/app';
export const MAX_EXAM_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

function normalizeKeyPart(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

function readRawCacheStore(): Record<string, unknown> {
  try {
    const raw = window.localStorage.getItem(AI_CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function writeRawCacheStore(store: Record<string, unknown>): void {
  try {
    const keys = Object.keys(store);
    // Keep cache lean (max 250 entries) to stay well within localStorage quota
    if (keys.length > 250) {
      const trimmed: Record<string, unknown> = {};
      keys.slice(-250).forEach((k) => {
        trimmed[k] = store[k];
      });
      window.localStorage.setItem(AI_CACHE_STORAGE_KEY, JSON.stringify(trimmed));
      return;
    }
    window.localStorage.setItem(AI_CACHE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadFormulaExplanationsFromCache(): Record<string, FormulaAiExplanation> {
  const store = readRawCacheStore();
  const out: Record<string, FormulaAiExplanation> = {};
  Object.entries(store).forEach(([k, v]) => {
    if (k.startsWith('concept::') || k.startsWith(LAYERS_PREFIX)) return;
    if (v && typeof v === 'object' && 'text' in v && typeof (v as { text?: unknown }).text === 'string') {
      out[k] = v as FormulaAiExplanation;
    }
  });
  return out;
}

export function saveFormulaExplanationsToCache(
  explanations: Record<string, FormulaAiExplanation>
): void {
  const store = readRawCacheStore();
  Object.entries(explanations).forEach(([k, v]) => {
    store[k] = v;
  });
  writeRawCacheStore(store);
}

export function getCachedConceptLookup(
  subject: B00Subject,
  term: string
): ConceptLookupResult | null {
  const key = `concept::${normalizeKeyPart(subject)}::${normalizeKeyPart(term)}`;
  const store = readRawCacheStore();
  const hit = store[key];
  if (
    hit &&
    typeof hit === 'object' &&
    typeof (hit as Partial<ConceptLookupResult>).term === 'string' &&
    typeof (hit as Partial<ConceptLookupResult>).definition === 'string'
  ) {
    return hit as ConceptLookupResult;
  }
  return null;
}

export function saveConceptLookupToCache(
  subject: B00Subject,
  term: string,
  result: ConceptLookupResult
): void {
  const key = `concept::${normalizeKeyPart(subject)}::${normalizeKeyPart(term)}`;
  const store = readRawCacheStore();
  store[key] = result;
  writeRawCacheStore(store);
}

/** Các tầng giải thích AI đã sinh, theo id câu hỏi. */
export function loadCachedQuestionLayers(): Record<string, QuestionLayers> {
  const out: Record<string, QuestionLayers> = {};
  Object.entries(readRawCacheStore()).forEach(([k, v]) => {
    if (k.startsWith(LAYERS_PREFIX) && v && typeof v === 'object') {
      out[k.slice(LAYERS_PREFIX.length)] = v as QuestionLayers;
    }
  });
  return out;
}

export function saveQuestionLayersToCache(questionId: string, layers: QuestionLayers): void {
  const store = readRawCacheStore();
  store[`${LAYERS_PREFIX}${questionId}`] = layers;
  writeRawCacheStore(store);
}

export interface FormatBreakdown {
  total: number;
  mcq4: number;
  tf4: number;
  match: number;
  short: number;
}

export function summarizeQuestionFormats(items: ArenaQuestion[]): FormatBreakdown {
  const counts: FormatBreakdown = {
    total: items.length,
    mcq4: 0,
    tf4: 0,
    match: 0,
    short: 0,
  };
  items.forEach((q) => {
    counts[q.format] += 1;
  });
  return counts;
}

export const SPACED_REVIEW_DAYS = [1, 3, 7] as const;

/** Theo giờ máy (Việt Nam: UTC+7), nên lịch ôn 1–3–7 sang ngày mới đúng 00:00. */
export function getTodayIsoDate(): string {
  return getLocalTodayIso();
}

export function addDaysIsoDate(baseIso: string, days: number): string {
  return shiftIsoDate(isValidIsoDate(baseIso) ? baseIso : getLocalTodayIso(), days);
}

export function isDueForReview(nextReviewDate?: string, todayIso = getTodayIsoDate()): boolean {
  if (!nextReviewDate) return true;
  return nextReviewDate <= todayIso;
}

export function normalizeShortAnswerValue(raw: string): string {
  const cleaned = raw.trim().replace(/,/g, '.').replace(/[−–]/g, '-').replace(/\s+/g, '').toLowerCase();
  if (/^[+-]?\d+(\.\d+)?$/.test(cleaned)) {
    return String(Number(cleaned));
  }
  return cleaned;
}
