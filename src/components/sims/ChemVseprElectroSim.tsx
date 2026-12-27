import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { SimulatorPlayer, type SimMetric } from '../SimulatorPlayer';
import { SimChoice, SimSlider } from './SimControls';
import { ThreeStage, useSceneColors, type SceneColors, type StageLabel, type StageView } from './ThreeStage';
import { angleArc, arrow, ball, glassy, rod, solid, v3 } from './sceneObjects';
import {
  ATOM_STYLE,
  FARADAY,
  GALVANIC_CELLS,
  MOLAR_VOLUME_DKC,
  VSEPR_MOLECULES,
  type GalvanicCell,
  type VseprMolecule,
} from '../../data/chem3dData';
import { add, cross, dot, formatVi, norm, scale, type Vec3 } from '../../utils/oxyz';

interface ChemVseprElectroSimProps {
  onOpenFormulaHint: (q: string) => void;
}

type Mode = 'vsepr' | 'galvanic' | 'electrolysis';

const MODES: { id: Mode; label: string }[] = [
  { id: 'vsepr', label: 'Hình học VSEPR' },
  { id: 'galvanic', label: 'Pin điện hóa' },
  { id: 'electrolysis', label: 'Điện phân' },
];

interface BuiltScene {
  content: THREE.Group;
  labels: StageLabel[];
}

/* ---------- VSEPR ---------- */

const VSEPR_VIEWS: StageView[] = [
  { label: 'Phối cảnh', position: [2.9, 1.6, 5.3] },
  { label: 'Chính diện', position: [0, 0, 6.3] },
  { label: 'Từ trên xuống', position: [0, 6.3, 0.02] },
];

const BOND_LENGTH = 1.5;
/** Vàng hổ phách cho cặp electron riêng và cầu muối, đọc được ở cả hai nền */
const AMBER = '#E8A93A';

function buildMolecule(mol: VseprMolecule, step: number, colors: SceneColors): BuiltScene {
  const content = new THREE.Group();
  const labels: StageLabel[] = [];
  const central = ATOM_STYLE[mol.central];
  const ligand = ATOM_STYLE[mol.ligand];
  const showPairs = step <= 1;

  content.add(ball([0, 0, 0], central.radius, solid(central.color)));
  labels.push({ id: 'central', text: mol.central, at: [0, 0, 0] });

  const bondNormal: Vec3 = [0, 0, 1];
  mol.bonds.forEach((dir, i) => {
    const end = scale(dir, BOND_LENGTH);
    content.add(ball(end, ligand.radius, solid(ligand.color)));
    if (mol.bondOrder === 2) {
      const side = cross(dir, bondNormal);
      [-0.11, 0.11].forEach((k) => {
        const shift = scale(side, k / norm(side));
        content.add(rod(shift, add(end, shift), 0.055, solid(colors.muted)));
      });
    } else {
      content.add(rod([0, 0, 0], end, 0.08, solid(colors.muted)));
    }
    labels.push({ id: `x${i}`, text: mol.ligand, at: scale(dir, BOND_LENGTH + 0.12 + ligand.radius) });
  });

  if (showPairs) {
    mol.lonePairs.forEach((dir, i) => {
      const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.42, 28, 18), glassy(AMBER, 0.5));
      lobe.scale.set(1, 1.5, 1);
      lobe.position.copy(v3(scale(dir, 0.92)));
      lobe.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v3(dir).normalize());
      content.add(lobe);
      const side = cross(dir, Math.abs(dir[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0]);
      [-0.13, 0.13].forEach((k) =>
        content.add(ball(add(scale(dir, 1.05), scale(side, k / norm(side))), 0.06, solid(colors.warn)))
      );
      labels.push({ id: `e${i}`, text: 'Cặp e riêng', at: scale(dir, 1.75), tone: 'text-warn-ink' });
    });
  }

  if (step === 2) {
    // Cặp liên kết kề nhau có góc nhỏ nhất
    let best: [Vec3, Vec3] = [mol.bonds[0], mol.bonds[1]];
    mol.bonds.forEach((a, i) =>
      mol.bonds.slice(i + 1).forEach((b) => {
        if (dot(a, b) > dot(best[0], best[1]) + 1e-6) best = [a, b];
      })
    );
    const arc = angleArc([0, 0, 0], best[0], best[1], 0.85, 0.03, solid(colors.danger));
    content.add(arc.mesh);
    labels.push({
      id: 'angle',
      text: mol.id === 'pcl5' ? '90°' : mol.angle,
      at: scale(arc.mid, 1.5),
      tone: 'text-danger-ink',
    });
  }

  if (step === 3) {
    if (mol.dipole) {
      const from = scale(mol.dipole, -1);
      content.add(
        arrow(add(scale(from, 0.9), [0, 0, 0.75]), add(scale(from, -0.9), [0, 0, 0.75]), 0.06, solid(colors.danger))
      );
      labels.push({
        id: 'mu',
        text: '$\\vec\\mu \\neq \\vec 0$',
        at: add(scale(mol.dipole, 1.15), [0, 0, 0.75]),
        tone: 'text-danger-ink',
      });
    } else {
      labels.push({ id: 'mu', text: '$\\vec\\mu = \\vec 0$', at: [0, -0.75, 0.6], tone: 'text-primary-ink' });
    }
  }
  return { content, labels };
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function vseprSteps(mol: VseprMolecule): { label: string; desc: string }[] {
  const bonding = mol.bonds.length;
  const lone = mol.lonePairs.length;
  return [
    {
      label: 'Bước 1: Đếm cặp electron quanh nguyên tử trung tâm',
      desc: `${mol.central} có ${mol.valence} electron hóa trị, tạo ${bonding} liên kết ${mol.bondOrder === 2 ? 'đôi ' : ''}với ${mol.ligand}, còn ${lone} cặp electron riêng. Công thức VSEPR là $${mol.type}$. ${mol.bondOrder === 2 ? 'Mỗi liên kết đôi chỉ tính là một vùng electron.' : ''}`,
    },
    {
      label: 'Bước 2: Các vùng electron đẩy nhau ra xa nhất',
      desc: `${bonding + lone} vùng electron sắp xếp theo dạng ${lowerFirst(mol.electronShape)}, ứng với lai hóa ${mol.hybrid}. ${lone > 0 ? 'Cặp electron riêng chiếm không gian rộng hơn nên ép góc liên kết nhỏ lại.' : 'Không có cặp electron riêng nên góc liên kết giữ giá trị lí tưởng.'}`,
    },
    {
      label: 'Bước 3: Gọi tên hình dạng phân tử',
      desc: `Chỉ nhìn vị trí các nguyên tử, bỏ qua cặp electron riêng: phân tử dạng ${lowerFirst(mol.shape)}, góc liên kết ${mol.angle}.`,
    },
    { label: 'Bước 4: Xét độ phân cực của phân tử', desc: mol.polarNote },
  ];
}

/* ---------- Pin điện hóa và điện phân ---------- */

/** Thế điện cực luôn ghi đủ 2 chữ số thập phân. */
const volts = (e: number) => e.toFixed(2).replace('.', ',').replace('-', '−');

const CELL_VIEWS: StageView[] = [
  { label: 'Phối cảnh', position: [2.2, 3, 11.4] },
  { label: 'Chính diện', position: [0, 0.6, 11.8] },
  { label: 'Từ trên xuống', position: [0, 12, 0.02] },
];

type Flow = 'anode' | 'electron' | 'ion' | 'cathode';
/** Dòng hạt được nhấn ở từng bước; bước đầu hiện tất cả */
const FOCUS: (Flow | null)[] = [null, 'anode', 'electron', 'ion', 'cathode'];

interface Stream {
  flow: Flow;
  path: Vec3[];
  color: string;
  radius: number;
  count: number;
  /** Vị trí mũi tên chỉ chiều trên đường đi, 0 đến 1 */
  arrowAt?: number;
}

/** Hạt chạy dọc đường đi, kèm mũi tên chỉ chiều để đọc được cả khi đứng yên. */
function addStreams(content: THREE.Group, streams: Stream[], step: number, speed: number) {
  const ticks = streams.map((stream) => {
    const active = FOCUS[step] === null || FOCUS[step] === stream.flow;
    const material = solid(stream.color, active ? {} : { transparent: true, opacity: 0.18, depthWrite: false });
    const curve = new THREE.CatmullRomCurve3(stream.path.map(v3), false, 'catmullrom', 0.1);
    const dots = Array.from({ length: stream.count }, () => {
      const dot3 = ball([0, 0, 0], stream.radius, material);
      content.add(dot3);
      return dot3;
    });
    const { arrowAt = 0.52 } = stream;
    const at = curve.getPointAt(arrowAt);
    const tangent = curve.getTangentAt(arrowAt);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(stream.radius * 1.9, stream.radius * 4.6, 18), material);
    cone.position.copy(at);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    content.add(cone);
    return (t: number) =>
      dots.forEach((d, i) => {
        const u = (i / stream.count + t * speed) % 1;
        d.position.copy(curve.getPointAt(u));
        // Nhường chỗ cho mũi tên
        d.visible = Math.abs(u - arrowAt) > 0.05;
      });
  });
  content.userData.tick = (t: number) => ticks.forEach((tick) => tick(t));
}

function beaker(content: THREE.Group, x: number, radius: number, solution: string, colors: SceneColors) {
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, 2.9, 48, 1, true),
    glassy(colors.line, 0.16)
  );
  glass.position.set(x, -0.35, 0);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.03, 10, 64), solid(colors.line));
  rim.rotation.x = Math.PI / 2;
  rim.position.set(x, 1.1, 0);
  const base = rim.clone();
  base.geometry = rim.geometry.clone();
  base.position.y = -1.8;
  const liquid = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.96, radius * 0.96, 2.2, 48),
    glassy(solution, 0.38)
  );
  liquid.position.set(x, -0.68, 0);
  content.add(glass, rim, base, liquid);
}

function plate(content: THREE.Group, x: number, color: string, width: number, height = 3.4) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, 0.7),
    solid(color, { metalness: 0.45, roughness: 0.4 })
  );
  mesh.position.set(x, 1.9 - height / 2, 0);
  content.add(mesh);
}

function wire(content: THREE.Group, path: Vec3[], colors: SceneColors) {
  const curve = new THREE.CatmullRomCurve3(path.map(v3), false, 'catmullrom', 0.1);
  content.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 60, 0.035, 8), solid(colors.ink)));
}

/** Độ dày điện cực thay đổi theo độ tiến triển (0 đến 1), phóng đại để nhìn thấy. */
const wear = (progress: number) => 0.24 * progress;

function buildGalvanic(cell: GalvanicCell, step: number, progress: number, speed: number, colors: SceneColors): BuiltScene {
  const content = new THREE.Group();
  beaker(content, -2.3, 1.45, cell.anode.solutionColor, colors);
  beaker(content, 2.3, 1.45, cell.cathode.solutionColor, colors);
  plate(content, -2.9, cell.anode.metalColor, 0.36 - wear(progress));
  plate(content, 2.9, cell.cathode.metalColor, 0.2 + wear(progress));

  const outer: Vec3[] = [[-2.9, 1.9, 0], [-2.9, 3.1, 0], [0, 3.1, 0], [2.9, 3.1, 0], [2.9, 1.9, 0]];
  wire(content, outer, colors);
  const meter = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.3, 40), solid(colors.line));
  meter.rotation.x = Math.PI / 2;
  meter.position.set(0, 3.1, 0);
  content.add(meter);

  const bridge: Vec3[] = [[-1.5, -0.9, 0], [-1.5, 1.35, 0], [0, 1.75, 0], [1.5, 1.35, 0], [1.5, -0.9, 0]];
  content.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bridge.map(v3), false, 'catmullrom', 0.3), 70, 0.27, 18),
      glassy(AMBER, 0.32)
    )
  );
  const lane = (z: number, reverse: boolean) => {
    const path = bridge.map((p): Vec3 => [p[0], p[1], z]);
    return reverse ? path.reverse() : path;
  };

  addStreams(
    content,
    [
      { flow: 'electron', path: outer, color: colors.primary, radius: 0.1, count: 16, arrowAt: 0.3 },
      { flow: 'anode', path: [[-2.7, -0.4, 0.2], [-2.3, -0.7, 0.4], [-1.95, -1.3, 0.5]], color: cell.anode.metalColor, radius: 0.12, count: 4 },
      { flow: 'cathode', path: [[1.9, -1.3, 0.5], [2.3, -0.7, 0.4], [2.75, -0.4, 0.2]], color: cell.cathode.metalColor, radius: 0.12, count: 4 },
      { flow: 'ion', path: lane(0.12, false), color: colors.math, radius: 0.085, count: 9, arrowAt: 0.62 },
      { flow: 'ion', path: lane(-0.12, true), color: colors.chem, radius: 0.085, count: 9, arrowAt: 0.62 },
    ],
    step,
    speed
  );

  return {
    content,
    labels: [
      { id: 'an', text: `${cell.anode.metal} (−) Anode`, at: [-3.3, 2.35, 0], tone: 'text-primary-ink' },
      { id: 'ca', text: `${cell.cathode.metal} (+) Cathode`, at: [3.3, 2.35, 0], tone: 'text-danger-ink' },
      { id: 'e', text: '$e^-$', at: [-1.5, 3.45, 0], tone: 'text-primary-ink' },
      { id: 'v', text: `${volts(cell.cathode.e0 - cell.anode.e0)} V`, at: [0, 3.1, 0.2] },
      { id: 'ion-an', text: `$${cell.anode.ionTex}$`, at: [-2.3, -1.45, 0.9] },
      { id: 'ion-ca', text: `$${cell.cathode.ionTex}$`, at: [2.3, -1.45, 0.9] },
      { id: 'k', text: '$\\mathrm{K^+} \\rightarrow$', at: [0.95, 2.2, 0], tone: 'text-math-ink' },
      { id: 'a', text: `$\\leftarrow ${cell.bridgeAnionTex}$`, at: [-0.95, 2.2, 0], tone: 'text-chem-ink' },
    ],
  };
}

function buildElectrolysis(step: number, progress: number, speed: number, colors: SceneColors): BuiltScene {
  const content = new THREE.Group();
  const graphite = '#4B5563';
  beaker(content, 0, 2.5, '#4FB6B0', colors);
  plate(content, -1.5, graphite, 0.26);
  plate(content, 1.5, graphite, 0.26);
  // Lớp Cu bám ở phần cathode ngập trong dung dịch
  if (progress > 0) {
    const coat = new THREE.Mesh(
      new THREE.BoxGeometry(0.28 + wear(progress), 1.85, 0.76),
      solid('#C2703D', { metalness: 0.45, roughness: 0.45 })
    );
    coat.position.set(-1.5, -0.55, 0);
    content.add(coat);
  }
  const battery = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.6, 0.6), solid(colors.muted));
  battery.position.set(0, 3.1, 0);
  content.add(battery);
  const toCathode: Vec3[] = [[-0.85, 3.1, 0], [-1.5, 3.1, 0], [-1.5, 1.9, 0]];
  const fromAnode: Vec3[] = [[1.5, 1.9, 0], [1.5, 3.1, 0], [0.85, 3.1, 0]];
  wire(content, toCathode, colors);
  wire(content, fromAnode, colors);

  addStreams(
    content,
    [
      { flow: 'electron', path: toCathode, color: colors.primary, radius: 0.1, count: 6 },
      { flow: 'electron', path: fromAnode, color: colors.primary, radius: 0.1, count: 6 },
      { flow: 'ion', path: [[0.7, -1.3, 0.5], [-0.3, -1.1, 0.6], [-1.3, -0.9, 0.35]], color: '#2B7FCB', radius: 0.12, count: 5 },
      { flow: 'ion', path: [[-0.7, -0.1, 0.5], [0.3, -0.2, 0.6], [1.3, -0.4, 0.35]], color: colors.chem, radius: 0.12, count: 5 },
      { flow: 'cathode', path: [[-2.15, -1.2, 0.3], [-1.95, -0.8, 0.3], [-1.68, -0.5, 0.2]], color: '#C2703D', radius: 0.1, count: 3 },
      { flow: 'anode', path: [[1.8, -1.1, 0.2], [1.95, -0.2, 0.25], [1.9, 0.9, 0.2]], color: '#B7C94A', radius: 0.11, count: 6 },
    ],
    step,
    speed
  );

  return {
    content,
    labels: [
      { id: 'ca', text: 'Cathode (−)', at: [-2.35, 2.2, 0], tone: 'text-primary-ink' },
      { id: 'an', text: 'Anode (+)', at: [2.35, 2.2, 0], tone: 'text-danger-ink' },
      { id: 'src', text: 'Nguồn (−) · (+)', at: [0, 3.65, 0] },
      { id: 'e1', text: '$e^-$', at: [-1.95, 2.8, 0], tone: 'text-primary-ink' },
      { id: 'e2', text: '$e^-$', at: [1.95, 2.8, 0], tone: 'text-primary-ink' },
      { id: 'cu', text: '$\\leftarrow \\mathrm{Cu^{2+}}$', at: [0, -1.5, 0.8] },
      { id: 'cl', text: '$\\mathrm{Cl^-} \\rightarrow$', at: [0, 0.2, 0.8], tone: 'text-chem-ink' },
      { id: 'gas', text: '$\\mathrm{Cl_2}\\uparrow$', at: [2.0, 1.35, 0.2] },
    ],
  };
}

function galvanicSteps(cell: GalvanicCell): { label: string; desc: string }[] {
  const { anode, cathode } = cell;
  const electrons = (n: number) => (n > 1 ? `${n}e` : 'e');
  return [
    { label: 'Bước 1: Xác định hai điện cực', desc: `${anode.metal} có thế điện cực chuẩn nhỏ hơn (${volts(anode.e0)} V so với ${volts(cathode.e0)} V) nên là anode, cực âm. ${cathode.metal} là cathode, cực dương.` },
    { label: 'Bước 2: Oxi hóa ở anode', desc: `$\\mathrm{${anode.metal}} \\rightarrow ${anode.ionTex} + \\mathrm{${electrons(anode.charge)}}$. Thanh ${anode.metal} mòn dần, ion đi vào dung dịch.` },
    { label: 'Bước 3: Electron chạy ở mạch ngoài', desc: `Electron đi từ ${anode.metal} (−) qua dây dẫn sang ${cathode.metal} (+). Chiều dòng điện quy ước ngược lại. Electron không đi qua dung dịch hay cầu muối.` },
    { label: 'Bước 4: Ion di chuyển trong cầu muối', desc: `Cation $\\mathrm{K^+}$ đi về phía cathode, anion $${cell.bridgeAnionTex}$ đi về phía anode để giữ hai dung dịch trung hòa điện.${cell.bridgeSalt === 'KCl' ? '' : ' Ở đây dùng KNO₃ vì KCl tạo kết tủa AgCl.'}` },
    { label: 'Bước 5: Khử ở cathode', desc: `$${cathode.ionTex} + \\mathrm{${electrons(cathode.charge)}} \\rightarrow \\mathrm{${cathode.metal}}$. Kim loại bám lên thanh ${cathode.metal} nên thanh dày lên.` },
  ];
}

const ELECTROLYSIS_STEPS = [
  { label: 'Bước 1: Xác định hai điện cực', desc: 'Nguồn điện một chiều quyết định dấu: cathode nối với cực âm, anode nối với cực dương. Dung dịch $\\mathrm{CuCl_2}$, điện cực graphite trơ.' },
  { label: 'Bước 2: Oxi hóa ở anode', desc: '$\\mathrm{2Cl^- \\rightarrow Cl_2 + 2e}$. Khí $\\mathrm{Cl_2}$ màu vàng lục thoát ra ở anode.' },
  { label: 'Bước 3: Electron chạy ở mạch ngoài', desc: 'Nguồn đẩy electron từ cực âm sang cathode và hút electron từ anode về cực dương. Trong dung dịch không có electron tự do.' },
  { label: 'Bước 4: Ion di chuyển trong dung dịch', desc: 'Cation $\\mathrm{Cu^{2+}}$ đi về cathode, anion $\\mathrm{Cl^-}$ đi về anode.' },
  { label: 'Bước 5: Khử ở cathode', desc: '$\\mathrm{Cu^{2+} + 2e \\rightarrow Cu}$. Lớp đồng đỏ bám dần lên cathode.' },
];

const TRAPS: Record<Mode, string> = {
  vsepr:
    'Dạng hình học electron khác hình dạng phân tử. $\\mathrm{NH_3}$ và $\\mathrm{H_2O}$ có 4 cặp electron xếp kiểu tứ diện, nhưng phân tử là chóp tam giác và gấp khúc. Có liên kết phân cực chưa chắc phân tử phân cực: $\\mathrm{CO_2}$ thẳng nên không phân cực.',
  galvanic:
    'Anode luôn là nơi xảy ra sự oxi hóa, nhưng trong pin anode là cực ÂM. Với cặp có $\\mathrm{Ag^+}$, $E^\\circ_{pin} = E^\\circ_{cathode} - E^\\circ_{anode}$ và không nhân $E^\\circ$ với hệ số 2 khi cân bằng electron.',
  electrolysis:
    'Trong bình điện phân anode là cực DƯƠNG, ngược với pin. Khi tính theo Faraday phải đổi thời gian ra giây, và số mol electron gấp đôi số mol Cu hay $\\mathrm{Cl_2}$.',
};

const DEFAULTS = { molecule: 'nh3', cell: 'zn-cu', current: 2, seconds: 1800 };

export const ChemVseprElectroSim: React.FC<ChemVseprElectroSimProps> = ({ onOpenFormulaHint }) => {
  const [mode, setMode] = useState<Mode>('vsepr');
  const [step, setStep] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [moleculeId, setMoleculeId] = useState(DEFAULTS.molecule);
  const [cellId, setCellId] = useState(DEFAULTS.cell);
  const [current, setCurrent] = useState(DEFAULTS.current);
  const [seconds, setSeconds] = useState(DEFAULTS.seconds);
  const [resetKey, setResetKey] = useState(0);
  const colors = useSceneColors();

  const molecule = VSEPR_MOLECULES.find((m) => m.id === moleculeId) ?? VSEPR_MOLECULES[0];
  const cell = GALVANIC_CELLS.find((c) => c.id === cellId) ?? GALVANIC_CELLS[0];
  const steps =
    mode === 'vsepr' ? vseprSteps(molecule) : mode === 'galvanic' ? galvanicSteps(cell) : ELECTROLYSIS_STEPS;

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => setStep((s) => (s + 1) % steps.length), 3600);
    return () => window.clearInterval(id);
  }, [isPlaying, steps.length]);

  const molElectron = (current * seconds) / FARADAY;
  const progress = Math.min(1, molElectron / ((5 * 3600) / FARADAY));
  const speed = 0.04 + current * 0.03;

  const scene = useMemo(() => {
    if (mode === 'vsepr') return buildMolecule(molecule, step, colors);
    if (mode === 'galvanic') return buildGalvanic(cell, step, progress, speed, colors);
    return buildElectrolysis(step, progress, speed, colors);
  }, [mode, molecule, cell, step, progress, speed, colors]);

  const seek = (next: number) => {
    setIsPlaying(false);
    setStep((next + steps.length) % steps.length);
  };

  const charge: SimMetric = {
    label: 'Số mol electron It/F',
    value: `${formatVi(molElectron, 4)} mol`,
    tone: 'teal',
  };
  const massOf = (molarMass: number, z: number) => `${formatVi((molElectron / z) * molarMass)} g`;

  const metrics: SimMetric[] =
    mode === 'vsepr'
      ? [
          { label: 'Hình dạng phân tử', value: molecule.shape, tone: 'teal' },
          { label: 'Góc liên kết', value: molecule.angle, tone: 'rose' },
          { label: 'Lai hóa', value: molecule.hybrid, tone: 'amber' },
          { label: 'Phân cực', value: molecule.dipole ? 'Có' : 'Không' },
        ]
      : mode === 'galvanic'
        ? [
            { label: 'E° của pin', value: `${volts(cell.cathode.e0 - cell.anode.e0)} V`, tone: 'teal' },
            charge,
            { label: `${cell.anode.metal} tan ở anode`, value: massOf(cell.anode.molarMass, cell.anode.charge), tone: 'rose' },
            { label: `${cell.cathode.metal} bám ở cathode`, value: massOf(cell.cathode.molarMass, cell.cathode.charge), tone: 'amber' },
          ]
        : [
            charge,
            { label: 'Cu bám ở cathode', value: massOf(64, 2), tone: 'amber' },
            { label: 'Khí Cl₂ (đkc)', value: `${formatVi((molElectron / 2) * MOLAR_VOLUME_DKC, 3)} L`, tone: 'teal' },
            { label: 'Dấu điện cực', value: 'Anode (+) · Cathode (−)', tone: 'rose' },
          ];

  const equation =
    mode === 'vsepr'
      ? `$${molecule.tex}$ thuộc loại $${molecule.type}$`
      : mode === 'galvanic'
        ? `$E^\\circ_{pin} = ${volts(cell.cathode.e0).replace(',', '{,}')} - (${volts(cell.anode.e0).replace('−', '-').replace(',', '{,}')})$ V, cầu muối ${cell.bridgeSalt}`
        : '$\\mathrm{CuCl_2 \\xrightarrow{\\text{đpdd}} Cu + Cl_2}$';

  return (
    <SimulatorPlayer
      subject="Hóa học"
      title="Hình học phân tử VSEPR và dòng electron, ion trong pin và điện phân"
      equation={equation}
      stepIndex={step}
      totalSteps={steps.length}
      stepLabel={steps[step].label}
      stepDescription={steps[step].desc}
      isPlaying={isPlaying}
      onTogglePlay={() => setIsPlaying((p) => !p)}
      onStepForward={() => seek(step + 1)}
      onStepBack={() => seek(step - 1)}
      onSeek={seek}
      onReset={() => {
        setIsPlaying(false);
        setStep(0);
        setMoleculeId(DEFAULTS.molecule);
        setCellId(DEFAULTS.cell);
        setCurrent(DEFAULTS.current);
        setSeconds(DEFAULTS.seconds);
        setResetKey((k) => k + 1);
      }}
      formulaHintQuery={mode === 'vsepr' ? undefined : mode === 'galvanic' ? 'Pin điện hóa' : 'Faraday'}
      onOpenFormulaHint={onOpenFormulaHint}
      metrics={metrics}
      examTrap={TRAPS[mode]}
      controls={
        <div className="space-y-4">
          <SimChoice
            label="Chủ đề"
            columns={3}
            options={MODES}
            value={mode}
            onChange={(next) => {
              setMode(next);
              setStep(next === 'vsepr' ? 1 : 0);
              setIsPlaying(false);
            }}
          />
          {mode === 'vsepr' ? (
            <SimChoice
              label="Phân tử"
              columns={4}
              options={VSEPR_MOLECULES.map((m) => ({ id: m.id, label: m.name }))}
              value={molecule.id}
              onChange={setMoleculeId}
            />
          ) : (
            <>
              {mode === 'galvanic' && (
                <SimChoice
                  label="Cặp kim loại"
                  columns={3}
                  options={GALVANIC_CELLS.map((c) => ({ id: c.id, label: c.name }))}
                  value={cell.id}
                  onChange={setCellId}
                />
              )}
              <SimSlider
                label="Cường độ dòng điện $I$"
                display={`${formatVi(current)} A`}
                value={current}
                min={0.5}
                max={5}
                step={0.5}
                onChange={setCurrent}
              />
              <SimSlider
                label="Thời gian $t$"
                display={`${seconds} s (${formatVi(seconds / 60)} phút)`}
                value={seconds}
                min={0}
                max={3600}
                step={60}
                onChange={setSeconds}
              />
              <p className="text-xs text-ink-muted">
                Độ dày điện cực được phóng đại để dễ thấy. Khối lượng ở bảng chỉ số tính theo định
                luật Faraday.
              </p>
            </>
          )}
        </div>
      }
    >
      <ThreeStage
        key={mode === 'vsepr' ? 'vsepr' : 'cell'}
        ariaLabel={mode === 'vsepr' ? `Mô hình phân tử ${molecule.name}` : 'Sơ đồ dòng electron và ion'}
        content={scene.content}
        labels={scene.labels}
        views={mode === 'vsepr' ? VSEPR_VIEWS : CELL_VIEWS}
        running={isPlaying && mode !== 'vsepr'}
        resetKey={resetKey}
      />
    </SimulatorPlayer>
  );
};
