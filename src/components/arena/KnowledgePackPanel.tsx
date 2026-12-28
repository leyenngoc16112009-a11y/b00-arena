import React from 'react';
import { Save } from 'lucide-react';
import type { B00Subject } from '../../types/b00';
import { OTHER_CHAPTER } from '../../data/cheatSheet';
import { SYLLABUS_TOPICS } from '../../data/syllabus';
import type { KnowledgeItem, KnowledgeKind } from '../../utils/examPack';
import { MathText } from '../MathText';
import { SubjectBadge } from '../SubjectBadge';

const KINDS: { id: KnowledgeKind; label: string }[] = [
  { id: 'theory', label: 'Lý thuyết' },
  { id: 'hack', label: 'Hack nhớ' },
  { id: 'trap', label: 'Bẫy đề thi' },
];

/** Mọi chương của Hub, xếp theo môn. */
const HUB_CHAPTERS = (['Toán học', 'Hóa học', 'Sinh học'] as const).map((subject) => ({
  subject,
  chapters: [
    ...SYLLABUS_TOPICS.filter((t) => t.subject === subject).map((t) => t.name),
    OTHER_CHAPTER,
  ],
}));

export interface HubTarget {
  subject: B00Subject;
  chapter: string;
}

interface KnowledgePackPanelProps {
  items: KnowledgeItem[];
  picked: ReadonlySet<string>;
  /** Đã có trong Hub hoặc lặp lại mục phía trên: không nạp lần nữa. */
  duplicates: ReadonlySet<string>;
  /** Số thứ tự câu trong bản xem trước, cho mục trích từ câu hỏi. */
  questionNo: ReadonlyMap<string, number>;
  onPick: (picks: Record<string, boolean>) => void;
  onMove: (id: string, target: HubTarget) => void;
  saveLabel: string;
  canSave: boolean;
  onSave: () => void;
  onDiscard?: () => void;
}

/** Chọn lý thuyết, hack nhớ và bẫy của đề vừa nạp để gộp vào Cheat Sheet Hub. */
export const KnowledgePackPanel: React.FC<KnowledgePackPanelProps> = ({
  items,
  picked,
  duplicates,
  questionNo,
  onPick,
  onMove,
  saveLabel,
  canSave,
  onSave,
  onDiscard,
}) => {
  const pickWhere = (test: (item: KnowledgeItem) => boolean) =>
    onPick(Object.fromEntries(items.map((it) => [it.id, test(it)])));

  const groups = HUB_CHAPTERS.flatMap(({ subject, chapters }) =>
    chapters.map((chapter) => ({
      subject,
      chapter,
      items: items.filter((it) => it.subject === subject && it.chapter === chapter),
    }))
  ).filter((g) => g.items.length > 0);

  return (
    <section aria-labelledby="knowledge-pack-title" className="nb-card p-4 sm:p-6 space-y-5">
      <div className="space-y-1">
        <h2 id="knowledge-pack-title" className="text-lg font-bold">
          Nạp Kiến Thức Vào Kho (Knowledge Pack)
        </h2>
        <p className="text-sm text-ink-muted">
          Chỉ các mục được chọn mới vào Cheat Sheet Hub. Lời giải của từng câu vẫn giữ đủ trong đề.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => pickWhere(() => true)}
          className="nb-btn nb-btn-soft px-4 text-sm"
        >
          Chọn tất cả
        </button>
        <button
          type="button"
          onClick={() => pickWhere((it) => it.kind !== 'theory')}
          className="nb-btn nb-btn-soft px-4 text-sm"
        >
          Chỉ chọn Hack nhớ &amp; Bẫy
        </button>
        <button
          type="button"
          onClick={() => pickWhere(() => false)}
          className="nb-btn nb-btn-soft px-4 text-sm"
        >
          Bỏ chọn hết
        </button>
        <span role="status" className="text-sm text-ink-muted tabular-nums">
          Đã chọn {picked.size}/{items.length} mục
          {duplicates.size > 0 && `, ${duplicates.size} mục trùng`}
        </span>
      </div>

      {groups.map((group) => (
        <section
          key={`${group.subject}|${group.chapter}`}
          aria-label={`${group.subject}: ${group.chapter}`}
          className="pt-4 border-t border-line space-y-3"
        >
          <h3 className="flex flex-wrap items-center gap-2 text-base font-bold">
            <SubjectBadge subject={group.subject} />
            {group.chapter}
          </h3>
          {KINDS.map(({ id: kind, label }) => {
            const rows = group.items.filter((it) => it.kind === kind);
            return (
              rows.length > 0 && (
                <div key={kind} className="space-y-1">
                  <h4 className="text-sm font-semibold text-ink-muted">
                    {label} ({rows.length})
                  </h4>
                  <ul className="divide-y divide-line">
                    {rows.map((it) => (
                      <KnowledgeRow
                        key={it.id}
                        item={it}
                        checked={picked.has(it.id)}
                        duplicate={duplicates.has(it.id)}
                        no={it.questionId ? questionNo.get(it.questionId) : undefined}
                        onToggle={(checked) => onPick({ [it.id]: checked })}
                        onMove={(target) => onMove(it.id, target)}
                      />
                    ))}
                  </ul>
                </div>
              )
            );
          })}
        </section>
      ))}

      <div className="flex flex-wrap items-center gap-2 pt-4 border-t border-line">
        <button
          type="button"
          disabled={!canSave}
          onClick={onSave}
          className="nb-btn nb-btn-primary px-5 text-sm disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {saveLabel}
        </button>
        {onDiscard && (
          <button type="button" onClick={onDiscard} className="nb-btn nb-btn-soft px-4 text-sm">
            Bỏ gói kiến thức
          </button>
        )}
      </div>
    </section>
  );
};

const KnowledgeRow: React.FC<{
  item: KnowledgeItem;
  checked: boolean;
  duplicate: boolean;
  no?: number;
  onToggle: (checked: boolean) => void;
  onMove: (target: HubTarget) => void;
}> = ({ item, checked, duplicate, no, onToggle, onMove }) => (
  <li className="py-2 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_16rem] gap-x-4 gap-y-2 items-start">
    <label
      className={`flex items-start gap-3 min-h-[44px] py-2 ${duplicate ? '' : 'cursor-pointer'}`}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={duplicate}
        onChange={(e) => onToggle(e.target.checked)}
        className="w-5 h-5 mt-0.5 shrink-0 accent-(--primary)"
      />
      <span className="min-w-0 max-w-[740px] space-y-1 text-sm [overflow-wrap:anywhere]">
        {/* Tiêu đề tự tạo từ một nội dung ngắn thì trùng luôn nội dung */}
        {item.content !== item.title && (
          <span className="block font-semibold">
            <MathText text={item.title} />
          </span>
        )}
        <span className="block leading-[1.65] whitespace-pre-line">
          {item.kind === 'trap' && <strong className="text-danger-ink">⚠️ Bẫy đề thi: </strong>}
          <MathText text={item.content} />
        </span>
        {(no !== undefined || duplicate) && (
          <span className="block text-xs text-ink-muted">
            {[no !== undefined && `Từ câu ${no}`, duplicate && 'Trùng với mục đã có, không nạp lại']
              .filter(Boolean)
              .join('. ')}
          </span>
        )}
      </span>
    </label>
    <select
      aria-label={`Chương của "${item.title}"`}
      value={`${item.subject}|${item.chapter}`}
      disabled={duplicate}
      onChange={(e) => {
        const [subject, chapter] = e.target.value.split('|');
        onMove({ subject: subject as B00Subject, chapter });
      }}
      className="w-full min-h-[44px] px-3 rounded-md border border-line bg-surface text-sm disabled:text-ink-muted"
    >
      {HUB_CHAPTERS.map(({ subject, chapters }) => (
        <optgroup key={subject} label={subject}>
          {chapters.map((c) => (
            <option key={c} value={`${subject}|${c}`}>
              {c}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  </li>
);
