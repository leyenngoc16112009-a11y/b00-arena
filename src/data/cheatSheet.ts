import type { ArenaQuestion, B00Subject, FormulaItem, MemoryHack, QuestionLayers } from '../types/b00';
import { normalizeSearchText } from '../utils/textHelpers';
import { SYLLABUS_TOPICS } from './syllabus';

export type CheatTag = 'formula' | 'hack' | 'trap-vsat' | 'trap-thpt';

export const CHEAT_TAGS: { id: CheatTag; label: string }[] = [
  { id: 'formula', label: '#CôngThức' },
  { id: 'hack', label: '#HackNhớ' },
  { id: 'trap-vsat', label: '#BẫyVSAT' },
  { id: 'trap-thpt', label: '#BẫyTHPTQG' },
];

/** Một thẻ trong Cheat Sheet Hub; mỗi nguồn dữ liệu chỉ điền phần nó có. */
export interface CheatEntry {
  id: string;
  subject: B00Subject;
  chapter: string;
  title: string;
  tags: CheatTag[];
  formula?: FormulaItem;
  hack?: MemoryHack;
  question?: ArenaQuestion;
  hackText?: string;
  trapText?: string;
  searchText: string;
}

export const OTHER_CHAPTER = 'Khác';

/**
 * Từ khóa (không dấu) để xếp công thức, mẹo và câu hỏi tự nhập vào chương của Syllabus.
 * Khớp theo thứ tự khai báo, nên chương có từ khóa hẹp đứng trước.
 */
const CHAPTER_KEYWORDS: Record<string, RegExp> = {
  'math-derivative': /dao ham|cuc tri|don dieu|khao sat|gtln|gtnn|toi uu|tiem can/,
  'math-integral': /nguyen ham|tich phan|tron xoay/,
  'math-oxyz': /oxyz|vecto|toa do|mat cau|mat phang/,
  'math-bayes': /xac suat|bayes/,
  'math-statistics': /mau so lieu|thong ke|phuong sai|do lech chuan|tu phan vi/,
  'math-explog': /logarit|ham so mu|mu va log|mu-log|mu–log|phuong trinh mu/,
  'chem-electro': /pin |galvani|dien phan|dien hoa|faraday|the dien cuc/,
  'chem-ester': /ester|este|lipid|chat beo|xa phong/,
  'chem-metal': /kim loai|phuc chat|hop kim|an mon/,
  'chem-amino': /amin|amino|peptit|peptide|protein/,
  'chem-carb': /carbohydrate|cacbohidrat|glucose|saccharose|tinh bot|cellulose/,
  'chem-ph': /\bph\b|dung dich dem|chuan do|can bang/,
  'chem-polymer': /polymer|polime|vat lieu/,
  'bio-genetic-laws': /hoan vi|lien ket|quy luat di truyen|mendel|menden|pha he|tuong tac gen/,
  'bio-operon': /operon|dieu hoa/,
  'bio-molecular': /dna|adn|rna|phien ma|dich ma|phan tu/,
  'bio-ecology': /sinh thai|moi truong|quan xa|chuoi thuc an/,
  'bio-physiology': /sinh ly|than kinh|synapse|bai tiet|tuan hoan|he mach|ho hap|noi moi/,
  'bio-evolution': /tien hoa/,
  'bio-mutation': /dot bien/,
  'bio-population': /quan the|hardy/,
};

function resolveChapter(subject: B00Subject, text: string): string {
  const normalized = `${normalizeSearchText(text)} `;
  const id = Object.keys(CHAPTER_KEYWORDS).find(
    (key) =>
      CHAPTER_KEYWORDS[key].test(normalized) &&
      SYLLABUS_TOPICS.some((t) => t.id === key && t.subject === subject)
  );
  return SYLLABUS_TOPICS.find((t) => t.id === id)?.name ?? OTHER_CHAPTER;
}

/** Các chương của một môn (hoặc cả ba) theo thứ tự trọng số trong Syllabus. */
export function listChapters(entries: CheatEntry[]): string[] {
  const present = new Set(entries.map((e) => e.chapter));
  return [...SYLLABUS_TOPICS.map((t) => t.name), OTHER_CHAPTER].filter((c) => present.has(c));
}

export function buildCheatEntries(
  formulas: FormulaItem[],
  hacks: MemoryHack[],
  questions: ArenaQuestion[],
  aiLayers: Record<string, QuestionLayers>
): CheatEntry[] {
  const make = (entry: Omit<CheatEntry, 'searchText'>, ...texts: (string | undefined)[]) => ({
    ...entry,
    searchText: normalizeSearchText(
      [entry.title, entry.chapter, entry.subject, entry.hackText, entry.trapText, ...texts].join(' ')
    ),
  });

  return [
    ...formulas.map((f) =>
      make(
        {
          id: f.id,
          subject: f.subject,
          chapter: resolveChapter(f.subject, `${f.topic} ${f.name}`),
          title: f.name,
          // Bẫy của công thức là kiến thức chung nên áp dụng cho cả hai kỳ thi
          tags: f.trap ? ['formula', 'trap-vsat', 'trap-thpt'] : ['formula'],
          formula: f,
          trapText: f.trap || undefined,
        },
        f.topic,
        f.formula,
        f.units,
        ...(f.entries ?? []).map((e) => `${e.label ?? ''} ${e.latex}`)
      )
    ),
    ...hacks.map((h) =>
      make({
        id: h.id,
        subject: h.subject,
        chapter:
          SYLLABUS_TOPICS.find((t) => t.hackId === h.id)?.name ??
          resolveChapter(h.subject, `${h.topic ?? ''} ${h.title} ${h.rule}`),
        title: h.title,
        tags: ['hack'],
        hack: h,
        hackText: h.rule,
      })
    ),
    ...questions.flatMap((q) => {
      const hackText = q.memoryHack || aiLayers[q.id]?.memoryHack;
      const trapText = q.trapAlert || aiLayers[q.id]?.trapAlert;
      if (!hackText && !trapText) return [];
      const tags: CheatTag[] = [];
      if (hackText) tags.push('hack');
      if (trapText) tags.push(q.exam === 'VSAT' ? 'trap-vsat' : 'trap-thpt');
      return [
        make(
          {
            id: `q-${q.id}`,
            subject: q.subject,
            chapter:
              SYLLABUS_TOPICS.find((t) => t.questionIds.includes(q.id))?.name ??
              resolveChapter(q.subject, `${q.topic} ${q.question}`),
            title: q.topic,
            tags,
            question: q,
            hackText,
            trapText,
          },
          q.question
        ),
      ];
    }),
  ];
}
