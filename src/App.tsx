import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Calculator,
  Cloud,
  Lock,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Sun,
} from 'lucide-react';
import { DEFAULT_B00_FORMULAS } from './data/formulas';
import { ARENA_QUESTIONS_WITH_LAYERS } from './data/arenaLayers';
import { DEFAULT_DETECTIVE_CASES } from './data/b00Content';
import { DEFAULT_MEMORY_HACKS, DEFAULT_MICRO_LESSONS } from './data/b00Modules';
import { SYLLABUS_TOPICS } from './data/syllabus';
import { HubDashboardWorkspace, type AppModuleId } from './components/HubDashboardWorkspace';
import { MicroVideoWorkspace } from './components/MicroVideoWorkspace';
import { ArenaWorkspace } from './components/ArenaWorkspace';
import { RetestErrorLogWorkspace } from './components/RetestErrorLogWorkspace';
import { FeynmanWorkspace } from './components/FeynmanWorkspace';
import { DetectiveCaseWorkspace } from './components/DetectiveCaseWorkspace';
import { DriveLibraryWorkspace } from './components/DriveLibraryWorkspace';
import { XpsCoursesWorkspace } from './components/XpsCoursesWorkspace';
import { CheatSheetHub } from './components/CheatSheetHub';
import { FormulaDrawer } from './components/FormulaDrawer';
import { SimLabWorkspace } from './components/SimLabWorkspace';
import { AnkiDeckView } from './components/AnkiDeckView';
import {
  EXAM_SCHEDULE_STORAGE_KEY,
  PLANNER_PROGRESS_STORAGE_KEY,
  addRemediationPlans,
  loadExamSchedule,
  loadPlannerProgress,
  mergeExamSchedules,
  mergePlannerProgress,
  normalizeExamSchedule,
  normalizePlannerProgress,
  type PlannerLink,
} from './utils/studyPlanner';
import { NAV_AREAS, getNavArea, type NavArea, type NavAreaId } from './data/navigation';
import {
  CloudSyncModal,
  MobileFullMenuDrawer,
  SettingsModal,
} from './components/HeaderModals';
import {
  PERSISTENT_CONFIG_KEY,
  mergeApiKeys,
  pushErrorLogsToAppsScript,
  readSyncedApiKeys,
} from './utils/appsScript';
import { onGeminiRetry } from './utils/geminiClient';
import { hasCloudSyncAccount, useCloudSync } from './utils/useCloudSync';
import {
  ExamSyncStatus,
  SYNC_STATUS_VIEW,
  describeSynced,
  SyncStatusControl,
} from './components/SyncStatusControl';
import {
  applyConfigPatch,
  decodeConfigPackage,
  getAppBaseUrl,
  loadPersistentConfigWithMigration,
  performPwaSafeUpdate,
  savePersistentConfig,
  storeApiKey,
  type ApiKeyField,
} from './utils/persistentConfig';
import {
  addAttempt,
  buildAttemptSyncPayload,
  loadAttemptState,
  mergeAttemptStates,
  normalizeAttemptState,
  omitRemovedEntries,
  removeAttempt,
  saveAttemptState,
  setAttemptNote,
} from './utils/examAttempts';
import {
  EXAM_JOURNAL_STORAGE_KEY,
  buildJournalSyncPayload,
  buildRemediationPlans,
  groupLossesByTopic,
  loadExamJournal,
  mergeExamJournals,
  normalizeExamJournal,
  upsertJournalEntry,
} from './utils/examDebrief';
import { askFormulaExplanation } from './utils/geminiStudyTasks';
import { deleteExamImages } from './utils/examImages';
import {
  getStoredExamLibrary,
  saveExamLibrary,
  whenExamStoreSettled,
} from './utils/examStore';
import { getStorageIssue, saveLocal, subscribeStorageIssue } from './utils/localStore';
import {
  MAX_CUSTOM_QUESTIONS,
  addQuestions,
  mergeLibrary,
  normalizeLibrary,
  removeExam,
  saveExam,
  type ExamDoc,
  type ExamLibrary,
} from './utils/examLibrary';
import {
  addHacks,
  mergeHackStates,
  normalizeHackState,
  removeHack,
  type HackState,
} from './utils/hackSync';
import { collectImageIds } from './utils/examImportFiles';
import { applyIncomingDrafts, getDraftState, removeDraft, useDraftCount } from './utils/examDrafts';
import { loadExamSession } from './utils/examSession';
import { hasAllAttempts, type ProgressState } from './utils/progressSync';
import { useTodayIso } from './utils/useTodayIso';
import {
  SPACED_REVIEW_DAYS,
  addDaysIsoDate,
  getTodayIsoDate,
  isDueForReview,
  loadFormulaExplanationsFromCache,
  saveFormulaExplanationsToCache,
} from './utils/aiCache';
import {
  XPS_STATE_STORAGE_KEY,
  countCompletedXpsLessons,
  loadXpsPersistentState,
  mergeXpsStates,
  normalizeXpsPersistentState,
  saveXpsPersistentState,
} from './utils/xpsCourses';
import {
  PDF_STATE_STORAGE_KEY,
  buildPdfSyncMetadata,
  loadPdfPersistentState,
  mergePdfStates,
  normalizePdfPersistentState,
  savePdfPersistentState,
} from './utils/pdfStorage';
import type {
  AnkiCard,
  ArenaQuestion,
  B00Subject,
  ConceptLookupResult,
  DetectiveCase,
  DriveFileItem,
  ErrorLogEntry,
  ExamAttempt,
  ExamAttemptState,
  ExamJournal,
  ExamJournalEntry,
  ExamScheduleState,
  ExamSetMeta,
  FormulaAiExplanation,
  FormulaFilter,
  FormulaItem,
  MemoryHack,
  MicroLessonNote5,
  PdfPersistentState,
  PdfReaderTarget,
  PdfReadingRecord,
  PersistentConfig,
  PlannerProgressState,
  RetestScheduleItem,
  XpsPersistentState,
} from './types/b00';

type ThemeMode = 'dark' | 'light';

const FOCUS_DEFAULT_SEC = 45 * 60;

const STORAGE_KEYS = {
  customFormulas: 'b00_custom_formulas_v1',
  pinnedIds: 'b00_pinned_formulas_v1',
  ankiCards: 'b00_anki_cards_v1',
  aiCache: 'b00_ai_cache_v1',
  theme: 'b00_theme_v1',
  persistentConfig: PERSISTENT_CONFIG_KEY,
  driveFiles: 'b00_drive_files_cache_v1',
  customCases: 'b00_custom_cases_v1',
  errorLogs: 'b00_error_log_v1',
  microVideos: 'b00_micro_videos_v1',
  microNotes: 'b00_micro_notes_v1',
  microQuestions: 'b00_micro_questions_v1',
  completedLessons: 'b00_completed_lessons_v1',
  customHacks: 'b00_custom_hacks_v1',
  customHacksRemoved: 'b00_custom_hacks_removed_v1',
  retestStreaks: 'b00_retest_streaks_v1',
  retestSchedule: 'b00_retest_schedule_v1',
  stats: 'b00_user_stats_v1',
  sidebarCollapsed: 'b00_sidebar_collapsed_v1',
  xpsState: XPS_STATE_STORAGE_KEY,
  xpsNotes: 'b00_xps_notes_v1',
  pdfState: PDF_STATE_STORAGE_KEY,
  examSchedule: EXAM_SCHEDULE_STORAGE_KEY,
  plannerProgress: PLANNER_PROGRESS_STORAGE_KEY,
  examJournal: EXAM_JOURNAL_STORAGE_KEY,
} as const;

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function formatFocusTime(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const LEGACY_PINNED_ID_MAP: Record<string, string> = {
  math_bayes: 'fm-t6',
  chem_electro: 'fm-h3',
  bio_operon: 'fm-s2',
};

const DEFAULT_PINNED_FORMULA_IDS = ['fm-t6', 'fm-h3', 'fm-s2'];

function normalizePinnedFormulaIds(ids: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const mapped = LEGACY_PINNED_ID_MAP[raw] ?? raw;
    if (mapped && !seen.has(mapped)) {
      seen.add(mapped);
      out.push(mapped);
    }
  }
  return out;
}

/** Hack nhớ và chương cần Blurting đều nằm trong Cheat Sheet Hub. */
function getPlannerTab(link: PlannerLink): AppModuleId {
  return link.to === 'hacks' || link.to === 'cheat' ? 'formulas' : link.to;
}

/** iPad dọc và cửa sổ hẹp: sidebar luôn thu gọn để nhường chỗ cho nội dung. */
const NARROW_QUERY = '(max-width: 1023px)';
function subscribeNarrow(onChange: () => void) {
  const mq = window.matchMedia(NARROW_QUERY);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}
function useIsNarrow(): boolean {
  return useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW_QUERY).matches);
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppModuleId>('home');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [arenaExamLocked, setArenaExamLocked] = useState(() => loadExamSession() !== null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(STORAGE_KEYS.sidebarCollapsed) === '1';
    } catch {
      return false;
    }
  });

  const isNarrow = useIsNarrow();
  const sidebarCompact = sidebarCollapsed || isNarrow;

  // Header Focus Timer (45:00)
  const [focusSec, setFocusSec] = useState(FOCUS_DEFAULT_SEC);
  const [focusRunning, setFocusRunning] = useState(false);

  // Feynman quick jump context
  const [feynmanContext, setFeynmanContext] = useState<{
    subject: B00Subject;
    topic?: string;
    nonce: number;
  }>({ subject: 'Hóa học', nonce: 0 });

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEYS.theme);
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [persistentConfig, setPersistentConfig] = useState<PersistentConfig>(() =>
    loadPersistentConfigWithMigration()
  );
  const [pwaUpdating, setPwaUpdating] = useState(false);

  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>(() =>
    readLocalJson<DriveFileItem[]>(STORAGE_KEYS.driveFiles, [])
  );
  const [customCases, setCustomCases] = useState<DetectiveCase[]>(() =>
    readLocalJson<DetectiveCase[]>(STORAGE_KEYS.customCases, [])
  );
  const [errorLogs, setErrorLogs] = useState<ErrorLogEntry[]>(() =>
    readLocalJson<ErrorLogEntry[]>(STORAGE_KEYS.errorLogs, [])
  );
  const [retestSchedule, setRetestSchedule] = useState<
    Record<string, RetestScheduleItem>
  >(() => {
    const today = getTodayIsoDate();
    const saved = readLocalJson<Record<string, RetestScheduleItem>>(
      STORAGE_KEYS.retestSchedule,
      {}
    );
    if (Object.keys(saved).length > 0) return saved;
    // Migrate legacy retestStreaks into 1-3-7 spaced schedule
    const legacy = readLocalJson<Record<string, number>>(
      STORAGE_KEYS.retestStreaks,
      { 'b00-h2': 0, 'b00-s2': 0 }
    );
    const migrated: Record<string, RetestScheduleItem> = {};
    Object.entries(legacy).forEach(([qId, streak]) => {
      const stage = (Math.min(2, Math.max(0, Number(streak) || 0)) as 0 | 1 | 2);
      migrated[qId] = {
        streak: Number(streak) || 0,
        stage,
        nextReviewDate: today,
        lastMissedAt: today,
      };
    });
    return migrated;
  });
  const [microVideos, setMicroVideos] = useState<Record<string, string>>(() =>
    readLocalJson<Record<string, string>>(STORAGE_KEYS.microVideos, {})
  );
  const [microNotes, setMicroNotes] = useState<Record<string, MicroLessonNote5>>(() =>
    readLocalJson<Record<string, MicroLessonNote5>>(STORAGE_KEYS.microNotes, {})
  );
  const [microQuestions, setMicroQuestions] = useState<Record<string, ArenaQuestion[]>>(() =>
    readLocalJson<Record<string, ArenaQuestion[]>>(STORAGE_KEYS.microQuestions, {})
  );
  const [completedLessonIds, setCompletedLessonIds] = useState<string[]>(() =>
    readLocalJson<string[]>(STORAGE_KEYS.completedLessons, [])
  );
  const [{ items: customHacks, removed: removedHacks }, setHackState] = useState<HackState>(() =>
    normalizeHackState(
      readLocalJson<unknown>(STORAGE_KEYS.customHacks, []),
      readLocalJson<unknown>(STORAGE_KEYS.customHacksRemoved, {})
    )
  );
  const [xpsState, setXpsState] = useState<XpsPersistentState>(() =>
    loadXpsPersistentState()
  );
  const [pdfState, setPdfState] = useState<PdfPersistentState>(() =>
    loadPdfPersistentState()
  );
  const [pendingPdfOpen, setPendingPdfOpen] = useState<PdfReaderTarget | null>(null);
  const [xpsNotes, setXpsNotes] = useState<Record<string, MicroLessonNote5>>(() =>
    readLocalJson<Record<string, MicroLessonNote5>>(STORAGE_KEYS.xpsNotes, {})
  );
  const [stats, setStats] = useState<{ xp: number; todayDate: string; todayCount: number }>(() => {
    const today = getTodayIsoDate();
    const saved = readLocalJson<{ xp?: number; todayDate?: string; todayCount?: number }>(
      STORAGE_KEYS.stats,
      {}
    );
    return {
      xp: typeof saved.xp === 'number' ? saved.xp : 120,
      todayDate: today,
      todayCount: saved.todayDate === today && typeof saved.todayCount === 'number' ? saved.todayCount : 0,
    };
  });

  const [examSchedule, setExamSchedule] = useState<ExamScheduleState>(loadExamSchedule);
  const [plannerProgress, setPlannerProgress] =
    useState<PlannerProgressState>(loadPlannerProgress);
  const [examLibrary, setExamLibrary] = useState<ExamLibrary>(() =>
    normalizeLibrary(getStoredExamLibrary())
  );
  const {
    questions: customArenaQuestions,
    metas: examMetas,
  } = examLibrary;
  const [examAttempts, setExamAttempts] = useState<ExamAttemptState>(loadAttemptState);
  const [savedJournal, setExamJournal] = useState<ExamJournal>(loadExamJournal);
  const examJournal = useMemo(
    () => omitRemovedEntries(savedJournal, examAttempts.removed),
    [savedJournal, examAttempts.removed]
  );
  // Đích vừa mở từ checklist; xóa khi rời tab để lần vào sau không bị lọc sẵn
  const [plannerLaunch, setPlannerLaunch] = useState<PlannerLink | null>(null);
  useEffect(() => {
    setPlannerLaunch((prev) => (prev && getPlannerTab(prev) !== activeTab ? null : prev));
  }, [activeTab]);

  const [customFormulas, setCustomFormulas] = useState<FormulaItem[]>(() =>
    readLocalJson<FormulaItem[]>(STORAGE_KEYS.customFormulas, [])
  );
  const [pinnedIds, setPinnedIds] = useState<string[]>(() =>
    normalizePinnedFormulaIds(
      readLocalJson<string[]>(STORAGE_KEYS.pinnedIds, DEFAULT_PINNED_FORMULA_IDS)
    )
  );
  const [ankiCards, setAnkiCards] = useState<AnkiCard[]>(() =>
    readLocalJson<AnkiCard[]>(STORAGE_KEYS.ankiCards, [])
  );
  const [aiExplanations, setAiExplanations] = useState<
    Record<string, FormulaAiExplanation>
  >(() => loadFormulaExplanationsFromCache());

  const [aiLoadingId, setAiLoadingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [formulaFilter, setFormulaFilter] = useState<FormulaFilter>('Tất cả');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = window.setTimeout(() => setToastMsg(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMsg]);

  useEffect(() => onGeminiRetry(showToast), [showToast]);

  // Focus Timer 45:00 interval
  useEffect(() => {
    if (!focusRunning) return;
    const id = window.setInterval(() => {
      setFocusSec((prev) => {
        if (prev <= 1) {
          setFocusRunning(false);
          showToast('⏱️ Hoàn thành phiên Focus 45 phút! (+50 XP)');
          setStats((st) => ({ ...st, xp: st.xp + 50 }));
          return FOCUS_DEFAULT_SEC;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusRunning, showToast]);

  // Sync theme
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem(STORAGE_KEYS.theme, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.sidebarCollapsed,
        sidebarCollapsed ? '1' : '0'
      );
    } catch {
      // Ignore storage errors
    }
  }, [sidebarCollapsed]);

  // Persist state to localStorage
  useEffect(() => {
    savePersistentConfig(persistentConfig);
  }, [persistentConfig]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.driveFiles, JSON.stringify(driveFiles));
    } catch { /* ignore */ }
  }, [driveFiles]);

  useEffect(() => {
    saveLocal(STORAGE_KEYS.customCases, JSON.stringify(customCases));
  }, [customCases]);

  useEffect(() => {
    saveLocal(STORAGE_KEYS.errorLogs, JSON.stringify(errorLogs));
  }, [errorLogs]);

  useEffect(() => {
    saveLocal(
      STORAGE_KEYS.retestSchedule,
      JSON.stringify(retestSchedule)
    );
  }, [retestSchedule]);

  useEffect(() => {
    saveLocal(STORAGE_KEYS.microVideos, JSON.stringify(microVideos));
  }, [microVideos]);

  useEffect(() => {
    saveLocal(STORAGE_KEYS.microNotes, JSON.stringify(microNotes));
  }, [microNotes]);

  useEffect(() => {
    saveLocal(STORAGE_KEYS.microQuestions, JSON.stringify(microQuestions));
  }, [microQuestions]);

  useEffect(() => {
    saveLocal(STORAGE_KEYS.completedLessons, JSON.stringify(completedLessonIds));
  }, [completedLessonIds]);

  useEffect(() => {
    saveLocal(STORAGE_KEYS.customHacksRemoved, JSON.stringify(removedHacks));
    saveLocal(STORAGE_KEYS.customHacks, JSON.stringify(customHacks));
  }, [customHacks, removedHacks]);

  useEffect(() => {
    saveXpsPersistentState(xpsState);
  }, [xpsState]);

  useEffect(() => {
    savePdfPersistentState(pdfState);
  }, [pdfState]);

  useEffect(() => {
    saveLocal(STORAGE_KEYS.xpsNotes, JSON.stringify(xpsNotes));
  }, [xpsNotes]);

  useEffect(() => {
    saveLocal(STORAGE_KEYS.examSchedule, JSON.stringify(examSchedule));
  }, [examSchedule]);

  useEffect(() => {
    saveLocal(
      STORAGE_KEYS.plannerProgress,
      JSON.stringify(plannerProgress)
    );
  }, [plannerProgress]);

  useEffect(() => {
    saveLocal(STORAGE_KEYS.stats, JSON.stringify(stats));
  }, [stats]);

  useEffect(() => {
    saveLocal(STORAGE_KEYS.customFormulas, JSON.stringify(customFormulas));
  }, [customFormulas]);

  useEffect(() => {
    saveLocal(STORAGE_KEYS.pinnedIds, JSON.stringify(pinnedIds));
  }, [pinnedIds]);

  useEffect(() => {
    saveLocal(STORAGE_KEYS.ankiCards, JSON.stringify(ankiCards));
  }, [ankiCards]);

  useEffect(() => {
    saveExamLibrary(examLibrary);
  }, [examLibrary]);

  useEffect(() => {
    saveLocal(STORAGE_KEYS.examJournal, JSON.stringify(examJournal));
  }, [examJournal]);

  useEffect(() => {
    saveAttemptState(examAttempts);
  }, [examAttempts]);

  useEffect(() => {
    saveFormulaExplanationsToCache(aiExplanations);
  }, [aiExplanations]);

  // Bài thi vẫn chạy khi rời Đấu Trường, nên khóa theo bài thi chứ không theo tab
  const isFormulaDrawerLocked = arenaExamLocked;

  const handleToggleFormulaDrawer = useCallback(() => {
    if (isFormulaDrawerLocked && !drawerOpen) {
      showToast('🔒 Chế độ Thi thử đang khóa Tra nhanh — Bấm Nộp bài để tự động mở khóa!');
      return;
    }
    setDrawerOpen((prev) => !prev);
  }, [isFormulaDrawerLocked, drawerOpen, showToast]);

  // Global keyboard shortcuts: F toggles FormulaDrawer, Escape closes open overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (drawerOpen) setDrawerOpen(false);
        if (settingsOpen) setSettingsOpen(false);
        if (syncOpen) setSyncOpen(false);
        if (mobileMenuOpen) setMobileMenuOpen(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping) return;
      if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handleToggleFormulaDrawer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, settingsOpen, syncOpen, mobileMenuOpen, handleToggleFormulaDrawer]);

  const allFormulas = useMemo(
    () => [...customFormulas, ...DEFAULT_B00_FORMULAS],
    [customFormulas]
  );

  const allCases = useMemo(
    () => [...customCases, ...DEFAULT_DETECTIVE_CASES],
    [customCases]
  );

  const allHacks = useMemo(
    () => [...customHacks, ...DEFAULT_MEMORY_HACKS],
    [customHacks]
  );

  const allArenaQuestions = useMemo(
    () => [...customArenaQuestions, ...ARENA_QUESTIONS_WITH_LAYERS],
    [customArenaQuestions]
  );

  const addArenaQuestions = useCallback((items: ArenaQuestion[]) => {
    setExamLibrary((prev) => addQuestions(prev, items));
  }, []);

  const loggedQuestionIds = useMemo(
    () => new Set(errorLogs.flatMap((e) => (e.questionId && !e.resolved ? [e.questionId] : []))),
    [errorLogs]
  );

  const savedFronts = useMemo(
    () => new Set(ankiCards.map((c) => c.front.trim().toLowerCase())),
    [ankiCards]
  );

  const awardXp = useCallback(
    (amount: number, reason: string) => {
      setStats((prev) => ({ ...prev, xp: prev.xp + amount }));
      showToast(`+${amount} XP · ${reason}`);
    },
    [showToast]
  );

  const handleArenaAnswerRecorded = useCallback((questionId: string, correct: boolean) => {
    const today = getTodayIsoDate();
    setStats((prev) => ({
      xp: prev.xp + (correct ? 15 : 5),
      todayDate: today,
      todayCount: prev.todayDate === today ? prev.todayCount + 1 : 1,
    }));
    if (!correct) {
      setRetestSchedule((prev) => ({
        ...prev,
        [questionId]: {
          streak: 0,
          stage: 0,
          nextReviewDate: today,
          lastMissedAt: today,
        },
      }));
    }
  }, []);

  const handleUpdateRetestResult = useCallback(
    (questionId: string, passed: boolean) => {
      const today = getTodayIsoDate();
      setRetestSchedule((prev) => {
        const cur = prev[questionId] ?? {
          streak: 0,
          stage: 0 as const,
          nextReviewDate: today,
          lastMissedAt: today,
        };
        if (passed) {
          if (cur.stage >= 2) {
            const next = { ...prev };
            delete next[questionId];
            showToast(
              '🎉 Đã vượt đủ lộ trình 1–3–7 ngày! Xóa sổ câu sai khỏi hàng đợi (+30 XP).'
            );
            setStats((st) => ({ ...st, xp: st.xp + 30 }));
            return next;
          }
          const nextStage = (cur.stage + 1) as 1 | 2;
          const waitDays = SPACED_REVIEW_DAYS[cur.stage];
          const nextDate = addDaysIsoDate(today, waitDays);
          showToast(
            `🔥 Chính xác! Đã nâng lên mốc +${SPACED_REVIEW_DAYS[nextStage]} ngày · Hẹn ôn lại: ${nextDate}.`
          );
          setStats((st) => ({ ...st, xp: st.xp + 10 }));
          return {
            ...prev,
            [questionId]: {
              streak: cur.streak + 1,
              stage: nextStage,
              nextReviewDate: nextDate,
              lastMissedAt: cur.lastMissedAt,
            },
          };
        }
        return {
          ...prev,
          [questionId]: {
            streak: 0,
            stage: 0,
            nextReviewDate: today,
            lastMissedAt: today,
          },
        };
      });
    },
    [showToast]
  );

  const handleAddVariantToRetest = useCallback((variant: ArenaQuestion) => {
    const today = getTodayIsoDate();
    addArenaQuestions([variant]);
    setRetestSchedule((prev) => ({
      [variant.id]: {
        streak: 0,
        stage: 0,
        nextReviewDate: today,
        lastMissedAt: today,
      },
      ...prev,
    }));
  }, [addArenaQuestions]);

  const handleTogglePin = useCallback(
    (id: string) => {
      setPinnedIds((prev) => {
        const exists = prev.includes(id);
        if (exists) {
          showToast('Đã bỏ ghim công thức.');
          return prev.filter((item) => item !== id);
        }
        showToast('Đã ghim vào danh sách 📌 Đã ghim.');
        return [id, ...prev];
      });
    },
    [showToast]
  );

  const handleSaveToAnki = useCallback(
    (formula: FormulaItem) => {
      const normalizedFront = formula.name.trim().toLowerCase();
      if (savedFronts.has(normalizedFront)) {
        showToast('Công thức này đã có trong Bộ thẻ Anki.');
        return;
      }
      const subjectTag = formula.subject
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/\s+/g, '_');
      const card: AnkiCard = {
        id: `anki_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        subject: formula.subject,
        topic: formula.topic,
        front: formula.name,
        back: `${formula.formula}\n\nĐơn vị: ${formula.units}\n\n⚠️ Bẫy đề thi: ${formula.trap}`,
        tags: `B00 ${subjectTag}`,
        createdAt: new Date().toLocaleDateString('vi-VN'),
      };
      setAnkiCards((prev) => [card, ...prev]);
      showToast(`Đã lưu "${formula.name}" vào Bộ thẻ Anki.`);
    },
    [savedFronts, showToast]
  );

  const handleSaveConceptToAnki = useCallback(
    (concept: ConceptLookupResult) => {
      const normalizedFront = concept.ankiFront.trim().toLowerCase();
      if (savedFronts.has(normalizedFront)) {
        showToast('Khái niệm này đã có trong Bộ thẻ Anki.');
        return;
      }
      const subjectTag = concept.subject
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/\s+/g, '_');
      const card: AnkiCard = {
        id: `anki_concept_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        subject: concept.subject,
        topic: 'Khái niệm B00',
        front: concept.ankiFront,
        back: `${concept.ankiBack}\n\n⚠️ Bẫy đề thi: ${concept.examTrap}`,
        tags: `B00 ${subjectTag} KhaiNiem`,
        createdAt: new Date().toLocaleDateString('vi-VN'),
      };
      setAnkiCards((prev) => [card, ...prev]);
      showToast(`Đã nạp 1 chạm "${concept.term}" vào Bộ thẻ Anki.`);
    },
    [savedFronts, showToast]
  );

  const handleSaveHackToAnki = useCallback(
    (hack: MemoryHack) => {
      const normalizedFront = hack.title.trim().toLowerCase();
      if (savedFronts.has(normalizedFront)) {
        showToast('Mẹo nhớ này đã có trong Bộ thẻ Anki.');
        return;
      }
      const subjectTag = hack.subject
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/\s+/g, '_');
      const card: AnkiCard = {
        id: `anki_hack_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        subject: hack.subject,
        topic: 'Hack Nhớ B00',
        front: hack.title,
        back: hack.rule,
        tags: `B00 ${subjectTag} HackNho`,
        createdAt: new Date().toLocaleDateString('vi-VN'),
      };
      setAnkiCards((prev) => [card, ...prev]);
      showToast(`Đã lưu mẹo "${hack.title}" vào Bộ thẻ Anki.`);
    },
    [savedFronts, showToast]
  );

  const handleAddAnkiCardsBatch = useCallback(
    (incoming: Omit<AnkiCard, 'id' | 'createdAt'>[]): number => {
      if (incoming.length === 0) return 0;
      const existingSet = new Set(ankiCards.map((c) => c.front.trim().toLowerCase()));
      const createdAt = new Date().toLocaleDateString('vi-VN');
      const uniqueNew: AnkiCard[] = [];
      incoming.forEach((item, idx) => {
        const key = item.front.trim().toLowerCase();
        if (!key || existingSet.has(key)) return;
        existingSet.add(key);
        uniqueNew.push({
          ...item,
          id: `anki_batch_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
          createdAt,
        });
      });
      if (uniqueNew.length > 0) {
        setAnkiCards((prev) => [...uniqueNew, ...prev]);
      }
      return uniqueNew.length;
    },
    [ankiCards]
  );

  /** Câu đã có dòng chưa khắc phục thì thay bằng dòng mới, để sổ lỗi không lặp câu. */
  const handleRecordErrorLogs = useCallback(
    (inputs: Omit<ErrorLogEntry, 'id' | 'date' | 'synced'>[]) => {
      if (inputs.length === 0) return;
      const today = getTodayIsoDate();
      const created = inputs.map(
        (input): ErrorLogEntry => ({
          ...input,
          id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          date: today,
          reviewStage: 0,
          nextReviewDate: addDaysIsoDate(today, SPACED_REVIEW_DAYS[0]),
          synced: false,
          resolved: false,
        })
      );
      const redone = new Set(inputs.flatMap((e) => (e.questionId ? [e.questionId] : [])));
      setErrorLogs((prev) =>
        [
          ...created,
          ...prev.filter((e) => e.resolved || !e.questionId || !redone.has(e.questionId)),
        ].slice(0, 200)
      );

      if (persistentConfig.appsScriptUrl) {
        void pushErrorLogsToAppsScript(persistentConfig, created, allArenaQuestions, (sentIds) => {
          const ids = new Set(sentIds);
          setErrorLogs((prev) =>
            prev.map((item) => (ids.has(item.id) ? { ...item, synced: true } : item))
          );
        }).catch(() => undefined); // Dòng chưa gửi vẫn ở sổ lỗi, đẩy lại được từ tab Sổ Lỗi
      }
    },
    [persistentConfig, allArenaQuestions]
  );

  const handleRecordErrorLog = useCallback(
    (entry: Omit<ErrorLogEntry, 'id' | 'date' | 'synced'>) => handleRecordErrorLogs([entry]),
    [handleRecordErrorLogs]
  );

  const buildSyncPayload = useCallback(
    (includeApiKeys = persistentConfig.syncApiKeys !== false) => ({
      ...(includeApiKeys ? readSyncedApiKeys(persistentConfig) : { youtubeApiKey: '' }),
      xpsMasterSheetUrl: persistentConfig.xpsMasterSheetUrl || '',
      driveFolders: persistentConfig.driveFolders,
      vsatDate: persistentConfig.vsatDate,
      thptDate: persistentConfig.thptDate,
      dailyGoal: persistentConfig.dailyGoal,
      pinnedIds,
      customFormulas,
      customHacks,
      customHacksRemoved: removedHacks,
      ankiCards,
      errorLogs: errorLogs.slice(0, 120),
      retestSchedule,
      microVideos,
      microNotes,
      xpsState,
      xpsPinnedCourseIds: xpsState.pinnedCourses,
      xpsNotes,
      // Chỉ metadata học tập; file PDF nằm ở IndexedDB của từng máy
      pdfState: buildPdfSyncMetadata(pdfState),
      completedLessonIds,
      stats,
      examSchedule,
      plannerProgress,
      examJournal: buildJournalSyncPayload(examJournal),
      examAttempts: buildAttemptSyncPayload(examAttempts),
      examDrafts: getDraftState(),
    }),
    [
      persistentConfig,
      pinnedIds,
      customFormulas,
      customHacks,
      removedHacks,
      ankiCards,
      errorLogs,
      retestSchedule,
      microVideos,
      microNotes,
      xpsState,
      xpsNotes,
      pdfState,
      completedLessonIds,
      stats,
      examSchedule,
      plannerProgress,
      examJournal,
      examAttempts,
    ]
  );

  const applySyncPayload = useCallback((parsed: Record<string, unknown>) => {
    setPersistentConfig((prev) => ({
      ...prev,
      ...(prev.syncApiKeys !== false ? mergeApiKeys(prev, parsed, true) : {}),
      xpsMasterSheetUrl:
        typeof parsed.xpsMasterSheetUrl === 'string' && parsed.xpsMasterSheetUrl.trim()
          ? parsed.xpsMasterSheetUrl.trim().slice(0, 400)
          : prev.xpsMasterSheetUrl,
      driveFolders: Array.isArray(parsed.driveFolders)
        ? (parsed.driveFolders as PersistentConfig['driveFolders'])
        : prev.driveFolders,
      vsatDate: typeof parsed.vsatDate === 'string' ? parsed.vsatDate : prev.vsatDate,
      thptDate: typeof parsed.thptDate === 'string' ? parsed.thptDate : prev.thptDate,
      dailyGoal:
        typeof parsed.dailyGoal === 'number' && parsed.dailyGoal > 0
          ? parsed.dailyGoal
          : prev.dailyGoal,
    }));
    if (Array.isArray(parsed.pinnedIds))
      setPinnedIds(normalizePinnedFormulaIds(parsed.pinnedIds as string[]));
    if (Array.isArray(parsed.customFormulas))
      setCustomFormulas(parsed.customFormulas as FormulaItem[]);
    const incomingHacks = normalizeHackState(parsed.customHacks, parsed.customHacksRemoved);
    setHackState((prev) => mergeHackStates(prev, incomingHacks));
    if (Array.isArray(parsed.ankiCards)) setAnkiCards(parsed.ankiCards as AnkiCard[]);
    if (Array.isArray(parsed.errorLogs))
      setErrorLogs(parsed.errorLogs as ErrorLogEntry[]);
    if (parsed.retestSchedule && typeof parsed.retestSchedule === 'object') {
      setRetestSchedule(parsed.retestSchedule as Record<string, RetestScheduleItem>);
    } else if (parsed.retestStreaks && typeof parsed.retestStreaks === 'object') {
      const today = getTodayIsoDate();
      const migrated: Record<string, RetestScheduleItem> = {};
      Object.entries(parsed.retestStreaks as Record<string, number>).forEach(([qId, streak]) => {
        const st = Math.min(2, Math.max(0, Number(streak) || 0)) as 0 | 1 | 2;
        migrated[qId] = {
          streak: Number(streak) || 0,
          stage: st,
          nextReviewDate: today,
          lastMissedAt: today,
        };
      });
      setRetestSchedule(migrated);
    }
    if (parsed.microVideos && typeof parsed.microVideos === 'object') {
      setMicroVideos((prev) => ({
        ...prev,
        ...(parsed.microVideos as Record<string, string>),
      }));
    }
    if (parsed.microNotes && typeof parsed.microNotes === 'object') {
      setMicroNotes((prev) => ({
        ...prev,
        ...(parsed.microNotes as Record<string, MicroLessonNote5>),
      }));
    }
    if (parsed.xpsState && typeof parsed.xpsState === 'object') {
      const incoming = normalizeXpsPersistentState(parsed.xpsState);
      setXpsState((prev) => mergeXpsStates(prev, incoming));
    } else if (Array.isArray(parsed.xpsPinnedCourseIds)) {
      const legacyPinned = (parsed.xpsPinnedCourseIds as unknown[])
        .map((v) => String(v))
        .filter(Boolean);
      if (legacyPinned.length > 0) {
        setXpsState((prev) => ({
          ...prev,
          pinnedCourses: Array.from(new Set([...prev.pinnedCourses, ...legacyPinned])),
        }));
      }
    }
    if (parsed.xpsNotes && typeof parsed.xpsNotes === 'object') {
      setXpsNotes((prev) => ({
        ...prev,
        ...(parsed.xpsNotes as Record<string, MicroLessonNote5>),
      }));
    }
    if (parsed.pdfState && typeof parsed.pdfState === 'object') {
      const incomingPdf = normalizePdfPersistentState(parsed.pdfState);
      setPdfState((prev) => mergePdfStates(prev, incomingPdf));
    }
    if (Array.isArray(parsed.completedLessonIds)) {
      const incomingLessons = (parsed.completedLessonIds as unknown[])
        .map((v) => String(v))
        .filter(Boolean);
      setCompletedLessonIds((prev) =>
        Array.from(new Set([...prev, ...incomingLessons]))
      );
    }
    const incomingSchedule = normalizeExamSchedule(parsed.examSchedule);
    if (incomingSchedule) {
      setExamSchedule((prev) => mergeExamSchedules(prev, incomingSchedule));
    }
    if (parsed.plannerProgress && typeof parsed.plannerProgress === 'object') {
      const incomingProgress = normalizePlannerProgress(parsed.plannerProgress);
      setPlannerProgress((prev) => mergePlannerProgress(prev, incomingProgress));
    }
    if (parsed.examJournal && typeof parsed.examJournal === 'object') {
      const incomingJournal = normalizeExamJournal(parsed.examJournal);
      setExamJournal((prev) => mergeExamJournals(prev, incomingJournal));
    }
    if (parsed.examAttempts && typeof parsed.examAttempts === 'object') {
      const incomingAttempts = normalizeAttemptState(parsed.examAttempts);
      setExamAttempts((prev) => mergeAttemptStates(prev, incomingAttempts));
    }
    if (parsed.examDrafts) applyIncomingDrafts(parsed.examDrafts);
  }, []);

  // Giữ hàm thay vì kết quả: bản nháp bài thi nằm ngoài state nên phải đọc đúng lúc đồng bộ
  const buildSyncPayloadRef = useRef(buildSyncPayload);
  useEffect(() => {
    buildSyncPayloadRef.current = buildSyncPayload;
  }, [buildSyncPayload]);

  const markSynced = useCallback(() => {
    const nowStr = new Date().toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    });
    setPersistentConfig((prev) => ({ ...prev, lastSyncAt: nowStr }));
  }, []);

  const latestExamLibraryRef = useRef(examLibrary);
  useEffect(() => {
    latestExamLibraryRef.current = examLibrary;
  }, [examLibrary]);
  const mergeExams = useCallback(
    (docs: ExamDoc[], removed: Record<string, number>) =>
      setExamLibrary((prev) => mergeLibrary(prev, docs, removed)),
    []
  );

  const latestAttemptsRef = useRef(examAttempts);
  useEffect(() => {
    latestAttemptsRef.current = examAttempts;
  }, [examAttempts]);
  const applyProgress = useCallback((state: ProgressState) => {
    applyIncomingDrafts(state.drafts);
    setExamAttempts((prev) =>
      hasAllAttempts(prev, state.attempts) ? prev : mergeAttemptStates(prev, state.attempts)
    );
  }, []);
  const draftCount = useDraftCount();
  const progressCounts = { drafts: draftCount, attempts: examAttempts.items.length };

  const storageIssue = useSyncExternalStore(subscribeStorageIssue, getStorageIssue);
  const whenSaved = useCallback(async () => {
    // Đợi React chạy xong effect ghi kho đề của lần trộn cuối
    await new Promise((resolve) => window.setTimeout(resolve, 100));
    await whenExamStoreSettled();
    return getStorageIssue();
  }, []);

  const {
    status: cloudStatus,
    error: cloudError,
    examSummary,
    getExamSummary,
    diagnostics,
    examProgress,
    requestSync: triggerBackgroundCloudSync,
    requestProgressSync,
    syncNow,
    pullAll,
  } = useCloudSync({
    config: persistentConfig,
    getPayload: () => buildSyncPayloadRef.current(),
    applyPayload: applySyncPayload,
    getProgress: () => ({ drafts: getDraftState(), attempts: latestAttemptsRef.current }),
    applyProgress,
    getExamLibrary: () => latestExamLibraryRef.current,
    mergeExams,
    whenSaved,
    onSynced: markSynced,
  });
  // Dữ liệu chưa nằm chắc trên máy thì không được hiện "Đã đồng bộ"
  const syncStatus = storageIssue && cloudStatus !== 'syncing' ? 'error' : cloudStatus;
  const syncError =
    storageIssue && !cloudError.includes(storageIssue)
      ? [storageIssue, cloudError].filter(Boolean).join(' ')
      : cloudError;
  const [dismissedError, setDismissedError] = useState('');
  useEffect(() => {
    if (!syncError) setDismissedError('');
  }, [syncError]);
  useEffect(() => {
    if (examSummary && examSummary.downloaded > 0) {
      showToast(`Vừa tải về ${examSummary.downloaded} đề thi từ Cloud.`);
    }
  }, [examSummary, showToast]);
  const syncBusy = syncStatus === 'syncing';
  const examSyncStatus = (
    <ExamSyncStatus
      status={syncStatus}
      summary={examSummary}
      counts={progressCounts}
      progress={examProgress}
      error={syncError}
      diagnostics={diagnostics}
    />
  );

  /** Câu biến thể và câu tạo từ video không thuộc đề nào nhưng vẫn đi theo Cloud Sync. */
  const handlePushArenaQuestions = useCallback(
    (items: ArenaQuestion[]) => {
      addArenaQuestions(items);
      triggerBackgroundCloudSync();
    },
    [addArenaQuestions, triggerBackgroundCloudSync]
  );

  /** Dọn ảnh và lịch ôn của các câu sắp bị gỡ khỏi kho đề. */
  const cleanUpQuestions = useCallback(
    (dropped: ArenaQuestion[], kept: ArenaQuestion[]) => {
      if (dropped.length === 0) return;
      const ids = new Set(dropped.map((q) => q.id));
      const stillUsed = collectImageIds(kept);
      void deleteExamImages(
        [...collectImageIds(dropped)].filter((id) => !stillUsed.has(id))
      ).catch(() => undefined);
      setRetestSchedule((prev) =>
        Object.fromEntries(Object.entries(prev).filter(([id]) => !ids.has(id)))
      );
    },
    []
  );

  /** Lưu trọn bộ câu của một đề; đề khác trùng tên bị thay thế. */
  const handleSaveExam = useCallback(
    (items: ArenaQuestion[], meta: ExamSetMeta) => {
      const savedIds = new Set(items.map((q) => q.id));
      const isDropped = (q: ArenaQuestion) => q.examTitle === meta.title && !savedIds.has(q.id);
      cleanUpQuestions(customArenaQuestions.filter(isDropped), [
        ...customArenaQuestions.filter((q) => !isDropped(q)),
        ...items,
      ]);
      setExamLibrary((prev) => saveExam(prev, items, meta));
      triggerBackgroundCloudSync();
    },
    [cleanUpQuestions, customArenaQuestions, triggerBackgroundCloudSync]
  );

  const handleDeleteExam = useCallback(
    (title: string) => {
      cleanUpQuestions(
        customArenaQuestions.filter((q) => q.examTitle === title),
        customArenaQuestions.filter((q) => q.examTitle !== title)
      );
      const draftId = examMetas[title]?.id;
      if (draftId) removeDraft(draftId);
      setExamLibrary((prev) => removeExam(prev, title));
      triggerBackgroundCloudSync();
      showToast(`Đã xóa đề "${title}".`);
    },
    [cleanUpQuestions, customArenaQuestions, examMetas, showToast, triggerBackgroundCloudSync]
  );

  const handleSaveSettings = useCallback(
    (next: PersistentConfig) => {
      setPersistentConfig(next);
      triggerBackgroundCloudSync();
    },
    [triggerBackgroundCloudSync]
  );

  /** Ghi localStorage ngay trong lúc gõ, rồi mới cập nhật state. */
  const handleSaveApiKey = useCallback((field: ApiKeyField, value: string): boolean => {
    const { ok, patch } = storeApiKey(field, value);
    setPersistentConfig((prev) => applyConfigPatch(prev, patch));
    return ok;
  }, []);

  const xpsCompletedCount = useMemo(
    () => countCompletedXpsLessons(xpsState),
    [xpsState]
  );

  const handleUpdateXpsState = useCallback(
    (
      updater: (prev: XpsPersistentState) => XpsPersistentState,
      triggerSync = false
    ) => {
      setXpsState((prev) => {
        const next = updater(prev);
        return {
          ...next,
          updatedAt: next.updatedAt || Date.now(),
        };
      });
      if (triggerSync) {
        triggerBackgroundCloudSync();
      }
    },
    [triggerBackgroundCloudSync]
  );

  const handleUpdatePdfRecord = useCallback(
    (record: PdfReadingRecord, triggerSync = false) => {
      setPdfState((prev) => ({
        records: {
          ...prev.records,
          [record.docKey]: record,
        },
        updatedAt: Math.max(prev.updatedAt || 0, record.updatedAt || Date.now()),
      }));
      if (triggerSync) {
        triggerBackgroundCloudSync();
      }
    },
    [triggerBackgroundCloudSync]
  );

  const handleUpdateExamSchedule = useCallback(
    (updater: (prev: ExamScheduleState) => ExamScheduleState) => {
      setExamSchedule(updater);
      triggerBackgroundCloudSync();
    },
    [triggerBackgroundCloudSync]
  );

  const handleUpdatePlannerProgress = useCallback(
    (updater: (prev: PlannerProgressState) => PlannerProgressState) => {
      setPlannerProgress(updater);
      triggerBackgroundCloudSync();
    },
    [triggerBackgroundCloudSync]
  );

  /** Nguyên nhân gắn ở báo cáo đề cũng hiện ở dòng Error Log của câu đó. */
  const handleUpdateJournal = useCallback(
    (entry: ExamJournalEntry) => {
      setExamJournal((prev) => upsertJournalEntry(prev, entry));
      setExamAttempts((prev) => setAttemptNote(prev, entry.id, entry.note));
      const causes = new Map(entry.losses.map((l) => [l.questionId, l.cause]));
      setErrorLogs((prev) =>
        prev.some((e) => e.questionId && causes.has(e.questionId) && causes.get(e.questionId) !== e.cause)
          ? prev.map((e) =>
              e.questionId && !e.resolved && causes.has(e.questionId)
                ? { ...e, cause: causes.get(e.questionId) }
                : e
            )
          : prev
      );
      triggerBackgroundCloudSync();
    },
    [triggerBackgroundCloudSync]
  );

  const handleSaveAttempt = useCallback(
    (attempt: ExamAttempt) => {
      setExamAttempts((prev) => addAttempt(prev, attempt));
      triggerBackgroundCloudSync();
    },
    [triggerBackgroundCloudSync]
  );

  const handleDeleteAttempt = useCallback(
    (id: string) => {
      setExamAttempts((prev) => removeAttempt(prev, id));
      requestProgressSync();
      triggerBackgroundCloudSync();
      showToast('Đã xóa lượt làm bài.');
    },
    [requestProgressSync, showToast, triggerBackgroundCloudSync]
  );

  /** Thẻ Knowledge Pack nằm chung kho với mẹo tự thêm nên đi theo Cloud Sync sẵn có. */
  const handleSaveKnowledge = useCallback(
    (hacks: MemoryHack[]) => {
      setHackState((prev) => addHacks(prev, hacks));
      triggerBackgroundCloudSync();
    },
    [triggerBackgroundCloudSync]
  );

  const handleSaveLesson = useCallback(
    (entry: ExamJournalEntry) => {
      const rule = [
        entry.note,
        ...entry.takeaways.map((t) => `• ${t}`),
      ]
        .filter(Boolean)
        .join('\n');
      if (!rule) {
        showToast('Viết một câu nhắc hoặc tổng hợp bài học trước khi lưu.');
        return;
      }
      const top = groupLossesByTopic(entry.losses)[0];
      const lesson: MemoryHack = {
        id: `lesson_${entry.id}`,
        kind: 'lesson',
        custom: true,
        subject:
          SYLLABUS_TOPICS.find((t) => t.id === top?.topicId)?.subject ?? entry.subject ?? 'Toán học',
        title: `Rút kinh nghiệm: ${entry.title}`,
        topic: top?.topic,
        rule,
      };
      setHackState((prev) => addHacks(prev, [lesson]));
      triggerBackgroundCloudSync();
      showToast('Đã lưu vào Nhật Ký Đúc Kết và Cheat Sheet #RútKinhNghiệm.');
    },
    [showToast, triggerBackgroundCloudSync]
  );

  const handlePushRemediation = useCallback(
    (entry: ExamJournalEntry) => {
      const plans = buildRemediationPlans(
        entry,
        (id) => allArenaQuestions.find((q) => q.id === id)?.subject
      );
      handleUpdatePlannerProgress((prev) => addRemediationPlans(prev, plans));
      showToast(`Đã đẩy ${plans.length} chuyên đề cần vá vào checklist hôm nay.`);
    },
    [allArenaQuestions, handleUpdatePlannerProgress, showToast]
  );

  const remediatedExamIds = useMemo(
    () =>
      new Set(
        Object.keys(examJournal).filter((id) =>
          Object.keys(plannerProgress.remediation ?? {}).some((key) => key.startsWith(`${id}_`))
        )
      ),
    [examJournal, plannerProgress.remediation]
  );

  const handleOpenPlannerLink = useCallback((link: PlannerLink) => {
    if (link.to === 'formulas') {
      setFormulaFilter(link.subject);
      setSearchQuery(link.query);
    } else if (link.to === 'hacks' || link.to === 'cheat') {
      setFormulaFilter(link.subject);
      setSearchQuery('');
    } else if (link.to === 'feynman') {
      setFeynmanContext({ subject: link.subject, topic: link.topic, nonce: Date.now() });
    }
    setPlannerLaunch(link);
    setActiveTab(getPlannerTab(link));
  }, []);

  const handleResumePdfFromDashboard = useCallback((rec: PdfReadingRecord) => {
    setPendingPdfOpen({
      docKey: rec.docKey,
      title: rec.title,
      sourceType: rec.sourceType,
      subject: rec.subject,
      driveFileId: rec.driveFileId,
      openUrl: rec.openUrl,
      localFileSize: rec.localFileSize,
      mimeType: 'application/pdf',
    });
    setActiveTab('drive');
  }, []);

  const handleSyncPush = useCallback(async () => {
    if (!hasCloudSyncAccount(persistentConfig)) {
      showToast('Nhập Apps Script URL (⚙️ Cài đặt & Key) và Tài khoản trước khi đồng bộ.');
      return;
    }
    try {
      await syncNow(true);
      showToast(describeSynced(getExamSummary()));
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Lỗi đồng bộ B00_AppSync.');
    }
  }, [persistentConfig, syncNow, getExamSummary, showToast]);

  const handleSyncPull = useCallback(async () => {
    if (!hasCloudSyncAccount(persistentConfig)) {
      showToast('Nhập Apps Script URL (⚙️ Cài đặt & Key) và Tài khoản trước khi Pull.');
      return;
    }
    try {
      showToast(
        (await pullAll())
          ? describeSynced(getExamSummary())
          : 'Chưa có dữ liệu trên B00_AppSync cho tài khoản này.'
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Lỗi tải từ B00_AppSync.');
    }
  }, [persistentConfig, pullAll, getExamSummary, showToast]);

  const handleCopyInstantSyncCode = useCallback(async () => {
    const json = JSON.stringify(buildSyncPayload());
    const encoded = 'B00SYNC_' + btoa(unescape(encodeURIComponent(json)));
    try {
      await navigator.clipboard.writeText(encoded);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = encoded;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    showToast('Đã copy Mã Đồng Bộ Nhanh (B00SYNC_...) vào clipboard.');
  }, [buildSyncPayload, showToast]);

  const handleApplyInstantSyncCode = useCallback(
    (rawCode: string) => {
      const clean = rawCode.trim();
      if (!clean.startsWith('B00SYNC_')) {
        showToast('Mã đồng bộ phải bắt đầu bằng B00SYNC_');
        return;
      }
      try {
        const jsonStr = decodeURIComponent(escape(atob(clean.slice(8))));
        const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
        applySyncPayload(parsed);
        showToast('Đã nạp toàn bộ dữ liệu từ Mã Đồng Bộ Nhanh.');
        setSyncOpen(false);
      } catch {
        showToast('Mã Đồng Bộ Nhanh không hợp lệ hoặc bị cắt thiếu ký tự.');
      }
    },
    [applySyncPayload, showToast]
  );

  const handleImportConfigPackage = useCallback(
    (rawInput: string) => {
      try {
        const patch = decodeConfigPackage(rawInput);
        setPersistentConfig((prev) => applyConfigPatch(prev, patch));
        showToast('Đã nạp toàn bộ Gói Cấu Hình 1 Chạm vào b00_persistent_config_v1.');
      } catch (err: unknown) {
        showToast(
          err instanceof Error ? err.message : 'Gói Cấu Hình B00_CFG:: không hợp lệ.'
        );
      }
    },
    [showToast]
  );

  // Auto-detect ?cfg=B00_CFG::... on initial load and clean URL
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const cfgParam = params.get('cfg');
      if (!cfgParam) return;
      try {
        const patch = decodeConfigPackage(cfgParam);
        setPersistentConfig((prev) => applyConfigPatch(prev, patch));
        showToast('Đã tự động nạp Gói Cấu Hình (?cfg=...) vào b00_persistent_config_v1.');
      } catch (err: unknown) {
        showToast(
          err instanceof Error ? err.message : 'Tham số ?cfg= không hợp lệ.'
        );
      } finally {
        window.history.replaceState({}, '', getAppBaseUrl());
      }
    } catch {
      // Ignore URL parsing errors
    }
  }, [showToast]);

  const handleForcePwaUpdate = useCallback(async () => {
    if (pwaUpdating) return;
    setPwaUpdating(true);
    showToast('Đang đồng bộ nền (tối đa 2s) & làm mới cache PWA...');

    await performPwaSafeUpdate(hasCloudSyncAccount(persistentConfig) ? syncNow : undefined);
  }, [pwaUpdating, persistentConfig, syncNow, showToast]);

  const handleExportJsonBackup = useCallback((includeApiKeys: boolean) => {
    const blob = new Blob([JSON.stringify(buildSyncPayload(includeApiKeys), null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `b00-arena-backup-${getTodayIsoDate()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(
      includeApiKeys
        ? 'Đã tải file sao lưu .JSON (có kèm API Key, đừng chia sẻ file này).'
        : 'Đã tải file sao lưu .JSON (không kèm API Key).'
    );
  }, [buildSyncPayload, showToast]);

  const handleImportJsonBackup = useCallback(
    (file: File) => {
      if (file.size > 5 * 1024 * 1024) {
        showToast('File sao lưu vượt quá giới hạn 5 MB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}')) as Record<string, unknown>;
          applySyncPayload(parsed);
          showToast('Đã khôi phục dữ liệu từ file sao lưu .JSON.');
          setSettingsOpen(false);
        } catch {
          showToast('File JSON không đúng định dạng.');
        }
      };
      reader.readAsText(file);
    },
    [applySyncPayload, showToast]
  );

  const handleExplainWithAi = useCallback(
    async (formula: FormulaItem) => {
      if (aiExplanations[formula.id]) {
        setAiExplanations((prev) => ({
          ...prev,
          [formula.id]: { ...prev[formula.id], cached: true },
        }));
        showToast('Đã tải bản giải thích từ bộ nhớ đệm 0ms.');
        return;
      }

      setAiLoadingId(formula.id);
      try {
        const reply = await askFormulaExplanation(formula);
        setAiExplanations((prev) => ({
          ...prev,
          [formula.id]: {
            text: reply.text,
            model: reply.model,
            cached: false,
          },
        }));
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Lỗi kết nối AI giải thích.');
      } finally {
        setAiLoadingId(null);
      }
    },
    [aiExplanations, showToast]
  );

  const handleOpenFormulaForSubject = useCallback(
    (subject: FormulaFilter, query = '') => {
      if (isFormulaDrawerLocked) {
        showToast('Đang thi thử nên Tra công thức bị khóa. Nộp bài để mở lại.');
        return;
      }
      setFormulaFilter(subject);
      setSearchQuery(query);
      setDrawerOpen(true);
    },
    [isFormulaDrawerLocked, showToast]
  );

  const handleOpenFormulaHint = useCallback(
    (query: string) => handleOpenFormulaForSubject('Tất cả', query),
    [handleOpenFormulaForSubject]
  );

  const cheatSheetProps = {
    formulas: allFormulas,
    hacks: allHacks,
    questions: allArenaQuestions,
    onSaveHackToAnki: handleSaveHackToAnki,
    onAddCustomHack: (hack: Omit<MemoryHack, 'id' | 'custom'>) => {
      setHackState((prev) =>
        addHacks(prev, [{ ...hack, id: `hack_custom_${Date.now()}`, custom: true }])
      );
      triggerBackgroundCloudSync();
      showToast(`Đã lưu mẹo nhớ "${hack.title}".`);
    },
    onDeleteCustomHack: (id: string) => {
      setHackState((prev) => removeHack(prev, id));
      triggerBackgroundCloudSync();
      setPinnedIds((prev) => prev.filter((pid) => pid !== id));
      showToast('Đã xóa mẹo nhớ tự thêm.');
    },
    pinnedIds,
    savedFronts,
    aiExplanations,
    aiLoadingId,
    searchQuery,
    onSearchChange: setSearchQuery,
    activeFilter: formulaFilter,
    onFilterChange: setFormulaFilter,
    onTogglePin: handleTogglePin,
    onSaveToAnki: handleSaveToAnki,
    onExplainWithAi: handleExplainWithAi,
    onAddCustomFormula: (item: Omit<FormulaItem, 'id' | 'custom'>) => {
      const created: FormulaItem = {
        ...item,
        id: `custom_${Date.now()}`,
        custom: true,
      };
      setCustomFormulas((prev) => [created, ...prev]);
      setPinnedIds((prev) => [created.id, ...prev]);
      showToast(`Đã thêm và ghim công thức "${created.name}".`);
    },
    onDeleteCustomFormula: (id: string) => {
      setCustomFormulas((prev) => prev.filter((item) => item.id !== id));
      setPinnedIds((prev) => prev.filter((pid) => pid !== id));
      showToast('Đã xóa công thức tự thêm.');
    },
  };

  const todayIso = useTodayIso();
  // Sang ngày mới (00:00 giờ máy) mà chưa làm câu nào thì bộ đếm về 0
  const todayCount = stats.todayDate === todayIso ? stats.todayCount : 0;
  const retestCount = Object.values(retestSchedule).filter((item) =>
    isDueForReview(item.nextReviewDate, todayIso)
  ).length;
  const openErrorCount = errorLogs.filter((e) => !e.resolved).length;

  const handleQuickCloudSync = useCallback(() => {
    if (hasCloudSyncAccount(persistentConfig)) {
      void handleSyncPush();
    } else {
      setSyncOpen(true);
    }
  }, [persistentConfig, handleSyncPush]);

  const handleArenaStartSolving = useCallback(() => {
    setSidebarCollapsed(true);
  }, []);

  const navBadges: Partial<Record<AppModuleId, number>> = {
    retest: retestCount + openErrorCount,
    anki: ankiCards.length,
    drive: driveFiles.length,
    xps: xpsCompletedCount,
  };

  const activeArea = getNavArea(activeTab);

  // Mỗi khu vực nhớ tab con mở gần nhất để quay lại đúng chỗ
  const lastTabByArea = useRef<Partial<Record<NavAreaId, AppModuleId>>>({});
  useEffect(() => {
    lastTabByArea.current[activeArea.id] = activeTab;
  }, [activeArea.id, activeTab]);

  const handleOpenArea = (area: NavArea) => {
    if (area.id === activeArea.id) return;
    setActiveTab(lastTabByArea.current[area.id] ?? area.tabs[0].id);
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-40 h-[60px] bg-surface border-b border-line">
        <div className="h-full px-3 sm:px-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu"
              className="md:hidden rounded-lg text-ink cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              aria-label={
                sidebarCollapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'
              }
              aria-expanded={!sidebarCollapsed}
              className="max-lg:!hidden rounded-lg text-ink-muted hover:text-ink hover:bg-sunken cursor-pointer"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-5 h-5" />
              ) : (
                <PanelLeftClose className="w-5 h-5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('home')}
              aria-label="B00 Arena, về trang Hôm nay"
              className="font-bold text-lg tracking-tight text-ink whitespace-nowrap cursor-pointer"
            >
              B00<span className="hidden sm:inline"> Arena</span>
            </button>

            <span className="hidden lg:inline text-sm text-ink-muted truncate border-l border-line pl-3 ml-1">
              {activeArea.name}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Focus Timer 45:00 */}
            <div className="flex items-center rounded-lg border border-line bg-surface">
              <button
                type="button"
                onClick={() => setFocusRunning((prev) => !prev)}
                aria-label={
                  focusRunning
                    ? `Tạm dừng Focus Timer (${formatFocusTime(focusSec)})`
                    : `Chạy Focus Timer (${formatFocusTime(focusSec)})`
                }
                className={`h-11 px-3 rounded-lg inline-flex items-center gap-2 font-mono text-sm font-semibold tabular-nums cursor-pointer ${
                  focusRunning ? 'bg-selected text-primary-ink' : 'text-ink hover:bg-sunken'
                }`}
              >
                {focusRunning ? (
                  <Pause className="w-4 h-4 shrink-0" />
                ) : (
                  <Play className="w-4 h-4 shrink-0" />
                )}
                <span>{formatFocusTime(focusSec)}</span>
              </button>
              {(focusRunning || focusSec !== FOCUS_DEFAULT_SEC) && (
                <button
                  type="button"
                  onClick={() => {
                    setFocusRunning(false);
                    setFocusSec(FOCUS_DEFAULT_SEC);
                    showToast('Đã đặt lại Focus Timer về 45:00.');
                  }}
                  aria-label="Đặt lại Focus Timer về 45:00"
                  className="rounded-lg text-ink-muted hover:text-ink cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
            </div>

            <SyncStatusControl
              status={syncStatus}
              lastSyncAt={persistentConfig.lastSyncAt}
              examCount={examSummary?.localCount}
              counts={progressCounts}
              error={syncError}
              onOpenDetails={() => setSyncOpen(true)}
              onForceSync={handleQuickCloudSync}
            />

            <button
              type="button"
              onClick={handleToggleFormulaDrawer}
              title={
                isFormulaDrawerLocked
                  ? 'Đang khóa khi Thi thử. Nộp bài để mở lại.'
                  : 'Tra nhanh công thức (phím F)'
              }
              aria-label="Tra công thức nhanh"
              className={`nb-btn px-3 text-sm whitespace-nowrap ${
                isFormulaDrawerLocked ? 'nb-btn-soft opacity-60' : 'nb-btn-primary'
              }`}
            >
              {isFormulaDrawerLocked ? (
                <Lock className="w-4 h-4 shrink-0" />
              ) : (
                <Calculator className="w-4 h-4 shrink-0" />
              )}
              <span className="hidden sm:inline">Tra công thức</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Mở Cài đặt và API Key"
              title="Cài đặt & API Key"
              className="max-sm:!hidden nb-btn nb-btn-soft"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {syncError && syncError !== dismissedError && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 border-b border-danger bg-danger-soft text-danger-ink text-sm"
        >
          <p className="flex-1 min-w-[min(100%,16rem)] [overflow-wrap:anywhere]">
            <span className="font-bold">
              {storageIssue ? 'Chưa lưu được dữ liệu:' : 'Đồng bộ chưa xong:'}
            </span>{' '}
            {syncError}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={syncBusy}
              onClick={handleQuickCloudSync}
              className="nb-btn nb-btn-soft min-h-[44px] px-3 text-sm disabled:opacity-50"
            >
              Đồng bộ lại
            </button>
            <button
              type="button"
              onClick={() => setDismissedError(syncError)}
              className="nb-btn nb-btn-soft min-h-[44px] px-3 text-sm"
            >
              Ẩn
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 flex min-w-0">
        <aside
          className={`hidden md:flex flex-col justify-between shrink-0 sticky top-[60px] h-[calc(100dvh-60px)] bg-surface border-r border-line z-30 ${
            sidebarCompact ? 'w-[88px]' : 'w-[264px]'
          }`}
        >
          <nav
            aria-label="5 khu vực chính"
            className="flex-1 overflow-y-auto p-2 space-y-1"
          >
            {NAV_AREAS.map((area) => {
              const active = area.id === activeArea.id;
              const Icon = area.icon;
              const dueCount = area.id === 'arena' ? navBadges.retest : 0;
              return (
                <button
                  key={area.id}
                  type="button"
                  onClick={() => handleOpenArea(area)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative w-full rounded-lg flex cursor-pointer transition-colors ${
                    sidebarCompact
                      ? 'flex-col items-center gap-1 px-1 py-2.5 text-center'
                      : 'items-start gap-3 px-3 py-2.5 text-left'
                  } ${
                    active
                      ? 'bg-selected text-primary-ink'
                      : 'text-ink hover:bg-sunken'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                  {sidebarCompact ? (
                    <span className="text-2xs font-semibold leading-tight">
                      {area.shortName}
                    </span>
                  ) : (
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold leading-snug">
                        {area.name}
                      </span>
                      <span className="block text-2xs text-ink-muted">{area.summary}</span>
                    </span>
                  )}
                  {Boolean(dueCount) && (
                    <span
                      aria-label={`${dueCount} mục cần ôn`}
                      className={`min-w-5 h-5 px-1.5 rounded-full bg-danger text-white font-mono text-2xs font-semibold tabular-nums inline-flex items-center justify-center ${
                        sidebarCompact ? 'absolute top-1 right-2' : 'mt-0.5'
                      }`}
                    >
                      {dueCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="p-2 border-t border-line space-y-1">
            <button
              type="button"
              onClick={handleQuickCloudSync}
              aria-label="Đồng bộ đám mây"
              title="Đồng bộ đám mây"
              className={`w-full rounded-lg px-3 flex items-center gap-3 text-sm font-medium text-ink hover:bg-sunken cursor-pointer ${
                sidebarCompact ? 'justify-center' : ''
              }`}
            >
              <span className="relative shrink-0">
                <Cloud className="w-5 h-5" />
                <span
                  className={`absolute -bottom-0.5 -right-1 w-2.5 h-2.5 rounded-full border-2 border-surface ${SYNC_STATUS_VIEW[syncStatus].dot}`}
                />
              </span>
              {!sidebarCompact && (
                <span className="min-w-0 truncate">
                  Đồng bộ{' '}
                  <span className="text-2xs text-ink-muted">
                    {persistentConfig.lastSyncAt ||
                      (hasCloudSyncAccount(persistentConfig) ? 'chưa xong' : 'chưa thiết lập')}
                  </span>
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Chuyển nền sáng' : 'Chuyển nền tối'}
              className={`w-full rounded-lg px-3 flex items-center gap-3 text-sm font-medium text-ink hover:bg-sunken cursor-pointer ${
                sidebarCompact ? 'justify-center' : ''
              }`}
            >
              {theme === 'dark' ? (
                <Sun className="w-5 h-5 shrink-0" />
              ) : (
                <Moon className="w-5 h-5 shrink-0" />
              )}
              {!sidebarCompact && (
                <span>{theme === 'dark' ? 'Nền sáng' : 'Nền tối'}</span>
              )}
            </button>
          </div>
        </aside>

        <main className="flex-1 min-w-0 w-full px-3 sm:px-5 lg:px-7 py-4 sm:py-5 pb-28 md:pb-10">
          <div className="max-w-[1380px] mx-auto space-y-4">
            {activeArea.tabs.length > 1 && (
              <nav
                aria-label={`Mục trong ${activeArea.name}`}
                className="flex overflow-x-auto no-scrollbar border-b border-line"
              >
                {activeArea.tabs.map((tab) => {
                  const active = activeTab === tab.id;
                  const count = navBadges[tab.id];
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`px-3.5 -mb-px border-b-2 text-sm whitespace-nowrap shrink-0 inline-flex items-center gap-2 cursor-pointer transition-colors ${
                        active
                          ? 'border-primary-ink text-primary-ink font-semibold'
                          : 'border-transparent text-ink-muted hover:text-ink font-medium'
                      }`}
                    >
                      {tab.name}
                      {Boolean(count) && (
                        <span className="font-mono text-2xs tabular-nums px-1.5 rounded bg-sunken text-ink-muted">
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            )}

        {activeTab === 'home' && (
          <HubDashboardWorkspace
            config={persistentConfig}
            xp={stats.xp}
            todayCount={todayCount}
            errorLogs={errorLogs}
            retestCount={retestCount}
            ankiCount={ankiCards.length}
            xpsCompletedCount={xpsCompletedCount}
            microCompletedCount={completedLessonIds.length}
            pdfState={pdfState}
            examSchedule={examSchedule}
            plannerProgress={plannerProgress}
            examJournal={examJournal}
            onUpdateExamSchedule={handleUpdateExamSchedule}
            onUpdatePlannerProgress={handleUpdatePlannerProgress}
            onOpenPlannerLink={handleOpenPlannerLink}
            onResumePdf={handleResumePdfFromDashboard}
            onNavigate={setActiveTab}
            onOpenFormulaForSubject={handleOpenFormulaForSubject}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenSync={() => setSyncOpen(true)}
            onAwardXp={awardXp}
            onNotify={showToast}
          />
        )}

        {activeTab === 'micro' && (
          <MicroVideoWorkspace
            initialLessonId={
              plannerLaunch?.to === 'micro' ? plannerLaunch.lessonId : undefined
            }
            lessons={DEFAULT_MICRO_LESSONS}
            config={persistentConfig}
            savedVideos={microVideos}
            savedNotes={microNotes}
            lessonQuestions={microQuestions}
            completedLessonIds={completedLessonIds}
            ankiCards={ankiCards}
            savedFronts={savedFronts}
            onSaveVideoUrl={(lessonId, url) =>
              setMicroVideos((prev) => ({ ...prev, [lessonId]: url }))
            }
            onSaveLessonNote={(lessonId, note) =>
              setMicroNotes((prev) => ({ ...prev, [lessonId]: note }))
            }
            onAppendLessonQuestions={(lessonId, items) =>
              setMicroQuestions((prev) => ({
                ...prev,
                [lessonId]: [...(prev[lessonId] ?? []), ...items].slice(-40),
              }))
            }
            onPushQuestionsToArena={handlePushArenaQuestions}
            onToggleLessonCompleted={(lessonId) => {
              setCompletedLessonIds((prev) => {
                const exists = prev.includes(lessonId);
                if (exists) return prev.filter((id) => id !== lessonId);
                awardXp(20, 'Hoàn thành bài Học Vi Mô');
                return [...prev, lessonId];
              });
              triggerBackgroundCloudSync();
            }}
            onAddAnkiCardsBatch={handleAddAnkiCardsBatch}
            onDeleteAnkiCard={(id) => {
              setAnkiCards((prev) => prev.filter((c) => c.id !== id));
              showToast('Đã xóa thẻ khỏi bộ Anki bài học.');
            }}
            onOpenFormulaForSubject={handleOpenFormulaForSubject}
            onJumpToFeynman={(subj, topic) => {
              setFeynmanContext({ subject: subj, topic, nonce: Date.now() });
              setActiveTab('feynman');
            }}
            onJumpToArena={() => setActiveTab('arena')}
            onOpenSettings={() => setSettingsOpen(true)}
            onTriggerBackgroundSync={triggerBackgroundCloudSync}
            onNotify={showToast}
            sidebarCollapsed={sidebarCollapsed}
            onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
          />
        )}

        {activeTab === 'xps' && (
          <XpsCoursesWorkspace
            config={persistentConfig}
            xpsState={xpsState}
            pdfState={pdfState}
            savedNotes={xpsNotes}
            savedFronts={savedFronts}
            onUpdateXpsState={handleUpdateXpsState}
            onUpdatePdfRecord={handleUpdatePdfRecord}
            onSaveLessonNote={(lessonKey, note) =>
              setXpsNotes((prev) => ({ ...prev, [lessonKey]: note }))
            }
            onAddAnkiCardsBatch={handleAddAnkiCardsBatch}
            onSaveConceptToAnki={handleSaveConceptToAnki}
            onPushQuestionsToArena={handlePushArenaQuestions}
            onOpenFormulaForSubject={handleOpenFormulaForSubject}
            onOpenSettings={() => setSettingsOpen(true)}
            onTriggerBackgroundSync={triggerBackgroundCloudSync}
            onNotify={showToast}
          />
        )}

        {(activeTab === 'arena' || activeTab === 'history') && (
          <ArenaWorkspace
            section={activeTab}
            onSectionChange={setActiveTab}
            attempts={examAttempts.items}
            onSaveAttempt={handleSaveAttempt}
            onDeleteAttempt={handleDeleteAttempt}
            initialPreset={plannerLaunch?.to === 'arena' ? plannerLaunch : undefined}
            questions={allArenaQuestions}
            examMetas={examMetas}
            journal={examJournal}
            loggedIds={loggedQuestionIds}
            freeSlots={MAX_CUSTOM_QUESTIONS - customArenaQuestions.length}
            onAddQuestions={handlePushArenaQuestions}
            onSaveExam={handleSaveExam}
            hacks={allHacks}
            onSaveKnowledge={handleSaveKnowledge}
            onDeleteExam={handleDeleteExam}
            syncStatus={examSyncStatus}
            onProgressChange={requestProgressSync}
            onOpenFormulaForSubject={handleOpenFormulaForSubject}
            onExamLockChange={setArenaExamLocked}
            onStartSolving={handleArenaStartSolving}
            onRecordErrorLog={handleRecordErrorLog}
            onRecordErrorLogs={handleRecordErrorLogs}
            onOpenStudyLink={handleOpenPlannerLink}
            onUpdateJournal={handleUpdateJournal}
            onSaveLesson={handleSaveLesson}
            onPushRemediation={handlePushRemediation}
            remediatedExamIds={remediatedExamIds}
            onOpenPlanner={() => setActiveTab('home')}
            onAnswerRecorded={handleArenaAnswerRecorded}
            onNotify={showToast}
          />
        )}

        {activeTab === 'retest' && (
          <RetestErrorLogWorkspace
            focus={plannerLaunch?.to === 'retest' ? plannerLaunch : undefined}
            onOpenStudyLink={handleOpenPlannerLink}
            questions={allArenaQuestions}
            retestSchedule={retestSchedule}
            errorLogs={errorLogs}
            loggedIds={loggedQuestionIds}
            config={persistentConfig}
            onUpdateRetestResult={handleUpdateRetestResult}
            onAddVariantQuestion={handleAddVariantToRetest}
            onAddManualError={handleRecordErrorLog}
            onToggleResolveError={(id) =>
              setErrorLogs((prev) =>
                prev.map((e) => (e.id === id ? { ...e, resolved: !e.resolved } : e))
              )
            }
            onDeleteError={(id) => {
              setErrorLogs((prev) => prev.filter((e) => e.id !== id));
              showToast('Đã xóa dòng khỏi Error_Log.');
            }}
            onMarkErrorsSynced={(ids) => {
              const idSet = new Set(ids);
              setErrorLogs((prev) =>
                prev.map((e) => (idSet.has(e.id) ? { ...e, synced: true } : e))
              );
            }}
            onOpenFormulaForSubject={handleOpenFormulaForSubject}
            onJumpToArena={() => setActiveTab('arena')}
            onNotify={showToast}
          />
        )}

        {activeTab === 'feynman' && (
          <FeynmanWorkspace
            key={`${feynmanContext.subject}_${feynmanContext.topic ?? ''}_${feynmanContext.nonce}`}
            initialSubject={feynmanContext.subject}
            initialTopic={feynmanContext.topic}
            onAwardXp={awardXp}
            onOpenFormulaForSubject={handleOpenFormulaForSubject}
            onSaveGapToAnki={(card) => {
              const added = handleAddAnkiCardsBatch([card]);
              if (added > 0) {
                showToast(`➕ Đã lưu điểm hổng "${card.front.slice(0, 40)}" thành thẻ Anki!`);
                triggerBackgroundCloudSync();
                return true;
              }
              showToast('Thẻ Anki với mặt trước này đã tồn tại.');
              return false;
            }}
            onNotify={showToast}
          />
        )}

        {activeTab === 'cases' && (
          <DetectiveCaseWorkspace
            cases={allCases}
            onAddCase={(cs) => setCustomCases((prev) => [cs, ...prev])}
            onOpenFormulaForSubject={handleOpenFormulaForSubject}
            onRecordErrorLog={handleRecordErrorLog}
            onSaveConceptToAnki={handleSaveConceptToAnki}
            savedFronts={savedFronts}
            onNotify={showToast}
          />
        )}

        {activeTab === 'drive' && (
          <DriveLibraryWorkspace
            config={persistentConfig}
            driveFiles={driveFiles}
            pdfState={pdfState}
            pendingPdfOpen={pendingPdfOpen}
            onClearPendingPdfOpen={() => setPendingPdfOpen(null)}
            savedFronts={savedFronts}
            onUpdateConfig={setPersistentConfig}
            onUpdateDriveFiles={setDriveFiles}
            onUpdatePdfRecord={handleUpdatePdfRecord}
            onSaveConceptToAnki={handleSaveConceptToAnki}
            onAddAnkiCardsBatch={handleAddAnkiCardsBatch}
            onPushQuestionsToArena={handlePushArenaQuestions}
            onSyncPush={handleSyncPush}
            onSyncPull={handleSyncPull}
            syncBusy={syncBusy}
            onOpenFormulaForSubject={handleOpenFormulaForSubject}
            onNotify={showToast}
          />
        )}

        {activeTab === 'formulas' &&
          (isFormulaDrawerLocked ? (
            <section className="nb-card p-8 text-center space-y-3">
              <Lock className="w-6 h-6 mx-auto text-ink-muted" aria-hidden="true" />
              <h1 className="text-lg font-bold">Cheat Sheet đang khóa vì bạn có bài thi chưa nộp</h1>
              <p className="text-sm text-ink-muted">Nộp bài xong, Cheat Sheet sẽ mở lại ngay.</p>
              <button
                type="button"
                onClick={() => setActiveTab('arena')}
                className="nb-btn nb-btn-primary px-5 text-sm"
              >
                Quay lại bài thi
              </button>
            </section>
          ) : (
            <CheatSheetHub
              {...cheatSheetProps}
              key={plannerLaunch?.to === 'cheat' ? plannerLaunch.chapter : 'all'}
              initialTag={plannerLaunch?.to === 'hacks' ? 'hack' : undefined}
              initialChapter={plannerLaunch?.to === 'cheat' ? plannerLaunch.chapter : undefined}
              initialBlurting={plannerLaunch?.to === 'cheat' && plannerLaunch.blurting}
            />
          ))}

        {activeTab === 'simlab' && (
          <SimLabWorkspace onOpenFormulaHint={handleOpenFormulaHint} />
        )}

        {activeTab === 'anki' && (
          <AnkiDeckView
            cards={ankiCards}
            onDeleteCard={(id) => {
              setAnkiCards((prev) => prev.filter((c) => c.id !== id));
              showToast('Đã xóa thẻ Anki.');
            }}
            onClearAll={() => {
              setAnkiCards([]);
              showToast('Đã xóa toàn bộ thẻ Anki.');
            }}
            onOpenFormulas={() => setActiveTab('formulas')}
          />
        )}
          </div>
        </main>
      </div>

      {/* Thanh dưới cho màn hình < 768px */}
      <nav
        aria-label="5 khu vực chính"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-surface border-t border-line px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] grid grid-cols-5"
      >
        {NAV_AREAS.map((area) => {
          const active = area.id === activeArea.id;
          const Icon = area.icon;
          return (
            <button
              key={area.id}
              type="button"
              onClick={() => handleOpenArea(area)}
              aria-current={active ? 'page' : undefined}
              className={`relative min-h-[54px] rounded-lg flex flex-col items-center justify-center gap-1 text-2xs cursor-pointer ${
                active ? 'text-primary-ink bg-selected font-semibold' : 'text-ink-muted font-medium'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="leading-none whitespace-nowrap">{area.shortName}</span>
              {area.id === 'arena' && Boolean(navBadges.retest) && (
                <span
                  aria-label={`${navBadges.retest} mục cần ôn`}
                  className="absolute top-1 left-1/2 ml-2 min-w-4 h-4 px-1 rounded-full bg-danger text-white font-mono text-[10px] font-semibold tabular-nums inline-flex items-center justify-center"
                >
                  {navBadges.retest}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Slide-over Quick Formula Drawer — preserves active page timer & answers */}
      <FormulaDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onOpenFullTab={() => {
          setDrawerOpen(false);
          setActiveTab('formulas');
        }}
        {...cheatSheetProps}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        config={persistentConfig}
        theme={theme}
        pwaUpdating={pwaUpdating}
        onToggleTheme={() =>
          setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
        }
        onUpdateConfig={handleSaveSettings}
        onSaveApiKey={handleSaveApiKey}
        onApiKeysEdited={triggerBackgroundCloudSync}
        examSyncStatus={examSyncStatus}
        onImportConfigPackage={handleImportConfigPackage}
        onForcePwaUpdate={handleForcePwaUpdate}
        onExportBackup={handleExportJsonBackup}
        onImportBackup={handleImportJsonBackup}
        onNotify={showToast}
      />

      <CloudSyncModal
        open={syncOpen}
        onClose={() => setSyncOpen(false)}
        config={persistentConfig}
        syncBusy={syncBusy}
        syncError={syncError}
        examSyncStatus={examSyncStatus}
        onUpdateConfig={setPersistentConfig}
        onSyncPush={handleSyncPush}
        onSyncPull={handleSyncPull}
        onCopyInstantCode={handleCopyInstantSyncCode}
        onApplyInstantCode={handleApplyInstantSyncCode}
        onNotify={showToast}
      />

      <MobileFullMenuDrawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        activeTab={activeTab}
        badges={navBadges}
        onSelect={setActiveTab}
        onOpenSync={() => {
          setMobileMenuOpen(false);
          setSyncOpen(true);
        }}
        onOpenSettings={() => {
          setMobileMenuOpen(false);
          setSettingsOpen(true);
        }}
        theme={theme}
        onToggleTheme={() =>
          setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
        }
      />

      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 md:bottom-5 right-4 z-[60] max-w-sm px-4 py-3 rounded-lg bg-inverse text-on-inverse text-sm font-medium"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
