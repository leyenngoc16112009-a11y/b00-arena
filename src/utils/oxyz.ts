/** Vectơ và khoảng cách/góc trong không gian Oxyz, dùng cho mô phỏng hình học. */
export type Vec3 = readonly [number, number, number];

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const norm = (a: Vec3): number => Math.sqrt(dot(a, a));

const EPS = 1e-9;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

/** Mặt phẳng n·X + d = 0. */
export interface Plane {
  n: Vec3;
  d: number;
}
export interface Line {
  point: Vec3;
  dir: Vec3;
}

export const planeValue = (p: Plane, x: Vec3): number => dot(p.n, x) + p.d;
export const distancePointPlane = (x: Vec3, p: Plane): number =>
  Math.abs(planeValue(p, x)) / norm(p.n);
export const projectOnPlane = (x: Vec3, p: Plane): Vec3 =>
  sub(x, scale(p.n, planeValue(p, x) / dot(p.n, p.n)));

export interface SpherePlaneResult {
  distance: number;
  foot: Vec3;
  relation: 'cut' | 'tangent' | 'apart';
  /** Bán kính đường tròn giao tuyến, 0 khi không cắt */
  sectionRadius: number;
}

export function spherePlane(center: Vec3, radius: number, plane: Plane): SpherePlaneResult {
  const distance = distancePointPlane(center, plane);
  const relation =
    Math.abs(distance - radius) < 1e-6 ? 'tangent' : distance < radius ? 'cut' : 'apart';
  return {
    distance,
    foot: projectOnPlane(center, plane),
    relation,
    sectionRadius: relation === 'cut' ? Math.sqrt(radius ** 2 - distance ** 2) : 0,
  };
}

export interface LinePlaneResult {
  angleDeg: number;
  relation: 'cut' | 'perpendicular' | 'parallel' | 'inside';
  hit: Vec3 | null;
}

export function linePlane(line: Line, plane: Plane): LinePlaneResult {
  const un = dot(line.dir, plane.n);
  const sin = Math.min(1, Math.abs(un) / (norm(line.dir) * norm(plane.n)));
  if (sin < EPS) {
    const inside = Math.abs(planeValue(plane, line.point)) < EPS;
    return { angleDeg: 0, relation: inside ? 'inside' : 'parallel', hit: null };
  }
  const t = -planeValue(plane, line.point) / un;
  return {
    angleDeg: toDeg(Math.asin(sin)),
    relation: sin > 1 - EPS ? 'perpendicular' : 'cut',
    hit: add(line.point, scale(line.dir, t)),
  };
}

export interface TwoLinesResult {
  angleDeg: number;
  distance: number;
  relation: 'skew' | 'cut';
  /** Hai chân đường vuông góc chung, trùng nhau khi hai đường cắt nhau */
  footA: Vec3;
  footB: Vec3;
}

/** Hai đường thẳng KHÔNG song song. */
export function twoLines(a: Line, b: Line): TwoLinesResult {
  const n = cross(a.dir, b.dir);
  const nn = dot(n, n);
  const ab = sub(b.point, a.point);
  const footA = add(a.point, scale(a.dir, dot(cross(ab, b.dir), n) / nn));
  const footB = add(b.point, scale(b.dir, dot(cross(ab, a.dir), n) / nn));
  const distance = Math.abs(dot(ab, n)) / Math.sqrt(nn);
  const cos = Math.min(1, Math.abs(dot(a.dir, b.dir)) / (norm(a.dir) * norm(b.dir)));
  return {
    angleDeg: toDeg(Math.acos(cos)),
    distance,
    relation: distance < EPS ? 'cut' : 'skew',
    footA,
    footB,
  };
}

/** Số kiểu Việt Nam: dấu phẩy thập phân, bỏ số 0 thừa. */
export function formatVi(value: number, digits = 2): string {
  const rounded = Number(value.toFixed(digits));
  return String(rounded === 0 ? 0 : rounded).replace('.', ',').replace('-', '−');
}
