import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SubjectBadge } from './SubjectBadge';
import {
  Lock,
  Clock,
  Lightbulb,
  CheckCircle2,
  XCircle,
  ArrowRight,
  RotateCcw,
  BookOpen,
  FileUp,
  Sparkles,
  Loader2,
  AlertTriangle,
  ExternalLink,
  Dna,
  Activity,
} from 'lucide-react';
import { MathText } from './MathText';
import type {
  ArenaQuestion,
  ArenaQuestionFormat,
  B00Subject,
  ErrorLogEntry,
  FormulaFilter,
  PacingRecord,
} from '../types/b00';
import {
  FORMAT_FILTERS,
  FORMAT_LABELS,
  MATCH_PAIR_STYLES,
  PACING_WARN_SEC,
  SUBJECT_FILTERS,
  getSubjectCardTone,
  type ArenaMode,
  type FormatFilter,
  type SubjectFilter,
} from '../data/arenaPresets';
import {
  GEMINI_PRO_APP_URL,
  MAX_EXAM_FILE_BYTES,
  buildExamJsonExtractPrompt,
  normalizeShortAnswerValue,
  parseImportedExamItemsJson,
  summarizeQuestionFormats,
  type FormatBreakdown,
} from '../utils/aiCache';
import { formatTimer, getDeterministicShuffleOrder } from '../utils/arenaHelpers';

/** Bộ lọc mở sẵn khi vào từ checklist của Study Planner. */
export interface ArenaPreset {
  subject?: B00Subject;
  format?: ArenaQuestionFormat;
  questionId?: string;
  exam: boolean;
}

interface ArenaWorkspaceProps {
  initialPreset?: ArenaPreset;
  questions: ArenaQuestion[];
  errorLogs: ErrorLogEntry[];
  onImportQuestions?: (items: ArenaQuestion[]) => void;
  onOpenFormulaForSubject: (subject: FormulaFilter, query?: string) => void;
  onExamLockChange?: (locked: boolean) => void;
  onStartSolving?: () => void;
  onRecordErrorLog: (entry: Omit<ErrorLogEntry, 'id' | 'date' | 'synced'>) => void;
  onAnswerRecorded?: (questionId: string, correct: boolean) => void;
  onNotify: (msg: string) => void;
}

function normalizeShortAnswer(raw: string): string {
  return normalizeShortAnswerValue(raw);
}

export const ArenaWorkspace: React.FC<ArenaWorkspaceProps> = ({
  initialPreset,
  questions,
  errorLogs,
  onImportQuestions,
  onOpenFormulaForSubject,
  onExamLockChange,
  onStartSolving,
  onRecordErrorLog,
  onAnswerRecorded,
  onNotify,
}) => {
  const [arenaMode, setArenaMode] = useState<ArenaMode>(
    initialPreset?.exam ? 'exam' : 'practice'
  );
  const [subjectFilter, setSubjectFilter] = useState<SubjectFilter>(
    initialPreset?.subject ?? 'Tất cả'
  );
  const [formatFilter, setFormatFilter] = useState<FormatFilter>(
    initialPreset?.format ?? 'Tất cả'
  );
  const [currentIdx, setCurrentIdx] = useState(() => {
    if (!initialPreset?.questionId) return 0;
    const idx = questions
      .filter(
        (q) =>
          (!initialPreset.subject || q.subject === initialPreset.subject) &&
          (!initialPreset.format || q.format === initialPreset.format)
      )
      .findIndex((q) => q.id === initialPreset.questionId);
    return Math.max(0, idx);
  });

  // Active question answer state — preserved untouched when FormulaDrawer opens/closes
  const [mcqChoice, setMcqChoice] = useState<number | null>(null);
  const [tfChoices, setTfChoices] = useState<Record<number, boolean>>({});
  const [matchChoices, setMatchChoices] = useState<Record<number, number>>({});
  const [activeMatchLeft, setActiveMatchLeft] = useState<number | null>(null);
  const [shortInput, setShortInput] = useState('');
  const [confidence, setConfidence] = useState<'Low' | 'Med' | 'High'>('Med');
  const [showHint, setShowHint] = useState(false);

  const [submitted, setSubmitted] = useState(false);
  const [lastResult, setLastResult] = useState<{
    correct: boolean;
    earned: number;
    maxPts: number;
    detail: string;
  } | null>(null);
  const [totalScore, setTotalScore] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [showErrorLog, setShowErrorLog] = useState(false);

  // PDF / Image AI Exam Importer + Gemini Pro JSON helper
  const [showExamImporter, setShowExamImporter] = useState(false);
  const [parsingMedia, setParsingMedia] = useState(false);
  const [mediaSizeWarning, setMediaSizeWarning] = useState('');
  const [jsonPasteText, setJsonPasteText] = useState('');
  const [lastImportSummary, setLastImportSummary] = useState<{
    source: string;
    breakdown: FormatBreakdown;
  } | null>(null);

  // Pacing Analytics + Variant generator + iPad Focus Auto-Collapse
  const [pacingHistory, setPacingHistory] = useState<PacingRecord[]>([]);
  const [answeredStatus, setAnsweredStatus] = useState<
    Record<string, 'correct' | 'wrong'>
  >({});
  const [generatingVariant, setGeneratingVariant] = useState(false);
  const questionCardRef = useRef<HTMLElement | null>(null);
  const focusTriggeredRef = useRef(false);

  const triggerSolvingFocus = () => {
    if (!focusTriggeredRef.current) {
      focusTriggeredRef.current = true;
      onStartSolving?.();
    }
  };

  const handleStartFocusSession = () => {
    focusTriggeredRef.current = true;
    onStartSolving?.();
    questionCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    onNotify('🎯 Đã thu gọn Sidebar — Toàn màn hình tập trung giải đề!');
  };

  const pool = useMemo(() => {
    return questions.filter((q) => {
      if (subjectFilter !== 'Tất cả' && q.subject !== subjectFilter) return false;
      if (formatFilter !== 'Tất cả' && q.format !== formatFilter) return false;
      return true;
    });
  }, [questions, subjectFilter, formatFilter]);

  const safeIdx = pool.length > 0 ? currentIdx % pool.length : 0;
  const activeQuestion = pool[safeIdx] ?? null;

  // Live question timer: ticks only while activeQuestion exists and not submitted
  // Opening the FormulaDrawer does NOT unmount ArenaWorkspace, so timer keeps running cleanly!
  useEffect(() => {
    if (!activeQuestion || submitted) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeQuestion, submitted]);

  const resetCurrentInputs = () => {
    setMcqChoice(null);
    setTfChoices({});
    setMatchChoices({});
    setActiveMatchLeft(null);
    setShortInput('');
    setShowHint(false);
    setSubmitted(false);
    setLastResult(null);
    setElapsedSec(0);
  };

  const handleFilterSubject = (next: SubjectFilter) => {
    setSubjectFilter(next);
    setCurrentIdx(0);
    resetCurrentInputs();
  };

  const handleFilterFormat = (next: FormatFilter) => {
    setFormatFilter(next);
    setCurrentIdx(0);
    resetCurrentInputs();
  };

  const handleSubmitAnswer = () => {
    if (!activeQuestion || submitted) return;

    let correct = false;
    let earned = 0;
    let maxPts = 1;
    let detail = '';

    if (activeQuestion.format === 'mcq4') {
      if (mcqChoice === null) {
        onNotify('Hãy chọn một đáp án A, B, C hoặc D trước khi nộp bài.');
        return;
      }
      correct = mcqChoice === activeQuestion.correctIndex;
      earned = correct ? 1 : 0;
      detail = correct ? 'Chọn đúng đáp án' : 'Chọn sai phương án trắc nghiệm';
    } else if (activeQuestion.format === 'tf4') {
      const statements = activeQuestion.statements ?? [];
      if (Object.keys(tfChoices).length < statements.length) {
        onNotify('Hãy chọn Đúng hoặc Sai cho cả 4 ý a, b, c, d.');
        return;
      }
      const rightCnt = statements.filter((st, idx) => tfChoices[idx] === st.answer).length;
      const ptsTable = [0, 0.1, 0.25, 0.5, 1];
      earned = ptsTable[rightCnt] ?? 0;
      correct = rightCnt === statements.length;
      detail = `Đúng ${rightCnt}/${statements.length} ý`;
    } else if (activeQuestion.format === 'match') {
      const pairs = activeQuestion.pairs ?? [];
      if (Object.keys(matchChoices).length < pairs.length) {
        onNotify('Hãy ghép đầy đủ tất cả các cặp Cột I – Cột II.');
        return;
      }
      const rightCnt = pairs.filter((_, idx) => matchChoices[idx] === idx).length;
      earned = Number((rightCnt / Math.max(1, pairs.length)).toFixed(2));
      correct = rightCnt === pairs.length;
      detail = `Ghép đúng ${rightCnt}/${pairs.length} cặp`;
    } else {
      if (!shortInput.trim()) {
        onNotify('Hãy nhập đáp số ngắn trước khi nộp bài.');
        return;
      }
      const normUser = normalizeShortAnswer(shortInput);
      const validList = (
        activeQuestion.acceptedAnswers ?? [activeQuestion.answer ?? '']
      ).map(normalizeShortAnswer);
      correct = validList.includes(normUser);
      earned = correct ? 1 : 0;
      detail = correct
        ? 'Trùng khớp đáp số chuẩn'
        : `Nhập "${shortInput.trim()}" · Đáp án chuẩn: ${activeQuestion.answer}`;
    }

    setSubmitted(true);
    setLastResult({ correct, earned, maxPts, detail });
    setAnsweredStatus((prev) => ({
      ...prev,
      [activeQuestion.id]: correct ? 'correct' : 'wrong',
    }));
    setTotalScore((prev) => Number((prev + earned).toFixed(2)));
    setPacingHistory((prev) => [
      {
        questionId: activeQuestion.id,
        subject: activeQuestion.subject,
        format: activeQuestion.format,
        seconds: elapsedSec,
        correct,
      },
      ...prev,
    ].slice(0, 20));
    onAnswerRecorded?.(activeQuestion.id, correct);

    if (!correct) {
      onRecordErrorLog({
        source: 'Đấu Trường B00',
        subject: activeQuestion.subject,
        topic: activeQuestion.topic,
        errorType: `${FORMAT_LABELS[activeQuestion.format]} (${detail})`,
        rootCause: activeQuestion.question,
        confidence,
        action: activeQuestion.explanation,
        questionId: activeQuestion.id,
        format: activeQuestion.format,
      });
      onNotify('Chưa trọn điểm — Đã đưa vào lịch ôn 1–3–7 ngày & mở khóa Tra công thức.');
    } else if (arenaMode === 'exam') {
      onNotify('Chính xác! Nút 📐 Tra công thức đã mở khóa để bạn đối chiếu lời giải.');
    }
  };

  const handleNextQuestion = () => {
    setCurrentIdx((prev) => (prev + 1) % Math.max(1, pool.length));
    resetCurrentInputs();
  };

  const handleCopyGeminiProPrompt = async () => {
    const prompt = buildExamJsonExtractPrompt(
      undefined,
      subjectFilter === 'Tất cả' ? undefined : subjectFilter
    );
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = prompt;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    onNotify('✨ Đã copy Prompt bóc tách JSON { "items": [...] } & mở Gemini Pro.');
  };

  const handleExamMediaUpload = (file: File) => {
    setMediaSizeWarning('');
    if (file.size > MAX_EXAM_FILE_BYTES) {
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      const warn = `⚠️ File "${file.name}" (${mb} MB) vượt quá 15MB! Hãy bấm nút "✨ Copy Prompt & Mở Gemini Pro" bên dưới để bóc tách rồi dán JSON vào.`;
      setMediaSizeWarning(warn);
      onNotify(warn);
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      setParsingMedia(true);
      try {
        const dataUrl = String(reader.result || '');
        const res = await fetch('/api/parse-exam-media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type || 'application/pdf',
            dataBase64: dataUrl,
            subjectHint: subjectFilter === 'Tất cả' ? '' : subjectFilter,
          }),
        });
        const data = (await res.json()) as {
          items?: ArenaQuestion[];
          model?: string;
          error?: string;
        };
        if (!res.ok || !Array.isArray(data.items) || data.items.length === 0) {
          throw new Error(data.error || 'Không bóc tách được câu hỏi từ tệp này.');
        }
        onImportQuestions?.(data.items);
        setLastImportSummary({
          source: `AI đọc "${file.name}" (${data.model || 'gemini-3.8-flash'})`,
          breakdown: summarizeQuestionFormats(data.items),
        });
        onNotify(
          `Đã bóc tách thành công ${data.items.length} câu từ "${file.name}" (${data.model || 'gemini-3.8-flash'}).`
        );
      } catch (err: unknown) {
        onNotify(err instanceof Error ? err.message : 'Lỗi đọc file PDF/Ảnh.');
      } finally {
        setParsingMedia(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleImportJsonItems = () => {
    if (!jsonPasteText.trim()) {
      onNotify('Hãy dán khối JSON { "items": [...] } từ Gemini Pro vào ô trước.');
      return;
    }
    try {
      const fallbackSub: B00Subject =
        subjectFilter === 'Tất cả' ? 'Hóa học' : subjectFilter;
      const items = parseImportedExamItemsJson(jsonPasteText, fallbackSub);
      if (items.length === 0) {
        onNotify('Không tìm thấy câu hỏi hợp lệ trong mảng "items".');
        return;
      }
      onImportQuestions?.(items);
      setJsonPasteText('');
      setLastImportSummary({
        source: 'Nhập JSON Offline',
        breakdown: summarizeQuestionFormats(items),
      });
      onNotify(`Đã nạp ${items.length} câu hỏi từ JSON vào Đấu Trường B00.`);
    } catch {
      onNotify('JSON không đúng cú pháp { "items": [...] }. Hãy kiểm tra lại.');
    }
  };

  const handleJumpToImportedBatch = () => {
    setSubjectFilter('Tất cả');
    setFormatFilter('Tất cả');
    setCurrentIdx(0);
    resetCurrentInputs();
    setShowExamImporter(false);
    questionCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    onNotify('⚔️ Đã nhảy thẳng tới câu #1 của bộ đề vừa nạp!');
  };

  const handleGenerateVariantHere = async () => {
    if (!activeQuestion || generatingVariant) return;
    setGeneratingVariant(true);
    try {
      const res = await fetch('/api/generate-variant-question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: activeQuestion }),
      });
      const data = (await res.json()) as {
        variant?: ArenaQuestion;
        model?: string;
        error?: string;
      };
      if (!res.ok || !data.variant) {
        throw new Error(data.error || 'Không tạo được câu biến thể cùng bẫy.');
      }
      onImportQuestions?.([data.variant]);
      setSubjectFilter('Tất cả');
      setFormatFilter('Tất cả');
      setCurrentIdx(0);
      resetCurrentInputs();
      onNotify(
        `🧬 Đã tạo câu biến thể cùng bẫy (${FORMAT_LABELS[data.variant.format]}) — Luyện lại ngay!`
      );
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Lỗi tạo câu biến thể AI.');
    } finally {
      setGeneratingVariant(false);
    }
  };

  const pacingStats = useMemo(() => {
    if (pacingHistory.length === 0) {
      return { avgSec: 0, slowCount: 0 };
    }
    const total = pacingHistory.reduce((acc, r) => acc + r.seconds, 0);
    const slowCount = pacingHistory.filter((r) => r.seconds > PACING_WARN_SEC).length;
    return {
      avgSec: Math.round(total / pacingHistory.length),
      slowCount,
    };
  }, [pacingHistory]);

  // Formula button lock rule:
  // Practice mode: always unlocked.
  // Exam mode: locked while solving (submitted === false), auto-unlocked right after submit!
  const isFormulaLocked = arenaMode === 'exam' && !submitted;
  const isSlow = elapsedSec > PACING_WARN_SEC;

  useEffect(() => {
    onExamLockChange?.(isFormulaLocked);
    return () => {
      onExamLockChange?.(false);
    };
  }, [isFormulaLocked, onExamLockChange]);

  const matchOrder = useMemo(
    () => (activeQuestion ? getDeterministicShuffleOrder(activeQuestion) : []),
    [activeQuestion]
  );

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
      {/* Left Control Sidebar & Bảng số câu */}
      <aside className="md:col-span-4 md:sticky md:top-[70px] md:max-h-[calc(100vh-86px)] md:overflow-y-auto nb-card-sm p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="nb-eyebrow text-ink-muted">
              THPTQG 2025+ × VSAT
            </div>
            <h1 className="font-display font-bold text-lg tracking-tight text-ink">
              Đấu Trường B00
            </h1>
          </div>
          <div className="text-right font-mono tabular-nums px-2.5 py-1 rounded-lg bg-canvas border border-line">
            <div className="text-2xs font-semibold text-ink-muted">Điểm</div>
            <div className="text-sm font-bold text-primary-ink">
              {totalScore}đ
            </div>
          </div>
        </div>

        {/* 1-Tap iPad Focus Mode Trigger */}
        <button
          type="button"
          onClick={handleStartFocusSession}
          className="nb-btn nb-btn-primary w-full min-h-[44px] px-3.5 py-2 text-xs font-display font-semibold flex items-center justify-center gap-2"
        >
          <span>Mở rộng khung giải đề</span>
        </button>

        {/* Practice vs Mock Exam Mode Switch */}
        <div className="p-3 rounded-lg bg-canvas border border-line space-y-2">
          <div className="flex items-center justify-between text-xs font-display font-semibold">
            <span>Chế độ làm bài</span>
            <span className="font-mono text-2xs text-primary-ink">
              {arenaMode === 'practice' ? 'Mở tra cứu' : 'Khóa khi thi'}
            </span>
          </div>
          <div
            role="radiogroup"
            aria-label="Chọn chế độ Luyện tập hoặc Thi thử"
            className="grid grid-cols-2 gap-2"
          >
            <button
              type="button"
              role="radio"
              aria-checked={arenaMode === 'practice'}
              onClick={() => setArenaMode('practice')}
              className={`nb-btn min-h-[44px] px-2.5 py-1.5 text-xs font-display font-semibold ${
                arenaMode === 'practice' ? 'nb-btn-primary' : 'nb-btn-soft'
              }`}
            >
              Luyện tập
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={arenaMode === 'exam'}
              onClick={() => {
                setArenaMode('exam');
                triggerSolvingFocus();
              }}
              className={`nb-btn min-h-[44px] px-2.5 py-1.5 text-xs font-display font-semibold ${
                arenaMode === 'exam'
                  ? '!bg-danger !text-white'
                  : 'nb-btn-soft'
              }`}
            >
              Thi thử
            </button>
          </div>
          <p className="text-2xs leading-relaxed text-ink-muted">
            {arenaMode === 'practice'
              ? 'Nút Tra công thức mở bất cứ lúc nào mà không dừng đồng hồ hay mất đáp án đang chọn.'
              : 'Khóa nút Tra công thức & gợi ý trong lúc làm bài; tự động mở khóa ngay sau khi Nộp bài.'}
          </p>
        </div>

        {/* Question Number Palette */}
        {pool.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-display font-semibold text-ink-muted">
              <span>Bảng số câu</span>
              <span className="font-mono text-2xs tabular-nums">
                {safeIdx + 1}/{pool.length}
              </span>
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-2 max-h-52 overflow-y-auto pr-0.5">
              {pool.map((qItem, idx) => {
                const isCurrent = idx === safeIdx;
                const status = answeredStatus[qItem.id];
                let btnCls =
                  'bg-canvas border border-line text-ink hover:border-line-strong';
                if (isCurrent) {
                  btnCls =
                    'bg-selected border border-primary text-ink';
                } else if (status === 'correct') {
                  btnCls =
                    'bg-success-soft border border-success text-success-ink';
                } else if (status === 'wrong') {
                  btnCls =
                    'bg-danger-soft border border-danger text-danger-ink';
                }
                return (
                  <button
                    key={qItem.id}
                    type="button"
                    onClick={() => {
                      setCurrentIdx(idx);
                      resetCurrentInputs();
                      triggerSolvingFocus();
                    }}
                    aria-label={`Chuyển đến câu ${idx + 1}`}
                    aria-current={isCurrent ? 'step' : undefined}
                    className={`min-h-[44px] rounded-lg font-mono text-xs font-semibold tabular-nums transition-all cursor-pointer flex items-center justify-center ${btnCls}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Subject Filter */}
        <div className="space-y-1.5">
          <div className="nb-eyebrow text-ink-muted">
            MÔN THI B00
          </div>
          <div className="grid grid-cols-2 gap-2">
            {SUBJECT_FILTERS.map(
              (subj) => (
                <button
                  key={subj}
                  type="button"
                  data-subject={subj}
                  onClick={() => handleFilterSubject(subj)}
                  className={`nb-btn min-h-[44px] px-2.5 py-1.5 text-xs font-display font-semibold ${
                    subjectFilter === subj ? 'nb-btn-yellow' : 'nb-btn-soft'
                  }`}
                >
                  {subj}
                </button>
              )
            )}
          </div>
        </div>

        {/* Format Filter */}
        <div className="space-y-1.5">
          <div className="nb-eyebrow text-ink-muted">
            ĐỊNH DẠNG CÂU HỎI
          </div>
          <div className="flex flex-wrap gap-1.5">
            {FORMAT_FILTERS.map(
              (fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => handleFilterFormat(fmt)}
                  className={`nb-btn min-h-[44px] px-3 py-1 text-2xs font-display font-semibold ${
                    formatFilter === fmt ? 'nb-btn-primary' : 'nb-btn-soft'
                  }`}
                >
                  {FORMAT_LABELS[fmt]}
                </button>
              )
            )}
          </div>
        </div>

        {/* PDF / Image AI Exam Importer + Copy Prompt & Open Gemini Pro */}
        <div className="pt-3 border-t border-dashed border-line space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowExamImporter((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-display font-semibold text-primary-ink hover:underline cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>Nhập PDF / Ảnh / JSON {showExamImporter ? '▴' : '▾'}</span>
            </button>

            <a
              href={GEMINI_PRO_APP_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => void handleCopyGeminiProPrompt()}
              className="nb-btn nb-btn-yellow inline-flex items-center gap-1 px-2.5 py-1 !rounded-lg text-2xs font-display font-semibold whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3 h-3" />
              <span>Copy Prompt &amp; Gemini Pro</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          </div>

          {showExamImporter && (
            <div className="p-3 rounded-lg bg-canvas border border-line space-y-2.5 text-xs">
              <p className="text-2xs text-ink-muted leading-relaxed">
                Tải đề PDF hoặc ảnh chụp (&le;15MB) để <code className="font-mono">gemini-3.8-flash</code> (tự lùi <code className="font-mono">gemini-3.5-flash-lite</code> nếu 404/503) bóc câu hỏi trực tiếp.
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <label className="nb-btn nb-btn-primary flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-display font-semibold">
                  {parsingMedia ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileUp className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {parsingMedia ? 'Đang bóc đề bằng AI...' : 'Chọn PDF / Ảnh chụp (≤15MB)'}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,image/png,image/jpeg,image/webp"
                    disabled={parsingMedia}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleExamMediaUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {mediaSizeWarning && (
                <div className="nb-trap-box p-2.5 text-2xs text-danger-ink flex items-start gap-1.5 leading-relaxed">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-danger-ink" />
                  <span>{mediaSizeWarning}</span>
                </div>
              )}

              <div className="space-y-1.5 pt-2 border-t border-dashed border-line">
                <label className="block text-2xs font-semibold text-ink">
                  Nhập JSON Offline (<code className="font-mono">{'{ "items": [...] }'}</code> — hỗ trợ <code className="font-mono">q/ans/exp</code>):
                </label>
                <textarea
                  rows={3}
                  value={jsonPasteText}
                  onChange={(e) => setJsonPasteText(e.target.value)}
                  placeholder='{ "items": [ { "subject": "Hóa học", "format": "mcq4", "q": "...", "options": [...], "ans": "A", "exp": "..." } ] }'
                  className="w-full px-2.5 py-2 rounded-lg bg-surface border border-line font-mono text-2xs resize-y"
                />
                <button
                  type="button"
                  onClick={handleImportJsonItems}
                  className="nb-btn nb-btn-yellow w-full px-3 py-1.5 text-2xs font-display font-semibold"
                >
                  Nạp JSON Offline
                </button>
              </div>

              {lastImportSummary && (
                <div className="p-2.5 rounded-lg bg-success-soft border border-success space-y-2">
                  <div className="text-2xs font-display font-semibold text-success-ink">
                    ✓ {lastImportSummary.source}: {lastImportSummary.breakdown.total} câu
                  </div>
                  <div className="grid grid-cols-2 gap-1 font-mono text-2xs text-ink tabular-nums">
                    <span>4 chọn 1 (mcq4): {lastImportSummary.breakdown.mcq4}</span>
                    <span>Đúng/Sai (tf4): {lastImportSummary.breakdown.tf4}</span>
                    <span>Ghép nối (match): {lastImportSummary.breakdown.match}</span>
                    <span>Trả lời ngắn: {lastImportSummary.breakdown.short}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleJumpToImportedBatch}
                    className="nb-btn nb-btn-primary w-full px-3 py-1.5 text-2xs font-display font-semibold"
                  >
                    Nhảy thẳng vào Đấu Trường B00
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Pacing Analytics Strip */}
        <div className="pt-3 border-t border-dashed border-line space-y-2">
          <div className="flex items-center justify-between text-xs font-display font-semibold">
            <span className="inline-flex items-center gap-1.5 text-ink">
              <Activity className="w-3.5 h-3.5 text-primary-ink" />
              <span>Pacing Analytics</span>
            </span>
            <span className="font-mono text-2xs tabular-nums text-ink-muted">
              {pacingHistory.length > 0 ? `TB ${pacingStats.avgSec}s/câu` : 'Ngưỡng 90s'}
            </span>
          </div>
          {pacingHistory.length > 0 ? (
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-1.5">
                {pacingHistory.slice(0, 6).map((rec, i) => {
                  const slow = rec.seconds > PACING_WARN_SEC;
                  return (
                    <span
                      key={`${rec.questionId}_${i}`}
                      className={`px-2 py-0.5 rounded-md font-mono text-2xs font-semibold tabular-nums border ${
                        slow
                          ? 'bg-warn-soft border-warn text-warn-ink'
                          : 'bg-canvas border-line text-ink'
                      }`}
                    >
                      {rec.seconds}s{slow ? ' ⚠️' : ''}
                    </span>
                  );
                })}
              </div>
              {pacingStats.slowCount > 0 && (
                <p className="text-2xs font-semibold text-warn-ink">
                  ⚠️ Có {pacingStats.slowCount} câu vượt 90 giây — cần rèn tốc độ nhận diện dạng bài.
                </p>
              )}
            </div>
          ) : (
            <p className="text-2xs text-ink-muted">
              Tự đo thời gian từng câu (giây) &amp; cảnh báo màu hổ phách nếu vượt 90s.
            </p>
          )}
        </div>

        {/* Compact Error_Log Summary */}
        <div className="pt-3 border-t border-dashed border-line space-y-2">
          <button
            type="button"
            onClick={() => setShowErrorLog((prev) => !prev)}
            className="w-full flex items-center justify-between text-xs font-display font-semibold text-ink hover:text-primary-ink cursor-pointer"
          >
            <span>Sổ lỗi tự động (Error_Log)</span>
            <span className="font-mono tabular-nums text-danger-ink">
              {errorLogs.length} mục {showErrorLog ? '▴' : '▾'}
            </span>
          </button>

          {showErrorLog && (
            <div className="space-y-2 max-h-56 overflow-y-auto pt-1">
              {errorLogs.length === 0 ? (
                <p className="text-2xs text-ink-muted">
                  Chưa có câu sai nào được ghi nhận.
                </p>
              ) : (
                errorLogs.slice(0, 8).map((err) => (
                  <div
                    key={err.id}
                    className="p-2.5 rounded-lg bg-canvas border border-line text-2xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-1 font-mono text-ink-muted">
                      <span className="font-semibold text-primary-ink">
                        <SubjectBadge subject={err.subject} /> {err.source}
                      </span>
                      <span>{err.date}</span>
                    </div>
                    <p className="font-medium text-ink line-clamp-2">
                      {err.rootCause}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Main Question Card */}
      <section ref={questionCardRef} className="md:col-span-8">
        {!activeQuestion ? (
          <div className="nb-card p-10 text-center text-sm font-display font-semibold text-ink-muted">
            Không có câu hỏi khớp bộ lọc hiện tại. Hãy chọn bộ lọc Tất cả.
          </div>
        ) : (
          <div
            className={`nb-card ${getSubjectCardTone(activeQuestion.subject)} !rounded-lg p-5 sm:p-7 space-y-5`}
          >
            {/* Top Bar: Question Metadata + Live Timer + Sticker 📐 Tra công thức */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-dashed border-line">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  <SubjectBadge subject={activeQuestion.subject} />
                  <span className="font-mono">{activeQuestion.exam}</span>
                  <span>{FORMAT_LABELS[activeQuestion.format]}</span>
                  <span className="font-mono tabular-nums">
                    Câu {safeIdx + 1}/{pool.length}
                  </span>
                </div>
                <div className="text-xs font-medium text-ink-muted">
                  Chuyên đề:{' '}
                  <strong className="text-ink">
                    {activeQuestion.topic}
                  </strong>
                </div>
              </div>

              {/* Timer + 📐 Tra công thức sticker right beside it */}
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-mono text-xs font-semibold tabular-nums ${
                    isSlow
                      ? 'bg-warn-soft border-warn text-warn-ink'
                      : 'bg-canvas border-line text-ink'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{formatTimer(elapsedSec)}</span>
                  {isSlow && <span className="text-2xs">(&gt;90s)</span>}
                </div>

                <button
                  type="button"
                  disabled={isFormulaLocked}
                  onClick={() =>
                    onOpenFormulaForSubject(activeQuestion.subject, '')
                  }
                  title={
                    isFormulaLocked
                      ? 'Chế độ Thi thử đang khóa Tra công thức — Nộp bài để mở lại'
                      : `Mở bảng công thức lọc sẵn môn ${activeQuestion.subject} (không dừng đồng hồ)`
                  }
                  className={`nb-btn px-3 py-1.5 text-xs font-display font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    isFormulaLocked
                      ? 'nb-btn-soft opacity-55 cursor-not-allowed'
                      : 'nb-btn-yellow'
                  }`}
                >
                  {isFormulaLocked && <Lock className="w-3.5 h-3.5" />}
                  <span>
                    {isFormulaLocked ? 'Đang khóa' : 'Tra công thức'}
                  </span>
                </button>
              </div>
            </div>

            {/* Confidence selector */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-ink-muted font-medium">
                Độ tự tin trước khi nộp:
              </span>
              <div className="flex items-center gap-1.5">
                {(['Low', 'Med', 'High'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    disabled={submitted}
                    onClick={() => setConfidence(lvl)}
                    className={`px-2.5 py-1 rounded-lg border font-mono text-2xs font-semibold transition-all cursor-pointer ${
                      confidence === lvl
                        ? lvl === 'Low'
                          ? 'bg-danger-soft border-danger text-danger-ink'
                          : 'bg-selected border-primary text-ink'
                        : 'bg-canvas border-line text-ink-muted'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            {/* Passage + Question Prompt (Clean Paper Reading Zone max-width 740px) */}
            <div className="nb-reading-zone space-y-3">
              {activeQuestion.passage && (
                <div className="p-4 rounded-lg bg-canvas border border-line text-sm leading-[1.68] text-ink">
                  <MathText text={activeQuestion.passage} />
                </div>
              )}

              <h2 className="font-display font-semibold text-[17px] sm:text-[19px] leading-[1.5] text-ink">
                <MathText text={activeQuestion.question} />
              </h2>
            </div>

            {/* FORMAT 1: mcq4 — 4 ink-bordered rounded-lg answer buttons */}
            {activeQuestion.format === 'mcq4' && (
              <div className="space-y-2.5 nb-reading-zone">
                {(activeQuestion.options ?? []).map((opt, idx) => {
                  const selected = mcqChoice === idx;
                  let cls = selected
                    ? 'bg-selected border-primary font-semibold'
                    : 'bg-surface border-line hover:bg-canvas';
                  if (submitted) {
                    if (idx === activeQuestion.correctIndex) {
                      cls =
                        'bg-success-soft border-success text-success-ink font-semibold';
                    } else if (selected) {
                      cls =
                        'bg-danger-soft border-danger text-danger-ink font-semibold';
                    } else {
                      cls =
                        'bg-surface/60 border-line opacity-65';
                    }
                  }
                  const letter = String.fromCharCode(65 + idx);
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={submitted}
                      onClick={() => {
                        setMcqChoice(idx);
                        triggerSolvingFocus();
                      }}
                      className={`w-full min-h-[52px] text-left px-4 py-3.5 rounded-lg border text-sm leading-[1.55] flex items-start gap-3 transition-all ${
                        submitted ? 'cursor-default' : 'cursor-pointer active:translate-y-0.5'
                      } ${cls}`}
                    >
                      <span className="w-7 h-7 rounded-lg border border-line bg-canvas font-mono font-bold text-xs shrink-0 flex items-center justify-center text-ink">
                        {letter}
                      </span>
                      <span className="pt-0.5 flex-1 min-w-0">
                        <MathText text={opt} />
                      </span>
                      {submitted && idx === activeQuestion.correctIndex && (
                        <span className="pt-0.5 shrink-0 inline-flex items-center gap-1.5 text-xs">
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          Đáp án đúng
                        </span>
                      )}
                      {submitted && selected && idx !== activeQuestion.correctIndex && (
                        <span className="pt-0.5 shrink-0 inline-flex items-center gap-1.5 text-xs">
                          <XCircle className="w-4 h-4" aria-hidden="true" />
                          Bạn chọn
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* FORMAT 2: tf4 — 4 rows separated by dashed lines + thick-ink pill Đúng / Sai */}
            {activeQuestion.format === 'tf4' && (
              <div className="space-y-3 nb-reading-zone">
                <div className="text-2xs font-mono font-semibold text-ink-muted">
                  Thang điểm Bộ GD&amp;ĐT: Đúng 1 ý = 0,1đ · 2 ý = 0,25đ · 3 ý = 0,5đ · 4 ý = 1,0đ
                </div>
                <div className="rounded-lg bg-canvas border border-line px-4 py-1 divide-y-2 divide-dashed divide-line">
                  {(activeQuestion.statements ?? []).map((st, idx) => {
                    const cur = tfChoices[idx];
                    const ok = submitted && cur === st.answer;
                    const bad = submitted && cur !== st.answer;
                    return (
                      <div
                        key={idx}
                        className={`py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm ${
                          ok
                            ? 'text-success-ink'
                            : bad
                              ? 'text-danger-ink'
                              : 'text-ink'
                        }`}
                      >
                        <div className="leading-[1.6] pr-2">
                          <MathText text={st.text} />
                          {submitted && (
                            <span
                              className={`ml-2 inline-block px-2 py-0.5 rounded-md border font-mono text-2xs font-semibold ${
                                st.answer
                                  ? 'bg-success-soft border-success text-success-ink'
                                  : 'bg-danger-soft border-danger text-danger-ink'
                              }`}
                            >
                              Đáp án: {st.answer ? 'ĐÚNG' : 'SAI'}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={submitted}
                            onClick={() => {
                              setTfChoices((prev) => ({ ...prev, [idx]: true }));
                              triggerSolvingFocus();
                            }}
                            className={`min-h-[44px] min-w-[70px] px-4 py-1.5 rounded-full border border-line font-display text-xs font-bold transition-all cursor-pointer ${
                              cur === true
                                ? 'bg-primary text-white'
                                : 'bg-surface text-ink hover:bg-success-soft'
                            }`}
                          >
                            Đúng
                          </button>
                          <button
                            type="button"
                            disabled={submitted}
                            onClick={() => {
                              setTfChoices((prev) => ({ ...prev, [idx]: false }));
                              triggerSolvingFocus();
                            }}
                            className={`min-h-[44px] min-w-[70px] px-4 py-1.5 rounded-full border border-line font-display text-xs font-bold transition-all cursor-pointer ${
                              cur === false
                                ? 'bg-danger text-white'
                                : 'bg-surface text-ink hover:bg-danger-soft'
                            }`}
                          >
                            Sai
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* FORMAT 3: match — 2-Column VSAT Cards (Cột I – Cột II) with synchronized pastel pair badges */}
            {activeQuestion.format === 'match' && (
              <div className="space-y-3">
                <p className="text-xs font-medium text-ink-muted">
                  Chạm 1 thẻ ở <strong>Cột I</strong> rồi chạm thẻ tương ứng ở{' '}
                  <strong>Cột II</strong> để gắn nhãn màu đồng bộ (chạm lại thẻ Cột I để gỡ ghép).
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Column I */}
                  <div className="space-y-2.5">
                    <div className="nb-eyebrow text-ink-muted">
                      CỘT I (MỆNH ĐỀ / CHẤT / KHÁI NIỆM)
                    </div>
                    {(activeQuestion.pairs ?? []).map((pair, leftIdx) => {
                      const chosenRight = matchChoices[leftIdx];
                      const hasPair = chosenRight !== undefined;
                      const isPicking = activeMatchLeft === leftIdx;
                      const badge = MATCH_PAIR_STYLES[leftIdx % MATCH_PAIR_STYLES.length];
                      const ok = submitted && chosenRight === leftIdx;
                      const bad = submitted && chosenRight !== leftIdx;

                      return (
                        <button
                          key={leftIdx}
                          type="button"
                          disabled={submitted}
                          onClick={() => {
                            triggerSolvingFocus();
                            if (activeMatchLeft === leftIdx) {
                              setActiveMatchLeft(null);
                            } else {
                              setActiveMatchLeft(leftIdx);
                            }
                          }}
                          className={`w-full text-left p-3.5 rounded-lg border transition-all space-y-1.5 ${
                            submitted ? 'cursor-default' : 'cursor-pointer'
                          } ${
                            ok
                              ? 'bg-success-soft border-success'
                              : bad
                                ? 'bg-danger-soft border-danger'
                                : isPicking
                                  ? 'bg-selected border-primary'
                                  : 'bg-canvas border-line hover:bg-surface'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border border-line font-mono text-2xs font-bold ${badge.bg} ${badge.text}`}
                            >
                              {leftIdx + 1}
                            </span>
                            {hasPair ? (
                              <span className="text-2xs font-mono font-semibold text-primary-ink">
                                Đã ghép #{matchOrder.indexOf(chosenRight) + 1}
                              </span>
                            ) : isPicking ? (
                              <span className="text-2xs font-display font-semibold text-ink">
                                ← Chọn bên Cột II
                              </span>
                            ) : null}
                          </div>
                          <div className="text-sm font-semibold text-ink leading-snug">
                            <MathText text={pair.left} />
                          </div>
                          {submitted && bad && (
                            <div className="text-xs font-semibold text-primary-ink pt-1">
                              ✓ Ghép đúng: <MathText text={pair.right} />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Column II */}
                  <div className="space-y-2.5">
                    <div className="nb-eyebrow text-ink-muted">
                      CỘT II (KẾT QUẢ / ĐẶC ĐIỂM TƯƠNG ỨNG)
                    </div>
                    {matchOrder.map((origRightIdx, displayIdx) => {
                      const pairedLeftEntry = Object.entries(matchChoices).find(
                        ([, rVal]) => rVal === origRightIdx
                      );
                      const pairedLeftIdx = pairedLeftEntry
                        ? Number(pairedLeftEntry[0])
                        : null;
                      const badge =
                        pairedLeftIdx !== null
                          ? MATCH_PAIR_STYLES[pairedLeftIdx % MATCH_PAIR_STYLES.length]
                          : null;

                      return (
                        <button
                          key={origRightIdx}
                          type="button"
                          disabled={submitted}
                          onClick={() => {
                            triggerSolvingFocus();
                            if (activeMatchLeft !== null) {
                              setMatchChoices((prev) => {
                                const next = { ...prev };
                                // Remove any previous left item pointing to this right card
                                Object.keys(next).forEach((k) => {
                                  if (next[Number(k)] === origRightIdx) {
                                    delete next[Number(k)];
                                  }
                                });
                                next[activeMatchLeft] = origRightIdx;
                                return next;
                              });
                              setActiveMatchLeft(null);
                            } else if (pairedLeftIdx !== null) {
                              // Clicking an already paired right card without an active left card unpairs it
                              setMatchChoices((prev) => {
                                const next = { ...prev };
                                delete next[pairedLeftIdx];
                                return next;
                              });
                            } else {
                              // Auto-pair with first unpaired left item for effortless 1-tap UX
                              const firstUnpaired = (activeQuestion.pairs ?? []).findIndex(
                                (_, li) => matchChoices[li] === undefined
                              );
                              if (firstUnpaired >= 0) {
                                setMatchChoices((prev) => ({
                                  ...prev,
                                  [firstUnpaired]: origRightIdx,
                                }));
                              }
                            }
                          }}
                          className={`w-full text-left p-3.5 rounded-lg border transition-all space-y-1.5 ${
                            submitted ? 'cursor-default' : 'cursor-pointer'
                          } ${
                            badge
                              ? `${badge.bg}/45 border-line`
                              : activeMatchLeft !== null
                                ? 'bg-surface border-dashed border-primary hover:bg-success-soft'
                                : 'bg-surface border-line hover:border-line-strong'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-2xs font-semibold text-ink-muted">
                              Mục #{displayIdx + 1}
                            </span>
                            {badge && pairedLeftIdx !== null && (
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md border border-line font-mono text-2xs font-bold ${badge.bg} ${badge.text}`}
                              >
                                ↔ {pairedLeftIdx + 1}
                              </span>
                            )}
                          </div>
                          <div className="text-sm font-medium text-ink leading-snug">
                            <MathText text={activeQuestion.pairs?.[origRightIdx]?.right ?? ''} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* FORMAT 4: short — Large JetBrains Mono input with thick ink border + unit note */}
            {activeQuestion.format === 'short' && (
              <div className="space-y-2.5 nb-reading-zone">
                <input
                  type="text"
                  disabled={submitted}
                  value={shortInput}
                  onFocus={triggerSolvingFocus}
                  onChange={(e) => {
                    setShortInput(e.target.value);
                    triggerSolvingFocus();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !submitted) handleSubmitAnswer();
                  }}
                  placeholder="Nhập đáp số... (vd: 12,5 hoặc 12.5)"
                  className="w-full sm:max-w-[380px] min-h-[56px] px-4 py-3 rounded-lg bg-canvas border border-line focus:bg-surface font-mono text-lg font-bold tracking-wide text-ink"
                />
                <p className="text-xs text-ink-muted">
                  Hệ thống tự động chấp nhận cả dấu chấm <code className="font-mono font-semibold">.</code> và dấu phẩy <code className="font-mono font-semibold">,</code> (kiểm tra kỹ yêu cầu làm tròn &amp; đơn vị đề bài).
                </p>
                {submitted && (
                  <div className="inline-block px-3 py-1.5 rounded-lg bg-success-soft border border-success text-xs font-mono font-bold text-success-ink">
                    ✓ Đáp án chuẩn: {activeQuestion.answer}
                  </div>
                )}
              </div>
            )}

            {/* Hint Box (Practice mode only before submit) */}
            {showHint && !submitted && arenaMode === 'practice' && (
              <div className="nb-reading-zone p-4 rounded-lg bg-warn-soft border border-line text-sm text-ink">
                <strong>Gợi ý hướng giải: </strong>
                <MathText text={activeQuestion.hint} />
              </div>
            )}

            {/* Explanation Panel ("Xem lời giải") — Clean paper reading zone + 📐 Tra công thức */}
            {submitted && lastResult && (
              <div className="nb-reading-zone p-5 rounded-lg bg-canvas border border-line space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-sm font-display font-bold">
                    {lastResult.correct ? (
                      <CheckCircle2 className="w-5 h-5 text-success-ink" />
                    ) : (
                      <XCircle className="w-5 h-5 text-danger-ink" />
                    )}
                    <span
                      className={
                        lastResult.correct
                          ? 'text-success-ink'
                          : 'text-danger-ink'
                      }
                    >
                      {lastResult.correct ? 'Chính xác!' : 'Chưa trọn điểm'} · +
                      {lastResult.earned}/{lastResult.maxPts}đ ({lastResult.detail})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!lastResult.correct && (
                      <button
                        type="button"
                        disabled={generatingVariant}
                        onClick={() => void handleGenerateVariantHere()}
                        className="nb-btn !bg-danger !text-white px-3 py-1.5 text-xs font-display font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        {generatingVariant ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Dna className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {generatingVariant
                            ? 'Đang tạo biến thể...'
                            : 'Tạo biến thể cùng bẫy'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        onOpenFormulaForSubject(activeQuestion.subject, '')
                      }
                      className="nb-btn nb-btn-yellow px-3 py-1.5 text-xs font-display font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Tra công thức ({activeQuestion.subject})</span>
                    </button>
                  </div>
                </div>

                <div className="text-sm leading-[1.68] text-ink">
                  <strong className="text-primary-ink">
                    Xem lời giải:{' '}
                  </strong>
                  <MathText text={activeQuestion.explanation} />
                </div>
              </div>
            )}

            {/* Action Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
              <div className="flex items-center gap-2">
                {!submitted && arenaMode === 'practice' && (
                  <button
                    type="button"
                    onClick={() => setShowHint((prev) => !prev)}
                    className="nb-btn nb-btn-soft inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-display font-semibold"
                  >
                    <Lightbulb className="w-4 h-4 text-warn-ink" />
                    <span>{showHint ? 'Ẩn gợi ý' : 'Xem gợi ý'}</span>
                  </button>
                )}
                {submitted && (
                  <button
                    type="button"
                    onClick={resetCurrentInputs}
                    className="nb-btn nb-btn-soft inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-display font-semibold"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Làm lại câu này</span>
                  </button>
                )}
              </div>

              {!submitted ? (
                <button
                  type="button"
                  onClick={handleSubmitAnswer}
                  className="nb-btn nb-btn-primary inline-flex items-center gap-1.5 min-h-[46px] px-6 py-2.5 text-sm font-display font-bold"
                >
                  <span>✓ Nộp bài</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleNextQuestion}
                  className="nb-btn nb-btn-primary inline-flex items-center gap-1.5 min-h-[46px] px-6 py-2.5 text-sm font-display font-bold"
                >
                  <span>Câu tiếp theo</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
