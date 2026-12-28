/**
 * Gọi thẳng Gemini REST API từ trình duyệt bằng key người dùng lưu trong Cài đặt,
 * nên chạy được trên static hosting (không có backend /api).
 */
import { PERSISTENT_CONFIG_KEY } from './appsScript';
import { parseLooseJson } from './examImport';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

/**
 * Thử lần lượt từ trên xuống. Google đã khai tử 2.0-flash (06/2026) và chuyển hướng
 * 2.5-flash (12/2026), nên phải có hai model đang phục vụ đứng sau làm lưới đỡ.
 */
export const GEMINI_MODEL_CHAIN = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
] as const;

const TIMEOUT_MS = 180_000;
const KEY_COOLDOWN_MS = 60_000;

export type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

/** Tập con của OpenAPI Schema mà `responseSchema` nhận. */
export interface GeminiSchema {
  type: 'OBJECT' | 'ARRAY' | 'STRING' | 'INTEGER' | 'BOOLEAN';
  enum?: string[];
  properties?: Record<string, GeminiSchema>;
  /** Model viết các trường theo thứ tự này. */
  propertyOrdering?: string[];
  items?: GeminiSchema;
  required?: string[];
}

export interface GeminiRequest {
  parts: GeminiPart[];
  system: string;
  schema?: GeminiSchema;
  signal?: AbortSignal;
}

export interface GeminiReply {
  text: string;
  model: string;
}

/** JSON bị cắt cụt hoặc hỏng: nên chia nhỏ yêu cầu rồi thử lại. */
export class GeminiTruncatedError extends Error {}

interface GeminiResponseBody {
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
  error?: { code?: number; message?: string; status?: string; details?: { reason?: string }[] };
}

export function parseGeminiKeys(raw: unknown): string[] {
  return [...new Set(String(raw ?? '').split(/[\s,;]+/).filter(Boolean))];
}

function readSavedKeys(): string[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(PERSISTENT_CONFIG_KEY) ?? '{}');
    return parseGeminiKeys(saved?.geminiApiKey);
  } catch {
    return [];
  }
}

/** Hạn mức của Google tính riêng theo từng model, nên khóa là `model|key`. */
const cooldownUntil = new Map<string, number>();
/** Model trả 404 thì bỏ qua tới khi tải lại trang. */
const missingModels = new Set<string>();
let cursor = 0;

function orderKeys(keys: string[], model: string): string[] {
  const rotated = keys.map((_, i) => keys[(cursor + i) % keys.length]);
  const cooling = (k: string) => (cooldownUntil.get(`${model}|${k}`) ?? 0) > Date.now();
  return [...rotated.filter((k) => !cooling(k)), ...rotated.filter(cooling)];
}

type Attempt =
  | { ok: true; text: string }
  | { ok: false; code: number; reason: string; badKey: boolean };

async function callModel(model: string, key: string, req: GeminiRequest): Promise<Attempt> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  let res: Response;
  let body: GeminiResponseBody;
  try {
    res = await fetch(`${API_BASE}/${model}:generateContent?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: req.parts }],
        systemInstruction: { parts: [{ text: req.system }] },
        ...(req.schema
          ? {
              generationConfig: {
                responseMimeType: 'application/json',
                responseSchema: req.schema,
              },
            }
          : {}),
      }),
      signal: req.signal ? AbortSignal.any([req.signal, timeout]) : timeout,
    });
    const raw = await res.text();
    try {
      body = JSON.parse(raw) as GeminiResponseBody;
    } catch {
      body = {};
    }
  } catch (err: unknown) {
    // Người dùng bấm Hủy: giữ nguyên AbortError để nơi gọi bỏ qua
    req.signal?.throwIfAborted();
    if (timeout.aborted) {
      return { ok: false, code: 0, reason: `quá ${TIMEOUT_MS / 1000} giây không phản hồi`, badKey: false };
    }
    throw new Error(
      `Không kết nối được tới Gemini API (${err instanceof Error ? err.message : 'lỗi mạng'}). Kiểm tra mạng hoặc tiện ích chặn quảng cáo.`
    );
  }

  if (!res.ok) {
    const { message, status, details } = body.error ?? {};
    return {
      ok: false,
      code: res.status,
      reason: `${[res.status, status].filter(Boolean).join(' ')} – ${(message || res.statusText || 'không rõ nguyên nhân').trim().slice(0, 300)}`,
      badKey:
        res.status === 401 ||
        res.status === 403 ||
        Boolean(details?.some((d) => d.reason === 'API_KEY_INVALID')),
    };
  }

  const candidate = body.candidates?.[0];
  if (candidate?.finishReason === 'MAX_TOKENS') {
    throw new GeminiTruncatedError(`${model} trả lời quá dài nên bị cắt giữa chừng (MAX_TOKENS).`);
  }
  const text = (candidate?.content?.parts ?? [])
    .filter((p) => !p.thought)
    .map((p) => p.text ?? '')
    .join('')
    .trim();
  if (text) return { ok: true, text };
  const why = body.promptFeedback?.blockReason ?? candidate?.finishReason ?? 'phản hồi trống';
  return { ok: false, code: res.status, reason: `không trả về nội dung (${why})`, badKey: false };
}

/** Thử lần lượt model rồi key; hết cách thì ném lỗi kèm nguyên văn thông báo của Google. */
export async function runGemini(
  req: GeminiRequest,
  keys: string[] = readSavedKeys()
): Promise<GeminiReply> {
  if (keys.length === 0) {
    throw new Error('Chưa có Gemini API Key. Mở Cài đặt, dán key vào ô Gemini API Key rồi bấm Lưu.');
  }
  cursor += 1;
  const alive = GEMINI_MODEL_CHAIN.filter((m) => !missingModels.has(m));
  const failures: string[] = [];

  for (const model of alive.length > 0 ? alive : GEMINI_MODEL_CHAIN) {
    let failure = '';
    let allKeysBad = true;
    for (const key of orderKeys(keys, model)) {
      const attempt = await callModel(model, key, req);
      if (attempt.ok) return { text: attempt.text, model };
      if (!attempt.badKey || !failure) failure = attempt.reason;
      if (attempt.badKey) continue;
      allKeysBad = false;
      if (attempt.code === 429) {
        cooldownUntil.set(`${model}|${key}`, Date.now() + KEY_COOLDOWN_MS);
        continue;
      }
      if (attempt.code === 404) missingModels.add(model);
      // Yêu cầu sai cú pháp thì model nào cũng từ chối
      if (attempt.code === 400) throw new Error(`Gemini API báo lỗi. ${model}: ${failure}`);
      break;
    }
    failures.push(`${model}: ${failure}`);
    if (allKeysBad) break;
  }
  throw new Error(`Gemini API báo lỗi. ${failures.join(' | ')}`);
}

/** Như `runGemini` nhưng đọc sẵn JSON theo `schema`. */
export async function runGeminiJson(
  req: GeminiRequest & { schema: GeminiSchema }
): Promise<{ data: Record<string, unknown>; model: string }> {
  const { text, model } = await runGemini(req);
  try {
    const data = parseLooseJson(text);
    if (data && typeof data === 'object') return { data: data as Record<string, unknown>, model };
  } catch {
    // Rơi xuống lỗi chung bên dưới
  }
  throw new GeminiTruncatedError(`${model} trả về JSON không đọc được. Hãy thử lại.`);
}

/** Gọi thử từng key; trả về tên model đã trả lời. */
export async function testGeminiKeys(raw: string): Promise<string> {
  const keys = parseGeminiKeys(raw);
  if (keys.length === 0) throw new Error('Chưa nhập Gemini API Key.');
  let model = '';
  for (const [i, key] of keys.entries()) {
    try {
      const reply = await runGemini(
        { parts: [{ text: 'Trả lời đúng một từ: OK' }], system: 'Trả lời ngắn gọn.' },
        [key]
      );
      model = reply.model;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không kiểm tra được key.';
      throw new Error(keys.length > 1 ? `Key thứ ${i + 1}: ${msg}` : msg);
    }
  }
  return model;
}
