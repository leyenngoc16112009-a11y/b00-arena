import React, { useMemo, useState } from 'react';
import { SubjectBadge } from './SubjectBadge';
import {
  Search,
  Pin,
  Sparkles,
  BookmarkPlus,
  Trash2,
  X,
  Loader2,
  Check,
} from 'lucide-react';
import { KatexNode, MathText } from './MathText';
import type {
  B00Subject,
  FormulaAiExplanation,
  FormulaEntry,
  FormulaFilter,
  FormulaItem,
} from '../types/b00';

interface FormulaWorkspaceProps {
  formulas: FormulaItem[];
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
  onExplainWithAi: (formula: FormulaItem) => void;
  onAddCustomFormula: (item: Omit<FormulaItem, 'id' | 'custom'>) => void;
  onDeleteCustomFormula: (id: string) => void;
  compact?: boolean;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
}

const FILTERS: FormulaFilter[] = [
  'Tất cả',
  'Toán học',
  'Hóa học',
  'Sinh học',
  '📌 Đã ghim',
];

function normalizeSearch(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

/**
 * Parse custom user-added formula text into separated Vietnamese label lines + math lines
 * so custom formulas enjoy the exact same clean layout as built-in Grade 12 formulas.
 */
function parseCustomFormulaLines(
  raw: string
): { label?: string; rawExpr: string; isPureLatex: boolean }[] {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      // Split "Vietnamese label: expression" when left side has prose (not a math ratio or "(S):")
      const colonIdx = line.indexOf(':');
      if (colonIdx > 2 && colonIdx < line.length - 2) {
        const left = line.slice(0, colonIdx).trim();
        const right = line.slice(colonIdx + 1).trim();
        const looksLikeLabel =
          /[a-zA-ZÀ-ỹ]{3,}/.test(left) &&
          !left.includes('=') &&
          !/^\([A-Z]\)$/.test(left) &&
          !/^\d+$/.test(left);
        if (looksLikeLabel && right) {
          const stripped = right.replace(/^\$\$/, '').replace(/\$\$$/, '').trim();
          const isPureLatex =
            (right.startsWith('$$') && right.endsWith('$$')) ||
            (!right.includes('$') && /\\[a-zA-Z]+/.test(stripped));
          return {
            label: `${left}:`,
            rawExpr: stripped,
            isPureLatex,
          };
        }
      }

      const stripped = line.replace(/^\$\$/, '').replace(/\$\$$/, '').trim();
      const isPureLatex =
        (line.startsWith('$$') && line.endsWith('$$')) ||
        (!line.includes('$') && /\\[a-zA-Z]+/.test(stripped));
      return {
        rawExpr: isPureLatex ? stripped : line,
        isPureLatex,
      };
    });
}

export const FormulaWorkspace: React.FC<FormulaWorkspaceProps> = ({
  formulas,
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
  onExplainWithAi,
  onAddCustomFormula,
  onDeleteCustomFormula,
  compact = false,
  searchInputRef,
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSubject, setNewSubject] = useState<B00Subject>('Toán học');
  const [newTopic, setNewTopic] = useState('');
  const [newFormula, setNewFormula] = useState('');
  const [newUnits, setNewUnits] = useState('');
  const [newTrap, setNewTrap] = useState('');
  const [formError, setFormError] = useState('');

  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  const filtered = useMemo(() => {
    const q = normalizeSearch(searchQuery);
    return formulas.filter((item) => {
      if (activeFilter === '📌 Đã ghim') {
        if (!pinnedSet.has(item.id)) return false;
      } else if (activeFilter !== 'Tất cả') {
        if (item.subject !== activeFilter) return false;
      }
      if (!q) return true;
      const entriesSearch = (item.entries ?? [])
        .map((e: FormulaEntry) => `${e.label ?? ''} ${e.latex}`)
        .join(' ');
      const haystack = normalizeSearch(
        `${item.name} ${item.subject} ${item.topic} ${item.formula} ${entriesSearch} ${item.units} ${item.trap}`
      );
      return haystack.includes(q);
    });
  }, [formulas, pinnedSet, searchQuery, activeFilter]);

  const handleSubmitCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newFormula.trim()) {
      setFormError('Vui lòng nhập Tên công thức và Biểu thức công thức.');
      return;
    }
    onAddCustomFormula({
      name: newName.trim(),
      subject: newSubject,
      topic: newTopic.trim() || 'Công thức tự thêm',
      formula: newFormula.trim(),
      units: newUnits.trim() || 'Ghi chú đơn vị chuẩn theo chương trình lớp 12.',
      trap: newTrap.trim() || 'Kiểm tra kỹ điều kiện áp dụng và đổi đơn vị trước khi tính.',
    });
    setNewName('');
    setNewTopic('');
    setNewFormula('');
    setNewUnits('');
    setNewTrap('');
    setFormError('');
    setShowAddForm(false);
  };

  const getSubjectShadowClass = (subj: B00Subject) => {
    if (subj === 'Toán học') return 'nb-card-math';
    if (subj === 'Hóa học') return 'nb-card-chem';
    return 'nb-card-bio';
  };

  return (
    <div className="space-y-5">
      {/* Search, Filter & Custom Formula Bar */}
      <div className="nb-card-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="nb-eyebrow text-ink-muted">
              TRA CỨU 0MS • KATEX CHUẨN SÁCH GIÁO KHOA
            </div>
            <h2 className="font-display font-bold text-base sm:text-lg tracking-tight text-ink">
              Bảng Tra Công Thức &amp; Chỉ Số Nhanh B00
            </h2>
            <p className="text-xs text-ink-muted mt-0.5 tabular-nums">
              {filtered.length} / {formulas.length} công thức cốt lõi lớp 12
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowAddForm((prev) => !prev);
              setFormError('');
            }}
            className="nb-btn nb-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-display font-semibold whitespace-nowrap shrink-0"
          >
            {showAddForm && <X className="w-3.5 h-3.5" />}
            <span>{showAddForm ? 'Đóng biểu mẫu' : 'Tự thêm công thức riêng'}</span>
          </button>
        </div>

        {/* 0ms Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Tìm nhanh: Đạo hàm, Tích phân, Oxyz, Bayes, pH, đệm, Faraday, Este, Peptit, Operon, Hoán vị, Hardy–Weinberg..."
            className="w-full pl-10 pr-16 py-2.5 rounded-lg bg-canvas border border-line text-sm placeholder:text-ink-muted"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-1 rounded-lg text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
            >
              Xóa
            </button>
          )}
        </div>

        {/* Interactive Subject Filter Bar */}
        <div
          role="tablist"
          aria-label="Lọc công thức theo môn"
          className="flex flex-wrap items-center gap-1.5"
        >
          {FILTERS.map((flt) => {
            const active = activeFilter === flt;
            const countLabel =
              flt === '📌 Đã ghim' ? ` (${pinnedIds.length})` : '';
            return (
              <button
                key={flt}
                type="button"
                data-subject={flt}
                role="tab"
                aria-selected={active}
                onClick={() => onFilterChange(flt)}
                className={`nb-btn px-3 py-1.5 text-xs font-display font-semibold whitespace-nowrap shrink-0 ${
                  active ? 'nb-btn-yellow' : 'nb-btn-soft'
                }`}
              >
                {flt}
                {countLabel}
              </button>
            );
          })}
        </div>

        {/* Add Custom Formula Form */}
        {showAddForm && (
          <form
            onSubmit={handleSubmitCustom}
            className="p-4 rounded-lg bg-canvas border border-line space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-display font-bold text-primary-ink">
                Thêm công thức / chỉ số riêng của bạn
              </h3>
              <span className="text-xs text-ink-muted">
                Hỗ trợ LaTeX &amp; tự chuyển x^2, H_2O
              </span>
            </div>

            {formError && (
              <p className="text-xs font-semibold text-danger-ink">
                {formError}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Tên công thức (vd: Thể tích tứ diện vuông)"
                className="sm:col-span-2 px-3 py-2 rounded-lg bg-surface border border-line text-xs"
              />
              <select
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value as B00Subject)}
                className="px-3 py-2 rounded-lg bg-surface border border-line text-xs font-semibold"
              >
                <option value="Toán học">Toán học</option>
                <option value="Hóa học">Hóa học</option>
                <option value="Sinh học">Sinh học</option>
              </select>
            </div>

            <input
              type="text"
              value={newTopic}
              onChange={(e) => setNewTopic(e.target.value)}
              placeholder="Chuyên đề (vd: Hình học không gian 12)"
              className="w-full px-3 py-2 rounded-lg bg-surface border border-line text-xs"
            />

            <textarea
              rows={3}
              value={newFormula}
              onChange={(e) => setNewFormula(e.target.value)}
              placeholder={'Mỗi dòng gồm Nhãn: Công thức (hỗ trợ LaTeX)\nVí dụ:\nThể tích tứ diện vuông: $$V = \\frac{1}{6}abc$$'}
              className="w-full px-3 py-2 rounded-lg bg-surface border border-line font-mono text-xs"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={newUnits}
                onChange={(e) => setNewUnits(e.target.value)}
                placeholder="Chú thích đại lượng & đơn vị..."
                className="px-3 py-2 rounded-lg bg-surface border border-line text-xs"
              />
              <input
                type="text"
                value={newTrap}
                onChange={(e) => setNewTrap(e.target.value)}
                placeholder="Bẫy đề thi hay sai..."
                className="px-3 py-2 rounded-lg bg-surface border border-line text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="nb-btn nb-btn-soft px-3.5 py-2 text-xs font-display font-semibold"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="nb-btn nb-btn-primary px-4 py-2 text-xs font-display font-semibold"
              >
                Lưu công thức
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Formula Cards List — Clean paper reading cards */}
      {filtered.length === 0 ? (
        <div className="nb-card-sm p-10 text-center space-y-2">
          <p className="text-sm font-display font-semibold">Không tìm thấy công thức phù hợp</p>
          <p className="text-xs text-ink-muted">
            Thử đổi từ khóa tìm kiếm, chọn tab Tất cả hoặc tự thêm công thức riêng của bạn.
          </p>
        </div>
      ) : (
        <div
          className={
            compact
              ? 'space-y-4'
              : 'grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch'
          }
        >
          {filtered.map((item) => {
            const isPinned = pinnedSet.has(item.id);
            const isSaved = savedFronts.has(item.name.trim().toLowerCase());
            const aiInfo = aiExplanations[item.id];
            const isLoadingAi = aiLoadingId === item.id;
            const customRows = !item.entries
              ? parseCustomFormulaLines(item.formula)
              : [];

            return (
              <article
                key={item.id}
                className={`nb-card-sm ${getSubjectShadowClass(item.subject)} p-4 sm:p-5 flex flex-col justify-between gap-4`}
              >
                <div className="space-y-3.5 nb-reading-zone">
                  {/* Eyebrow + Yellow Highlighted Main Formula Title */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 nb-eyebrow text-ink-muted">
                        <SubjectBadge subject={item.subject} />
                        <span aria-hidden="true">•</span>
                        <span className="truncate">{item.topic}</span>
                        {item.custom && (
                          <>
                            <span aria-hidden="true">•</span>
                            <span className="text-ink-muted">
                              Tự thêm
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="font-display font-bold text-[16px] sm:text-[17px] leading-snug text-ink">
                        <mark className="mark-yellow">{item.name}</mark>
                      </h3>
                    </div>

                    {item.custom && (
                      <button
                        type="button"
                        onClick={() => onDeleteCustomFormula(item.id)}
                        title="Xóa công thức riêng"
                        aria-label={`Xóa công thức ${item.name}`}
                        className="p-1.5 rounded-lg text-ink-muted hover:text-danger-ink hover:bg-danger-soft transition-colors shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Clean Paper KaTeX Formula Box */}
                  <div className="formula-math-box border rounded-lg p-4 space-y-3.5">
                    {item.entries && item.entries.length > 0 ? (
                      item.entries.map((entry, idx) => (
                        <div
                          key={idx}
                          className={
                            idx > 0
                              ? 'pt-3 border-t border-dashed border-line space-y-1.5'
                              : 'space-y-1.5'
                          }
                        >
                          {entry.label && (
                            <div className="text-xs sm:text-xs font-semibold leading-snug text-ink-muted">
                              <MathText text={entry.label} />
                            </div>
                          )}
                          <div className="formula-math-scroll text-[17px] sm:text-[18px] leading-[1.8] text-ink py-0.5">
                            <KatexNode tex={entry.latex} displayMode={true} />
                          </div>
                        </div>
                      ))
                    ) : (
                      customRows.map((row, idx) => (
                        <div
                          key={idx}
                          className={
                            idx > 0
                              ? 'pt-3 border-t border-dashed border-line space-y-1.5'
                              : 'space-y-1.5'
                          }
                        >
                          {row.label && (
                            <div className="text-xs sm:text-xs font-semibold leading-snug text-ink-muted">
                              <MathText text={row.label} />
                            </div>
                          )}
                          <div className="formula-math-scroll text-[17px] sm:text-[18px] leading-[1.8] text-ink py-0.5">
                            {row.isPureLatex ? (
                              <KatexNode tex={row.rawExpr} displayMode={true} />
                            ) : (
                              <MathText text={row.rawExpr} />
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Units & Variable Notes */}
                  <div className="text-xs leading-[1.6] text-ink-muted">
                    <strong className="text-ink">
                      Chú thích đơn vị:{' '}
                    </strong>
                    <MathText text={item.units} />
                  </div>

                  {/* Exam Trap Callout Box — Crimson Dashed Notebook Border */}
                  <div className="nb-trap-box p-3 text-xs leading-relaxed text-danger-ink">
                    <span className="font-display font-bold text-danger-ink">
                      ⚠️ Bẫy đề thi:{' '}
                    </span>
                    <MathText text={item.trap} />
                  </div>

                  {/* AI Explanation Output */}
                  {aiInfo && (
                    <div className="p-3.5 rounded-lg bg-success-soft border border-success text-xs leading-relaxed space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-2xs font-mono font-semibold text-primary-ink">
                        <span>
                          AI giải thích bản chất · {aiInfo.cached ? 'Bộ nhớ đệm 0ms' : aiInfo.model}
                        </span>
                      </div>
                      <div className="whitespace-pre-line text-ink">
                        <MathText text={aiInfo.text} />
                      </div>
                    </div>
                  )}
                </div>

                {/* Card Action Footer */}
                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-dashed border-line">
                  <button
                    type="button"
                    onClick={() => onTogglePin(item.id)}
                    className={`nb-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-display font-semibold whitespace-nowrap shrink-0 ${
                      isPinned ? 'nb-btn-yellow' : 'nb-btn-soft'
                    }`}
                  >
                    <Pin className="w-3.5 h-3.5" />
                    <span>{isPinned ? 'Đã ghim' : 'Ghim'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSaveToAnki(item)}
                    className={`nb-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-display font-semibold whitespace-nowrap shrink-0 ${
                      isSaved ? '!bg-success-soft !text-success-ink' : 'nb-btn-soft'
                    }`}
                  >
                    {isSaved ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <BookmarkPlus className="w-3.5 h-3.5" />
                    )}
                    <span>{isSaved ? 'Đã lưu Anki' : 'Lưu Anki'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onExplainWithAi(item)}
                    disabled={isLoadingAi}
                    className="nb-btn nb-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-display font-semibold whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    {isLoadingAi ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isLoadingAi
                        ? 'Đang giải thích...'
                        : 'AI giải thích bản chất'}
                    </span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
