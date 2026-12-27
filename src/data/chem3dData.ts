import type { Vec3 } from '../utils/oxyz';

export interface VseprMolecule {
  id: string;
  /** Tên hiển thị (Unicode) và LaTeX cho MathText */
  name: string;
  tex: string;
  type: string;
  central: string;
  ligand: string;
  /** Số e hóa trị của nguyên tử trung tâm */
  valence: number;
  bondOrder: 1 | 2;
  bonds: Vec3[];
  lonePairs: Vec3[];
  electronShape: string;
  shape: string;
  angle: string;
  hybrid: string;
  /** Hướng lưỡng cực tổng δ+ → δ−; null khi các lưỡng cực triệt tiêu */
  dipole: Vec3 | null;
  polarNote: string;
}

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Hai liên kết trong mặt phẳng xy, đối xứng qua trục y, mở xuống dưới. */
const bentBonds = (angle: number): Vec3[] => [
  [-Math.sin(rad(angle / 2)), -Math.cos(rad(angle / 2)), 0],
  [Math.sin(rad(angle / 2)), -Math.cos(rad(angle / 2)), 0],
];

/** Ba liên kết quanh trục y với góc liên kết cho trước, đỉnh chóp ở trên. */
const pyramidBonds = (angle: number): Vec3[] => {
  const s = (2 / Math.sqrt(3)) * Math.sin(rad(angle / 2));
  const y = -Math.sqrt(1 - s * s);
  return [90, 210, 330].map((a): Vec3 => [s * Math.cos(rad(a)), y, s * Math.sin(rad(a))]);
};

const TRIGONAL: Vec3[] = [90, 210, 330].map((a): Vec3 => [Math.cos(rad(a)), 0, Math.sin(rad(a))]);
const UP: Vec3 = [0, 1, 0];
const DOWN: Vec3 = [0, -1, 0];

export const VSEPR_MOLECULES: VseprMolecule[] = [
  {
    id: 'co2', name: 'CO₂', tex: '\\mathrm{CO_2}', type: 'AX_2', central: 'C', ligand: 'O',
    valence: 4, bondOrder: 2, bonds: [[-1, 0, 0], [1, 0, 0]], lonePairs: [],
    electronShape: 'Đường thẳng', shape: 'Đường thẳng', angle: '180°', hybrid: 'sp', dipole: null,
    polarNote: 'Liên kết C=O phân cực nhưng hai lưỡng cực ngược chiều nên triệt tiêu.',
  },
  {
    id: 'bf3', name: 'BF₃', tex: '\\mathrm{BF_3}', type: 'AX_3', central: 'B', ligand: 'F',
    valence: 3, bondOrder: 1, bonds: TRIGONAL, lonePairs: [],
    electronShape: 'Tam giác phẳng', shape: 'Tam giác phẳng', angle: '120°', hybrid: 'sp²', dipole: null,
    polarNote: 'Ba lưỡng cực B–F lệch nhau 120° trong một mặt phẳng nên triệt tiêu.',
  },
  {
    id: 'so2', name: 'SO₂', tex: '\\mathrm{SO_2}', type: 'AX_2E', central: 'S', ligand: 'O',
    valence: 6, bondOrder: 2, bonds: bentBonds(119), lonePairs: [UP],
    electronShape: 'Tam giác phẳng', shape: 'Gấp khúc (chữ V)', angle: '≈ 119°', hybrid: 'sp²', dipole: DOWN,
    polarNote: 'Phân tử gấp khúc nên lưỡng cực tổng khác 0, hướng về phía hai O.',
  },
  {
    id: 'ch4', name: 'CH₄', tex: '\\mathrm{CH_4}', type: 'AX_4', central: 'C', ligand: 'H',
    valence: 4, bondOrder: 1, bonds: [UP, ...pyramidBonds(109.4712)], lonePairs: [],
    electronShape: 'Tứ diện', shape: 'Tứ diện', angle: '109,5°', hybrid: 'sp³', dipole: null,
    polarNote: 'Tứ diện đều, bốn lưỡng cực C–H triệt tiêu.',
  },
  {
    id: 'nh3', name: 'NH₃', tex: '\\mathrm{NH_3}', type: 'AX_3E', central: 'N', ligand: 'H',
    valence: 5, bondOrder: 1, bonds: pyramidBonds(107), lonePairs: [UP],
    electronShape: 'Tứ diện', shape: 'Chóp tam giác', angle: '≈ 107°', hybrid: 'sp³', dipole: UP,
    polarNote: 'Lưỡng cực tổng khác 0, hướng về phía N và cặp electron riêng.',
  },
  {
    id: 'h2o', name: 'H₂O', tex: '\\mathrm{H_2O}', type: 'AX_2E_2', central: 'O', ligand: 'H',
    valence: 6, bondOrder: 1, bonds: bentBonds(104.5),
    lonePairs: [[0, Math.cos(rad(57)), Math.sin(rad(57))], [0, Math.cos(rad(57)), -Math.sin(rad(57))]],
    electronShape: 'Tứ diện', shape: 'Gấp khúc (chữ V)', angle: '104,5°', hybrid: 'sp³', dipole: UP,
    polarNote: 'Lưỡng cực tổng khác 0, hướng về phía O.',
  },
  {
    id: 'pcl5', name: 'PCl₅', tex: '\\mathrm{PCl_5}', type: 'AX_5', central: 'P', ligand: 'Cl',
    valence: 5, bondOrder: 1, bonds: [UP, DOWN, ...TRIGONAL], lonePairs: [],
    electronShape: 'Lưỡng chóp tam giác', shape: 'Lưỡng chóp tam giác', angle: '90° và 120°', hybrid: 'sp³d', dipole: null,
    polarNote: 'Phân tử đối xứng nên các lưỡng cực P–Cl triệt tiêu.',
  },
  {
    id: 'sf6', name: 'SF₆', tex: '\\mathrm{SF_6}', type: 'AX_6', central: 'S', ligand: 'F',
    valence: 6, bondOrder: 1, bonds: [UP, DOWN, [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]], lonePairs: [],
    electronShape: 'Bát diện', shape: 'Bát diện', angle: '90°', hybrid: 'sp³d²', dipole: null,
    polarNote: 'Bát diện đều nên sáu lưỡng cực S–F triệt tiêu.',
  },
];

/** Màu nguyên tử theo quy ước CPK, giữ nguyên ở cả nền sáng và tối. */
export const ATOM_STYLE: Record<string, { color: string; radius: number }> = {
  H: { color: '#F1F5F9', radius: 0.27 },
  B: { color: '#F2A7A0', radius: 0.4 },
  C: { color: '#4B5563', radius: 0.42 },
  N: { color: '#3B6FE0', radius: 0.42 },
  O: { color: '#DC3B30', radius: 0.4 },
  F: { color: '#58B947', radius: 0.36 },
  P: { color: '#E88A2A', radius: 0.48 },
  S: { color: '#E3C22F', radius: 0.48 },
  Cl: { color: '#2FA84F', radius: 0.46 },
};

export interface HalfCell {
  metal: string;
  ionTex: string;
  charge: number;
  molarMass: number;
  /** Thế điện cực chuẩn (V), làm tròn 2 chữ số như bộ đề trong app */
  e0: number;
  metalColor: string;
  solutionColor: string;
}

const ZN: HalfCell = { metal: 'Zn', ionTex: '\\mathrm{Zn^{2+}}', charge: 2, molarMass: 65, e0: -0.76, metalColor: '#8E9AAB', solutionColor: '#C9DCEB' };
const FE: HalfCell = { metal: 'Fe', ionTex: '\\mathrm{Fe^{2+}}', charge: 2, molarMass: 56, e0: -0.44, metalColor: '#6B7280', solutionColor: '#BFE0C4' };
const CU: HalfCell = { metal: 'Cu', ionTex: '\\mathrm{Cu^{2+}}', charge: 2, molarMass: 64, e0: 0.34, metalColor: '#C2703D', solutionColor: '#4FA3E3' };
const AG: HalfCell = { metal: 'Ag', ionTex: '\\mathrm{Ag^{+}}', charge: 1, molarMass: 108, e0: 0.8, metalColor: '#C7CDD6', solutionColor: '#DCE6EE' };

export interface GalvanicCell {
  id: string;
  name: string;
  anode: HalfCell;
  cathode: HalfCell;
  /** Cl⁻ tạo kết tủa AgCl nên pin có Ag⁺ dùng cầu muối KNO₃ */
  bridgeSalt: string;
  bridgeAnionTex: string;
}

export const GALVANIC_CELLS: GalvanicCell[] = [
  { id: 'zn-cu', name: 'Zn – Cu', anode: ZN, cathode: CU, bridgeSalt: 'KCl', bridgeAnionTex: '\\mathrm{Cl^-}' },
  { id: 'fe-cu', name: 'Fe – Cu', anode: FE, cathode: CU, bridgeSalt: 'KCl', bridgeAnionTex: '\\mathrm{Cl^-}' },
  { id: 'zn-ag', name: 'Zn – Ag', anode: ZN, cathode: AG, bridgeSalt: 'KNO₃', bridgeAnionTex: '\\mathrm{NO_3^-}' },
];

export const FARADAY = 96500;
/** Thể tích mol khí ở đkc (25 °C, 1 bar), L/mol */
export const MOLAR_VOLUME_DKC = 24.79;
