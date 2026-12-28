import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SubjectBadge } from './SubjectBadge';
import {
  PlayCircle,
  Eye,
  EyeOff,
  Search,
  Loader2,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Sparkles,
  RefreshCw,
  ExternalLink,
  Trash2,
  Upload,
  Download,
  Target,
  Settings,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Link2,
  PanelLeftClose,
  PanelLeftOpen,
  RectangleHorizontal,
  X,
} from 'lucide-react';
import { MathText } from './MathText';
import type {
  AnkiCard,
  ArenaQuestion,
  ArenaQuestionFormat,
  B00Subject,
  ConceptLookupResult,
  FormulaFilter,
  MicroLesson,
  MicroLessonNote5,
  PersistentConfig,
  VideoLang,
  YouTubeSearchVideo,
} from '../types/b00';
import { LESSON_VIDEO_GUIDES, QUESTION_FORMAT_OPTIONS, SUBJECTS } from '../data/microVideosData';
import {
  getCachedConceptLookup,
  normalizeShortAnswerValue,
  saveConceptLookupToCache,
} from '../utils/aiCache';
import { buildDefaultNote5FromLesson, mergeTwoNotes5 } from '../utils/lessonNotes';
import { stripStrongAndTags } from '../utils/textHelpers';
import {
  VIDEO_LANG_OPTIONS,
  VISUAL_STYLE_OPTIONS,
  type VideoLangFilter,
  type VisualStyleFilter,
  buildLessonTag,
  buildLessonVideoQuery,
  buildYoutubeFallbackSearchUrl,
  exportLessonAnkiTsv,
  getLangsForFilter,
  interleaveVideos,
  parseBulkAnkiTsvText,
  parseVideoLink,
  readYoutubeSearchCache,
  suggestedToSearchVideo,
  writeYoutubeSearchCache,
} from '../utils/youtubeHelper';

type VideoLayout = 'theater' | 'split';

const LAYOUT_STORAGE_KEY = 'b00_micro_layout_v1';

function readSavedLayout(): VideoLayout {
  try {
    return window.localStorage.getItem(LAYOUT_STORAGE_KEY) === 'split' ? 'split' : 'theater';
  } catch {
    return 'theater';
  }
}

interface LangSearchOutcome {
  items: YouTubeSearchVideo[];
  fromCache: boolean;
  noKey: boolean;
  error: string | null;
}

/**
 * Hai bố cục dùng chung một cây DOM (chỉ đổi grid-area) để chuyển chế độ
 * không nạp lại iframe và không làm video phát lại từ đầu.
 */
const LAYOUT_GRID_CLASS: Record<VideoLayout, string> = {
  theater:
    "@min-[820px]:grid-cols-[minmax(0,1fr)_minmax(300px,380px)] @min-[820px]:grid-rows-[auto_auto_1fr] @min-[820px]:[grid-template-areas:'player_player'_'notes_tools'_'extras_tools']",
  split:
    "@min-[820px]:grid-cols-[minmax(0,65fr)_minmax(0,35fr)] @min-[820px]:grid-rows-[auto_auto_1fr] @min-[820px]:[grid-template-areas:'player_notes'_'player_tools'_'player_extras']",
};

interface MicroVideoWorkspaceProps {
  initialLessonId?: string;
  lessons: MicroLesson[];
  config: PersistentConfig;
  savedVideos: Record<string, string>;
  savedNotes: Record<string, MicroLessonNote5>;
  lessonQuestions: Record<string, ArenaQuestion[]>;
  completedLessonIds: string[];
  ankiCards: AnkiCard[];
  savedFronts: Set<string>;
  onSaveVideoUrl: (lessonId: string, url: string) => void;
  onSaveLessonNote: (lessonId: string, note: MicroLessonNote5) => void;
  onAppendLessonQuestions: (lessonId: string, items: ArenaQuestion[]) => void;
  onPushQuestionsToArena: (items: ArenaQuestion[]) => void;
  onToggleLessonCompleted: (lessonId: string) => void;
  onAddAnkiCardsBatch: (cards: Omit<AnkiCard, 'id' | 'createdAt'>[]) => number;
  onDeleteAnkiCard: (id: string) => void;
  onOpenFormulaForSubject: (subject: FormulaFilter, query?: string) => void;
  onJumpToFeynman: (subject: B00Subject, topic: string) => void;
  onJumpToArena: () => void;
  onOpenSettings: () => void;
  onTriggerBackgroundSync: () => void;
  onNotify: (msg: string) => void;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
}

export const MicroVideoWorkspace: React.FC<MicroVideoWorkspaceProps> = ({
  initialLessonId,
  lessons,
  config,
  savedVideos,
  savedNotes,
  lessonQuestions,
  completedLessonIds,
  ankiCards,
  savedFronts,
  onSaveVideoUrl,
  onSaveLessonNote,
  onAppendLessonQuestions,
  onPushQuestionsToArena,
  onToggleLessonCompleted,
  onAddAnkiCardsBatch,
  onDeleteAnkiCard,
  onOpenFormulaForSubject,
  onJumpToFeynman,
  onJumpToArena,
  onOpenSettings,
  onTriggerBackgroundSync,
  onNotify,
  sidebarCollapsed,
  onToggleSidebar,
}) => {
  const [initialLesson] = useState(
    () =>
      lessons.find((l) => l.id === initialLessonId) ??
      lessons.find((l) => l.subject === 'Hóa học') ??
      lessons[0]
  );
  const [selectedSubject, setSelectedSubject] = useState<B00Subject>(
    initialLesson?.subject ?? 'Hóa học'
  );
  const [selectedLessonId, setSelectedLessonId] = useState<string>(initialLesson?.id ?? '');
  const [aspectMode, setAspectMode] = useState<'16:9' | '9:16'>('16:9');
  const [layout, setLayout] = useState<VideoLayout>(readSavedLayout);
  const [videoInput, setVideoInput] = useState('');
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [autoplayVideoId, setAutoplayVideoId] = useState('');
  const playerRef = useRef<HTMLDivElement>(null);
  const conceptRef = useRef<HTMLElement>(null);
  const [selectedVideoMeta, setSelectedVideoMeta] = useState<{
    videoId: string;
    title: string;
    channelTitle: string;
    description: string;
  } | null>(null);

  // Part 2: Auto Visual Learning Video Search
  const [customKeyword, setCustomKeyword] = useState('');
  const [videoLang, setVideoLang] = useState<VideoLangFilter>('all');
  const [visualStyle, setVisualStyle] = useState<VisualStyleFilter>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [ytLoading, setYtLoading] = useState(false);
  const [ytResults, setYtResults] = useState<YouTubeSearchVideo[]>([]);
  const [resultSource, setResultSource] = useState<'api' | 'cache' | 'suggested'>('api');
  const [ytNoKeyError, setYtNoKeyError] = useState(false);
  const [ytErrorMsg, setYtErrorMsg] = useState<string | null>(null);
  // Kết quả về trễ của chuyên đề hoặc bộ lọc cũ bị bỏ qua
  const searchRunRef = useRef(0);

  // Part 3: AI Summarize Video -> Note 5 layers + 5-8 Anki Cards
  const [showTranscriptBox, setShowTranscriptBox] = useState(false);
  const [extraTranscript, setExtraTranscript] = useState('');
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [pendingSummary, setPendingSummary] = useState<{
    note5: MicroLessonNote5;
    ankiCards: { front: string; back: string }[];
    model: string;
  } | null>(null);

  // Part 5a: Cloze Blur & Text Selection Lookup
  const [blurMode, setBlurMode] = useState(false);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [selectedPhrase, setSelectedPhrase] = useState('');

  // Part 4 - Block 1: Concept Lookup
  const [conceptQuery, setConceptQuery] = useState('');
  const [conceptLoading, setConceptLoading] = useState(false);
  const [conceptResult, setConceptResult] = useState<ConceptLookupResult | null>(null);

  // Part 4 - Block 2: Lesson Anki Deck Bulk Importer
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [bulkTsvText, setBulkTsvText] = useState('');

  // Part 5b: Generate 5 Practice Questions
  const [genFormat, setGenFormat] = useState<'all' | ArenaQuestionFormat>('all');
  const [genQLoading, setGenQLoading] = useState(false);
  const [inlineAnswers, setInlineAnswers] = useState<
    Record<
      string,
      {
        mcq?: number;
        tf?: Record<number, boolean>;
        match?: Record<number, string>;
        short?: string;
        checked?: boolean;
      }
    >
  >({});

  const completedSet = useMemo(() => new Set(completedLessonIds), [completedLessonIds]);

  const subjectLessons = useMemo(
    () => lessons.filter((l) => l.subject === selectedSubject),
    [lessons, selectedSubject]
  );

  const activeLesson = useMemo(() => {
    const found = subjectLessons.find((l) => l.id === selectedLessonId);
    return found ?? subjectLessons[0] ?? lessons[0];
  }, [subjectLessons, selectedLessonId, lessons]);

  // Sync lesson-bound inputs whenever activeLesson changes
  useEffect(() => {
    if (!activeLesson) return;
    setVideoInput(savedVideos[activeLesson.id] ?? '');
    searchRunRef.current += 1;
    setCustomKeyword('');
    setSearchOpen(false);
    setShowLinkForm(false);
    setAutoplayVideoId('');
    setYtLoading(false);
    setYtResults([]);
    setYtErrorMsg(null);
    setYtNoKeyError(false);
    setSelectedVideoMeta(null);
    setPendingSummary(null);
    setExtraTranscript('');
    setRevealedKeys({});
    setSelectedPhrase('');
    setConceptResult(null);
  }, [activeLesson?.id]);

  const videoGuide = activeLesson ? LESSON_VIDEO_GUIDES[activeLesson.id] : undefined;
  const savedVideoUrl = activeLesson ? savedVideos[activeLesson.id] : undefined;
  // Chuỗi rỗng nghĩa là người dùng đã chủ động gỡ video, nên không phát lại video mẫu
  const activeVideoUrl = savedVideoUrl ?? videoGuide?.videos[0]?.videoId ?? '';
  const isSampleVideo = savedVideoUrl === undefined && Boolean(activeVideoUrl);
  const activeVideo = useMemo(() => parseVideoLink(activeVideoUrl), [activeVideoUrl]);
  const activeVideoId = activeVideo?.provider === 'youtube' ? activeVideo.videoId : '';
  const embedUrl = activeVideo
    ? activeVideoId && activeVideoId === autoplayVideoId
      ? `${activeVideo.embedUrl}&autoplay=1`
      : activeVideo.embedUrl
    : '';
  const activeVideoInfo = activeVideoId
    ? selectedVideoMeta?.videoId === activeVideoId
      ? selectedVideoMeta
      : videoGuide?.videos.find((v) => v.videoId === activeVideoId)
    : undefined;

  // Shorts/Reels mở khung dọc, video thường mở khung ngang; vẫn đổi tay được sau đó
  useEffect(() => {
    setAspectMode(activeVideo?.isVertical ? '9:16' : '16:9');
  }, [activeLesson?.id, activeVideo]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, layout);
    } catch {
      // Chế độ riêng tư: bố cục chỉ giữ trong phiên này
    }
  }, [layout]);

  const activeNote5: MicroLessonNote5 = useMemo(() => {
    if (!activeLesson) {
      return {
        overview: '',
        mechanism: '',
        problemTypes: '',
        examTraps: '',
        threeLineTakeaway: '',
      };
    }
    return savedNotes[activeLesson.id] ?? buildDefaultNote5FromLesson(activeLesson);
  }, [activeLesson, savedNotes]);

  const lessonAnkiCards = useMemo(() => {
    if (!activeLesson) return [];
    const topicLower = activeLesson.topic.trim().toLowerCase();
    return ankiCards.filter(
      (c) =>
        c.lessonId === activeLesson.id ||
        (c.subject === activeLesson.subject &&
          c.topic.trim().toLowerCase() === topicLower)
    );
  }, [ankiCards, activeLesson]);

  const activeGeneratedQuestions = useMemo(() => {
    if (!activeLesson) return [];
    return lessonQuestions[activeLesson.id] ?? [];
  }, [lessonQuestions, activeLesson]);

  const buildQueryFor = (lang: VideoLang) =>
    activeLesson
      ? buildLessonVideoQuery({
          subject: activeLesson.subject,
          topic: activeLesson.topic,
          guide: videoGuide,
          customKeyword,
          style: visualStyle,
          lang,
        })
      : '';

  const handleSelectSubject = (subj: B00Subject) => {
    setSelectedSubject(subj);
    const first = lessons.find((l) => l.subject === subj);
    if (first) {
      setSelectedLessonId(first.id);
    }
  };

  const handleSelectLesson = (lesson: MicroLesson) => {
    setSelectedLessonId(lesson.id);
  };

  const handleSaveVideo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLesson) return;
    const raw = videoInput.trim();
    if (!raw) {
      onSaveVideoUrl(activeLesson.id, '');
      setSelectedVideoMeta(null);
      onNotify('Đã gỡ liên kết video của bài học này.');
      onTriggerBackgroundSync();
      return;
    }
    if (!parseVideoLink(raw)) {
      onNotify(
        'Link không hợp lệ. Dán link YouTube, YouTube Shorts hoặc Instagram Reels (instagram.com/reel/...).'
      );
      return;
    }
    onSaveVideoUrl(activeLesson.id, raw);
    setShowLinkForm(false);
    playerRef.current?.scrollIntoView({ block: 'start' });
    onNotify(`Đã lưu video bài giảng cho "${activeLesson.title}".`);
    onTriggerBackgroundSync();
  };

  // Part 2: tìm video theo từng ngôn ngữ, mỗi ngôn ngữ có cache 7 ngày riêng
  const searchOneLang = async (
    subject: B00Subject,
    lang: VideoLang,
    forceRefresh: boolean
  ): Promise<LangSearchOutcome> => {
    const query = buildQueryFor(lang);
    const cached = forceRefresh ? null : readYoutubeSearchCache(subject, query, lang);
    if (cached && cached.length > 0) {
      return { items: cached, fromCache: true, noKey: false, error: null };
    }
    try {
      const res = await fetch('/api/youtube/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query,
          lang,
          youtubeApiKey: (config.youtubeApiKey || '').trim(),
        }),
      });
      const data = (await res.json()) as {
        items?: YouTubeSearchVideo[];
        noKey?: boolean;
        error?: string;
      };
      if (!res.ok) {
        return {
          items: [],
          fromCache: false,
          noKey: Boolean(data.noKey),
          error: data.error || 'Không tìm được video YouTube.',
        };
      }
      const items = (Array.isArray(data.items) ? data.items : []).map((v) => ({ ...v, lang }));
      if (items.length > 0) writeYoutubeSearchCache(subject, query, lang, items);
      return { items, fromCache: false, noKey: false, error: null };
    } catch {
      return {
        items: [],
        fromCache: false,
        noKey: false,
        error: 'Không kết nối được máy chủ tìm video.',
      };
    }
  };

  const handleSearchVideos = async (
    langFilter: VideoLangFilter = videoLang,
    forceRefresh = false
  ) => {
    if (!activeLesson) return;
    const runId = searchRunRef.current + 1;
    searchRunRef.current = runId;
    const langs = getLangsForFilter(langFilter);
    setSearchOpen(true);
    setYtErrorMsg(null);
    setYtNoKeyError(false);
    setYtResults([]);
    setYtLoading(true);

    const outcomes = await Promise.all(
      langs.map((lang) => searchOneLang(activeLesson.subject, lang, forceRefresh))
    );
    if (searchRunRef.current !== runId) return;
    setYtLoading(false);

    const failed = outcomes.find((o) => o.error);
    const found = interleaveVideos(outcomes.map((o) => o.items));
    if (found.length > 0) {
      setYtResults(found);
      setResultSource(outcomes.every((o) => o.fromCache) ? 'cache' : 'api');
      if (failed?.error) setYtErrorMsg(failed.error);
      return;
    }

    // Chưa có key, hết quota hoặc không có kết quả: dùng video mẫu của chuyên đề
    const suggested = (videoGuide?.videos ?? []).map(suggestedToSearchVideo);
    setYtResults(
      interleaveVideos(langs.map((lang) => suggested.filter((v) => v.lang === lang)))
    );
    setResultSource('suggested');
    if (failed?.noKey) {
      setYtNoKeyError(true);
    } else {
      setYtErrorMsg(failed?.error ?? 'YouTube không có video khớp từ khóa này. Thử rút gọn từ khóa.');
    }
  };

  const handleChangeVideoLang = (next: VideoLangFilter) => {
    setVideoLang(next);
    if (searchOpen) void handleSearchVideos(next);
  };

  const handleCloseSearch = () => {
    searchRunRef.current += 1;
    setYtLoading(false);
    setSearchOpen(false);
  };

  const handleChooseVideo = (vid: YouTubeSearchVideo) => {
    if (!activeLesson) return;
    const watchUrl = `https://www.youtube.com/watch?v=${vid.videoId}`;
    setVideoInput(watchUrl);
    setAutoplayVideoId(vid.videoId);
    onSaveVideoUrl(activeLesson.id, watchUrl);
    setSelectedVideoMeta({
      videoId: vid.videoId,
      title: vid.title,
      channelTitle: vid.channelTitle,
      description: vid.description,
    });
    handleCloseSearch();
    playerRef.current?.scrollIntoView({ block: 'start' });
    onNotify(`Đang phát và đã lưu "${vid.title}" vào chuyên đề.`);
    onTriggerBackgroundSync();
  };

  // Part 3: AI Summarize Video into 5-Layer Note & 5-8 Anki Cards
  const handleSummarizeVideoWithAi = async () => {
    if (!activeLesson) return;
    setSummaryLoading(true);
    setPendingSummary(null);
    try {
      let videoTitle = activeVideoInfo?.title ?? '';
      let channelTitle = activeVideoInfo?.channelTitle ?? '';
      let videoDescription =
        selectedVideoMeta && selectedVideoMeta.videoId === activeVideoId
          ? selectedVideoMeta.description
          : '';

      // Pull full YouTube snippet if video is attached & metadata not yet loaded
      if (activeVideoId && !videoDescription) {
        try {
          const infoRes = await fetch('/api/youtube/video-info', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              videoId: activeVideoId,
              youtubeApiKey: (config.youtubeApiKey || '').trim(),
            }),
          });
          if (infoRes.ok) {
            const info = (await infoRes.json()) as {
              title?: string;
              channelTitle?: string;
              description?: string;
            };
            videoTitle = info.title || videoTitle;
            channelTitle = info.channelTitle || channelTitle;
            videoDescription = info.description || videoDescription;
            setSelectedVideoMeta({
              videoId: activeVideoId,
              title: videoTitle,
              channelTitle,
              description: videoDescription,
            });
          }
        } catch {
          // Proceed gracefully with lesson metadata + transcript
        }
      }

      const res = await fetch('/api/summarize-micro-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: activeLesson.subject,
          topic: activeLesson.topic,
          lessonTitle: activeLesson.title,
          videoTitle,
          channelTitle,
          videoDescription,
          extraTranscript: extraTranscript.trim(),
        }),
      });
      const data = (await res.json()) as {
        note5?: MicroLessonNote5;
        ankiCards?: { front: string; back: string }[];
        model?: string;
        error?: string;
      };
      if (!res.ok || !data.note5) {
        throw new Error(data.error || 'Không thể tóm tắt Video bằng AI.');
      }
      setPendingSummary({
        note5: data.note5,
        ankiCards: Array.isArray(data.ankiCards) ? data.ankiCards : [],
        model: data.model || 'gemini-3.5-flash-lite',
      });
      onNotify(
        `✨ AI đã tạo xong Note 5 tầng & ${data.ankiCards?.length ?? 0} thẻ Anki! Hãy chọn Ghi đè hoặc Nối tiếp.`
      );
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Lỗi khi gọi AI tóm tắt Video.');
    } finally {
      setSummaryLoading(false);
    }
  };

  const handleApplyPendingSummary = (mode: 'overwrite' | 'append') => {
    if (!activeLesson || !pendingSummary) return;
    const nextNote =
      mode === 'overwrite'
        ? pendingSummary.note5
        : mergeTwoNotes5(activeNote5, pendingSummary.note5);

    onSaveLessonNote(activeLesson.id, nextNote);

    const tag = buildLessonTag(activeLesson.subject, activeLesson.topic);
    const addedCount = onAddAnkiCardsBatch(
      pendingSummary.ankiCards.map((c) => ({
        subject: activeLesson.subject,
        topic: activeLesson.topic,
        lessonId: activeLesson.id,
        front: c.front,
        back: c.back,
        tags: tag,
      }))
    );

    setPendingSummary(null);
    setRevealedKeys({});
    onNotify(
      mode === 'overwrite'
        ? `✅ Đã ghi đè Note 5 tầng & nạp ${addedCount} thẻ Anki mới vào bài học!`
        : `✅ Đã nối tiếp vào Note 5 tầng & nạp ${addedCount} thẻ Anki mới!`
    );
    onTriggerBackgroundSync();
  };

  // Part 4 - Block 1: Concept Lookup
  const handleLookupConcept = async (termOverride?: string) => {
    const term = (termOverride ?? conceptQuery).trim();
    if (!term || !activeLesson) return;
    if (termOverride) setConceptQuery(termOverride);

    const cached = getCachedConceptLookup(activeLesson.subject, term);
    if (cached) {
      setConceptResult(cached);
      onNotify(`⚡ Đã trả kết quả "${cached.term}" từ bộ nhớ đệm 0ms (b00_ai_cache_v1).`);
      return;
    }

    setConceptLoading(true);
    try {
      const res = await fetch('/api/lookup-concept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          term,
          subject: activeLesson.subject,
          contextTitle: `${activeLesson.title} (${activeLesson.topic})`,
        }),
      });
      const data = (await res.json()) as {
        concept?: ConceptLookupResult;
        error?: string;
      };
      if (!res.ok || !data.concept) {
        throw new Error(data.error || 'Không tra cứu được khái niệm.');
      }
      saveConceptLookupToCache(activeLesson.subject, term, data.concept);
      setConceptResult(data.concept);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Lỗi kết nối tra cứu AI.');
    } finally {
      setConceptLoading(false);
    }
  };

  const handleSaveLookupResultToLessonAnki = () => {
    if (!activeLesson || !conceptResult) return;
    const tag = buildLessonTag(activeLesson.subject, activeLesson.topic);
    const added = onAddAnkiCardsBatch([
      {
        subject: activeLesson.subject,
        topic: activeLesson.topic,
        lessonId: activeLesson.id,
        front: conceptResult.ankiFront || conceptResult.term,
        back: `${conceptResult.definition}\nBản chất: ${conceptResult.mechanism}\n⚠️ Bẫy đề thi: ${conceptResult.examTrap}`,
        tags: tag,
      },
    ]);
    if (added > 0) {
      onNotify(`✅ Đã nạp "${conceptResult.term}" vào bộ thẻ Anki của bài học.`);
      onTriggerBackgroundSync();
    } else {
      onNotify('Khái niệm này đã có trong bộ thẻ Anki.');
    }
  };

  // Part 4 - Block 2: Bulk Import TSV / Paste
  const handleBulkImportSubmit = () => {
    if (!activeLesson) return;
    const parsed = parseBulkAnkiTsvText(
      bulkTsvText,
      activeLesson.subject,
      activeLesson.topic,
      activeLesson.id
    );
    if (parsed.length === 0) {
      onNotify(
        'Không đọc được thẻ hợp lệ. Dùng định dạng mỗi dòng: Mặt trước [Tab] Mặt sau hoặc Mặt trước | Mặt sau.'
      );
      return;
    }
    const added = onAddAnkiCardsBatch(parsed);
    setBulkTsvText('');
    setShowBulkImport(false);
    onNotify(`📥 Đã nạp ${added} thẻ Anki mới vào bài học (bỏ qua thẻ trùng).`);
    onTriggerBackgroundSync();
  };

  const handleBulkTsvFileUpload = (file: File) => {
    if (!activeLesson) return;
    if (file.size > 2 * 1024 * 1024) {
      onNotify('File .tsv vượt quá giới hạn 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      const parsed = parseBulkAnkiTsvText(
        content,
        activeLesson.subject,
        activeLesson.topic,
        activeLesson.id
      );
      if (parsed.length === 0) {
        onNotify('File không có dòng hợp lệ (cần tối thiểu 2 cột cách nhau bởi dấu Tab).');
        return;
      }
      const added = onAddAnkiCardsBatch(parsed);
      setShowBulkImport(false);
      onNotify(`📥 Đã nhập ${added} thẻ từ file "${file.name}" vào bộ Anki bài học.`);
      onTriggerBackgroundSync();
    };
    reader.readAsText(file);
  };

  // Part 5a: Safe React Renderer for <strong> tags + Cloze Blur (4.5px) + KaTeX — ZERO dangerouslySetInnerHTML!
  const renderNoteLayerText = (layerKey: string, text: string) => {
    if (!activeLesson || !text) return null;
    const hasStrongTag = /<strong>[\s\S]*?<\/strong>/i.test(text);

    if (hasStrongTag) {
      const segments = text.split(/(<strong>[\s\S]*?<\/strong>)/gi);
      return segments.map((seg, idx) => {
        const match = seg.match(/^<strong>([\s\S]*?)<\/strong>$/i);
        if (match) {
          const inner = stripStrongAndTags(match[1]);
          const keyId = `${activeLesson.id}_${layerKey}_st_${idx}`;
          if (!blurMode) {
            return (
              <strong
                key={keyId}
                className="font-semibold text-ink bg-selected px-1 rounded"
              >
                <MathText text={inner} />
              </strong>
            );
          }
          const revealed = Boolean(revealedKeys[keyId]);
          return (
            <button
              key={keyId}
              type="button"
              onClick={() =>
                setRevealedKeys((prev) => ({ ...prev, [keyId]: !prev[keyId] }))
              }
              title="Chạm để hiện/ẩn từ khóa"
              className={`inline-term mx-0.5 px-1.5 py-0.5 rounded font-semibold transition-all cursor-pointer ${
                revealed
                  ? 'bg-primary-soft text-primary-ink'
                  : 'bg-selected text-ink select-none blur-[4.5px] hover:blur-[2px]'
              }`}
            >
              <MathText text={inner} />
            </button>
          );
        }
        return (
          <MathText
            key={`${layerKey}_t_${idx}`}
            text={stripStrongAndTags(seg)}
          />
        );
      });
    }

    // Fallback: use activeLesson.clozeKeywords for built-in notes without <strong>
    const clean = stripStrongAndTags(text);
    const keywords = activeLesson.clozeKeywords;
    if (!blurMode || keywords.length === 0) {
      return <MathText text={clean} />;
    }

    let parts: React.ReactNode[] = [clean];
    keywords.forEach((kw) => {
      const nextParts: React.ReactNode[] = [];
      parts.forEach((part, pIdx) => {
        if (typeof part !== 'string') {
          nextParts.push(part);
          return;
        }
        const segs = part.split(kw);
        segs.forEach((seg, sIdx) => {
          if (seg) nextParts.push(seg);
          if (sIdx < segs.length - 1) {
            const keyId = `${activeLesson.id}_${layerKey}_${kw}_${pIdx}_${sIdx}`;
            const revealed = Boolean(revealedKeys[keyId]);
            nextParts.push(
              <button
                key={keyId}
                type="button"
                onClick={() =>
                  setRevealedKeys((prev) => ({ ...prev, [keyId]: !prev[keyId] }))
                }
                title="Chạm để hiện/ẩn từ khóa"
                className={`inline-term mx-0.5 px-1.5 py-0.5 rounded font-semibold transition-all cursor-pointer ${
                  revealed
                    ? 'bg-primary-soft text-primary-ink'
                    : 'bg-selected text-ink select-none blur-[4.5px] hover:blur-[2px]'
                }`}
              >
                <MathText text={kw} />
              </button>
            );
          }
        });
      });
      parts = nextParts;
    });
    return parts.map((part, idx) =>
      typeof part === 'string' ? (
        <MathText key={`${layerKey}_p_${idx}`} text={part} />
      ) : (
        <React.Fragment key={`${layerKey}_n_${idx}`}>{part}</React.Fragment>
      )
    );
  };

  const handleNoteTextMouseUp = () => {
    try {
      const sel = window.getSelection()?.toString().trim() || '';
      if (sel.length >= 2 && sel.length <= 80) {
        setSelectedPhrase(sel);
      } else {
        setSelectedPhrase('');
      }
    } catch {
      // Ignore selection errors
    }
  };

  // Part 5b: Generate 5 Practice Questions for the Active Lesson
  const handleGenerate5Questions = async () => {
    if (!activeLesson) return;
    setGenQLoading(true);
    try {
      const noteSummary = [
        stripStrongAndTags(activeNote5.overview),
        stripStrongAndTags(activeNote5.mechanism),
        stripStrongAndTags(activeNote5.examTraps),
      ]
        .join(' | ')
        .slice(0, 850);

      const res = await fetch('/api/generate-micro-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: activeLesson.subject,
          topic: activeLesson.topic,
          lessonTitle: activeLesson.title,
          format: genFormat,
          noteSummary,
        }),
      });
      const data = (await res.json()) as {
        items?: ArenaQuestion[];
        error?: string;
      };
      if (!res.ok || !Array.isArray(data.items) || data.items.length === 0) {
        throw new Error(data.error || 'Chưa tạo được bộ 5 câu hỏi.');
      }
      onAppendLessonQuestions(activeLesson.id, data.items);
      onNotify(`🎯 Đã tạo thêm ${data.items.length} câu hỏi chuẩn B00 cho "${activeLesson.topic}"!`);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Lỗi khi tạo 5 câu hỏi AI.');
    } finally {
      setGenQLoading(false);
    }
  };

  if (!activeLesson) return null;

  const subjectDoneCount = subjectLessons.filter((l) => completedSet.has(l.id)).length;

  const isDone = completedSet.has(activeLesson.id);
  const lessonIndex = subjectLessons.findIndex((l) => l.id === activeLesson.id);
  const SidebarIcon = sidebarCollapsed ? PanelLeftOpen : PanelLeftClose;
  // Khi mở bảng phụ, khối video cao hơn màn hình nên không ghim nữa
  const pinPlayer =
    layout === 'split' &&
    aspectMode === '16:9' &&
    !searchOpen &&
    !showLinkForm &&
    !showTranscriptBox &&
    !pendingSummary;
  const isConceptSaved = conceptResult
    ? savedFronts.has((conceptResult.ankiFront || conceptResult.term).trim().toLowerCase())
    : false;

  const subjectShadowClass =
    activeLesson.subject === 'Toán học'
      ? 'nb-card-math'
      : activeLesson.subject === 'Hóa học'
        ? 'nb-card-chem'
        : 'nb-card-bio';

  return (
    <div className="@container space-y-3">
      {/* Thanh chọn chuyên đề một dòng + chế độ xem */}
      <section
        aria-label="Chọn chuyên đề và chế độ xem"
        className="flex flex-wrap items-center gap-2"
      >
        <h1 className="sr-only">Học Vi Mô qua Video</h1>
        <div role="group" aria-label="Môn học" className="flex gap-2">
          {SUBJECTS.map((subj) => {
            const active = selectedSubject === subj;
            return (
              <button
                key={subj}
                type="button"
                data-subject={subj}
                onClick={() => handleSelectSubject(subj)}
                aria-pressed={active}
                className={`nb-btn px-3 text-xs ${active ? 'nb-btn-yellow' : 'nb-btn-soft'}`}
              >
                {subj}
              </button>
            );
          })}
        </div>

        <div className="flex flex-1 basis-[320px] min-w-0 items-center gap-2">
          <button
            type="button"
            disabled={lessonIndex <= 0}
            onClick={() => handleSelectLesson(subjectLessons[lessonIndex - 1])}
            aria-label="Chuyên đề trước"
            className="nb-btn nb-btn-soft shrink-0 disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <select
            aria-label={`Chuyên đề ${activeLesson.subject}`}
            value={activeLesson.id}
            onChange={(e) => {
              const next = subjectLessons.find((l) => l.id === e.target.value);
              if (next) handleSelectLesson(next);
            }}
            className="flex-1 min-w-0 h-11 px-3 rounded-lg bg-surface border border-line text-sm font-semibold text-ink text-ellipsis cursor-pointer"
          >
            {subjectLessons.map((lesson, idx) => (
              <option key={lesson.id} value={lesson.id}>
                {`${idx + 1}. ${lesson.title} (${lesson.duration})${
                  completedSet.has(lesson.id) ? ' · Đã xong' : ''
                }${savedNotes[lesson.id] ? ' · Note AI' : ''}`}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={lessonIndex >= subjectLessons.length - 1}
            onClick={() => handleSelectLesson(subjectLessons[lessonIndex + 1])}
            aria-label="Chuyên đề tiếp theo"
            className="nb-btn nb-btn-soft shrink-0 disabled:opacity-40"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="shrink-0 text-2xs text-ink-muted font-mono tabular-nums">
            {subjectDoneCount}/{subjectLessons.length} xong
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Bố cục video"
            className="hidden @min-[820px]:flex gap-2"
          >
            <button
              type="button"
              onClick={() => setLayout('theater')}
              aria-pressed={layout === 'theater'}
              title="Video rộng hết khung, Note 5 Tầng ở dưới"
              className={`nb-btn px-3 text-xs ${
                layout === 'theater' ? 'nb-btn-yellow' : 'nb-btn-soft'
              }`}
            >
              <RectangleHorizontal className="w-4 h-4" aria-hidden="true" />
              <span>Rạp hát</span>
            </button>
            <button
              type="button"
              onClick={() => setLayout('split')}
              aria-pressed={layout === 'split'}
              title="Video 65%, Note 5 Tầng 35%"
              className={`nb-btn px-3 text-xs ${
                layout === 'split' ? 'nb-btn-yellow' : 'nb-btn-soft'
              }`}
            >
              <Columns2 className="w-4 h-4" aria-hidden="true" />
              <span>Chia đôi</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-expanded={!sidebarCollapsed}
            className="nb-btn nb-btn-soft max-lg:hidden px-3 text-xs"
          >
            <SidebarIcon className="w-4 h-4" aria-hidden="true" />
            <span>{sidebarCollapsed ? 'Mở menu' : 'Thu gọn menu'}</span>
          </button>
        </div>
      </section>

      <div className={`grid grid-cols-[minmax(0,1fr)] gap-4 items-start ${LAYOUT_GRID_CLASS[layout]}`}>
        {/* VIDEO */}
        <div
          ref={playerRef}
          className={`min-w-0 scroll-mt-[76px] @min-[820px]:[grid-area:player] ${
            pinPlayer
              ? '@min-[820px]:[@media(min-height:760px)]:sticky @min-[820px]:[@media(min-height:760px)]:top-[76px]'
              : ''
          }`}
        >
          <section className={`nb-card-sm ${subjectShadowClass} overflow-hidden`}>
            {activeVideo ? (
              <div className="bg-black">
                <div
                  className={
                    aspectMode === '16:9'
                      ? 'w-full aspect-video max-h-[calc(100dvh-150px)]'
                      : `mx-auto max-w-full h-[min(calc(100dvh-150px),760px)] ${
                          activeVideo.provider === 'instagram' ? 'aspect-[10/19]' : 'aspect-[9/16]'
                        }`
                  }
                >
                  <iframe
                    src={embedUrl}
                    title={activeVideoInfo?.title ?? activeLesson.title}
                    className="block w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                  />
                </div>
              </div>
            ) : (
              <div className="w-full aspect-video max-h-[420px] surface-soft flex flex-col items-center justify-center gap-2 p-5 text-center">
                <PlayCircle className="w-8 h-8 text-primary-ink" aria-hidden="true" />
                <p className="text-sm font-semibold">Chuyên đề này chưa có video</p>
                <p className="text-xs text-ink-muted">
                  Bấm Tự tìm video để chọn video Anh hoặc Việt, hoặc dán link của bạn.
                </p>
              </div>
            )}

            <div className="p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 basis-[280px]">
                  <h2 className="font-display font-bold text-base leading-snug">
                    {activeLesson.title}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-2xs text-ink-muted">
                    <SubjectBadge subject={activeLesson.subject} />
                    {activeVideoInfo ? (
                      <span className="min-w-0 break-words">
                        {isSampleVideo ? 'Video mẫu: ' : ''}
                        {activeVideoInfo.title} · {activeVideoInfo.channelTitle}
                      </span>
                    ) : (
                      <span>{activeLesson.topic}</span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div role="group" aria-label="Tỷ lệ khung video" className="flex gap-2">
                    {(['16:9', '9:16'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setAspectMode(mode)}
                        aria-pressed={aspectMode === mode}
                        title={mode === '16:9' ? 'YouTube ngang' : 'YouTube Shorts / Instagram Reels'}
                        className={`nb-btn px-2.5 text-xs font-mono ${
                          aspectMode === mode ? 'nb-btn-yellow' : 'nb-btn-soft'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenFormulaForSubject(activeLesson.subject, '')}
                    className="nb-btn nb-btn-soft px-2.5 text-xs"
                  >
                    Công thức
                  </button>
                  <button
                    type="button"
                    onClick={() => onJumpToFeynman(activeLesson.subject, activeLesson.topic)}
                    className="nb-btn nb-btn-soft px-2.5 text-xs"
                  >
                    Feynman
                  </button>
                  <button
                    type="button"
                    onClick={onJumpToArena}
                    className="nb-btn nb-btn-soft px-2.5 text-xs"
                  >
                    Luyện đề
                  </button>
                </div>
              </div>

              {/* PART 2: tìm video song ngữ */}
              <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                <button
                  type="button"
                  disabled={ytLoading}
                  onClick={() => void handleSearchVideos()}
                  className="nb-btn nb-btn-primary px-3.5 text-xs disabled:opacity-60"
                >
                  {ytLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Search className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>Tự tìm video</span>
                </button>
                <select
                  aria-label="Ngôn ngữ video"
                  value={videoLang}
                  onChange={(e) => handleChangeVideoLang(e.target.value as VideoLangFilter)}
                  className="h-11 max-w-full px-3 rounded-lg bg-surface border border-line text-xs font-semibold text-ink cursor-pointer"
                >
                  {VIDEO_LANG_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setShowLinkForm((prev) => !prev)}
                  aria-expanded={showLinkForm}
                  className="nb-btn nb-btn-soft px-3 text-xs"
                >
                  <Link2 className="w-4 h-4" aria-hidden="true" />
                  <span>Dán link</span>
                </button>
              </div>

              {showLinkForm && (
                <form onSubmit={handleSaveVideo} className="space-y-1.5">
                  <label htmlFor="micro-video-link" className="block text-xs font-semibold">
                    Link YouTube, YouTube Shorts hoặc Instagram Reels
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="micro-video-link"
                      type="text"
                      inputMode="url"
                      value={videoInput}
                      onChange={(e) => setVideoInput(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 min-w-0 px-3 rounded-lg surface-soft border border-line font-mono text-xs"
                    />
                    <button
                      type="submit"
                      className="nb-btn nb-btn-primary px-3.5 text-xs shrink-0"
                    >
                      Lưu video
                    </button>
                  </div>
                  <p className="text-2xs text-ink-muted">Để trống rồi bấm Lưu video để gỡ video.</p>
                </form>
              )}

              {searchOpen && (
                <div className="rounded-lg surface-soft border border-line p-3 space-y-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSearchVideos();
                    }}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="text"
                      aria-label="Từ khóa tìm video"
                      value={customKeyword}
                      onChange={(e) => setCustomKeyword(e.target.value)}
                      placeholder={`Từ khóa riêng (để trống: ${activeLesson.topic})`}
                      className="flex-1 basis-[200px] min-w-0 px-3 rounded-lg surface-card border border-line text-xs"
                    />
                    <select
                      aria-label="Kiểu video trực quan"
                      value={visualStyle}
                      onChange={(e) => setVisualStyle(e.target.value as VisualStyleFilter)}
                      className="h-11 max-w-full px-3 rounded-lg bg-surface border border-line text-xs text-ink cursor-pointer"
                    >
                      {VISUAL_STYLE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={ytLoading}
                      className="nb-btn nb-btn-soft px-3 text-xs disabled:opacity-60"
                    >
                      Tìm
                    </button>
                    <button
                      type="button"
                      disabled={ytLoading}
                      onClick={() => void handleSearchVideos(videoLang, true)}
                      title="Bỏ qua cache 7 ngày và gọi lại YouTube API"
                      className="nb-btn nb-btn-soft px-3 text-xs disabled:opacity-60"
                    >
                      <RefreshCw className="w-4 h-4" aria-hidden="true" />
                      <span>Tìm mới</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCloseSearch}
                      aria-label="Đóng kết quả tìm video"
                      className="nb-btn nb-btn-soft"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </form>

                  <div role="status" className="text-xs text-ink-muted empty:hidden">
                    {ytLoading
                      ? 'Đang tìm video...'
                      : ytResults.length > 0
                        ? resultSource === 'suggested'
                          ? `${ytResults.length} video gợi ý sẵn cho chuyên đề này. Bấm để phát và lưu.`
                          : `${ytResults.length} video${
                              resultSource === 'cache' ? ' (đã lưu từ lần tìm trước)' : ''
                            }. Bấm để phát và lưu.`
                        : ''}
                  </div>

                  {ytNoKeyError && (
                    <div className="p-3 rounded-lg bg-warn-soft border border-warn text-xs text-warn-ink flex flex-wrap items-center justify-between gap-2">
                      <span>Chưa có YouTube API Key nên chưa tìm trực tiếp được.</span>
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="nb-btn nb-btn-soft px-3 text-xs"
                      >
                        <Settings className="w-4 h-4" aria-hidden="true" />
                        <span>Gắn YouTube Key</span>
                      </button>
                    </div>
                  )}

                  {ytErrorMsg && (
                    <div role="alert" className="p-3 rounded-lg bg-warn-soft border border-warn text-xs text-warn-ink">
                      {ytErrorMsg}
                    </div>
                  )}

                  {ytResults.length > 0 && (
                    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,210px),1fr))] gap-3">
                      {ytResults.map((vid) => {
                        const isCurrent = activeVideoId === vid.videoId;
                        return (
                          <li key={vid.videoId}>
                            <button
                              type="button"
                              onClick={() => handleChooseVideo(vid)}
                              aria-current={isCurrent ? 'true' : undefined}
                              className={`w-full h-full flex flex-col text-left rounded-lg border overflow-hidden cursor-pointer transition-colors ${
                                isCurrent
                                  ? 'border-primary-ink bg-selected'
                                  : 'border-line bg-surface hover:border-line-strong'
                              }`}
                            >
                              <span className="relative block w-full aspect-video bg-black">
                                <img
                                  src={vid.thumbnail}
                                  alt=""
                                  loading="lazy"
                                  className="w-full h-full object-cover"
                                />
                                {vid.durationLabel && (
                                  <span className="absolute bottom-1.5 right-1.5 px-1.5 rounded bg-black/85 text-white font-mono text-2xs">
                                    {vid.durationLabel}
                                  </span>
                                )}
                              </span>
                              <span className="block p-2.5 space-y-1">
                                <span className="text-xs font-semibold leading-snug line-clamp-2">
                                  {vid.title}
                                </span>
                                <span className="block text-2xs text-ink-muted">
                                  {vid.channelTitle}
                                  {vid.lang && (vid.lang === 'vi' ? ' · Tiếng Việt' : ' · English')}
                                  {isCurrent && ' · Đang phát'}
                                </span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  <div className="flex flex-wrap gap-x-4 text-xs">
                    {getLangsForFilter(videoLang).map((lang) => (
                      <a
                        key={lang}
                        href={buildYoutubeFallbackSearchUrl(buildQueryFor(lang))}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 min-h-[44px] text-primary-ink font-semibold hover:underline"
                      >
                        <span>{lang === 'vi' ? 'Mở YouTube tiếng Việt' : 'Mở YouTube tiếng Anh'}</span>
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

            {/* PART 3: AI tóm tắt Video thành Note 5 tầng & Anki */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <button
                  type="button"
                  disabled={summaryLoading}
                  onClick={() => void handleSummarizeVideoWithAi()}
                  className="nb-btn nb-btn-soft min-h-[44px] px-4 py-2 text-xs disabled:opacity-60"
                >
                  {summaryLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>
                    {summaryLoading
                      ? 'AI đang phân tích Video & soạn Note 5 tầng + Anki...'
                      : 'AI tóm tắt Video thành Note 5 tầng & Anki'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowTranscriptBox((prev) => !prev)}
                  className="text-xs font-semibold text-primary-ink hover:underline cursor-pointer text-left"
                >
                  {showTranscriptBox
                    ? 'Ẩn ô dán phụ đề/ghi chú'
                    : '+ Dán thêm phụ đề / ghi chú video (tùy chọn)'}
                </button>
              </div>

              {showTranscriptBox && (
                <textarea
                  rows={3}
                  value={extraTranscript}
                  onChange={(e) => setExtraTranscript(e.target.value)}
                  placeholder="Dán đoạn phụ đề (transcript) hoặc ghi chú nhanh từ video nếu muốn AI bám sát từng chi tiết bài giảng..."
                  className="w-full px-3 py-2 rounded-xl surface-card border border-line text-xs leading-relaxed resize-y"
                />
              )}

              {/* Compact Confirmation Banner before applying AI 5-Layer Note & Anki */}
              {pendingSummary && (
                <div className="p-3.5 rounded-xl surface-card border border-line space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-primary-ink">
                      AI đã soạn xong Note 5 tầng + {pendingSummary.ankiCards.length} thẻ Anki ({pendingSummary.model})
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingSummary(null)}
                      className="text-2xs font-semibold text-ink-muted hover:underline cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                  <p className="text-2xs text-ink-muted line-clamp-2">
                    Xem trước tầng 1: {stripStrongAndTags(pendingSummary.note5.overview)}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleApplyPendingSummary('overwrite')}
                      className="nb-btn nb-btn-primary min-h-[44px] px-3.5 py-1.5 text-xs"
                    >
                      Ghi đè Note hiện tại &amp; Nạp {pendingSummary.ankiCards.length} thẻ Anki
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPendingSummary('append')}
                      className="nb-btn nb-btn-soft min-h-[44px] px-3.5 py-1.5 text-xs"
                    >
                      Nối tiếp vào Note &amp; Nạp {pendingSummary.ankiCards.length} thẻ Anki
                    </button>
                  </div>
                </div>
              )}
            </div>

            </div>
          </section>
        </div>

        {/* NOTE 5 TẦNG */}
        <div className="min-w-0 @min-[820px]:[grid-area:notes]">
          {/* SECTION 2: 5-Layer Micro Note with Cloze Blur (4.5px) — Clean Reading Zone */}
          <section
            onMouseUp={handleNoteTextMouseUp}
            className="nb-card-sm p-4 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <h3 className="font-display font-bold text-sm sm:text-base">
                  Note 5 Tầng Chuẩn THPTQG / VSAT &amp; Cloze Blur
                </h3>
                <p className="text-xs text-ink-muted">
                  {activeNote5.updatedAt
                    ? `Cập nhật từ AI lúc ${activeNote5.updatedAt}${activeNote5.videoTitle ? ` · ${activeNote5.videoTitle}` : ''}`
                    : 'Bật chế độ che từ khóa (4.5px) hoặc bôi đen bất kỳ cụm từ nào để tra khái niệm ngay'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBlurMode((prev) => !prev);
                    setRevealedKeys({});
                  }}
                  className={`nb-btn min-h-[44px] px-3.5 py-2 text-xs ${
                    blurMode ? 'nb-btn-yellow' : 'nb-btn-soft'
                  }`}
                >
                  {blurMode ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  <span>{blurMode ? 'Đang che từ khóa (Chạm mở)' : 'Che từ khóa ôn bài'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleLessonCompleted(activeLesson.id)}
                  className={`nb-btn min-h-[44px] px-3.5 py-2 text-xs ${
                    isDone
                      ? 'bg-success-soft text-success-ink border-success'
                      : 'nb-btn-soft'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isDone ? 'Đã học xong' : 'Đánh dấu hoàn thành'}</span>
                </button>
              </div>
            </div>

            {/* 1-click bar when user highlights text inside the Note */}
            {selectedPhrase && (
              <div className="p-3 rounded-xl bg-selected border border-primary flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="truncate">
                  Từ vừa bôi đen: <strong className="text-ink">&ldquo;{selectedPhrase}&rdquo;</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const q = selectedPhrase;
                    setSelectedPhrase('');
                    conceptRef.current?.scrollIntoView({ block: 'nearest' });
                    void handleLookupConcept(q);
                  }}
                  className="nb-btn nb-btn-primary min-h-[44px] px-3.5 py-1.5 text-xs shrink-0"
                >
                  Tra khái niệm này ngay
                </button>
              </div>
            )}

            {/* Clean-paper reading column (max-width 740px) */}
            <div className="nb-reading-zone space-y-3 text-xs sm:text-sm leading-[1.7]">
              <div className="p-4 rounded-xl bg-sunken border border-line">
                <div className="text-2xs font-bold text-primary-ink mb-1 tracking-wide">
                  1. BỨC TRANH TỔNG QUAN &amp; BẢN CHẤT CỐT LÕI
                </div>
                <p className="whitespace-pre-line">
                  {renderNoteLayerText('l1', activeNote5.overview)}
                </p>
              </div>

              <div className="formula-math-box rounded-xl p-4">
                <div className="font-sans text-2xs font-bold text-ink-muted mb-1.5 tracking-wide">
                  2. CƠ CHẾ / QUY LUẬT &amp; CÔNG THỨC TRỌNG TÂM
                </div>
                <div className="whitespace-pre-line text-sm sm:text-base leading-[1.85] formula-math-scroll">
                  {renderNoteLayerText('l2', activeNote5.mechanism)}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-sunken border border-line">
                <div className="text-2xs font-bold text-primary-ink mb-1 tracking-wide">
                  3. PHÂN DẠNG BÀI TẬP &amp; PHƯƠNG PHÁP GIẢI NHANH
                </div>
                <p className="whitespace-pre-line">
                  {renderNoteLayerText('l3', activeNote5.problemTypes)}
                </p>
              </div>

              <div className="nb-trap-box p-4 text-danger-ink">
                <div className="whitespace-pre-line">
                  <span className="font-bold text-danger-ink">
                    4. ⚠️ CÁC BẪY LÝ THUYẾT / TÍNH TOÁN HAY GẶP (THPTQG &amp; VSAT):{' '}
                  </span>
                  <span>{renderNoteLayerText('l4', activeNote5.examTraps)}</span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-selected border border-primary">
                <div className="text-2xs font-bold text-warn-ink mb-1 tracking-wide">
                  5. TÓM TẮT 3 DÒNG CHỐT HẠ
                </div>
                <p className="whitespace-pre-line">
                  {renderNoteLayerText('l5', activeNote5.threeLineTakeaway)}
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* TRA KHÁI NIỆM */}
        <div
          className={`min-w-0 @min-[820px]:[grid-area:tools] ${
            layout === 'theater' ? '@min-[820px]:sticky @min-[820px]:top-[76px]' : ''
          }`}
        >
          <section
            ref={conceptRef}
            className="nb-card-sm p-4 sm:p-5 space-y-3.5 scroll-mt-[76px]"
          >
            <div className="space-y-2">
              <div>
                <h3 className="font-display font-bold text-sm sm:text-base">
                  Tra khái niệm / Công thức từ Video
                </h3>
                <p className="text-2xs text-ink-muted">
                  Gõ từ khóa (hoặc bôi đen cụm từ trong Note 5 tầng)
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeLesson.clozeKeywords.map((kw) => (
                  <button
                    key={kw}
                    type="button"
                    onClick={() => void handleLookupConcept(kw)}
                    className="nb-btn nb-btn-soft min-h-[44px] px-2.5 py-1 text-2xs"
                  >
                    {kw}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleLookupConcept();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={conceptQuery}
                onChange={(e) => setConceptQuery(e.target.value)}
                placeholder="Gõ thuật ngữ, công thức rồi nhấn Enter..."
                className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl surface-soft border border-line text-xs sm:text-sm"
              />
              <button
                type="submit"
                disabled={conceptLoading}
                className="nb-btn nb-btn-primary min-h-[44px] px-4 py-2 text-xs shrink-0 disabled:opacity-60"
              >
                {conceptLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                <span>Tra ngay</span>
              </button>
            </form>

            {conceptResult && (
              <div className="p-4 rounded-2xl bg-canvas border border-line space-y-2.5 text-xs sm:text-sm">
                <div className="font-display font-bold text-sm sm:text-base">
                  <mark className="mark-yellow">{conceptResult.term}</mark>
                </div>

                <div className="space-y-2 leading-relaxed">
                  <div>
                    <span className="font-bold">
                      (1) Định nghĩa cốt lõi &amp; Công thức:{' '}
                    </span>
                    <MathText text={conceptResult.definition} />
                  </div>
                  <div>
                    <span className="font-bold">
                      (2) Bản chất cơ chế dễ hiểu:{' '}
                    </span>
                    <span className="text-xs sm:text-sm text-primary-ink font-semibold">
                      <MathText text={conceptResult.mechanism} />
                    </span>
                  </div>
                  <div className="nb-trap-box p-3 text-danger-ink">
                    <span className="font-bold text-danger-ink">
                      (3) ⚠️ Bẫy lý thuyết hay gặp (THPTQG / VSAT):{' '}
                    </span>
                    <MathText text={conceptResult.examTrap} />
                  </div>
                </div>

                {/* Strictly 1 clean action button at the bottom of the Lookup Result Card */}
                <div className="pt-2 border-t border-dashed border-line">
                  <button
                    type="button"
                    disabled={isConceptSaved}
                    onClick={handleSaveLookupResultToLessonAnki}
                    className={`nb-btn min-h-[44px] px-4 py-2 text-xs ${
                      isConceptSaved
                        ? 'bg-success-soft text-success-ink border-success cursor-default'
                        : 'nb-btn-primary'
                    }`}
                  >
                    {isConceptSaved ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <BookmarkPlus className="w-4 h-4" />
                    )}
                    <span>
                      {isConceptSaved
                        ? '✅ Đã nạp'
                        : 'Nạp vào bộ thẻ Anki bài học'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* THẺ ANKI + 5 CÂU THỰC CHIẾN */}
        <div className="min-w-0 space-y-4 @min-[820px]:[grid-area:extras]">
          {/* PART 4 — BLOCK 2 (COMPLETELY SEPARATE): 🗂️ Bộ thẻ Anki của bài học này */}
          <section className="nb-card-sm p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-sm sm:text-base">
                  Bộ thẻ Anki của bài học này
                </h3>
                <p className="text-2xs text-ink-muted">
                  Tag chuyên đề:{' '}
                  <code className="font-mono font-semibold text-primary-ink break-all">
                    {buildLessonTag(activeLesson.subject, activeLesson.topic)}
                  </code>
                </p>
              </div>
              <span className="nb-badge bg-selected text-ink font-mono tabular-nums">
                {lessonAnkiCards.length} thẻ
              </span>
            </div>

            {lessonAnkiCards.length === 0 ? (
              <div className="p-5 rounded-xl surface-soft border border-dashed border-line text-center text-xs text-ink-muted">
                Chưa có thẻ Anki nào cho bài học này. Bấm{' '}
                <strong>AI tóm tắt Video thành Note 5 tầng &amp; Anki</strong>, tra khái niệm ở khung bên cạnh, hoặc dùng{' '}
                <strong>Nạp hàng loạt</strong> bên dưới.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-sunken border-b border-line">
                      <th className="py-2.5 px-3 font-bold w-[36%]">
                        Mặt trước: Khái niệm / Câu hỏi
                      </th>
                      <th className="py-2.5 px-3 font-bold">
                        Mặt sau: Bản chất &amp; Bẫy
                      </th>
                      <th className="py-2.5 px-2 w-10 text-center" aria-label="Xóa thẻ" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {lessonAnkiCards.map((card) => (
                      <tr
                        key={card.id}
                        className="hover:bg-canvas align-top"
                      >
                        <td className="py-2.5 px-3 font-semibold">
                          {card.front}
                        </td>
                        <td className="py-2.5 px-3 text-ink-muted whitespace-pre-line leading-relaxed">
                          {card.back}
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => onDeleteAnkiCard(card.id)}
                            title="Xóa thẻ Anki này"
                            className="p-2 rounded-lg text-ink-muted hover:text-danger-ink hover:bg-danger-soft cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Bulk Importer Collapsible Panel */}
            {showBulkImport && (
              <div className="p-3.5 rounded-xl surface-soft border border-line space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-primary-ink">
                    Nạp hàng loạt thẻ Anki (.tsv hoặc dán mỗi dòng Mặt trước | Mặt sau)
                  </span>
                  <label className="nb-btn nb-btn-soft min-h-[44px] px-3 py-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Chọn file .tsv / .txt</span>
                    <input
                      type="file"
                      accept=".tsv,.txt,text/tab-separated-values,text/plain"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleBulkTsvFileUpload(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                <textarea
                  rows={4}
                  value={bulkTsvText}
                  onChange={(e) => setBulkTsvText(e.target.value)}
                  placeholder={'Định luật Faraday | m = A·I·t / (n·F) — Bẫy: đổi phút sang giây\nAnode trong Pin điện hóa | Cực âm, xảy ra quá trình Oxi hóa'}
                  className="w-full px-3 py-2 rounded-xl surface-card border border-line font-mono text-2xs leading-relaxed resize-y"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBulkImport(false)}
                    className="nb-btn nb-btn-soft min-h-[44px] px-3.5 py-1.5 text-xs"
                  >
                    Đóng
                  </button>
                  <button
                    type="button"
                    onClick={handleBulkImportSubmit}
                    className="nb-btn nb-btn-primary min-h-[44px] px-4 py-1.5 text-xs"
                  >
                    Nạp danh sách vào bài học
                  </button>
                </div>
              </div>
            )}

            {/* Separate Import/Export Toolbar at bottom of Lesson Anki Deck */}
            <div className="pt-2 border-t border-dashed border-line flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowBulkImport((prev) => !prev)}
                className="nb-btn nb-btn-soft min-h-[44px] px-3.5 py-2 text-xs"
              >
                <Upload className="w-4 h-4 text-primary-ink" />
                <span>Nạp hàng loạt (.tsv / Dán danh sách)</span>
              </button>

              <button
                type="button"
                disabled={lessonAnkiCards.length === 0}
                onClick={() => {
                  exportLessonAnkiTsv(
                    lessonAnkiCards,
                    activeLesson.subject,
                    activeLesson.topic
                  );
                  onNotify(
                    `📤 Đã xuất ${lessonAnkiCards.length} thẻ ra file .tsv chuẩn 3 cột Anki SynapsePro!`
                  );
                }}
                className="nb-btn nb-btn-primary min-h-[44px] px-3.5 py-2 text-xs disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                <span>Xuất file .tsv chuẩn 3 cột Anki SynapsePro</span>
              </button>
            </div>
          </section>

          {/* PART 5b: 🎯 Tạo thêm 5 câu hỏi cùng chủ đề (Bottom of Right Pane) */}
          <section className={`nb-card-sm ${subjectShadowClass} p-4 sm:p-5 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-sm sm:text-base">
                  Luyện ngay 5 câu hỏi cùng chủ đề
                </h3>
                <p className="text-2xs text-ink-muted">
                  Chọn dạng câu hỏi THPTQG / VSAT để AI sinh ngay 5 câu thực chiến bám sát bài học này
                </p>
              </div>
              {activeGeneratedQuestions.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onPushQuestionsToArena(activeGeneratedQuestions);
                    onNotify(
                      `⚔️ Đã đẩy ${activeGeneratedQuestions.length} câu hỏi vào Đấu Trường B00!`
                    );
                  }}
                  className="nb-btn nb-btn-yellow min-h-[44px] px-3.5 py-1.5 text-xs"
                >
                  Nạp {activeGeneratedQuestions.length} câu vào Đấu Trường
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={genFormat}
                onChange={(e) =>
                  setGenFormat(e.target.value as 'all' | ArenaQuestionFormat)
                }
                aria-label="Chọn dạng câu hỏi cần tạo"
                className="min-h-[44px] px-3 py-2 rounded-xl surface-soft border border-line text-xs font-semibold"
              >
                {QUESTION_FORMAT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={genQLoading}
                onClick={() => void handleGenerate5Questions()}
                className="nb-btn nb-btn-primary min-h-[44px] px-4 py-2 text-xs disabled:opacity-60"
              >
                {genQLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Target className="w-4 h-4" />
                )}
                <span>
                  {genQLoading
                    ? 'Đang tạo 5 câu hỏi chuẩn B00...'
                    : 'Tạo thêm 5 câu hỏi cùng chủ đề'}
                </span>
              </button>
            </div>

            {activeGeneratedQuestions.length > 0 && (
              <div className="space-y-3 pt-1">
                {activeGeneratedQuestions.map((q, qIdx) => {
                  const st = inlineAnswers[q.id] ?? {};
                  const checked = Boolean(st.checked);
                  const rightOptions =
                    q.format === 'match' && q.pairs ? q.pairs.map((p) => p.right) : [];

                  return (
                    <div
                      key={q.id}
                      className="p-4 rounded-2xl surface-soft border border-line space-y-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-primary-ink">
                          Câu {qIdx + 1} · {q.exam} · {q.format.toUpperCase()}
                        </span>
                      </div>
                      <p className="font-semibold text-sm leading-relaxed">
                        <MathText text={q.question} />
                      </p>

                      {q.format === 'mcq4' && q.options && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options.map((opt, idx) => {
                            const picked = st.mcq === idx;
                            const isCorrect = idx === q.correctIndex;
                            return (
                              <button
                                key={idx}
                                type="button"
                                disabled={checked}
                                onClick={() =>
                                  setInlineAnswers((prev) => ({
                                    ...prev,
                                    [q.id]: { ...prev[q.id], mcq: idx },
                                  }))
                                }
                                className={`min-h-[44px] text-left px-3.5 py-2.5 rounded-lg border transition-all cursor-pointer ${
                                  checked
                                    ? isCorrect
                                      ? 'bg-success-soft border-success font-bold'
                                      : picked
                                        ? 'bg-danger-soft border-danger'
                                        : 'surface-card border-line opacity-75'
                                    : picked
                                      ? 'bg-selected border-primary font-bold'
                                      : 'surface-card border-line hover:border-line-strong'
                                }`}
                              >
                                <span className="font-mono font-bold mr-1.5">
                                  {String.fromCharCode(65 + idx)}.
                                </span>
                                <MathText text={opt} />
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {q.format === 'tf4' && q.statements && (
                        <div className="space-y-2">
                          {q.statements.map((stmt, idx) => {
                            const val = st.tf?.[idx];
                            return (
                              <div
                                key={idx}
                                className="p-2.5 rounded-xl surface-card border border-line flex flex-wrap items-center justify-between gap-2"
                              >
                                <span className="flex-1 min-w-[200px]">
                                  <strong className="font-mono mr-1">
                                    {String.fromCharCode(97 + idx)})
                                  </strong>
                                  <MathText text={stmt.text} />
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {[true, false].map((choice) => (
                                    <button
                                      key={String(choice)}
                                      type="button"
                                      disabled={checked}
                                      onClick={() =>
                                        setInlineAnswers((prev) => ({
                                          ...prev,
                                          [q.id]: {
                                            ...prev[q.id],
                                            tf: { ...(prev[q.id]?.tf ?? {}), [idx]: choice },
                                          },
                                        }))
                                      }
                                      className={`min-h-[44px] px-3 py-1 rounded-full text-2xs font-bold border cursor-pointer ${
                                        checked && stmt.answer === choice
                                          ? 'bg-primary text-white border-line'
                                          : val === choice
                                            ? 'bg-selected text-ink border-primary'
                                            : 'surface-soft border-line'
                                      }`}
                                    >
                                      {choice ? 'Đúng' : 'Sai'}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {q.format === 'match' && q.pairs && (
                        <div className="space-y-2">
                          {q.pairs.map((p, idx) => (
                            <div
                              key={idx}
                              className="p-2.5 rounded-xl surface-card border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                            >
                              <span className="font-semibold">
                                {idx + 1}. <MathText text={p.left} />
                              </span>
                              <select
                                disabled={checked}
                                value={st.match?.[idx] ?? ''}
                                onChange={(e) =>
                                  setInlineAnswers((prev) => ({
                                    ...prev,
                                    [q.id]: {
                                      ...prev[q.id],
                                      match: {
                                        ...(prev[q.id]?.match ?? {}),
                                        [idx]: e.target.value,
                                      },
                                    },
                                  }))
                                }
                                className="min-h-[44px] px-2.5 py-1.5 rounded-xl surface-soft border border-line text-xs sm:max-w-[260px]"
                              >
                                <option value="">-- Chọn vế Cột II --</option>
                                {rightOptions.map((r, rIdx) => (
                                  <option key={rIdx} value={r}>
                                    {r}
                                  </option>
                                ))}
                              </select>
                            </div>
                          ))}
                        </div>
                      )}

                      {q.format === 'short' && (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            disabled={checked}
                            value={st.short ?? ''}
                            onChange={(e) =>
                              setInlineAnswers((prev) => ({
                                ...prev,
                                [q.id]: { ...prev[q.id], short: e.target.value },
                              }))
                            }
                            placeholder="Nhập đáp số (chấp nhận cả dấu . và ,)..."
                            className="flex-1 max-w-xs min-h-[44px] px-3 py-1.5 rounded-xl surface-card border border-line font-mono text-xs"
                          />
                          {checked && (
                            <span className="font-mono font-bold text-primary-ink">
                              Đáp án: {q.answer}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        {!checked ? (
                          <button
                            type="button"
                            onClick={() =>
                              setInlineAnswers((prev) => ({
                                ...prev,
                                [q.id]: { ...prev[q.id], checked: true },
                              }))
                            }
                            className="nb-btn nb-btn-primary min-h-[44px] px-4 py-1.5 text-xs"
                          >
                            Chấm đáp án câu {qIdx + 1}
                          </button>
                        ) : (
                          <div className="w-full p-3.5 rounded-xl bg-surface border border-line space-y-1">
                            <div className="font-bold text-primary-ink">
                              {q.format === 'short'
                                ? (q.acceptedAnswers ?? [q.answer ?? '']).some(
                                    (a) =>
                                      normalizeShortAnswerValue(a) ===
                                      normalizeShortAnswerValue(st.short ?? '')
                                  )
                                  ? '✅ Chính xác!'
                                  : `❌ Chưa khớp (Đáp án chuẩn: ${q.answer})`
                                : q.format === 'mcq4'
                                  ? st.mcq === q.correctIndex
                                    ? '✅ Chính xác!'
                                    : `❌ Đáp án đúng: ${String.fromCharCode(65 + (q.correctIndex ?? 0))}`
                                  : 'Đã mở lời giải chi tiết:'}
                            </div>
                            <p className="text-ink-muted leading-relaxed">
                              <MathText text={q.explanation} />
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
