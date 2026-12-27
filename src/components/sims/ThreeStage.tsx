import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Vec3 } from '../../utils/oxyz';
import { MathText } from '../MathText';
import { disposeTree } from './sceneObjects';

export interface StageLabel {
  id: string;
  text: string;
  at: Vec3;
  tone?: string;
}

export interface StageView {
  label: string;
  position: Vec3;
}

interface ThreeStageProps {
  ariaLabel: string;
  /** Cảnh dựng sẵn; `userData.tick(giây)` nếu có chuyển động */
  content: THREE.Object3D;
  labels: StageLabel[];
  /** Góc nhìn đầu tiên là mặc định */
  views: StageView[];
  up?: Vec3;
  running?: boolean;
  /** Đổi giá trị để đưa camera về góc mặc định */
  resetKey?: number;
}

function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}

const COLOR_TOKENS = {
  ink: '--ink',
  muted: '--ink-muted',
  line: '--line-strong',
  surface: '--surface',
  primary: '--primary-ink',
  math: '--math',
  chem: '--chem',
  bio: '--bio',
  warn: '--warn',
  danger: '--danger',
} as const;

export type SceneColors = Record<keyof typeof COLOR_TOKENS, string>;

/** Màu của cảnh 3D lấy từ CSS variables, tự đổi theo Light/Dark. */
export function useSceneColors(): SceneColors {
  const theme = useSyncExternalStore(subscribeTheme, () => document.documentElement.className);
  return useMemo(() => {
    const css = getComputedStyle(document.documentElement);
    return Object.fromEntries(
      Object.entries(COLOR_TOKENS).map(([key, token]) => [key, css.getPropertyValue(token).trim()])
    ) as SceneColors;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);
}

const BASE_FOV = 36;
/** Khung hẹp hơn tỉ lệ này thì mở góc nhìn dọc để không cắt hai bên */
const BASE_ASPECT = 1.6;

interface StageApi {
  setContent: (next: THREE.Object3D) => void;
  setRunning: (running: boolean) => void;
  look: (position: Vec3) => void;
  zoom: (factor: number) => void;
  rotate: (azimuth: number, polar: number) => void;
  redraw: () => void;
}

function createStage(
  host: HTMLDivElement,
  up: Vec3,
  start: Vec3,
  placeLabels: (camera: THREE.Camera, width: number, height: number) => void
): { api: StageApi; dispose: () => void } {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  canvas.className = 'block w-full h-full';
  canvas.setAttribute('aria-hidden', 'true');
  host.prepend(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.1, 100);
  camera.up.set(up[0], up[1], up[2]);
  camera.position.set(start[0], start[1], start[2]);
  camera.lookAt(0, 0, 0);

  // Đèn gắn theo camera: xoay tới đâu vật cũng được chiếu rõ như nhau
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a94a3', 1.7), camera);
  const key = new THREE.DirectionalLight('#ffffff', 2.2);
  key.position.set(3, 5, 4);
  camera.add(key);

  // Lăn chuột là cuộn trang; phóng to bằng nút hoặc chụm hai ngón
  const passWheel = (e: WheelEvent) => {
    if (!e.ctrlKey) e.stopImmediatePropagation();
  };
  canvas.addEventListener('wheel', passWheel, { capture: true });

  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.minDistance = 4;
  controls.maxDistance = 26;

  let content: THREE.Object3D | null = null;
  let running = false;
  let elapsed = 0;
  let last = 0;
  let frame = 0;

  const draw = (now: number) => {
    frame = 0;
    const moving = controls.update();
    if (running && last) elapsed += Math.min(0.05, (now - last) / 1000);
    last = running ? now : 0;
    (content?.userData.tick as ((t: number) => void) | undefined)?.(elapsed);
    renderer.render(scene, camera);
    placeLabels(camera, host.clientWidth, host.clientHeight);
    if (running || moving) redraw();
  };
  const redraw = () => {
    if (!frame) frame = requestAnimationFrame(draw);
  };
  controls.addEventListener('change', redraw);

  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const half = Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2));
    camera.fov =
      2 * THREE.MathUtils.radToDeg(Math.atan(half * Math.max(1, BASE_ASPECT / camera.aspect)));
    camera.updateProjectionMatrix();
    redraw();
  });
  resize.observe(host);

  const api: StageApi = {
    setContent: (next) => {
      if (content) scene.remove(content);
      content = next;
      scene.add(next);
      redraw();
    },
    setRunning: (next) => {
      running = next;
      redraw();
    },
    look: (p) => {
      camera.position.set(p[0], p[1], p[2]);
      redraw();
    },
    zoom: (factor) => {
      const distance = THREE.MathUtils.clamp(
        camera.position.length() * factor,
        controls.minDistance,
        controls.maxDistance
      );
      camera.position.setLength(distance);
      redraw();
    },
    rotate: (azimuth, polar) => {
      const axis = camera.up.clone().normalize();
      const side = new THREE.Vector3().crossVectors(axis, camera.position).normalize();
      const next = camera.position.clone().applyAxisAngle(side, polar);
      const toPole = next.angleTo(axis);
      if (toPole > 0.05 && toPole < Math.PI - 0.05) camera.position.copy(next);
      camera.position.applyAxisAngle(axis, azimuth);
      redraw();
    },
    redraw,
  };

  return {
    api,
    dispose: () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      controls.dispose();
      canvas.removeEventListener('wheel', passWheel, { capture: true });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

const KEY_TURN: Record<string, [number, number]> = {
  ArrowLeft: [-0.15, 0],
  ArrowRight: [0.15, 0],
  ArrowUp: [0, -0.12],
  ArrowDown: [0, 0.12],
};

/** Khung nhìn 3D xoay được bằng tay, chuột hoặc phím mũi tên; chỉ vẽ lại khi có thay đổi. */
export const ThreeStage: React.FC<ThreeStageProps> = ({
  ariaLabel,
  content,
  labels,
  views,
  up = [0, 1, 0],
  running = false,
  resetKey = 0,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<StageApi | null>(null);
  const labelEls = useRef(new Map<string, HTMLSpanElement>());
  const labelsRef = useRef(labels);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const point = new THREE.Vector3();
    try {
      const { api, dispose } = createStage(host, up, views[0].position, (camera, w, h) => {
        labelsRef.current.forEach((label) => {
          const el = labelEls.current.get(label.id);
          if (!el) return;
          point.set(label.at[0], label.at[1], label.at[2]).project(camera);
          el.style.transform = `translate(-50%, -50%) translate(${((point.x + 1) / 2) * w}px, ${((1 - point.y) / 2) * h}px)`;
        });
      });
      stageRef.current = api;
      return () => {
        stageRef.current = null;
        dispose();
      };
    } catch {
      setFailed(true);
    }
    // Chỉ dựng renderer một lần; cảnh, nhãn và camera cập nhật qua các effect bên dưới
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    stageRef.current?.setContent(content);
    return () => disposeTree(content);
  }, [content]);

  useEffect(() => {
    labelsRef.current = labels;
    stageRef.current?.redraw();
  }, [labels]);

  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    stageRef.current?.setRunning(running && !still);
  }, [running]);

  useEffect(() => {
    if (resetKey > 0) stageRef.current?.look(views[0].position);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  if (failed) {
    return (
      <p className="p-6 text-sm text-ink-muted">
        Trình duyệt này không bật được WebGL nên chưa hiện được hình 3D. Các chỉ số và phần giải
        thích vẫn dùng bình thường.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <div
        ref={hostRef}
        role="application"
        aria-label={`${ariaLabel}. Dùng phím mũi tên để xoay.`}
        tabIndex={0}
        onKeyDown={(e) => {
          const turn = KEY_TURN[e.key];
          if (!turn) return;
          e.preventDefault();
          stageRef.current?.rotate(turn[0], turn[1]);
        }}
        className="relative h-[320px] sm:h-[400px] overflow-hidden rounded-lg cursor-grab active:cursor-grabbing"
      >
        {labels.map((label) => (
          <span
            key={label.id}
            ref={(el) => {
              if (el) labelEls.current.set(label.id, el);
              else labelEls.current.delete(label.id);
            }}
            className={`absolute left-0 top-0 px-1.5 rounded bg-surface/85 text-2xs font-semibold whitespace-nowrap pointer-events-none ${label.tone ?? 'text-ink'}`}
          >
            <MathText text={label.text} />
          </span>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {views.map((view) => (
          <button
            key={view.label}
            type="button"
            onClick={() => stageRef.current?.look(view.position)}
            className="nb-btn nb-btn-soft px-3 text-xs"
          >
            {view.label}
          </button>
        ))}
        <button
          type="button"
          aria-label="Phóng to"
          onClick={() => stageRef.current?.zoom(0.85)}
          className="nb-btn nb-btn-soft ml-auto"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          type="button"
          aria-label="Thu nhỏ"
          onClick={() => stageRef.current?.zoom(1.18)}
          className="nb-btn nb-btn-soft"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
