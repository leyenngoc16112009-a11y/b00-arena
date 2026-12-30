import type {
  ApiKeyStamps,
  ArenaQuestion,
  B00Subject,
  CalendarEventItem,
  DriveFileItem,
  ErrorLogEntry,
  PersistentConfig,
} from '../types/b00';
import { buildErrorLogSheetRow } from './errorLogSheet';
import { buildExamJsonExtractPrompt } from './examImport';
import { logSync } from './syncLog';

export const PERSISTENT_CONFIG_KEY = 'b00_persistent_config_v1';
export const CLOUD_SYNC_KEY = 'B00_AppSync';

export function extractDriveFolderId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) return folderMatch[1];
  const idParam = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParam) return idParam[1];
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) return trimmed;
  return trimmed;
}

export function isValidAppsScriptUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    return (
      parsed.hostname === 'script.google.com' ||
      parsed.hostname === 'script.googleusercontent.com'
    );
  } catch {
    return false;
  }
}

export function sanitizeGoogleDriveUrl(rawUrl: string | undefined, fileId?: string): string {
  const safeId = (fileId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl.trim());
      if (
        parsed.protocol === 'https:' &&
        (parsed.hostname === 'drive.google.com' ||
          parsed.hostname === 'docs.google.com')
      ) {
        return parsed.toString();
      }
    } catch {
      // Fall through to ID-based URL
    }
  }
  return safeId ? `https://drive.google.com/file/d/${safeId}/view` : '';
}

export function buildSafeDrivePreviewUrl(rawPreviewUrl: string | undefined, fileId?: string, rawUrl?: string): string {
  const safeId = (fileId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (rawPreviewUrl) {
    try {
      const parsed = new URL(rawPreviewUrl.trim());
      if (
        parsed.protocol === 'https:' &&
        (parsed.hostname === 'drive.google.com' ||
          parsed.hostname === 'docs.google.com')
      ) {
        return parsed.toString();
      }
    } catch {
      // Fall through
    }
  }
  if (safeId) {
    return `https://drive.google.com/file/d/${safeId}/preview`;
  }
  if (rawUrl) {
    const match = rawUrl.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (match) {
      return `https://drive.google.com/file/d/${match[1]}/preview`;
    }
  }
  return '';
}

export function inferSubjectFromText(text: string): B00Subject | 'Khác' {
  const norm = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
  if (/\b(toan|math|oxyz|tich phan|dao ham|bayes|hinh hoc|giai tich)\b/.test(norm)) {
    return 'Toán học';
  }
  if (/\b(hoa|chem|este|ester|peptit|pin dien|dien phan|chuan do|huu co|vo co)\b/.test(norm)) {
    return 'Hóa học';
  }
  if (/\b(sinh|bio|adn|dna|operon|pha he|hoan vi|hardy|nephron|synapse|di truyen)\b/.test(norm)) {
    return 'Sinh học';
  }
  return 'Khác';
}

/** Apps Script nhận được yêu cầu nhưng từ chối, khác với lỗi mạng. */
export class AppsScriptRejectedError extends Error {}

const REQUEST_TIMEOUT_MS = 60_000;
/** File PDF base64 tới ~15 MB cần nhiều thời gian hơn trên mạng di động */
const FILE_REQUEST_TIMEOUT_MS = 180_000;

export async function callB00AppsScript<T = Record<string, unknown>>(
  appsScriptUrl: string,
  action: string,
  extraPayload: Record<string, unknown> = {}
): Promise<T> {
  const cleanUrl = appsScriptUrl.trim();
  if (!cleanUrl) {
    throw new Error('Chưa cấu hình Google Apps Script Web App URL (/exec).');
  }
  if (!isValidAppsScriptUrl(cleanUrl)) {
    throw new Error('URL Apps Script phải bắt đầu bằng https://script.google.com/...');
  }

  const controller = new AbortController();
  const timer = window.setTimeout(
    () => controller.abort(),
    action === 'getDriveFileBase64' ? FILE_REQUEST_TIMEOUT_MS : REQUEST_TIMEOUT_MS
  );

  let data: Record<string, unknown> = {};
  try {
    const res = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action,
        syncKey: CLOUD_SYNC_KEY,
        appKey: CLOUD_SYNC_KEY,
        ...extraPayload,
      }),
      signal: controller.signal,
    }).catch(() => {
      throw new Error(
        controller.signal.aborted
          ? 'Apps Script phản hồi quá lâu. Kiểm tra mạng rồi thử lại.'
          : 'Không kết nối được Apps Script. Kiểm tra mạng và URL /exec.'
      );
    });

    if (!res.ok) {
      throw new Error(`Apps Script trả về mã lỗi HTTP ${res.status}`);
    }

    try {
      data = (await res.json()) as Record<string, unknown>;
    } catch {
      throw new Error(
        controller.signal.aborted
          ? 'Apps Script phản hồi quá lâu. Kiểm tra mạng rồi thử lại.'
          : 'Không đọc được JSON từ Apps Script. Kiểm tra quyền truy cập "Anyone" khi Deploy.'
      );
    }
  } finally {
    window.clearTimeout(timer);
  }

  if (data && data.status === 'error') {
    throw new AppsScriptRejectedError(String(data.message || 'Apps Script báo lỗi xử lý.'));
  }

  return data as T;
}

export interface SyncedApiKeys {
  youtubeApiKey: string;
  geminiApiKey: string;
  apiKeyStamps: ApiKeyStamps;
}

export function readSyncedApiKeys(source: object): SyncedApiKeys {
  const raw = source as Record<string, unknown>;
  const stamps = (raw.apiKeyStamps ?? {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  const stamp = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
  return {
    youtubeApiKey: text(raw.youtubeApiKey).slice(0, 120),
    geminiApiKey: text(raw.geminiApiKey),
    apiKeyStamps: {
      youtubeApiKey: stamp(stamps.youtubeApiKey),
      geminiApiKey: stamp(stamps.geminiApiKey),
    },
  };
}

/**
 * Trộn từng key vào máy này: bản sửa sau thắng, nhưng bản đến rỗng không bao giờ xóa key
 * đang có. Mốc thời gian luôn đi cùng giá trị được chọn, nên key đã xóa trên máy này
 * không bị một bản cũ hơn khôi phục lại.
 * Cùng mốc thì giữ key của máy này, trừ khi `preferIncoming`.
 */
export function mergeApiKeys(
  local: object,
  incoming: object,
  preferIncoming = false
): SyncedApiKeys {
  const mine = readSyncedApiKeys(local);
  const theirs = readSyncedApiKeys(incoming);
  const merged: SyncedApiKeys = { ...mine, apiKeyStamps: { ...mine.apiKeyStamps } };
  (['youtubeApiKey', 'geminiApiKey'] as const).forEach((key) => {
    if (!theirs[key]) return;
    const myStamp = mine.apiKeyStamps[key] ?? 0;
    const theirStamp = theirs.apiKeyStamps[key] ?? 0;
    if (theirStamp > myStamp || (theirStamp === myStamp && (preferIncoming || !mine[key]))) {
      merged[key] = theirs[key];
      merged.apiKeyStamps[key] = theirStamp;
    }
  });
  return merged;
}

/** Mọi máy phải gửi cùng một tên, dù người dùng gõ hoa hay thừa dấu cách. */
export function normalizeSyncAccount(raw: string): string {
  return raw.trim().toLowerCase();
}

/** App không còn dùng PIN nhưng Apps Script đang chạy vẫn kiểm tra. */
export class SyncPinError extends Error {}

/** Mọi yêu cầu đọc/ghi B00_AppSync, kể cả từng mảnh, đi qua đây. */
async function callSync<T extends { ok?: boolean; message?: string }>(
  config: PersistentConfig,
  action: 'getSyncData' | 'saveSyncData',
  extra: Record<string, unknown> = {}
): Promise<T> {
  const account = normalizeSyncAccount(config.syncUser);
  try {
    const res = await callB00AppsScript<T>(config.appsScriptUrl, action, {
      account,
      // Script bản cũ vẫn đọc trường này
      pin: '',
      ...extra,
    });
    if (res.ok === false) {
      throw new AppsScriptRejectedError(res.message || 'Apps Script từ chối yêu cầu đồng bộ.');
    }
    return res;
  } catch (err: unknown) {
    if (!(err instanceof AppsScriptRejectedError) || !/(?:mã|sai)\s+pin/i.test(err.message)) throw err;
    const row = account.split('--b00x-')[1];
    logSync(`${action} dòng ${row ? `--b00x-${row}` : 'chính'}: script còn kiểm tra PIN`);
    throw new SyncPinError(
      'Apps Script đang chạy vẫn kiểm tra PIN, trong khi app không dùng PIN nữa. Vào Cài đặt, bấm "Copy mã nâng cấp Apps Script", thay đoạn cũ rồi Deploy bản mới; nếu hàm doPost chính cũng kiểm tra PIN thì bỏ phần đó. Dữ liệu trên Cloud vẫn còn nguyên.'
    );
  }
}

/** Có dữ liệu trên cloud nhưng không đọc được (JSON bị cắt hoặc hỏng). */
export class UnreadableCloudPayloadError extends Error {}

/** Đọc payload của tài khoản trên B00_AppSync; null khi cloud còn trống. */
export async function pullCloudPayload(
  config: PersistentConfig
): Promise<Record<string, unknown> | null> {
  const res = await callSync<{
    status?: string;
    ok?: boolean;
    message?: string;
    payload?: unknown;
  }>(config, 'getSyncData');
  if (res.status === 'empty' || !res.payload) return null;
  let parsed: unknown = res.payload;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      parsed = null;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new UnreadableCloudPayloadError(
      'Bản lưu trên B00_AppSync bị hỏng. Bấm Force Sync để ghi lại từ máy này.'
    );
  }
  return parsed as Record<string, unknown>;
}

export async function pushCloudPayload(
  config: PersistentConfig,
  payload: Record<string, unknown>
): Promise<void> {
  await callSync(config, 'saveSyncData', { payload });
}

export function normalizeDriveFilesResponse(rawFiles: unknown[]): DriveFileItem[] {
  return rawFiles
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => {
      const id = String(item.id || `drive_${idx}`).replace(/[^a-zA-Z0-9_-]/g, '');
      const name = String(item.name || 'Tài liệu chưa đặt tên');
      const folder = String(item.folder || item.folderName || 'Google Drive');
      const mimeType = String(item.mimeType || 'application/pdf');
      const url = sanitizeGoogleDriveUrl(
        typeof item.url === 'string' ? item.url : undefined,
        id
      );
      const previewUrl = buildSafeDrivePreviewUrl(
        typeof item.previewUrl === 'string' ? item.previewUrl : undefined,
        id,
        url
      );
      const inferred = inferSubjectFromText(`${folder} ${name}`);
      return {
        id: id || `drive_${idx}`,
        name,
        mimeType,
        url,
        previewUrl,
        folder,
        subject: inferred,
        size: typeof item.size === 'string' ? item.size : undefined,
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : undefined,
      };
    });
}

/** Mỗi lượt gửi đủ nhỏ để Apps Script ghi xong trước khi hết giờ chờ. */
const ERROR_LOG_BATCH = 40;

/**
 * Ghi Error Log lên Sheet, mỗi dòng đủ 9 trường phẳng ứng với cột A -> I.
 * Dòng không có nội dung câu hỏi bị bỏ qua. Trả về số dòng đã gửi; `onSent` được gọi sau
 * từng lượt để lượt sau có lỗi thì các dòng đã ghi vẫn được đánh dấu.
 */
export async function pushErrorLogsToAppsScript(
  config: PersistentConfig,
  entries: ErrorLogEntry[],
  questions: ArenaQuestion[],
  onSent: (ids: string[]) => void
): Promise<number> {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const ready = entries.flatMap((entry) => {
    const row = buildErrorLogSheetRow(entry, byId.get(entry.questionId ?? ''));
    return row ? [{ id: entry.id, row }] : [];
  });
  for (let i = 0; i < ready.length; i += ERROR_LOG_BATCH) {
    const batch = ready.slice(i, i + ERROR_LOG_BATCH);
    await callB00AppsScript(config.appsScriptUrl, 'logError', {
      sheetName: 'Error_Log',
      // Script chỉ đọc trường ở cấp ngoài cùng vẫn ghi được khi gửi một dòng
      ...(batch.length === 1 ? batch[0].row : {}),
      rows: batch.map((item) => item.row),
    });
    onSent(batch.map((item) => item.id));
  }
  return ready.length;
}

export function sanitizeCalendarEventUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Ignore invalid URL
  }
  return undefined;
}

export function normalizeUpcomingCalendarEvents(rawEvents: unknown[]): CalendarEventItem[] {
  const nowMs = Date.now();
  const todayStartMs = new Date(
    new Date().getFullYear(),
    new Date().getMonth(),
    new Date().getDate()
  ).getTime();

  const items: (CalendarEventItem & { _sortMs: number })[] = [];
  const seenIds = new Set<string>();

  rawEvents.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const obj = entry as Record<string, unknown>;
    const title = String(obj.title || obj.summary || obj.name || '').trim();
    const rawStart = String(obj.start || obj.startTime || obj.date || '').trim();
    const rawEnd = String(obj.end || obj.endTime || '').trim();
    if (!title || !rawStart) return;

    const startMs = Date.parse(rawStart);
    const endMs = rawEnd ? Date.parse(rawEnd) : NaN;
    if (Number.isNaN(startMs)) return;

    const isAllDay = Boolean(obj.allDay) || /^\d{4}-\d{2}-\d{2}$/.test(rawStart);
    const effectiveEndMs = !Number.isNaN(endMs)
      ? endMs
      : isAllDay
        ? startMs + 86400000 - 1
        : startMs;

    // Strictly upcoming events ONLY (exclude past events)
    if (isAllDay ? effectiveEndMs < todayStartMs : effectiveEndMs < nowMs) {
      return;
    }

    // Recurring Google Calendar events share the same iCalUID (...@google.com),
    // so append startMs + counter to guarantee unique React keys per occurrence.
    const rawBaseId = String(obj.id || `cal_${idx}`).trim();
    let uniqueId = `${rawBaseId}__${startMs}`;
    let dupCounter = 1;
    while (seenIds.has(uniqueId)) {
      dupCounter += 1;
      uniqueId = `${rawBaseId}__${startMs}__${dupCounter}`;
    }
    seenIds.add(uniqueId);

    items.push({
      id: uniqueId,
      title,
      start: rawStart,
      end: rawEnd || undefined,
      allDay: isAllDay,
      location: typeof obj.location === 'string' && obj.location.trim() ? obj.location.trim() : undefined,
      description:
        typeof obj.description === 'string' && obj.description.trim()
          ? obj.description.trim().slice(0, 260)
          : undefined,
      url: sanitizeCalendarEventUrl(obj.url || obj.htmlLink),
      _sortMs: startMs,
    });
  });

  items.sort((a, b) => a._sortMs - b._sortMs);
  return items.slice(0, 20).map(({ _sortMs: _ignored, ...rest }) => rest);
}

export async function fetchCalendarEventsFromAppsScript(
  appsScriptUrl: string,
  daysAhead = 30
): Promise<CalendarEventItem[]> {
  const data = await callB00AppsScript<{
    events?: unknown[];
    items?: unknown[];
    data?: unknown[];
  }>(appsScriptUrl, 'getCalendarEvents', {
    daysAhead,
    onlyUpcoming: true,
    nowIso: new Date().toISOString(),
  });
  const rawList = Array.isArray(data.events)
    ? data.events
    : Array.isArray(data.items)
      ? data.items
      : Array.isArray(data.data)
        ? data.data
        : [];
  return normalizeUpcomingCalendarEvents(rawList);
}

export function buildGeminiProExtractPrompt(file: DriveFileItem): string {
  return buildExamJsonExtractPrompt(
    `${file.name} (Thư mục: ${file.folder})`,
    file.subject
  );
}

/**
 * Đoạn nâng cấp cho script đang chạy: chỉ nhận các tài khoản phụ chứa mảnh dữ liệu
 * (xem utils/cloudChunks), mọi yêu cầu khác vẫn do doPost cũ xử lý.
 */
export const APPS_SCRIPT_CHUNK_SNIPPET = `// ===== NÂNG CẤP: lưu đề thi và dữ liệu lớn theo mảnh (mỗi mảnh dưới 40.000 ký tự) =====
// Bước 1: dán toàn bộ đoạn này vào cuối file Apps Script đang dùng.
// Bước 2: trong hàm doPost(e) có sẵn, thêm 2 dòng sau làm 2 dòng ĐẦU TIÊN:
//     var b00Chunk = handleB00Chunk_(e);
//     if (b00Chunk) return b00Chunk;
// Bước 3: Deploy > Manage deployments > Edit > Version: New version > Deploy (URL /exec giữ nguyên).
// Đã dán bản cũ thì thay cả hàm handleB00Chunk_ cũ, đừng để hai hàm trùng tên. Dữ liệu trên Sheet giữ nguyên.
// Không dùng PIN: ai có link /exec và tên tài khoản đều đọc được dữ liệu, nên đừng chia sẻ link.
// Script không gắn với Google Sheet nào thì điền ID của Sheet vào dòng dưới.
var B00_CHUNK_SPREADSHEET_ID = '';

function handleB00Chunk_(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return null; }
  var account = String(body.account || '');
  if (account.indexOf('--b00x-') < 0) return null;
  if (body.action !== 'saveSyncData' && body.action !== 'getSyncData') return null;

  var reply = function(data) {
    return ContentService.createTextOutput(JSON.stringify(data))
      .setMimeType(ContentService.MimeType.JSON);
  };
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var book = B00_CHUNK_SPREADSHEET_ID
      ? SpreadsheetApp.openById(B00_CHUNK_SPREADSHEET_ID)
      : SpreadsheetApp.getActiveSpreadsheet();
    if (!book) return reply({ status: 'error', message: 'Chưa điền B00_CHUNK_SPREADSHEET_ID.' });
    var sheet = book.getSheetByName('B00_AppSync_Chunks');
    if (!sheet) {
      sheet = book.insertSheet('B00_AppSync_Chunks');
      sheet.appendRow(['account', '', 'payload', 'updatedAt']);
    }
    var cell = sheet.getRange('A:A').createTextFinder(account).matchEntireCell(true).findNext();
    var row = cell ? cell.getRow() : 0;

    if (body.action === 'getSyncData') {
      if (!row) return reply({ status: 'empty' });
      return reply({ status: 'ok', payload: JSON.parse(sheet.getRange(row, 3).getValue()) });
    }

    var payload = body.payload || {};
    var text = JSON.stringify(payload);
    if (text.length > 49000) return reply({ status: 'error', message: 'Mảnh dữ liệu vượt giới hạn một ô.' });
    if (!row) {
      row = sheet.getLastRow() + 1;
      if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 50);
    }
    // Cột A-C là chữ thuần, để Sheet không hiểu nội dung thành công thức hay số. Cột B bỏ trống
    sheet.getRange(row, 1, 1, 3).setNumberFormat('@');
    sheet.getRange(row, 1, 1, 4).setValues([[account, '', text, new Date()]]);
    return reply({ status: 'ok' });
  } catch (err) {
    return reply({ status: 'error', message: String((err && err.message) || err) });
  } finally {
    lock.releaseLock();
  }
}`;

/**
 * Xử lý action logError. Là hàm riêng chứ không phải doPost mới, vì hai hàm doPost trong
 * cùng một dự án sẽ đè nhau và làm hỏng các action khác của script đang chạy.
 */
export const APPS_SCRIPT_ERROR_LOG_SNIPPET = `// ===== GHI SỔ LỖI VÀO SHEET Error_Log (9 cột A -> I) =====
// Bước 1: dán toàn bộ đoạn này vào cuối file Apps Script đang dùng.
// Bước 2: trong hàm doPost(e) có sẵn, thêm 2 dòng sau làm 2 dòng ĐẦU TIÊN:
//     var b00ErrorLog = handleB00ErrorLog_(e);
//     if (b00ErrorLog) return b00ErrorLog;
// Bước 3: Deploy > Manage deployments > Edit > Version: New version > Deploy (URL /exec giữ nguyên).
// Script không gắn với Google Sheet nào thì điền ID của Sheet vào dòng dưới.
var B00_ERROR_LOG_SPREADSHEET_ID = '';

function handleB00ErrorLog_(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return null; }
  if (!body || body.action !== 'logError') return null;

  var reply = function(data) {
    return ContentService.createTextOutput(JSON.stringify(data))
      .setMimeType(ContentService.MimeType.JSON);
  };
  var items = Array.isArray(body.rows) ? body.rows : [body.data || body.entry || body];
  var rows = items.map(b00ErrorLogRow_).filter(function(row) { return row !== null; });
  if (!rows.length) return reply({ status: 'ok', appended: 0, skipped: items.length });

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    var book = B00_ERROR_LOG_SPREADSHEET_ID
      ? SpreadsheetApp.openById(B00_ERROR_LOG_SPREADSHEET_ID)
      : SpreadsheetApp.getActiveSpreadsheet();
    if (!book) return reply({ status: 'error', message: 'Chưa điền B00_ERROR_LOG_SPREADSHEET_ID.' });
    var sheet = book.getSheetByName('Error_Log');
    if (!sheet) {
      sheet = book.insertSheet('Error_Log');
      sheet.appendRow(['Timestamp', 'Kỳ thi', 'Môn học', 'Chuyên đề', 'Dạng câu', 'Nội dung câu hỏi',
        'Đáp án đã chọn', 'Đáp án đúng', 'Nguyên nhân / Bẫy đề thi']);
    }
    rows.forEach(function(row) { sheet.appendRow(row); });
    return reply({ status: 'ok', appended: rows.length, skipped: items.length - rows.length });
  } catch (err) {
    return reply({ status: 'error', message: String((err && err.message) || err) });
  } finally {
    lock.releaseLock();
  }
}

// Đọc cả tên trường mới lẫn tên cũ; trả về null nếu không có nội dung câu hỏi.
function b00ErrorLogRow_(data) {
  if (!data || typeof data !== 'object') return null;
  var pick = function(names) {
    for (var i = 0; i < names.length; i++) {
      var value = data[names[i]];
      if (value === undefined || value === null) continue;
      var text = (typeof value === 'object' ? JSON.stringify(value) : String(value)).trim();
      // Ở cấp ngoài cùng, "action" là tên lệnh chứ không phải nội dung
      if (text && !(names[i] === 'action' && text === 'logError')) return text.slice(0, 45000);
    }
    return '';
  };
  // Dấu nháy đơn giữ nguyên dạng chữ, để "=5", "1/2" hay "-3" không bị đổi thành công thức hoặc ngày
  var asText = function(text) { return text ? "'" + text : ''; };

  var question = pick(['question', 'content', 'questionText', 'rootCause']);
  if (!question) return null;
  return [
    pick(['timestamp', 'date', 'createdAt']) ||
      Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'yyyy-MM-dd HH:mm'),    // A: Timestamp
    asText(pick(['examType', 'exam', 'source'])),                                  // B: Kỳ thi
    asText(pick(['subject', 'mon'])),                                              // C: Môn học
    asText(pick(['topic', 'chapter'])),                                            // D: Chuyên đề
    asText(pick(['questionType', 'format', 'type', 'errorType'])),                 // E: Dạng câu
    asText(question),                                                              // F: Nội dung câu hỏi
    asText(pick(['userAnswer', 'selectedAnswer', 'chosenAnswer'])),                // G: Đáp án đã chọn
    asText(pick(['correctAnswer', 'answer', 'rightAnswer'])),                      // H: Đáp án đúng
    asText(pick(['reason', 'trap', 'trapAlert', 'cause', 'action']))               // I: Nguyên nhân / Bẫy đề thi
  ];
}`;

export const APPS_SCRIPT_SNIPPET = `// Hỗ trợ 6 action chuẩn: saveSyncData, getSyncData, logError, listDriveFiles, getCalendarEvents, getDriveFileBase64
function listDriveFilesByFolders_(folderIds) {
  var ids = Array.isArray(folderIds) ? folderIds : [];
  var out = [];
  ids.forEach(function(raw) {
    var s = String(raw || '').trim();
    if (!s) return;
    var m = s.match(/folders\\/([a-zA-Z0-9_-]+)/);
    var fid = m ? m[1] : s;
    try {
      var folder = DriveApp.getFolderById(fid);
      var it = folder.getFiles();
      var count = 0;
      while (it.hasNext() && count < 60) {
        var f = it.next();
        out.push({
          id: f.getId(),
          name: f.getName(),
          mimeType: f.getMimeType(),
          url: f.getUrl(),
          previewUrl: 'https://drive.google.com/file/d/' + f.getId() + '/preview',
          folder: folder.getName()
        });
        count++;
      }
    } catch (e) {}
  });
  return out;
}

function getDriveFileBase64_(fileId) {
  var f = DriveApp.getFileById(String(fileId || '').trim());
  var mime = f.getMimeType();
  if (mime.indexOf('video/') === 0) {
    return { fallbackOpen: true, reason: 'Tệp là Video, hãy xem trực tiếp trên trình phát Video hoặc Drive gốc.' };
  }
  if (f.getSize() > 15 * 1024 * 1024) {
    return { fallbackOpen: true, reason: 'Tệp lớn hơn 15 MB — tải về máy rồi bấm "Nạp bản PDF từ máy" để đọc mượt trên iPad.' };
  }
  var blob = mime === 'application/pdf' ? f.getBlob() : f.getAs('application/pdf');
  return { ok: true, mimeType: 'application/pdf', base64: Utilities.base64Encode(blob.getBytes()) };
}

function getUpcomingCalendarEvents_(daysAhead) {
  var now = new Date();
  var end = new Date(now.getTime() + (Number(daysAhead) || 30) * 86400000);
  var events = CalendarApp.getDefaultCalendar().getEvents(now, end);
  return events.map(function(ev) {
    return {
      id: ev.getId(),
      title: ev.getTitle(),
      start: ev.getStartTime().toISOString(),
      end: ev.getEndTime().toISOString(),
      allDay: ev.isAllDayEvent(),
      location: ev.getLocation() || ''
    };
  });
}

${APPS_SCRIPT_ERROR_LOG_SNIPPET}`;
