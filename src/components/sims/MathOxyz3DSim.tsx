import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { SimulatorPlayer, type SimMetric } from '../SimulatorPlayer';
import { MathText } from '../MathText';
import { SimChoice, SimSlider } from './SimControls';
import { ThreeStage, useSceneColors, type SceneColors, type StageLabel, type StageView } from './ThreeStage';
import { angleArc, arrow, ball, dashed, glassy, rod, solid, v3 } from './sceneObjects';
import {
  add,
  dot,
  formatVi,
  linePlane,
  norm,
  planeValue,
  projectOnPlane,
  scale,
  spherePlane,
  sub,
  twoLines,
  type Line,
  type Plane,
  type Vec3,
} from '../../utils/oxyz';

interface MathOxyz3DSimProps {
  onOpenFormulaHint: (q: string) => void;
}

type Mode = 'sphere' | 'line' | 'lines';

const MODES: { id: Mode; label: string }[] = [
  { id: 'sphere', label: 'Mặt cầu & mặt phẳng' },
  { id: 'line', label: 'Đường & mặt phẳng' },
  { id: 'lines', label: 'Hai đường thẳng' },
];

const DEFAULTS = { planeD: 0, centerZ: 3, radius: 3, dirZ: 1, lineD: -3, height: 2, slope: 1 };
type Params = typeof DEFAULTS;

const NORMAL: Vec3 = [2, -1, 2];
const LINE_POINT: Vec3 = [1, -1, 0];

/** Ox hướng về người xem, Oy sang phải, Oz lên trên như hình vẽ trong SGK. */
const VIEWS: StageView[] = [
  { label: 'Phối cảnh', position: [13, 7.5, 7] },
  { label: 'Nhìn dọc Ox', position: [16, 0.01, 0.01] },
  { label: 'Từ trên xuống', position: [0.02, 0, 16] },
];

const STEPS: Record<Mode, { label: string; desc: string }[]> = {
  sphere: [
    { label: 'Bước 1: Đọc tâm, bán kính và vectơ pháp tuyến', desc: 'Từ phương trình mặt cầu đọc tâm $I$ và bán kính $R$. Từ phương trình $(P)$ đọc vectơ pháp tuyến $\\vec n = (2;-1;2)$ vuông góc với mặt phẳng.' },
    { label: 'Bước 2: Hạ vuông góc IH xuống (P)', desc: '$H$ là hình chiếu vuông góc của $I$ trên $(P)$, $\\vec{IH}$ cùng phương với $\\vec n$. Độ dài $IH$ chính là $d(I,(P))$.' },
    { label: 'Bước 3: So sánh d với R', desc: '$d < R$: cắt theo đường tròn tâm $H$. $d = R$: tiếp xúc tại $H$. $d > R$: không có điểm chung.' },
  ],
  line: [
    { label: 'Bước 1: Xác định vectơ chỉ phương và pháp tuyến', desc: 'Đường thẳng $\\Delta$ có vectơ chỉ phương $\\vec u$, mặt phẳng $(P)$ có vectơ pháp tuyến $\\vec n$.' },
    { label: 'Bước 2: Hình chiếu của Δ trên (P)', desc: 'Góc giữa $\\Delta$ và $(P)$ là góc giữa $\\Delta$ và hình chiếu vuông góc của nó trên $(P)$, luôn nằm trong đoạn từ 0° đến 90°.' },
    { label: 'Bước 3: Tính góc φ', desc: '$\\sin\\varphi = \\dfrac{|\\vec u\\cdot\\vec n|}{|\\vec u|\\,|\\vec n|}$. Dùng sin vì $\\vec n$ vuông góc với $(P)$, nên góc giữa $\\vec u$ và $\\vec n$ phụ với $\\varphi$.' },
  ],
  lines: [
    { label: 'Bước 1: Hai đường thẳng và vectơ chỉ phương', desc: 'Hai vectơ chỉ phương không cùng phương nên $d_1$ và $d_2$ hoặc cắt nhau, hoặc chéo nhau. Xoay hình: trên mặt giấy hai đường có vẻ cắt nhau dù thực ra chéo nhau.' },
    { label: 'Bước 2: Dựng đoạn vuông góc chung', desc: 'Đoạn $MN$ vuông góc với cả hai đường và cùng phương với $[\\vec{u_1},\\vec{u_2}]$.' },
    { label: 'Bước 3: Tính khoảng cách', desc: '$d(d_1,d_2) = \\dfrac{|[\\vec{u_1},\\vec{u_2}]\\cdot\\vec{AB}|}{|[\\vec{u_1},\\vec{u_2}]|}$ với $A \\in d_1$, $B \\in d_2$. Bằng 0 khi hai đường cắt nhau.' },
  ],
};

const TRAPS: Record<Mode, string> = {
  sphere:
    'Quên chia cho $|\\vec n|$ khi tính khoảng cách. Với $\\vec n = (2;-1;2)$ phải chia cho 3. Bán kính đường tròn giao tuyến là $r = \\sqrt{R^2 - d^2}$, không phải $R - d$.',
  line:
    'Góc giữa đường thẳng và mặt phẳng dùng $\\sin$, còn góc giữa hai đường thẳng hoặc hai mặt phẳng dùng $\\cos$. Khi $\\vec u\\cdot\\vec n = 0$, phải thử thêm một điểm: $\\Delta$ có thể song song hoặc nằm trong $(P)$.',
  lines:
    'Góc giữa hai đường thẳng luôn từ 0° đến 90°, nên phải lấy trị tuyệt đối của tích vô hướng. Hai đường không song song chưa chắc cắt nhau: phải kiểm tra $[\\vec{u_1},\\vec{u_2}]\\cdot\\vec{AB} = 0$.',
};

/** Hạng tử có dấu, ví dụ signed(-6) = "- 6" */
const signed = (n: number, suffix = '') =>
  n === 0 ? '' : ` ${n < 0 ? '-' : '+'} ${tex(Math.abs(n))}${suffix}`;
const tex = (n: number) => formatVi(n).replace('−', '-').replace(',', '{,}');
const triple = (v: Vec3) => `(${v.map((x) => formatVi(x)).join('; ')})`;
const texTriple = (v: Vec3) => `(${v.map(tex).join(';')})`;

function planePatch(plane: Plane, center: Vec3, size: number, color: string) {
  const group = new THREE.Group();
  const geometry = new THREE.PlaneGeometry(size, size);
  group.add(new THREE.Mesh(geometry, glassy(color, 0.24)));
  const h = size / 2;
  const corners: Vec3[] = [[-h, -h, 0], [h, -h, 0], [h, h, 0], [-h, h, 0]];
  corners.forEach((c, i) => group.add(rod(c, corners[(i + 1) % 4], 0.02, solid(color))));
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), v3(plane.n).normalize());
  group.position.copy(v3(center));
  return group;
}

const alongLine = (line: Line, from: Vec3, length: number): Vec3 =>
  add(from, scale(line.dir, length / norm(line.dir)));

interface BuiltScene {
  content: THREE.Group;
  labels: StageLabel[];
}

function buildAxes(colors: SceneColors): BuiltScene {
  const content = new THREE.Group();
  const ends: [string, Vec3][] = [['x', [4.6, 0, 0]], ['y', [0, 4.6, 0]], ['z', [0, 0, 4.6]]];
  ends.forEach(([, end]) => {
    content.add(rod(scale(end, -0.6), [0, 0, 0], 0.012, solid(colors.line)));
    content.add(arrow([0, 0, 0], end, 0.022, solid(colors.muted)));
  });
  for (let i = 1; i <= 4; i++) {
    content.add(ball([i, 0, 0], 0.045, solid(colors.muted)));
    content.add(ball([0, i, 0], 0.045, solid(colors.muted)));
    content.add(ball([0, 0, i], 0.045, solid(colors.muted)));
  }
  return {
    content,
    labels: ends.map(([name, end]) => ({
      id: name,
      text: `$${name}$`,
      at: scale(end, 1.06),
      tone: 'text-ink-muted',
    })),
  };
}

function buildSphere(p: Params, step: number, colors: SceneColors): BuiltScene {
  const { content, labels } = buildAxes(colors);
  const plane: Plane = { n: NORMAL, d: p.planeD };
  const center: Vec3 = [1, 2, p.centerZ];
  const res = spherePlane(center, p.radius, plane);

  content.add(planePatch(plane, res.foot, 7, colors.math));
  content.add(ball(center, p.radius, glassy(colors.warn, 0.22)));
  content.add(ball(center, 0.1, solid(colors.warn)));
  const corner = projectOnPlane(add(res.foot, [0, 2.9, 0]), plane);
  labels.push(
    { id: 'I', text: '$I$', at: add(center, [0, 0, 0.35]), tone: 'text-warn-ink' },
    { id: 'P', text: '$(P)$', at: corner, tone: 'text-math-ink' }
  );

  if (step === 0) {
    const tip = add(res.foot, scale(NORMAL, 0.7));
    content.add(arrow(res.foot, tip, 0.045, solid(colors.math)));
    labels.push({ id: 'n', text: '$\\vec n$', at: add(tip, [0, 0, 0.3]), tone: 'text-math-ink' });
  }
  if (step >= 1) {
    content.add(ball(res.foot, 0.1, solid(colors.math)));
    labels.push({ id: 'H', text: '$H$', at: add(res.foot, [0, -0.4, -0.2]), tone: 'text-math-ink' });
    if (res.distance > 0.05) {
      content.add(rod(center, res.foot, 0.045, solid(colors.danger)));
      labels.push({
        id: 'd',
        text: `$d = ${tex(res.distance)}$`,
        at: add(scale(add(center, res.foot), 0.5), [0, 0.75, 0]),
        tone: 'text-danger-ink',
      });
    }
  }
  if (step >= 2 && res.sectionRadius > 0) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(res.sectionRadius, 0.05, 12, 80),
      solid(colors.danger)
    );
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), v3(NORMAL).normalize());
    ring.position.copy(v3(res.foot));
    content.add(ring);
    const rim = v3([0, 1, 0]).cross(v3(NORMAL)).normalize().multiplyScalar(-res.sectionRadius);
    const edge = add(res.foot, [rim.x, rim.y, rim.z]);
    content.add(dashed(res.foot, edge, 0.03, solid(colors.danger)));
    labels.push({
      id: 'r',
      text: `$r = ${tex(res.sectionRadius)}$`,
      at: edge,
      tone: 'text-danger-ink',
    });
  }
  return { content, labels };
}

function buildLine(p: Params, step: number, colors: SceneColors): BuiltScene {
  const { content, labels } = buildAxes(colors);
  const plane: Plane = { n: NORMAL, d: p.lineD };
  const line: Line = { point: LINE_POINT, dir: [2, -1, p.dirZ] };
  const res = linePlane(line, plane);
  // Giao điểm có thể ở rất xa khi Δ gần song song (P): khi đó vẽ quanh M
  const hit = res.hit && norm(res.hit) < 5.5 ? res.hit : null;
  const anchor = hit ?? line.point;
  const patchCenter = hit ?? projectOnPlane(line.point, plane);

  content.add(planePatch(plane, patchCenter, 8, colors.math));
  content.add(rod(alongLine(line, anchor, -4.2), alongLine(line, anchor, 4.2), 0.045, solid(colors.warn)));
  const n = scale(NORMAL, 0.7);
  content.add(arrow(patchCenter, add(patchCenter, n), 0.04, solid(colors.math)));
  const upward = dot(line.dir, NORMAL) >= 0 ? 1 : -1;
  labels.push(
    { id: 'P', text: '$(P)$', at: projectOnPlane(add(patchCenter, [0, 3.4, 0]), plane), tone: 'text-math-ink' },
    { id: 'n', text: '$\\vec n$', at: add(patchCenter, scale(n, 1.15)), tone: 'text-math-ink' },
    { id: 'delta', text: '$\\Delta$', at: alongLine(line, anchor, 4.4 * upward), tone: 'text-warn-ink' }
  );
  if (hit) {
    content.add(ball(hit, 0.11, solid(colors.danger)));
    labels.push({ id: 'A', text: '$A$', at: add(hit, [0, -0.35, -0.3]), tone: 'text-danger-ink' });
  }
  if (step >= 1 && res.relation !== 'perpendicular' && res.relation !== 'inside') {
    const top = alongLine(line, anchor, 3.4 * upward);
    const foot = projectOnPlane(top, plane);
    const base = projectOnPlane(anchor, plane);
    content.add(rod(base, foot, 0.04, solid(colors.danger)));
    content.add(dashed(top, foot, 0.025, solid(colors.muted)));
    labels.push({ id: 'proj', text: "$\\Delta'$", at: add(foot, [0, 0, -0.3]), tone: 'text-danger-ink' });
    if (step >= 2 && hit) {
      const arc = angleArc(hit, sub(top, hit), sub(foot, hit), 1.3, 0.035, solid(colors.danger));
      content.add(arc.mesh);
      labels.push({
        id: 'phi',
        text: `$\\varphi \\approx ${tex(Number(res.angleDeg.toFixed(1)))}^\\circ$`,
        at: add(hit, scale(sub(arc.mid, hit), 1.75)),
        tone: 'text-danger-ink',
      });
    }
  }
  return { content, labels };
}

const twoLinesOf = (p: Params): [Line, Line] => [
  { point: [1, 0, 0], dir: [1, 1, 0] },
  { point: [0, 1, p.height], dir: [1, 0, p.slope] },
];

function buildLines(p: Params, step: number, colors: SceneColors): BuiltScene {
  const { content, labels } = buildAxes(colors);
  const [a, b] = twoLinesOf(p);
  const res = twoLines(a, b);
  content.add(rod(alongLine(a, res.footA, -4), alongLine(a, res.footA, 4), 0.05, solid(colors.math)));
  content.add(rod(alongLine(b, res.footB, -4), alongLine(b, res.footB, 4), 0.05, solid(colors.warn)));
  labels.push(
    { id: 'd1', text: '$d_1$', at: alongLine(a, res.footA, 4.3), tone: 'text-math-ink' },
    { id: 'd2', text: '$d_2$', at: alongLine(b, res.footB, -4.3), tone: 'text-warn-ink' }
  );
  if (step >= 1) {
    content.add(ball(res.footA, 0.12, solid(colors.math)), ball(res.footB, 0.12, solid(colors.warn)));
    if (res.relation === 'skew') {
      content.add(rod(res.footA, res.footB, 0.045, solid(colors.danger)));
      labels.push(
        { id: 'M', text: '$M$', at: add(res.footA, [0, 0, -0.38]), tone: 'text-math-ink' },
        { id: 'N', text: '$N$', at: add(res.footB, [0, 0, 0.38]), tone: 'text-warn-ink' }
      );
      if (step >= 2) {
        labels.push({
          id: 'mn',
          text: `$MN = ${tex(res.distance)}$`,
          at: add(scale(add(res.footA, res.footB), 0.5), [0, 0.9, 0]),
          tone: 'text-danger-ink',
        });
      }
    } else {
      labels.push({ id: 'X', text: 'Giao điểm', at: add(res.footA, [0, 0, 0.4]), tone: 'text-danger-ink' });
    }
  }
  return { content, labels };
}

const BUILDERS = { sphere: buildSphere, line: buildLine, lines: buildLines };

/** Điểm đặt giữa khung nhìn; cố định theo bài toán để kéo thanh trượt vẫn thấy hình di chuyển. */
const FRAME_CENTER: Record<Mode, Vec3> = {
  sphere: [0.5, 1.2, 1.8],
  line: [0.5, 0, 0.5],
  lines: [0, 0, 0.8],
};

function buildScene(mode: Mode, p: Params, step: number, colors: SceneColors): BuiltScene {
  const { content, labels } = BUILDERS[mode](p, step, colors);
  const shift = scale(FRAME_CENTER[mode], -1);
  content.position.copy(v3(shift));
  return { content, labels: labels.map((label) => ({ ...label, at: add(label.at, shift) })) };
}

function describe(mode: Mode, p: Params): { equation: string; metrics: SimMetric[] } {
  if (mode === 'sphere') {
    const plane: Plane = { n: NORMAL, d: p.planeD };
    const center: Vec3 = [1, 2, p.centerZ];
    const res = spherePlane(center, p.radius, plane);
    const relation = { cut: 'Cắt theo đường tròn', tangent: 'Tiếp xúc tại H', apart: 'Không cắt' }[res.relation];
    return {
      equation: `$(S)$: tâm $I${texTriple(center)}$, $R = ${tex(p.radius)}$; $(P): 2x - y + 2z${signed(p.planeD)} = 0$`,
      metrics: [
        { label: 'd(I, (P))', value: `|${formatVi(planeValue(plane, center))}|/3 = ${formatVi(res.distance)}`, tone: 'teal' },
        { label: 'Vị trí tương đối', value: relation, tone: res.relation === 'apart' ? 'rose' : 'teal' },
        { label: 'Bán kính giao tuyến r', value: res.relation === 'cut' ? formatVi(res.sectionRadius) : 'Không có', tone: 'amber' },
        { label: 'Hình chiếu H', value: triple(res.foot) },
      ],
    };
  }
  if (mode === 'line') {
    const res = linePlane(
      { point: LINE_POINT, dir: [2, -1, p.dirZ] },
      { n: NORMAL, d: p.lineD }
    );
    const relation = {
      cut: 'Cắt nhau',
      perpendicular: 'Vuông góc',
      parallel: 'Song song',
      inside: 'Δ nằm trong (P)',
    }[res.relation];
    return {
      equation: `$\\Delta$ qua $M(1;-1;0)$, $\\vec u = (2;-1;${tex(p.dirZ)})$; $(P): 2x - y + 2z${signed(p.lineD)} = 0$`,
      metrics: [
        { label: 'Góc φ = (Δ, (P))', value: `${formatVi(res.angleDeg, 1)}°`, tone: 'teal' },
        { label: 'Vị trí tương đối', value: relation, tone: res.hit ? 'teal' : 'rose' },
        { label: 'Tích u · n', value: formatVi(5 + 2 * p.dirZ), tone: 'amber' },
        { label: 'Giao điểm A', value: res.hit ? triple(res.hit) : res.relation === 'inside' ? 'Vô số' : 'Không có' },
      ],
    };
  }
  const res = twoLines(...twoLinesOf(p));
  return {
    equation: `$d_1$ qua $A(1;0;0)$, $\\vec{u_1} = (1;1;0)$; $d_2$ qua $B(0;1;${tex(p.height)})$, $\\vec{u_2} = (1;0;${tex(p.slope)})$`,
    metrics: [
      { label: 'Khoảng cách d(d₁, d₂)', value: formatVi(res.distance), tone: 'teal' },
      { label: 'Vị trí tương đối', value: res.relation === 'cut' ? 'Cắt nhau' : 'Chéo nhau', tone: res.relation === 'cut' ? 'amber' : 'teal' },
      { label: 'Góc (d₁, d₂)', value: `${formatVi(res.angleDeg, 1)}°`, tone: 'amber' },
      { label: '[u₁, u₂]', value: triple([p.slope, -p.slope, -1]) },
    ],
  };
}

export const MathOxyz3DSim: React.FC<MathOxyz3DSimProps> = ({ onOpenFormulaHint }) => {
  const [mode, setMode] = useState<Mode>('sphere');
  const [step, setStep] = useState(2);
  const [params, setParams] = useState<Params>(DEFAULTS);
  const [isPlaying, setIsPlaying] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const colors = useSceneColors();
  const steps = STEPS[mode];

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => setStep((s) => (s + 1) % steps.length), 3200);
    return () => window.clearInterval(id);
  }, [isPlaying, steps.length]);

  const scene = useMemo(
    () => buildScene(mode, params, step, colors),
    [mode, params, step, colors]
  );
  const { equation, metrics } = useMemo(() => describe(mode, params), [mode, params]);

  const seek = (next: number) => {
    setIsPlaying(false);
    setStep((next + steps.length) % steps.length);
  };
  const slider = (
    key: keyof Params,
    label: string,
    min: number,
    max: number,
    stepSize: number,
    marks?: string[]
  ) => (
    <SimSlider
      label={label}
      display={formatVi(params[key])}
      value={params[key]}
      min={min}
      max={max}
      step={stepSize}
      marks={marks}
      onChange={(value) => setParams((prev) => ({ ...prev, [key]: value }))}
    />
  );

  return (
    <SimulatorPlayer
      subject="Toán học"
      title="Hình học không gian Oxyz: khoảng cách và góc"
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
        setParams(DEFAULTS);
        setResetKey((k) => k + 1);
      }}
      formulaHintQuery="Oxyz"
      onOpenFormulaHint={onOpenFormulaHint}
      metrics={metrics}
      examTrap={TRAPS[mode]}
      controls={
        <div className="space-y-4">
          <SimChoice
            label="Bài toán"
            options={MODES}
            value={mode}
            onChange={(next) => {
              setMode(next);
              setStep(2);
              setIsPlaying(false);
            }}
          />
          {mode === 'sphere' && (
            <>
              {slider('planeD', 'Hệ số tự do $D$ của $(P)$', -12, 6, 1)}
              {slider('centerZ', 'Cao độ của tâm $I$', -2, 4, 1)}
              {slider('radius', 'Bán kính $R$', 1, 4, 0.5)}
              <p className="text-xs text-ink-muted">
                <MathText text="Giữ $D = 0$, cao độ 3 rồi giảm $R$ từ 3 xuống 2 và 1 để thấy lần lượt cắt, tiếp xúc và không cắt." />
              </p>
            </>
          )}
          {mode === 'line' && (
            <>
              {slider('dirZ', 'Thành phần thứ ba của $\\vec u$', -4, 4, 0.5)}
              {slider('lineD', 'Hệ số tự do $D$ của $(P)$', -9, 3, 1)}
              <p className="text-xs text-ink-muted">
                <MathText text="Tại 2, $\vec u$ cùng phương $\vec n$ nên vuông góc. Tại −2,5, $\vec u\cdot\vec n = 0$; khi đó $D = -3$ làm $\Delta$ nằm trong $(P)$." />
              </p>
            </>
          )}
          {mode === 'lines' && (
            <>
              {slider('height', 'Cao độ của $B$ trên $d_2$', -3, 3, 1)}
              {slider('slope', 'Thành phần thứ ba của $\\vec{u_2}$', -2, 2, 1)}
              <p className="text-xs text-ink-muted">
                Tìm một cặp giá trị để khoảng cách bằng 0: khi đó hai đường thẳng cắt nhau.
              </p>
            </>
          )}
        </div>
      }
    >
      <ThreeStage
        ariaLabel="Hệ trục Oxyz xoay được"
        content={scene.content}
        labels={scene.labels}
        views={VIEWS}
        up={[0, 0, 1]}
        resetKey={resetKey}
      />
    </SimulatorPlayer>
  );
};
