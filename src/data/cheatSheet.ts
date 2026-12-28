import type { ArenaQuestion, B00Subject, FormulaItem, MemoryHack, QuestionLayers } from '../types/b00';
import { normalizeSearchText } from '../utils/textHelpers';
import { SYLLABUS_TOPICS, type SyllabusTopic } from './syllabus';

export type CheatTag = 'formula' | 'hack' | 'trap-vsat' | 'trap-thpt' | 'theory' | 'lesson';

export const CHEAT_TAGS: { id: CheatTag; label: string }[] = [
  { id: 'formula', label: '#CôngThức' },
  { id: 'theory', label: '#LýThuyết' },
  { id: 'hack', label: '#HackNhớ' },
  { id: 'trap-vsat', label: '#BẫyVSAT' },
  { id: 'trap-thpt', label: '#BẫyTHPTQG' },
  { id: 'lesson', label: '#RútKinhNghiệm' },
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
  'bio-molecular': /dna|adn|rna|phien ma|dich ma|phan tu|tai to hop|cong nghe gen|nucleotit|nucleotide|ma di truyen/,
  'bio-ecology': /sinh thai|moi truong|quan xa|chuoi thuc an|luoi thuc an|bac dinh duong/,
  'bio-physiology': /sinh ly|than kinh|synapse|bai tiet|tuan hoan|he mach|ho hap|noi moi|quang hop|tieu hoa|mien dich|hormone/,
  'bio-evolution': /tien hoa|chon loc tu nhien/,
  'bio-mutation': /dot bien/,
  'bio-population': /quan the|hardy/,
};

function matchTopic(subject: B00Subject, text: string): SyllabusTopic | null {
  const normalized = `${normalizeSearchText(text)} `;
  const id = Object.keys(CHAPTER_KEYWORDS).find(
    (key) =>
      CHAPTER_KEYWORDS[key].test(normalized) &&
      SYLLABUS_TOPICS.some((t) => t.id === key && t.subject === subject)
  );
  return SYLLABUS_TOPICS.find((t) => t.id === id) ?? null;
}

function resolveChapter(subject: B00Subject, text: string): string {
  return matchTopic(subject, text)?.name ?? OTHER_CHAPTER;
}

/** Tên chương có sẵn trong Hub: đúng tên, rồi từ khóa trong tên chương, rồi trong nội dung. */
export function resolveHubChapter(subject: B00Subject, chapter: string, content: string): string {
  const key = normalizeSearchText(chapter);
  return (
    SYLLABUS_TOPICS.find((t) => t.subject === subject && normalizeSearchText(t.name) === key) ??
    matchTopic(subject, chapter) ??
    matchTopic(subject, content)
  )?.name ?? OTHER_CHAPTER;
}

const HACK_TAGS: Record<NonNullable<MemoryHack['kind']>, CheatTag[]> = {
  lesson: ['lesson'],
  theory: ['theory'],
  trap: ['trap-vsat', 'trap-thpt'],
};

/** Chuyên đề Syllabus của một câu hỏi: tên chương đáng tin hơn chữ trong đề nên xét trước. */
export function findQuestionTopic(q: ArenaQuestion): SyllabusTopic | null {
  return (
    SYLLABUS_TOPICS.find((t) => t.questionIds.includes(q.id)) ??
    matchTopic(q.subject, q.topic) ??
    matchTopic(
      q.subject,
      [q.question, q.passage, ...(q.statements ?? []).map((s) => s.text), q.theoryCore].join(' ')
    )
  );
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
          SYLLABUS_TOPICS.find((t) => t.hackId === h.id || t.name === h.topic)?.name ??
          (h.topic === OTHER_CHAPTER
            ? OTHER_CHAPTER
            : resolveChapter(h.subject, `${h.topic ?? ''} ${h.title} ${h.rule}`)),
        title: h.title,
        tags: h.kind ? HACK_TAGS[h.kind] : ['hack'],
        hack: h,
        ...(h.kind === 'trap' ? { trapText: h.rule } : { hackText: h.rule }),
      })
    ),
    ...questions.flatMap((q) => {
      if (q.knowledgeCurated) return [];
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
            chapter: findQuestionTopic(q)?.name ?? OTHER_CHAPTER,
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
