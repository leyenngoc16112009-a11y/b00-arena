import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { Minus, Plus } from 'lucide-react';
import { SimulatorPlayer } from '../SimulatorPlayer';
import { SimChoice, SimSlider } from './SimControls';
import { ThreeStage, useSceneColors, type SceneColors, type StageLabel, type StageView } from './ThreeStage';
import { ball, rod, solid, v3 } from './sceneObjects';
import {
  ORIGINAL_TEMPLATE,
  analyzeMutation,
  applyGeneEdit,
  createOriginalGene,
  templateFor,
  transcribe,
  translateGene,
  type DnaBase,
  type GeneEdit,
  type MutationKind,
  type RnaBase,
  type TemplateNucleotide,
} from '../../utils/geneMutation';
import type { Vec3 } from '../../utils/oxyz';

interface BioMutationSimProps {
  onOpenFormulaHint: (q: string) => void;
}

const BASE_COLOR: Record<DnaBase, string> = { A: '#3FA66A', T: '#D9534A', G: '#D99A2B', C: '#4A86D8' };
const PAIR: Record<DnaBase, DnaBase> = { A: 'T', T: 'A', G: 'C', C: 'G' };
const DNA_BASES: DnaBase[] = ['A', 'T', 'G', 'C'];
const RNA_BASES: RnaBase[] = ['A', 'U', 'G', 'C'];
const MIN_LENGTH = 12;
const MAX_LENGTH = 30;

const PRESETS: { label: string; edit: GeneEdit | null }[] = [
  { label: 'Gen ban đầu', edit: null },
  { label: 'Đồng nghĩa', edit: { type: 'replace', at: 11, base: 'T' } },
  { label: 'Sai nghĩa', edit: { type: 'replace', at: 10, base: 'A' } },
  { label: 'Vô nghĩa', edit: { type: 'replace', at: 14, base: 'T' } },
  { label: 'Dịch khung', edit: { type: 'delete', at: 3 } },
];

const geneOf = (preset: number) => {
  const { edit } = PRESETS[preset];
  return edit ? applyGeneEdit(createOriginalGene(), edit) : createOriginalGene();
};

const RESULT: Record<MutationKind, { name: string; desc: string; tone: 'teal' | 'amber' | 'rose' }> = {
  none: { name: 'Chưa đột biến', tone: 'teal', desc: 'Chạm một nucleotide rồi chọn base mới, thêm hoặc bớt để xem ngay chuỗi polypeptide thay đổi thế nào.' },
  silent: { name: 'Đồng nghĩa', tone: 'teal', desc: 'Trình tự gen đổi nhưng chuỗi polypeptide giữ nguyên, do mã di truyền có tính thoái hóa: nhiều bộ ba cùng mã hóa một amino acid.' },
  missense: { name: 'Sai nghĩa', tone: 'amber', desc: 'Bộ ba mới mã hóa amino acid khác. Số amino acid không đổi, chức năng protein có thể thay đổi nhiều hoặc ít tùy vị trí.' },
  nonsense: { name: 'Vô nghĩa', tone: 'rose', desc: 'Một bộ ba mã hóa amino acid trở thành mã kết thúc, dịch mã dừng sớm nên chuỗi polypeptide ngắn lại.' },
  frameshift: { name: 'Dịch khung', tone: 'rose', desc: 'Thêm hoặc mất số nucleotide không chia hết cho 3 làm khung đọc lệch từ vị trí đột biến trở về sau, hầu hết các bộ ba phía sau bị đổi.' },
  inframe: { name: 'Thêm/mất nhưng giữ khung đọc', tone: 'amber', desc: 'Tổng số nucleotide thêm và mất chia hết cho 3 nên khung đọc trở lại đúng, chỉ các amino acid quanh vị trí đột biến thay đổi.' },
  startLost: { name: 'Mất mã mở đầu', tone: 'rose', desc: 'Bộ ba AUG mở đầu bị hỏng nên đoạn này không được dịch mã từ vị trí bình thường.' },
  stopLost: { name: 'Mất mã kết thúc', tone: 'rose', desc: 'Không còn mã kết thúc trong đoạn này, ribosome đọc tiếp và chuỗi polypeptide dài hơn bình thường.' },
};

const VIEWS: StageView[] = [
  { label: 'Phối cảnh', position: [1.8, 2.3, 9.6] },
  { label: 'Nhìn ngang', position: [0, 0, 10] },
  { label: 'Dọc trục', position: [10, 0.4, 0.4] },
];

const RISE = 0.42;
/** B-DNA: xoắn phải, 10 cặp nucleotide mỗi vòng */
const TURN = (2 * Math.PI) / 10;
/** Hai mạch lệch nhau chưa tới nửa vòng nên có rãnh lớn và rãnh nhỏ */
const STRAND_OFFSET = 2.5;

function buildHelix(gene: TemplateNucleotide[], selected: number, colors: SceneColors) {
  const content = new THREE.Group();
  const labels: StageLabel[] = [];
  const x0 = (-(gene.length - 1) * RISE) / 2;
  const at = (i: number, offset: number, r = 1.15): Vec3 => [
    x0 + i * RISE,
    Math.cos(i * TURN + offset) * r,
    Math.sin(i * TURN + offset) * r,
  ];
  [0, STRAND_OFFSET].forEach((offset, strand) => {
    const points = Array.from({ length: (gene.length - 1) * 4 + 1 }, (_, k) => v3(at(k / 4, offset)));
    content.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 2, 0.085, 10),
        solid(strand === 0 ? colors.bio : colors.muted)
      )
    );
  });
  gene.forEach((nu, i) => {
    const a = at(i, 0);
    const b = at(i, STRAND_OFFSET);
    const mid: Vec3 = [a[0], (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const changed = nu.origin === null || nu.base !== ORIGINAL_TEMPLATE[nu.origin];
    const radius = i === selected ? 0.13 : 0.075;
    content.add(rod(a, mid, radius, solid(BASE_COLOR[nu.base])));
    content.add(rod(mid, b, radius, solid(BASE_COLOR[PAIR[nu.base]])));
    if (changed) content.add(ball(a, 0.2, solid(colors.warn)));
    if (i === selected || changed) {
      labels.push({
        id: `n${i}`,
        text: `${i + 1}: ${nu.base}–${PAIR[nu.base]}`,
        at: at(i, 0, 1.75),
        tone: changed ? 'text-warn-ink' : 'text-ink',
      });
    }
  });
  const last = gene.length - 1;
  labels.push(
    { id: 's3', text: "3′", at: at(-1.2, 0), tone: 'text-bio-ink' },
    { id: 's5', text: "5′", at: at(last + 1.2, 0), tone: 'text-bio-ink' }
  );
  return { content, labels };
}

export const BioMutationSim: React.FC<BioMutationSimProps> = ({ onOpenFormulaHint }) => {
  const [preset, setPreset] = useState(0);
  const [gene, setGene] = useState<TemplateNucleotide[]>(createOriginalGene);
  const [selected, setSelected] = useState(9);
  const [strand, setStrand] = useState<'dna' | 'mrna'>('dna');
  const [isPlaying, setIsPlaying] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const colors = useSceneColors();

  const openPreset = (next: number) => {
    const index = (next + PRESETS.length) % PRESETS.length;
    setPreset(index);
    setGene(geneOf(index));
    const { edit } = PRESETS[index];
    if (edit) setSelected(edit.at);
  };

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setTimeout(() => openPreset(preset + 1), 3600);
    return () => window.clearTimeout(id);
  }, [isPlaying, preset]);

  const report = useMemo(() => analyzeMutation(gene), [gene]);
  const translation = useMemo(() => translateGene(gene), [gene]);
  const original = useMemo(() => translateGene(createOriginalGene()), []);
  const scene = useMemo(() => buildHelix(gene, selected, colors), [gene, selected, colors]);
  const result = RESULT[report.kind];
  const current = gene[selected];

  const edit = (change: GeneEdit) => {
    setIsPlaying(false);
    const next = applyGeneEdit(gene, change);
    setGene(next);
    setSelected((s) => Math.min(next.length - 1, change.type === 'insertAfter' ? s + 1 : s));
  };

  const edits = report.substituted + report.inserted + report.deleted;
  const isPreset = JSON.stringify(gene) === JSON.stringify(geneOf(preset));
  const signedCount = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

  return (
    <SimulatorPlayer
      subject="Sinh học"
      title="Đột biến điểm: sửa bộ ba, xem hậu quả trên polypeptide"
      equation="Mạch gốc 3′→5′, phiên mã thành mRNA 5′→3′, dịch mã thành polypeptide"
      stepIndex={preset}
      totalSteps={PRESETS.length}
      stepLabel={isPreset ? `Ví dụ ${preset + 1}: ${PRESETS[preset].label}` : `Bạn đang tự sửa gen: ${result.name}`}
      stepDescription={result.desc}
      isPlaying={isPlaying}
      onTogglePlay={() => setIsPlaying((p) => !p)}
      onStepForward={() => {
        setIsPlaying(false);
        openPreset(preset + 1);
      }}
      onStepBack={() => {
        setIsPlaying(false);
        openPreset(preset - 1);
      }}
      onSeek={(next) => {
        setIsPlaying(false);
        openPreset(next);
      }}
      onReset={() => {
        setIsPlaying(false);
        openPreset(0);
        setSelected(9);
        setStrand('dna');
        setResetKey((k) => k + 1);
      }}
      formulaHintQuery="Đột biến"
      onOpenFormulaHint={onOpenFormulaHint}
      metrics={[
        { label: 'Loại đột biến', value: result.name, tone: result.tone },
        { label: 'Số amino acid', value: `${original.peptide.length} → ${translation.peptide.length}`, tone: translation.peptide.length === original.peptide.length ? 'default' : 'rose' },
        { label: 'Số nucleotide của gen', value: signedCount(report.nucleotideDelta), tone: 'amber' },
        { label: 'Số liên kết hydrogen', value: signedCount(report.hydrogenDelta), tone: 'amber' },
      ]}
      examTrap="Mất hoặc thêm 1 cặp nucleotide chưa chắc nguy hiểm hơn thay thế: hậu quả phụ thuộc vị trí, càng gần mã mở đầu thì càng nhiều bộ ba bị đổi. Mạch gốc đọc theo chiều 3′→5′ nên đừng tra bảng mã trực tiếp trên mạch gốc, phải đổi sang mRNA 5′→3′ trước. Thay A–T bằng G–C làm tăng 1 liên kết hydrogen nhưng chiều dài gen không đổi."
      controls={
        <div className="space-y-4">
          <SimSlider
            label="Vị trí nucleotide đang chọn"
            display={`${selected + 1}/${gene.length}`}
            value={selected + 1}
            min={1}
            max={gene.length}
            step={1}
            onChange={(v) => setSelected(v - 1)}
          />
          <SimChoice
            label="Nhập base theo"
            options={[
              { id: 'dna', label: 'Mạch gốc DNA' },
              { id: 'mrna', label: 'mRNA' },
            ]}
            value={strand}
            onChange={setStrand}
          />
          {strand === 'dna' ? (
            <SimChoice
              label={`Thay base mạch gốc ở vị trí ${selected + 1}`}
              columns={4}
              options={DNA_BASES.map((b) => ({ id: b, label: b }))}
              value={current.base}
              onChange={(base) => edit({ type: 'replace', at: selected, base })}
            />
          ) : (
            <SimChoice
              label={`Chọn base mRNA ở vị trí ${selected + 1}, mạch gốc đổi theo bổ sung`}
              columns={4}
              options={RNA_BASES.map((b) => ({ id: b, label: b }))}
              value={transcribe(current.base)}
              onChange={(base) => edit({ type: 'replace', at: selected, base: templateFor(base) })}
            />
          )}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={gene.length >= MAX_LENGTH}
              onClick={() => edit({ type: 'insertAfter', at: selected, base: 'A' })}
              className="nb-btn nb-btn-soft px-2 text-xs disabled:opacity-50"
            >
              <Plus className="w-4 h-4 shrink-0" />
              Thêm 1 cặp sau
            </button>
            <button
              type="button"
              disabled={gene.length <= MIN_LENGTH}
              onClick={() => edit({ type: 'delete', at: selected })}
              className="nb-btn nb-btn-soft px-2 text-xs disabled:opacity-50"
            >
              <Minus className="w-4 h-4 shrink-0" />
              Mất cặp này
            </button>
          </div>
          {edits > 1 && (
            <p className="text-xs text-warn-ink">
              Gen đang có {edits} thay đổi. Đột biến điểm chỉ liên quan tới một cặp nucleotide.
            </p>
          )}
        </div>
      }
    >
      <ThreeStage
        ariaLabel="Chuỗi xoắn kép DNA"
        content={scene.content}
        labels={scene.labels}
        views={VIEWS}
        resetKey={resetKey}
      />

      <div className="mt-4 space-y-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-ink-muted">
          <span>Hàng trên: mạch gốc 3′→5′</span>
          <span>Hàng dưới: mRNA 5′→3′</span>
          {DNA_BASES.map((b) => (
            <span key={b} className="inline-flex items-center gap-1 font-mono">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: BASE_COLOR[b] }} />
              {b}
            </span>
          ))}
        </div>
        <ol className="flex flex-wrap gap-2" aria-label="Các bộ ba của gen">
          {translation.codons.map((codon, index) => {
            const before = original.codons[index];
            const changed = codon.amino !== (before?.amino ?? '') || codon.state !== before?.state;
            return (
              <li key={codon.start} className="rounded-lg border border-line bg-surface overflow-hidden">
                <div className="flex">
                  {Array.from(codon.codon, (rna, k) => {
                    const i = codon.start + k;
                    const nu = gene[i];
                    const mutated = nu.origin === null || nu.base !== ORIGINAL_TEMPLATE[nu.origin];
                    return (
                      <button
                        key={i}
                        type="button"
                        aria-pressed={i === selected}
                        aria-label={`Vị trí ${i + 1}: mạch gốc ${nu.base}, mRNA ${rna}${mutated ? ', đã đột biến' : ''}`}
                        onClick={() => {
                          setIsPlaying(false);
                          setSelected(i);
                        }}
                        className={`w-11 py-1.5 font-mono text-sm font-semibold cursor-pointer border-b-[3px] ${
                          i === selected
                            ? 'bg-selected text-primary-ink'
                            : mutated
                              ? 'bg-warn-soft text-warn-ink'
                              : 'text-ink hover:bg-sunken'
                        }`}
                        style={{ borderBottomColor: BASE_COLOR[nu.base] }}
                      >
                        <span className="block">{nu.base}</span>
                        <span className="block text-ink-muted">{rna}</span>
                      </button>
                    );
                  })}
                </div>
                <div
                  className={`px-2 py-1.5 text-center text-xs font-semibold ${
                    codon.state === 'unread'
                      ? 'text-ink-muted'
                      : codon.state === 'stop'
                        ? 'bg-danger-soft text-danger-ink'
                        : changed
                          ? 'bg-warn-soft text-warn-ink'
                          : 'text-ink'
                  }`}
                >
                  {codon.state === 'unread' ? 'Không dịch' : codon.state === 'stop' ? 'Kết thúc' : codon.amino}
                </div>
              </li>
            );
          })}
        </ol>
        <p className="text-xs text-ink">
          <span className="font-semibold">Polypeptide:</span>{' '}
          <span className="font-mono">
            {translation.peptide.length > 0 ? translation.peptide.join(' – ') : 'không tạo thành'}
          </span>
          {translation.started && !translation.stopped && ' … (chưa gặp mã kết thúc trong đoạn này)'}
        </p>
      </div>
    </SimulatorPlayer>
  );
};
