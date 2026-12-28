import React, { useMemo, useState } from 'react';
import { BookmarkPlus, Check, EyeOff, Loader2, Pin, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import type {
  ArenaQuestion,
  FormulaAiExplanation,
  FormulaFilter,
  FormulaItem,
  MemoryHack,
} from '../types/b00';
import { getSubjectCardTone } from '../data/arenaPresets';
import {
  CHEAT_TAGS,
  buildCheatEntries,
  listChapters,
  type CheatEntry,
  type CheatTag,
} from '../data/cheatSheet';
import { loadCachedQuestionLayers } from '../utils/aiCache';
import { normalizeSearchText } from '../utils/textHelpers';
import { AddCheatForm } from './AddCheatForm';
import { MathText } from './MathText';
import { RecallFormula, RecallText, type RecallState } from './RecallText';
import { SubjectBadge } from './SubjectBadge';

export interface CheatSheetHubProps {
  formulas: FormulaItem[];
  hacks: MemoryHack[];
  questions: ArenaQuestion[];
  pinnedIds: string[];
  savedFronts: Set<string>;
  aiExplanations: Record<string, FormulaAiExplanation>;
  aiLoadingId: string | null;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  activeFilter: FormulaFilter;
  onFilterChange: (filter: FormulaFilter) => void;
  onTogglePin: (id: string) => void;
  onSaveToAnki: (formula: FormulaItem) => void;
  onSaveHackToAnki: (hack: MemoryHack) => void;
  onExplainWithAi: (formula: FormulaItem) => void;
  onAddCustomFormula: (item: Omit<FormulaItem, 'id' | 'custom'>) => void;
  onDeleteCustomFormula: (id: string) => void;
  onAddCustomHack: (hack: Omit<MemoryHack, 'id' | 'custom'>) => void;
  onDeleteCustomHack: (id: string) => void;
  initialTag?: CheatTag;
  /** Mở thẳng một chương ở chế độ che, ví dụ từ kế hoạch vá lỗ hổng. */
  initialChapter?: string;
  initialBlurting?: boolean;
  /** Bản thu gọn trong FormulaDrawer. */
  compact?: boolean;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
}

const FILTERS: { id: FormulaFilter; label: string }[] = [
  { id: 'Tất cả', label: 'Cả 3 môn' },
  { id: 'Toán học', label: 'Toán học' },
  { id: 'Hóa học', label: 'Hóa học' },
  { id: 'Sinh học', label: 'Sinh học' },
  { id: '📌 Đã ghim', label: 'Đã ghim' },
];

const PAGE_SIZE = 24;

const HACK_LABELS = {
  hack: 'Hack nhớ: ',
  theory: 'Lý thuyết: ',
  lesson: 'Nhắc mình: ',
  trap: '⚠️ Bẫy đề thi: ',
};

export const CheatSheetHub: React.FC<CheatSheetHubProps> = ({
  formulas,
  hacks,
  questions,
  pinnedIds,
  savedFronts,
  aiExplanations,
  aiLoadingId,
  searchQuery,
  onSearchChange,
  activeFilter,
  onFilterChange,
  onTogglePin,
  onSaveToAnki,
  onSaveHackToAnki,
  onExplainWithAi,
  onAddCustomFormula,
  onDeleteCustomFormula,
  onAddCustomHack,
  onDeleteCustomHack,
  initialTag,
  initialChapter = '',
  initialBlurting = false,
  compact = false,
  searchInputRef,
}) => {
  const [tag, setTag] = useState<CheatTag | null>(initialTag ?? null);
  const [chapterChoice, setChapterChoice] = useState(initialChapter);
  const [blurting, setBlurting] = useState(initialBlurting);
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const [showAdd, setShowAdd] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);

  const entries = useMemo(
    () =>
      buildCheatEntries(
        formulas,
        compact ? hacks.filter((h) => !h.sourceQuestionId) : hacks,
        // Drawer mở trong lúc giải đề: bẫy của chính câu đang làm sẽ lộ đáp án
        compact ? [] : questions,
        compact ? {} : loadCachedQuestionLayers()
      ),
    [formulas, hacks, questions, compact]
  );
  const pinned = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  const bySubject = entries.filter((e) =>
    activeFilter === 'Tất cả'
      ? true
      : activeFilter === '📌 Đã ghim'
        ? pinned.has(e.id)
        : e.subject === activeFilter
  );
  const chapters = listChapters(bySubject);
  // Đổi môn làm chương cũ không còn trong danh sách thì quay về "Tất cả chương"
  const chapter = chapters.includes(chapterChoice) ? chapterChoice : '';
  const query = normalizeSearchText(searchQuery);
  const beforeTag = bySubject.filter(
    (e) => (!chapter || e.chapter === chapter) && (!query || e.searchText.includes(query))
  );
  const filtered = tag ? beforeTag.filter((e) => e.tags.includes(tag)) : beforeTag;

  const recall: RecallState | null = blurting
    ? {
        revealed,
        toggle: (key) =>
          setRevealed((prev) => {
            const next = new Set(prev);
            if (!next.delete(key)) next.add(key);
            return next;
          }),
      }
    : null;

  const searchPlaceholder = 'Tìm: đạo hàm, Oxyz, pH, Faraday, operon, hoán vị...';

  return (
    <div className="space-y-5">
      <section className="nb-card-sm p-4 sm:p-5 space-y-4">
        {!compact && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-bold">Cheat Sheet Hub</h1>
            <button
              type="button"
              aria-expanded={showAdd}
              onClick={() => setShowAdd((prev) => !prev)}
              className="nb-btn nb-btn-soft px-4 text-sm"
            >
              {showAdd ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {showAdd ? 'Đóng biểu mẫu' : 'Thêm công thức / mẹo'}
            </button>
          </div>
        )}

        {showAdd && !compact && (
          <AddCheatForm
            onAddFormula={onAddCustomFormula}
            onAddHack={onAddCustomHack}
            onDone={() => setShowAdd(false)}
          />
        )}

        <div role="group" aria-label="Lọc theo môn" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              data-subject={f.id}
              aria-pressed={activeFilter === f.id}
              onClick={() => {
                onFilterChange(f.id);
                setLimit(PAGE_SIZE);
              }}
              className={`nb-btn px-3 text-sm ${
                activeFilter === f.id ? 'nb-btn-yellow' : 'nb-btn-soft'
              }`}
            >
              {f.label}
              {f.id === '📌 Đã ghim' && ` (${pinnedIds.length})`}
            </button>
          ))}
        </div>

        <div className={compact ? 'space-y-3' : 'grid grid-cols-1 md:grid-cols-2 gap-3'}>
          <label className="relative block">
            <span className="sr-only">Tìm trong Cheat Sheet</span>
            <Search
              aria-hidden="true"
              className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full pl-9 pr-3 rounded-md bg-surface border border-line text-sm"
            />
          </label>
          <label className="block">
            <span className="sr-only">Chương</span>
            <select
              value={chapter}
              onChange={(e) => setChapterChoice(e.target.value)}
              className="w-full px-3 rounded-md border border-line bg-surface text-sm"
            >
              <option value="">Tất cả chương</option>
              {chapters.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div role="group" aria-label="Lọc theo tag" className="flex flex-wrap gap-2">
          {CHEAT_TAGS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={tag === t.id}
              onClick={() => {
                setTag(tag === t.id ? null : t.id);
                setLimit(PAGE_SIZE);
              }}
              className={`nb-btn px-3 text-sm ${tag === t.id ? 'nb-btn-yellow' : 'nb-btn-soft'}`}
            >
              {t.label}
              <span className="font-mono text-xs tabular-nums text-ink-muted">
                {beforeTag.filter((e) => e.tags.includes(t.id)).length}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-3 border-t border-line">
          <button
            type="button"
            role="switch"
            aria-checked={blurting}
            onClick={() => {
              setBlurting((prev) => !prev);
              setRevealed(new Set());
            }}
            className="inline-flex items-center gap-3 text-sm font-semibold cursor-pointer"
          >
            <span
              aria-hidden="true"
              className={`w-11 h-6 rounded-full border p-0.5 transition-colors ${
                blurting ? 'bg-primary border-primary' : 'bg-sunken border-line-strong'
              }`}
            >
              <span
                className={`block w-[18px] h-[18px] rounded-full transition-transform ${
                  blurting ? 'translate-x-5 bg-white' : 'bg-ink-muted'
                }`}
              />
            </span>
            Che vế phải / Che từ khóa bẫy
          </button>
          {blurting && (
            <>
              <span className="text-sm text-ink-muted">Tự nhẩm trước, rồi chạm từng ô để lật.</span>
              {revealed.size > 0 && (
                <button
                  type="button"
                  onClick={() => setRevealed(new Set())}
                  className="nb-btn nb-btn-soft px-3 text-sm"
                >
                  <EyeOff className="w-4 h-4" />
                  Che lại {revealed.size} ô
                </button>
              )}
            </>
          )}
        </div>
      </section>

      {filtered.length === 0 ? (
        <div className="nb-card-sm p-8 text-center space-y-3">
          <p className="text-sm font-semibold">Không có thẻ nào khớp bộ lọc.</p>
          <button
            type="button"
            onClick={() => {
              onSearchChange('');
              setTag(null);
              setChapterChoice('');
              onFilterChange('Tất cả');
            }}
            className="nb-btn nb-btn-soft px-4 text-sm"
          >
            Xóa bộ lọc
          </button>
        </div>
      ) : (
        <>
          <p className="text-sm text-ink-muted tabular-nums">{filtered.length} thẻ</p>
          <div
            className={
              compact ? 'space-y-4' : 'grid grid-cols-1 lg:grid-cols-2 gap-4 items-start'
            }
          >
            {filtered.slice(0, limit).map((entry) => (
              <CheatCard
                key={entry.id}
                entry={entry}
                tag={tag}
                recall={recall}
                pinned={pinned.has(entry.id)}
                saved={savedFronts.has(entry.title.trim().toLowerCase())}
                aiInfo={aiExplanations[entry.id]}
                aiLoading={aiLoadingId === entry.id}
                onTogglePin={onTogglePin}
                onSaveToAnki={onSaveToAnki}
                onSaveHackToAnki={onSaveHackToAnki}
                onExplainWithAi={onExplainWithAi}
                onDelete={entry.formula ? onDeleteCustomFormula : onDeleteCustomHack}
              />
            ))}
          </div>
          {filtered.length > limit && (
            <button
              type="button"
              onClick={() => setLimit((prev) => prev + PAGE_SIZE)}
              className="nb-btn nb-btn-soft w-full px-4 text-sm"
            >
              Xem thêm {Math.min(PAGE_SIZE, filtered.length - limit)} thẻ
            </button>
          )}
        </>
      )}
    </div>
  );
};

/* ---------- Thẻ ---------- */

interface CheatCardProps {
  entry: CheatEntry;
  tag: CheatTag | null;
  recall: RecallState | null;
  pinned: boolean;
  saved: boolean;
  aiInfo?: FormulaAiExplanation;
  aiLoading: boolean;
  onTogglePin: (id: string) => void;
  onSaveToAnki: (formula: FormulaItem) => void;
  onSaveHackToAnki: (hack: MemoryHack) => void;
  onExplainWithAi: (formula: FormulaItem) => void;
  onDelete: (id: string) => void;
}

const CheatCard: React.FC<CheatCardProps> = ({
  entry,
  tag,
  recall,
  pinned,
  saved,
  aiInfo,
  aiLoading,
  onTogglePin,
  onSaveToAnki,
  onSaveHackToAnki,
  onExplainWithAi,
  onDelete,
}) => {
  const { formula, hack, question } = entry;
  const trapOnly = tag === 'trap-vsat' || tag === 'trap-thpt';
  const showFormula = formula && !trapOnly;
  const showHack = entry.hackText && !trapOnly;
  const showTrap = entry.trapText && tag !== 'hack';
  const custom = formula?.custom || hack?.custom;

  return (
    <article className={`nb-card-sm ${getSubjectCardTone(entry.subject)} p-4 sm:p-5 space-y-3`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <SubjectBadge subject={entry.subject} />
            <span>{entry.chapter}</span>
            {custom && <span>Tự thêm</span>}
          </div>
          <h2 className="text-base font-bold leading-snug">
            <MathText text={entry.title} />
          </h2>
        </div>
        {custom && (
          <button
            type="button"
            onClick={() => onDelete(entry.id)}
            aria-label={`Xóa ${entry.title}`}
            className="rounded-md text-ink-muted hover:text-danger-ink cursor-pointer shrink-0"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      {question && (
        <p className="text-sm text-ink-muted line-clamp-2">
          Từ câu {question.exam}: <MathText text={question.question} />
        </p>
      )}

      {showFormula && (
        <>
          <div className="formula-math-box border rounded-md p-4 space-y-3">
            {getFormulaRows(formula).map((row, i) => (
              <div key={i} className={i > 0 ? 'pt-3 border-t border-line space-y-1' : 'space-y-1'}>
                {row.label && (
                  <div className="text-sm font-semibold leading-snug text-ink-muted">
                    <MathText text={row.label} />
                  </div>
                )}
                {row.isLatex ? (
                  <RecallFormula id={`${entry.id}:f${i}`} tex={row.expr} recall={recall} />
                ) : (
                  <RecallText
                    id={`${entry.id}:f${i}`}
                    text={row.expr}
                    mode="right-side"
                    recall={recall}
                  />
                )}
              </div>
            ))}
          </div>
          {formula.units && (
            <p className="text-sm leading-[1.65] text-ink-muted">
              <strong className="text-ink">Chú thích: </strong>
              <MathText text={formula.units} />
            </p>
          )}
        </>
      )}

      {showHack && entry.hackText && (
        <p className="p-3 rounded-md bg-warn-soft border border-line text-base leading-[1.75] whitespace-pre-line">
          <strong>{HACK_LABELS[hack?.kind ?? 'hack']}</strong>
          <RecallText id={`${entry.id}:h`} text={entry.hackText} mode="right-side" recall={recall} />
        </p>
      )}

      {showTrap && entry.trapText && (
        <p className="nb-trap-box p-3 text-base leading-[1.75] !text-ink">
          <strong className="text-danger-ink">⚠️ Bẫy đề thi: </strong>
          <RecallText id={`${entry.id}:t`} text={entry.trapText} mode="keyword" recall={recall} />
        </p>
      )}

      {aiInfo && showFormula && !recall && (
        <div className="p-3 rounded-md bg-primary-soft text-sm leading-relaxed space-y-1">
          <p className="text-xs font-semibold text-primary-ink">AI giải thích bản chất</p>
          <div className="whitespace-pre-line">
            <MathText text={aiInfo.text} />
          </div>
        </div>
      )}

      {(formula || hack) && (
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-line">
          <button
            type="button"
            aria-pressed={pinned}
            onClick={() => onTogglePin(entry.id)}
            className={`nb-btn px-3 text-sm ${pinned ? 'nb-btn-yellow' : 'nb-btn-soft'}`}
          >
            <Pin className="w-4 h-4" />
            {pinned ? 'Đã ghim' : 'Ghim'}
          </button>
          <button
            type="button"
            disabled={saved}
            onClick={() => {
              if (formula) onSaveToAnki(formula);
              else if (hack) onSaveHackToAnki(hack);
            }}
            className="nb-btn nb-btn-soft px-3 text-sm"
          >
            {saved ? <Check className="w-4 h-4" /> : <BookmarkPlus className="w-4 h-4" />}
            {saved ? 'Đã lưu Anki' : 'Lưu Anki'}
          </button>
          {formula && !aiInfo && (
            <button
              type="button"
              onClick={() => onExplainWithAi(formula)}
              disabled={aiLoading}
              className="nb-btn nb-btn-soft px-3 text-sm disabled:opacity-60"
            >
              {aiLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              {aiLoading ? 'Đang giải thích...' : 'AI giải thích bản chất'}
            </button>
          )}
        </div>
      )}
    </article>
  );
};

interface FormulaRow {
  label?: string;
  expr: string;
  isLatex: boolean;
}

/** Công thức có sẵn dùng `entries`; công thức tự thêm được tách "Nhãn: biểu thức" theo dòng. */
function getFormulaRows(formula: FormulaItem): FormulaRow[] {
  if (formula.entries?.length) {
    return formula.entries.map((e) => ({ label: e.label, expr: e.latex, isLatex: true }));
  }
  const toRow = (expr: string, label?: string): FormulaRow => {
    const stripped = expr.replace(/^\$\$/, '').replace(/\$\$$/, '').trim();
    const isLatex =
      (expr.startsWith('$$') && expr.endsWith('$$')) ||
      (!expr.includes('$') && /\\[a-zA-Z]+/.test(stripped));
    return { label, expr: isLatex ? stripped : expr, isLatex };
  };
  return formula.formula
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const colon = line.indexOf(':');
      const left = line.slice(0, colon).trim();
      const right = line.slice(colon + 1).trim();
      const isLabel = colon > 2 && right && /[a-zA-ZÀ-ỹ]{3,}/.test(left) && !left.includes('=');
      return isLabel ? toRow(right, `${left}:`) : toRow(line);
    });
}
