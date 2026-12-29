import * as THREE from 'three';
import { add, box, group, plate, ring, rod } from './kit';
import { painting } from './objects';

/**
 * The way between two places. It starts at the door you leave by (z = 0) and runs towards -z,
 * where its far door opens into the next place. Its light is painted on, so it looks
 * the same in both places and nobody sees the moment one is swapped for the other.
 */
export const LENGTH = 4.8;
export const THROUGH = 0.16; // the thickness of the walls it joins

export function buildPassage(kit, { round, title }) {
  const root = new THREE.Group();
  const open = round ? tunnel(kit, root) : corridor(kit, root, title);
  const lamps = round ? [0.6, 1.8, 3, 4.2].map((z) => new THREE.Vector3(0, 2.3, -z)) : [1.2, 3.6].map((z) => new THREE.Vector3(0, 2.3, -z));
  paintLight(root, kit, lamps, round ? 0.34 : 0.42);
  return { root, open };
}

const pane = (parent, width, height, material, at, rotate) => {
  const geometry = new THREE.PlaneGeometry(width, height, Math.ceil(width * 5), Math.ceil(height * 5));
  const uv = geometry.attributes.uv;
  for (let index = 0; index < uv.count; index += 1) uv.setXY(index, uv.getX(index) * width, uv.getY(index) * height);
  return add(parent, geometry, material, at, { rotate });
};

function corridor(kit, root, title) {
  const [W, H] = [1.5, 2.55];
  const middle = -LENGTH / 2;
  const flat = [-Math.PI / 2, 0, 0];
  pane(root, W, LENGTH + 0.4, kit.floor, [0, 0.004, middle - 0.02], flat);
  pane(root, 0.86, LENGTH - 0.7, kit.linen, [0, 0.012, middle], flat);
  pane(root, W, LENGTH, kit.ceiling, [0, H, middle], [Math.PI / 2, 0, 0]);
  for (const side of [-1, 1]) {
    pane(root, LENGTH, H, kit.plaster, [(side * W) / 2, H / 2, middle], [0, -side * (Math.PI / 2), 0]);
    pane(root, LENGTH, 0.86, kit.oak, [side * (W / 2 - 0.012), 0.43, middle], [0, -side * (Math.PI / 2), 0]);
    box(root, [0.035, 0.045, LENGTH], kit.walnut, [side * (W / 2 - 0.016), 0.88, middle], { round: 0.008 });
    box(root, [0.03, 0.11, LENGTH], kit.walnut, [side * (W / 2 - 0.014), 0.055, middle], { round: 0.006 });
    for (let post = 0; post < 5; post += 1) box(root, [0.02, 0.76, 0.05], kit.walnut, [side * (W / 2 - 0.014), 0.48, -0.4 - post * 1], { round: 0.004 });
    for (const z of [-1.2, -3.6]) painting(kit, root, [side * (W / 2 - 0.002), 1.55, z], -side * (Math.PI / 2), [0.62, 0.46], 31 + side * 7 - z * 90);
  }
  for (const z of [-1.2, -3.6]) {
    rod(root, [0.13, 0.15, 0.05, 32], kit.brass, [0, H - 0.025, z]);
    add(root, new THREE.SphereGeometry(0.12, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), kit.warm, [0, H - 0.05, z]);
  }

  // The far wall, with an opening the size of every door
  const end = -LENGTH;
  for (const side of [-1, 1]) pane(root, (W - 1.1) / 2, H, kit.plaster, [side * (0.55 + (W - 1.1) / 4), H / 2, end]);
  pane(root, 1.1, H - 2.15, kit.plaster, [0, 2.15 + (H - 2.15) / 2, end]);
  for (const side of [-1, 1]) box(root, [0.08, 2.2, 0.05], kit.walnut, [side * 0.58, 1.1, end + 0.02]);
  box(root, [1.24, 0.08, 0.05], kit.walnut, [0, 2.19, end + 0.02]);
  plate(root, title, [0.86, 0.15], [0, 2.35, end + 0.03]);

  // Lining, so nothing shows round the edges of the door
  for (const side of [-1, 1]) box(root, [0.03, 2.15, THROUGH + 0.03], kit.walnut, [side * 0.54, 1.075, end - THROUGH / 2 - 0.015], { round: 0 });
  box(root, [1.1, 0.03, THROUGH + 0.03], kit.walnut, [0, 2.135, end - THROUGH / 2 - 0.015], { round: 0 });

  // It hangs on the far side of the wall and swings away from you.
  const leaf = group(root, [-0.55, 0, end - THROUGH - 0.01]);
  box(leaf, [1.09, 2.14, 0.05], kit.oak, [0.55, 1.08, 0], { round: 0.015 });
  for (const [y, height] of [[0.55, 0.72], [1.5, 0.86]]) {
    box(leaf, [0.78, height, 0.02], kit.walnut, [0.55, y, 0.02], { round: 0.02 });
    box(leaf, [0.72, height - 0.06, 0.02], kit.oak, [0.55, y, 0.026], { round: 0.02 });
  }
  rod(leaf, [0.03, 0.03, 0.02], kit.brass, [0.98, 1.05, 0.035], { rotate: [Math.PI / 2, 0, 0] });
  box(leaf, [0.13, 0.02, 0.02], kit.brass, [0.93, 1.05, 0.07], { round: 0.009 });
  return (amount) => { leaf.rotation.y = amount * 1.75; };
}

function tunnel(kit, root) {
  const [radius, middle] = [1.2, 1.42];
  const length = LENGTH + THROUGH;
  const steel = new THREE.MeshStandardMaterial({ color: '#8d949c', side: THREE.BackSide });
  add(root, new THREE.CylinderGeometry(radius, radius, length, 64, 30, true), steel, [0, middle, -length / 2], { rotate: [Math.PI / 2, 0, 0] });
  for (let step = 0; step < 9; step += 1) ring(root, [radius - 0.02, step % 2 ? 0.028 : 0.05], step % 2 ? kit.cool : kit.dark, [0, middle, -0.3 - step * 0.54]);
  box(root, [1.46, 0.05, length], kit.dark, [0, 0.5, -length / 2], { round: 0 });
  for (const side of [-1, 1]) box(root, [0.03, 0.02, length], kit.warm, [side * 0.7, 0.53, -length / 2], { round: 0 });
  for (let tread = 0; tread < 24; tread += 1) box(root, [1.2, 0.008, 0.05], kit.steel, [0, 0.53, -0.1 - tread * 0.2], { round: 0 });

  // Two halves that slide away into the wall
  const halves = [-1, 1].map((side) => {
    const half = group(root, [0, middle, -LENGTH]);
    const shape = new THREE.Shape();
    shape.absarc(0, 0, radius - 0.005, side < 0 ? Math.PI / 2 : -Math.PI / 2, side < 0 ? Math.PI * 1.5 : Math.PI / 2, false);
    shape.closePath();
    add(half, new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false, curveSegments: 40 }), kit.steel, [0, 0, -0.06]);
    box(half, [0.05, radius * 1.96, 0.03], kit.brass, [side * 0.03, 0, 0.005], { round: 0.004 });
    for (const y of [-0.6, 0, 0.6]) box(half, [0.6, 0.09, 0.03], kit.dark, [side * 0.42, y, 0.005], { round: 0.02 });
    return { half, side };
  });
  return (amount) => { for (const { half, side } of halves) half.position.x = side * amount * 1.3; };
}

/** Swap every material for one that ignores the lamps of the room, and colour it as if lit by its own. */
function paintLight(root, kit, lamps, shade) {
  root.updateMatrixWorld(true);
  const made = new Map();
  const [spot, face, way] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  root.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const { material: old, geometry } = mesh;
    mesh.castShadow = mesh.receiveShadow = false;
    const glows = old === kit.warm || old === kit.cool;
    if (!made.has(old)) {
      const color = glows ? new THREE.Color(old === kit.warm ? '#fff0cf' : '#e6f0ff').multiplyScalar(1.5) : old.color.clone();
      const material = new THREE.MeshBasicMaterial({ map: old.map, color, side: old.side, vertexColors: !glows });
      material.userData.keepMaps = kit.isShared(old);
      made.set(old, material);
    }
    mesh.material = made.get(old);
    if (glows) return;
    const { position, normal } = geometry.attributes;
    const colors = new Float32Array(position.count * 3);
    for (let index = 0; index < position.count; index += 1) {
      spot.fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld);
      face.fromBufferAttribute(normal, index).transformDirection(mesh.matrixWorld);
      let light = shade;
      for (const lamp of lamps) {
        way.copy(lamp).sub(spot);
        const far = way.length();
        light += ((0.35 + 0.65 * Math.abs(face.dot(way.divideScalar(far || 1)))) * 0.62) / (0.55 + far * far * 0.42);
      }
      colors.set([light, light * 0.965, light * 0.9], index * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  });
}
