import type {
  AnkiCard,
  B00Subject,
  LessonVideoGuide,
  SuggestedLessonVideo,
  VideoLang,
  YouTubeSearchVideo,
} from '../types/b00';

export const YT_CACHE_KEY = 'b00_yt_cache_v1';
const YT_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days quota-saving cache

export type VisualStyleFilter = 'all' | '3d' | 'experiment' | 'geometry';

export const VISUAL_STYLE_OPTIONS: { id: VisualStyleFilter; label: string }[] = [
  { id: 'all', label: 'Tất cả trực quan' },
  { id: '3d', label: '🎬 Mô phỏng 3D / Animation' },
  { id: 'experiment', label: '🧪 Thí nghiệm thực tế' },
  { id: 'geometry', label: '📐 Đồ thị & Tư duy hình học' },
];

export type VideoLangFilter = 'all' | VideoLang;

export const VIDEO_LANG_OPTIONS: { id: VideoLangFilter; label: string }[] = [
  { id: 'all', label: 'Tất cả (Anh + Việt)' },
  { id: 'vi', label: 'Tiếng Việt (B00/VSAT)' },
  { id: 'en', label: 'English (Visual/Sim)' },
];

export const MAX_VIDEO_RESULTS = 6;

export function extractYoutubeVideoId(rawUrl: string): string {
  const input = rawUrl.trim();
  if (!input) return '';
  const patterns = [
    /youtube\.com\/watch\?(?:[^#\s]*&)?v=([A-Za-z0-9_-]{11})/,
    /(?:youtu\.be\/)([A-Za-z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/,
    /^([A-Za-z0-9_-]{11})$/,
  ];
  for (const re of patterns) {
    const m = input.match(re);
    if (m && /^[A-Za-z0-9_-]{11}$/.test(m[1])) {
      return m[1];
    }
  }
  return '';
}

export interface ParsedVideoLink {
  provider: 'youtube' | 'instagram';
  videoId: string;
  embedUrl: string;
  /** Shorts và Reels mở sẵn ở khung dọc 9:16. */
  isVertical: boolean;
}

/** Nhận link YouTube, YouTube Shorts hoặc Instagram Reels; link khác trả về null. */
export function parseVideoLink(rawUrl: string): ParsedVideoLink | null {
  const input = rawUrl.trim();
  const youtubeId = extractYoutubeVideoId(input);
  if (youtubeId) {
    return {
      provider: 'youtube',
      videoId: youtubeId,
      embedUrl: `https://www.youtube.com/embed/${youtubeId}?rel=0`,
      isVertical: /youtube\.com\/shorts\//i.test(input),
    };
  }
  const reel = input.match(
    /^(?:https?:\/\/)?(?:www\.)?instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(reels?|p)\/([A-Za-z0-9_-]{5,40})(?:[/?#]|$)/i
  );
  if (reel) {
    const kind = reel[1].toLowerCase() === 'p' ? 'p' : 'reel';
    return {
      provider: 'instagram',
      videoId: reel[2],
      embedUrl: `https://www.instagram.com/${kind}/${reel[2]}/embed/`,
      isVertical: true,
    };
  }
  return null;
}

const VI_SUBJECT_SUFFIX: Record<B00Subject, string> = {
  'Toán học': 'Toán 12 luyện thi THPTQG VSAT',
  'Hóa học': 'Hóa 12 luyện thi THPTQG VSAT',
  'Sinh học': 'Sinh 12 luyện thi THPTQG VSAT',
};

const EN_SUBJECT_SUFFIX: Record<B00Subject, string> = {
  'Toán học': 'math visual explanation',
  'Hóa học': 'chemistry visual explanation',
  'Sinh học': 'biology visual explanation',
};

const STYLE_SUFFIX: Record<VisualStyleFilter, Record<VideoLang, string>> = {
  all: { vi: '', en: '' },
  '3d': { vi: 'mô phỏng 3D animation', en: '3D animation' },
  experiment: { vi: 'thí nghiệm thực tế', en: 'lab experiment demonstration' },
  geometry: { vi: 'đồ thị hình học trực quan', en: 'graph geometry visual' },
};

/** Từ khóa tự gõ được ưu tiên; để trống thì dùng truy vấn soạn sẵn của chuyên đề. */
export function buildLessonVideoQuery(params: {
  subject: B00Subject;
  topic: string;
  guide: LessonVideoGuide | undefined;
  customKeyword: string;
  style: VisualStyleFilter;
  lang: VideoLang;
}): string {
  const { subject, topic, guide, customKeyword, style, lang } = params;
  const suffix = (lang === 'vi' ? VI_SUBJECT_SUFFIX : EN_SUBJECT_SUFFIX)[subject];
  const preset = lang === 'vi' ? guide?.viQuery : guide?.enQuery;
  const keyword = customKeyword.trim();
  const base = keyword ? `${keyword} ${suffix}` : preset ?? `${topic} ${suffix}`;
  return [base, STYLE_SUFFIX[style][lang]].filter(Boolean).join(' ');
}

export function getLangsForFilter(filter: VideoLangFilter): VideoLang[] {
  return filter === 'all' ? ['vi', 'en'] : [filter];
}

/** Xen kẽ kết quả các ngôn ngữ, bỏ video trùng, giữ tối đa 6 video. */
export function interleaveVideos(lists: YouTubeSearchVideo[][]): YouTubeSearchVideo[] {
  const seen = new Set<string>();
  const out: YouTubeSearchVideo[] = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i += 1) {
    for (const list of lists) {
      const video = list[i];
      if (video && !seen.has(video.videoId)) {
        seen.add(video.videoId);
        out.push(video);
      }
    }
  }
  return out.slice(0, MAX_VIDEO_RESULTS);
}

function formatVideoDuration(totalSeconds: number): string {
  if (totalSeconds <= 0) return '';
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = String(totalSeconds % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function suggestedToSearchVideo(video: SuggestedLessonVideo): YouTubeSearchVideo {
  return {
    ...video,
    description: '',
    thumbnail: `https://i.ytimg.com/vi/${video.videoId}/mqdefault.jpg`,
    durationLabel: formatVideoDuration(video.durationSeconds),
    visualScore: 0,
    visualBadges: [],
  };
}

// ---------------------------------------------------------------------------
// YouTube Data API v3: gọi thẳng từ trình duyệt để chạy được trên static hosting
// ---------------------------------------------------------------------------
const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';
const YT_TIMEOUT_MS = 10_000;

export class YoutubeApiError extends Error {
  readonly noKey: boolean;

  constructor(message: string, noKey = false) {
    super(message);
    this.name = 'YoutubeApiError';
    this.noKey = noKey;
  }
}

interface GoogleApiErrorBody {
  error?: {
    message?: string;
    errors?: { reason?: string }[];
    details?: { reason?: string }[];
  };
}

interface YoutubeSnippet {
  title?: string;
  channelTitle?: string;
  description?: string;
  thumbnails?: Record<string, { url?: string } | undefined>;
}

interface YoutubeSearchResponse {
  items?: { id?: { videoId?: string }; snippet?: YoutubeSnippet }[];
}

interface YoutubeVideosResponse {
  items?: { id?: string; snippet?: YoutubeSnippet; contentDetails?: { duration?: string } }[];
}

/** Dịch lỗi của Google sang hướng xử lý cụ thể, kèm nguyên văn thông báo gốc. */
export function describeYoutubeApiError(status: number, body: GoogleApiErrorBody): string {
  const error = body.error;
  const reasons = [...(error?.details ?? []), ...(error?.errors ?? [])].map((d) => d.reason ?? '');
  const has = (...codes: string[]) => codes.some((code) => reasons.includes(code));
  // Thông báo của Google có thể chứa thẻ HTML (ví dụ lỗi quota)
  const original = (error?.message ?? '').replace(/<[^>]*>/g, '').trim();

  let hint: string;
  if (has('API_KEY_HTTP_REFERRER_BLOCKED', 'ipRefererBlocked') || /referr?er/i.test(original)) {
    hint = `Key đang chặn domain này. Thêm ${window.location.origin}/* vào "Website restrictions" của Key trong Google Cloud Console.`;
  } else if (has('API_KEY_IP_ADDRESS_BLOCKED')) {
    hint = 'Key đang giới hạn theo địa chỉ IP nên không dùng được từ trình duyệt. Đổi sang giới hạn theo website.';
  } else if (has('API_KEY_ANDROID_APP_BLOCKED', 'API_KEY_IOS_APP_BLOCKED')) {
    hint = 'Key chỉ dành cho ứng dụng di động. Đổi sang giới hạn theo website.';
  } else if (has('API_KEY_SERVICE_BLOCKED')) {
    hint = 'Key không được phép dùng YouTube Data API v3. Thêm API này vào "API restrictions" của Key.';
  } else if (has('SERVICE_DISABLED', 'accessNotConfigured')) {
    hint = 'Chưa bật YouTube Data API v3 cho project của Key. Bật trong Google Cloud Console rồi thử lại sau vài phút.';
  } else if (has('quotaExceeded', 'dailyLimitExceeded')) {
    hint = 'Key đã hết quota hôm nay. Quota được đặt lại lúc nửa đêm giờ Thái Bình Dương (14–15 giờ Việt Nam).';
  } else if (status === 429 || has('rateLimitExceeded', 'userRateLimitExceeded', 'RATE_LIMIT_EXCEEDED')) {
    hint = 'Đã chạm giới hạn số lượt gọi của Key. Chờ một lát rồi thử lại; nếu vẫn lỗi thì Key có thể đã hết quota.';
  } else if (has('API_KEY_INVALID', 'keyInvalid') || /API key (not valid|expired)/i.test(original)) {
    hint = 'Key sai hoặc đã hết hạn. Kiểm tra lại Key trong Cài đặt.';
  } else {
    hint = `YouTube API từ chối yêu cầu (HTTP ${status}).`;
  }
  return original ? `${hint} Google báo: "${original}"` : hint;
}

async function fetchYoutubeApi<T>(
  endpoint: 'search' | 'videos',
  params: Record<string, string>,
  apiKey: string
): Promise<T> {
  const key = apiKey.trim();
  if (!key) {
    throw new YoutubeApiError('Chưa nhập YouTube Data API v3 Key.', true);
  }
  let res: Response;
  try {
    res = await fetch(`${YT_API_BASE}/${endpoint}?${new URLSearchParams({ ...params, key })}`, {
      signal: AbortSignal.timeout(YT_TIMEOUT_MS),
    });
  } catch {
    throw new YoutubeApiError(
      'Không kết nối được tới googleapis.com. Kiểm tra mạng hoặc tiện ích chặn quảng cáo rồi thử lại.'
    );
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    throw new YoutubeApiError(describeYoutubeApiError(res.status, (body ?? {}) as GoogleApiErrorBody));
  }
  if (!body) {
    throw new YoutubeApiError('YouTube API trả về dữ liệu không đọc được. Thử lại sau.');
  }
  return body as T;
}

/** Gọi thử search.list; ném YoutubeApiError nếu Key không dùng được. */
export async function testYoutubeApiKey(apiKey: string): Promise<void> {
  await fetchYoutubeApi<YoutubeSearchResponse>(
    'search',
    { part: 'snippet', type: 'video', maxResults: '1', q: 'test' },
    apiKey
  );
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function parseIsoDurationSeconds(iso: string): number {
  const m = iso.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return 0;
  const [d, h, min, s] = m.slice(1).map((v) => Number(v ?? 0));
  return d * 86400 + h * 3600 + min * 60 + s;
}

const PREFERRED_EDU_CHANNEL_RE =
  /(cognito|organic chemistry tutor|professor dave explains|amoeba sisters|3blue1brown|khan academy)/i;

/** Ưu tiên video trực quan, cô đọng 4–20 phút. Giữ cùng thang điểm với server.ts. */
function scoreVisualLearningVideo(
  title: string,
  description: string,
  channelTitle: string,
  durationSeconds: number
): { score: number; badges: string[] } {
  const hay = `${title} ${description} ${channelTitle}`;
  const badges: string[] = [];
  let score = 10;

  if (PREFERRED_EDU_CHANNEL_RE.test(channelTitle)) {
    score += 30;
    badges.push('Kênh chọn lọc');
  }
  if (/(mô phỏng|3d|animation|hoạt hình|simulation|animated|cơ chế phân tử|mô hình)/i.test(hay)) {
    score += 32;
    badges.push('🎬 3D / Animation');
  }
  if (/(thí nghiệm|experiment|phản ứng trực tiếp|lab|thực tế|chuẩn độ|điện phân)/i.test(hay)) {
    score += 28;
    badges.push('🧪 Thí nghiệm');
  }
  if (
    /(trực quan|visual|đồ thị|hình học|geogebra|tư duy hình|3blue1brown|khan academy|amoeba sisters|crashcourse|crash course|ted-ed|veritasium|fuseschool)/i.test(
      hay
    )
  ) {
    score += 24;
    badges.push('📐 Trực quan');
  }

  if (durationSeconds >= 240 && durationSeconds <= 1200) {
    score += 22;
    badges.push('⏱️ Cô đọng 4–20p');
  } else if (durationSeconds > 1200 && durationSeconds <= 2100) {
    score += 8;
  } else if (durationSeconds > 3600) {
    score -= 18;
  } else if (durationSeconds > 0 && durationSeconds < 90) {
    score += 4;
  }

  if (badges.length === 0) badges.push('🎥 Bài giảng B00');
  return { score, badges: badges.slice(0, 3) };
}

export async function searchYoutubeVideos(
  query: string,
  lang: VideoLang,
  apiKey: string
): Promise<YouTubeSearchVideo[]> {
  const found = await fetchYoutubeApi<YoutubeSearchResponse>(
    'search',
    {
      part: 'snippet',
      type: 'video',
      videoEmbeddable: 'true',
      maxResults: '8',
      relevanceLanguage: lang,
      q: query.trim().slice(0, 200),
    },
    apiKey
  );
  const snippetById = new Map<string, YoutubeSnippet>();
  for (const item of found.items ?? []) {
    const id = item.id?.videoId ?? '';
    if (/^[A-Za-z0-9_-]{11}$/.test(id) && !snippetById.has(id)) {
      snippetById.set(id, item.snippet ?? {});
    }
  }
  if (snippetById.size === 0) return [];

  // search.list không có thời lượng và cắt ngắn mô tả nên cần thêm videos.list
  const details = await fetchYoutubeApi<YoutubeVideosResponse>(
    'videos',
    { part: 'contentDetails,snippet', id: [...snippetById.keys()].join(',') },
    apiKey
  );
  const detailById = new Map((details.items ?? []).map((d) => [d.id ?? '', d]));

  return [...snippetById]
    .map(([videoId, searchSnippet]) => {
      const detail = detailById.get(videoId);
      const snippet = detail?.snippet ?? searchSnippet;
      const title = decodeHtmlEntities(snippet.title || 'Video bài giảng');
      const channelTitle = decodeHtmlEntities(snippet.channelTitle || 'YouTube');
      const description = (snippet.description ?? '').slice(0, 600);
      const durationSeconds = parseIsoDurationSeconds(detail?.contentDetails?.duration ?? '');
      const { score, badges } = scoreVisualLearningVideo(
        title,
        description,
        channelTitle,
        durationSeconds
      );
      return {
        videoId,
        title,
        channelTitle,
        description,
        thumbnail:
          snippet.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
        durationSeconds,
        durationLabel: formatVideoDuration(durationSeconds),
        visualScore: score,
        visualBadges: badges,
        lang,
      };
    })
    .sort((a, b) => b.visualScore - a.visualScore);
}

export async function fetchYoutubeVideoInfo(
  videoId: string,
  apiKey: string
): Promise<{ title: string; channelTitle: string; description: string } | null> {
  const data = await fetchYoutubeApi<YoutubeVideosResponse>(
    'videos',
    { part: 'snippet', id: videoId },
    apiKey
  );
  const snippet = data.items?.[0]?.snippet;
  if (!snippet) return null;
  return {
    title: decodeHtmlEntities(snippet.title ?? ''),
    channelTitle: decodeHtmlEntities(snippet.channelTitle ?? ''),
    description: (snippet.description ?? '').slice(0, 2400),
  };
}

export function buildYoutubeFallbackSearchUrl(query: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query.trim())}`;
}

interface YoutubeCacheEntry {
  items: YouTubeSearchVideo[];
  cachedAt: number;
}

type YoutubeCacheStore = Record<string, YoutubeCacheEntry>;

function readYoutubeCacheStore(): YoutubeCacheStore {
  try {
    const raw = window.localStorage.getItem(YT_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as YoutubeCacheStore) : {};
  } catch {
    return {};
  }
}

function makeYtCacheKey(subject: B00Subject, query: string, lang: VideoLang): string {
  return `${subject}::${lang}::${query.trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

export function readYoutubeSearchCache(
  subject: B00Subject,
  query: string,
  lang: VideoLang
): YouTubeSearchVideo[] | null {
  const hit = readYoutubeCacheStore()[makeYtCacheKey(subject, query, lang)];
  if (!hit || !Array.isArray(hit.items)) return null;
  if (Date.now() - Number(hit.cachedAt || 0) > YT_CACHE_TTL_MS) {
    return null;
  }
  return hit.items;
}

export function writeYoutubeSearchCache(
  subject: B00Subject,
  query: string,
  lang: VideoLang,
  items: YouTubeSearchVideo[]
): void {
  try {
    const store = readYoutubeCacheStore();
    const now = Date.now();
    // Prune expired or excessive entries
    const entries = Object.entries(store)
      .filter(([, v]) => now - Number(v?.cachedAt || 0) <= YT_CACHE_TTL_MS)
      .slice(-39);
    const next: YoutubeCacheStore = Object.fromEntries(entries);
    next[makeYtCacheKey(subject, query, lang)] = {
      items,
      cachedAt: now,
    };
    window.localStorage.setItem(YT_CACHE_KEY, JSON.stringify(next));
  } catch {
    // Ignore localStorage quota errors
  }
}

export function slugifyAnkiTag(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function buildLessonTag(subject: B00Subject, topic: string): string {
  const subj = slugifyAnkiTag(subject);
  const top = slugifyAnkiTag(topic).slice(0, 40);
  return `B00_${subj}_${top || 'BaiHoc'}`;
}

export function parseBulkAnkiTsvText(
  rawText: string,
  subject: B00Subject,
  topic: string,
  lessonId: string
): Omit<AnkiCard, 'id' | 'createdAt'>[] {
  const defaultTag = buildLessonTag(subject, topic);
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const cards: Omit<AnkiCard, 'id' | 'createdAt'>[] = [];
  for (const line of lines) {
    // Skip header line if user pasted TSV headers
    if (/^(mặt trước|front)\s*[\t|]/i.test(line)) continue;

    let cols: string[];
    if (line.includes('\t')) {
      cols = line.split('\t').map((c) => c.trim());
    } else if (line.includes(' | ')) {
      cols = line.split(' | ').map((c) => c.trim());
    } else if (line.includes('|')) {
      cols = line.split('|').map((c) => c.trim());
    } else if (line.includes('::')) {
      cols = line.split('::').map((c) => c.trim());
    } else {
      continue;
    }

    const front = (cols[0] || '').trim();
    const back = (cols[1] || '').trim();
    const customTag = (cols[2] || '').trim();
    if (!front || !back) continue;

    cards.push({
      subject,
      topic,
      lessonId,
      front,
      back,
      tags: customTag || defaultTag,
    });
  }
  return cards;
}

export function exportLessonAnkiTsv(
  cards: AnkiCard[],
  subject: B00Subject,
  topic: string
): void {
  const fallbackTag = buildLessonTag(subject, topic);
  const cleanCell = (val: string) =>
    val.replace(/\t/g, ' ').replace(/\r?\n/g, '<br>').trim();

  const rows = cards.map((card) => {
    const tag = (card.tags || fallbackTag).replace(/\t/g, ' ').trim();
    return `${cleanCell(card.front)}\t${cleanCell(card.back)}\t${tag}`;
  });

  const blob = new Blob([rows.join('\n')], {
    type: 'text/tab-separated-values;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Anki_SynapsePro_${slugifyAnkiTag(topic).slice(0, 32) || 'B00'}.tsv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
