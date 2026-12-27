import * as THREE from 'three';
import type { Vec3 } from '../../utils/oxyz';

export const v3 = (v: Vec3) => new THREE.Vector3(v[0], v[1], v[2]);

export function solid(color: string, options: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.05, ...options });
}

/** Vật liệu trong suốt (mặt phẳng, thủy tinh, dung dịch) không che vật phía sau. */
export function glassy(color: string, opacity: number) {
  return solid(color, {
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
    roughness: 0.3,
  });
}

export function ball(center: Vec3, radius: number, material: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), material);
  mesh.position.set(center[0], center[1], center[2]);
  return mesh;
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);

export function rod(from: Vec3, to: Vec3, radius: number, material: THREE.Material) {
  const a = v3(from);
  const dir = v3(to).sub(a);
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, dir.length(), 16),
    material
  );
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(Y_AXIS, dir.normalize());
  return mesh;
}

export function arrow(from: Vec3, to: Vec3, radius: number, material: THREE.Material) {
  const group = new THREE.Group();
  const a = v3(from);
  const dir = v3(to).sub(a);
  const length = dir.length();
  if (length < 1e-6) return group;
  dir.normalize();
  const headLength = Math.min(length * 0.5, radius * 7);
  const neck = a.clone().addScaledVector(dir, length - headLength);
  group.add(rod(from, [neck.x, neck.y, neck.z], radius, material));
  const head = new THREE.Mesh(new THREE.ConeGeometry(radius * 2.8, headLength, 20), material);
  head.position.copy(neck).addScaledVector(dir, headLength / 2);
  head.quaternion.setFromUnitVectors(Y_AXIS, dir);
  group.add(head);
  return group;
}

export function dashed(from: Vec3, to: Vec3, radius: number, material: THREE.Material) {
  const group = new THREE.Group();
  const a = v3(from);
  const dir = v3(to).sub(a);
  const count = Math.max(1, Math.round(dir.length() / 0.32));
  for (let i = 0; i < count; i++) {
    const p = a.clone().addScaledVector(dir, i / count);
    const q = a.clone().addScaledVector(dir, (i + 0.6) / count);
    group.add(rod([p.x, p.y, p.z], [q.x, q.y, q.z], radius, material));
  }
  return group;
}

/** Cung tròn từ hướng `u` tới hướng `w` quanh `center`, để ghi góc. */
export function angleArc(
  center: Vec3,
  u: Vec3,
  w: Vec3,
  radius: number,
  thickness: number,
  material: THREE.Material
) {
  const a = v3(u).normalize();
  const b = v3(w).normalize();
  const total = a.angleTo(b);
  const side = b.clone().addScaledVector(a, -a.dot(b));
  // Hai hướng ngược nhau (180°): chọn một mặt phẳng bất kỳ chứa chúng
  if (side.length() < 1e-6) side.crossVectors(a, Math.abs(a.y) < 0.9 ? Y_AXIS : new THREE.Vector3(1, 0, 0));
  side.normalize();
  const points = Array.from({ length: 25 }, (_, i) => {
    const t = (total * i) / 24;
    return v3(center)
      .addScaledVector(a, Math.cos(t) * radius)
      .addScaledVector(side, Math.sin(t) * radius);
  });
  const mesh = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 24, thickness, 8),
    material
  );
  const mid = points[12];
  return { mesh, mid: [mid.x, mid.y, mid.z] as Vec3 };
}

export function disposeTree(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.geometry.dispose();
    (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach((m) => m.dispose());
  });
}
