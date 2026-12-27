/** Dịch mã một đoạn gen ngắn và phân loại hậu quả đột biến điểm theo SGK Sinh học 12. */
export type DnaBase = 'A' | 'T' | 'G' | 'C';
export type RnaBase = 'A' | 'U' | 'G' | 'C';

/** Một nucleotide trên mạch gốc; `origin` là vị trí trong gen ban đầu, null nếu mới thêm. */
export interface TemplateNucleotide {
  base: DnaBase;
  origin: number | null;
}

/** Mạch gốc 3'→5'. mRNA: AUG GUG CAU GAG UGG AAA UAA */
export const ORIGINAL_TEMPLATE = 'TACCACGTACTCACCTTTATT';

const RNA_ORDER = 'UCAG';
/** Bảng mã di truyền chuẩn, thứ tự U C A G cho cả ba vị trí; * là kết thúc */
const CODE = 'FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG';
const AMINO_NAMES: Record<string, string> = {
  F: 'Phe', L: 'Leu', S: 'Ser', Y: 'Tyr', C: 'Cys', W: 'Trp', P: 'Pro', H: 'His', Q: 'Gln',
  R: 'Arg', I: 'Ile', M: 'Met', T: 'Thr', N: 'Asn', K: 'Lys', V: 'Val', A: 'Ala', D: 'Asp',
  E: 'Glu', G: 'Gly',
};
const TO_RNA: Record<DnaBase, RnaBase> = { A: 'U', T: 'A', G: 'C', C: 'G' };
const TO_TEMPLATE: Record<RnaBase, DnaBase> = { U: 'A', A: 'T', C: 'G', G: 'C' };

export const transcribe = (base: DnaBase): RnaBase => TO_RNA[base];
export const templateFor = (base: RnaBase): DnaBase => TO_TEMPLATE[base];

export function createOriginalGene(): TemplateNucleotide[] {
  return Array.from(ORIGINAL_TEMPLATE, (base, origin) => ({ base: base as DnaBase, origin }));
}

/** Tên amino acid, 'KT' cho mã kết thúc. */
export function readCodon(codon: string): string {
  const [a, b, c] = Array.from(codon, (ch) => RNA_ORDER.indexOf(ch));
  const letter = CODE[a * 16 + b * 4 + c];
  return letter === '*' ? 'KT' : AMINO_NAMES[letter];
}

export interface CodonView {
  start: number;
  codon: string;
  /** Rỗng khi bộ ba thiếu nucleotide hoặc ribosome không đọc tới */
  amino: string;
  state: 'amino' | 'stop' | 'unread';
}

export interface Translation {
  codons: CodonView[];
  peptide: string[];
  started: boolean;
  stopped: boolean;
}

export function translateGene(gene: TemplateNucleotide[]): Translation {
  const rna = gene.map((n) => TO_RNA[n.base]).join('');
  const started = rna.startsWith('AUG');
  let reading = started;
  let stopped = false;
  const peptide: string[] = [];
  const codons: CodonView[] = [];
  for (let start = 0; start < rna.length; start += 3) {
    const codon = rna.slice(start, start + 3);
    if (!reading || codon.length < 3) {
      codons.push({ start, codon, amino: '', state: 'unread' });
      continue;
    }
    const amino = readCodon(codon);
    if (amino === 'KT') {
      reading = false;
      stopped = true;
      codons.push({ start, codon, amino, state: 'stop' });
    } else {
      peptide.push(amino);
      codons.push({ start, codon, amino, state: 'amino' });
    }
  }
  return { codons, peptide, started, stopped };
}

export type MutationKind =
  | 'none'
  | 'silent'
  | 'missense'
  | 'nonsense'
  | 'frameshift'
  | 'inframe'
  | 'startLost'
  | 'stopLost';

export interface MutationReport {
  kind: MutationKind;
  substituted: number;
  inserted: number;
  deleted: number;
  /** Chênh lệch số nucleotide của gen (2 mạch) và số liên kết hydrogen so với gen ban đầu */
  nucleotideDelta: number;
  hydrogenDelta: number;
}

const hydrogenBonds = (bases: Iterable<string>) =>
  Array.from(bases).reduce((sum, b) => sum + (b === 'G' || b === 'C' ? 3 : 2), 0);

export function analyzeMutation(gene: TemplateNucleotide[]): MutationReport {
  const original = createOriginalGene();
  const before = translateGene(original);
  const after = translateGene(gene);
  const kept = new Set(gene.map((n) => n.origin));
  const inserted = gene.filter((n) => n.origin === null).length;
  const deleted = original.filter((n) => !kept.has(n.origin)).length;
  const substituted = gene.filter(
    (n) => n.origin !== null && n.base !== ORIGINAL_TEMPLATE[n.origin]
  ).length;

  const samePeptide =
    after.stopped === before.stopped && after.peptide.join() === before.peptide.join();

  let kind: MutationKind;
  if (inserted + deleted + substituted === 0) kind = 'none';
  else if (!after.started) kind = 'startLost';
  else if (samePeptide) kind = 'silent';
  else if ((inserted - deleted) % 3 !== 0) kind = 'frameshift';
  else if (after.stopped && after.peptide.length < before.peptide.length && deleted === 0)
    kind = 'nonsense';
  else if (!after.stopped) kind = 'stopLost';
  else if (inserted + deleted > 0) kind = 'inframe';
  else kind = 'missense';

  return {
    kind,
    substituted,
    inserted,
    deleted,
    nucleotideDelta: (gene.length - original.length) * 2,
    hydrogenDelta: hydrogenBonds(gene.map((n) => n.base)) - hydrogenBonds(ORIGINAL_TEMPLATE),
  };
}

export type GeneEdit =
  | { type: 'replace'; at: number; base: DnaBase }
  | { type: 'insertAfter'; at: number; base: DnaBase }
  | { type: 'delete'; at: number };

export function applyGeneEdit(gene: TemplateNucleotide[], edit: GeneEdit): TemplateNucleotide[] {
  const next = [...gene];
  if (edit.type === 'replace') next[edit.at] = { ...next[edit.at], base: edit.base };
  else if (edit.type === 'delete') next.splice(edit.at, 1);
  else next.splice(edit.at + 1, 0, { base: edit.base, origin: null });
  return next;
}
