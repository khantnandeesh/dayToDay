import * as THREE from 'three';
import { ART } from './identity';
import { add, box, plate, ring, rod } from './kit';
import { clayLamp, mehrab } from './craft';
import { moves } from './merge';
import { painting } from './objects';

/**
 * The way between two places. It starts at the door you leave by (z = 0) and runs towards -z,
 * where it is open to the next place. Its light is painted on, so it looks the same in both
 * places and nobody sees the moment one is swapped for the other.
 */
export const LENGTH = 4.8;
export const THROUGH = 0.16; // the thickness of the walls it joins

export function buildPassage(kit, { round, title, look, glimpse }) {
  const root = new THREE.Group();
  if (round) tunnel(kit, root);
  else corridor(kit, root, title, look);
  const lamps = round ? [0.7, 2, 3.3, 4.6].flatMap((z) => [-0.5, 0.5].map((x) => new THREE.Vector3(x, 0.95, -z))) : [new THREE.Vector3(0, 2.25, -LENGTH / 2)];
  if (glimpse) {
    roomBeyond(kit, root, look);
    lamps.push(new THREE.Vector3(0, 2, -LENGTH - 2.2), new THREE.Vector3(0, 2, -LENGTH - 6));
  }
  paintLight(root, kit, lamps, round ? 0.22 : 0.44, round ? 0.34 : 0.95);

  // The far opening. It draws nothing, and keeps what is behind it from being drawn over the place ahead.
  const window = new THREE.MeshBasicMaterial({ colorWrite: false });
  const portal = new THREE.Mesh(round ? new THREE.CircleGeometry(1.19, 64) : new THREE.PlaneGeometry(1.06, 2.12), window);
  portal.position.set(0, round ? 1.42 : 1.06, -LENGTH - THROUGH - (round ? 0.001 : 0.031));
  portal.renderOrder = -2;
  root.add(portal);
  return { root, portal };
}

/** The passage behind a door that stands open while you are elsewhere in the room, with a likeness of the room at its end. */
export function openPassage(kit, parent, door, { title, look }) {
  const { root, portal } = buildPassage(kit, { title, look, glimpse: true });
  portal.removeFromParent();
  portal.geometry.dispose();
  portal.material.dispose();
  root.position.copy(door.position).add(new THREE.Vector3(-Math.sin(door.rotation.y), 0, -Math.cos(door.rotation.y)).multiplyScalar(0.02));
  root.position.y = 0.02;
  root.rotation.y = door.rotation.y;
  parent.add(root);
  return moves(root);
}

function roomBeyond(kit, root, look) {
  const [W, H, L] = [6, 3, 8.4];
  const wall = look.wall ? kit.wall(look.wall) : kit.plaster;
  const [near, middle, far] = [-LENGTH - THROUGH, -LENGTH - THROUGH - L / 2, -LENGTH - THROUGH - L];
  pane(root, W, L, kit.floor, [0, 0.002, middle], [-Math.PI / 2, 0, 0]);
  pane(root, 1.7, L - 2.6, kit.woven(look.door), [0, 0.01, middle], [-Math.PI / 2, 0, 0]);
  pane(root, W, L, kit.ceiling, [0, H, middle], [Math.PI / 2, 0, 0]);
  pane(root, W, H, wall, [0, H / 2, far]);
  for (const side of [-1, 1]) {
    pane(root, L, H, wall, [(side * W) / 2, H / 2, middle], [0, -side * (Math.PI / 2), 0]);
    pane(root, (W - 1.1) / 2, H, wall, [side * (0.55 + (W - 1.1) / 4), H / 2, near], [0, Math.PI, 0]);
  }
  mehrab(kit, root, [2.4, 2.78], [0, 0, far + 0.05], { border: 0.2, crown: 0.18, depth: 0.07, spring: 0.62, lobes: 5 });
  painting(kit, root, [0, 1.76, far + 0.014], 0, look.art[0], Math.min(1.36, ART[look.art[0]]));
}

const pane = (parent, width, height, material, at, rotate) => {
  const geometry = new THREE.PlaneGeometry(width, height, Math.ceil(width * 5), Math.ceil(height * 5));
  const uv = geometry.attributes.uv;
  for (let index = 0; index < uv.count; index += 1) uv.setXY(index, uv.getX(index) * width, uv.getY(index) * height);
  return add(parent, geometry, material, at, { rotate });
};

/** It already wears the colour and paintings of the room it leads to. */
function corridor(kit, root, title, look) {
  const [W, H] = [1.5, 2.55];
  const wall = look.wall ? kit.wall(look.wall) : kit.plaster;
  const middle = -LENGTH / 2;
  const flat = [-Math.PI / 2, 0, 0];
  pane(root, W, LENGTH + 0.4, kit.floor, [0, 0.004, middle - 0.02], flat);
  pane(root, 0.86, LENGTH - 0.7, kit.woven(look.door), [0, 0.012, middle], flat);
  pane(root, W, LENGTH, kit.ceiling, [0, H, middle], [Math.PI / 2, 0, 0]);
  for (const side of [-1, 1]) {
    pane(root, LENGTH, H, wall, [(side * W) / 2, H / 2, middle], [0, -side * (Math.PI / 2), 0]);
    pane(root, LENGTH, 0.86, kit.oak, [side * (W / 2 - 0.012), 0.43, middle], [0, -side * (Math.PI / 2), 0]);
    box(root, [0.035, 0.045, LENGTH], kit.walnut, [side * (W / 2 - 0.016), 0.88, middle], { round: 0.008 });
    box(root, [0.03, 0.11, LENGTH], kit.walnut, [side * (W / 2 - 0.014), 0.055, middle], { round: 0.006 });
    for (let post = 0; post < 5; post += 1) box(root, [0.02, 0.76, 0.05], kit.walnut, [side * (W / 2 - 0.014), 0.48, -0.4 - post * 1], { round: 0.004 });
    for (const z of [-1.2, -3.6]) {
      const name = look.art[(z === -1.2 ? 1 : 0) + (side < 0 ? 1 : 0)];
      painting(kit, root, [side * (W / 2 - 0.002), 1.56, z], -side * (Math.PI / 2), name, Math.min(0.66, 0.6 * ART[name]));
    }
  }
  // One lamp is enough for the whole way
  rod(root, [0.045, 0.06, 0.03, 32], kit.brass, [0, H - 0.015, middle]);
  add(root, new THREE.SphereGeometry(0.1, 32, 20), kit.warm, [0, H - 0.12, middle]);

  // The far wall, with an opening the size of every door. It stands just clear of the wall of the room behind it.
  const end = -LENGTH;
  for (const side of [-1, 1]) pane(root, (W - 1.1) / 2, H, wall, [side * (0.55 + (W - 1.1) / 4), H / 2, end + 0.012]);
  pane(root, 1.1, H - 2.15, wall, [0, 2.15 + (H - 2.15) / 2, end + 0.012]);
  mehrab(kit, root, [1.26, 2.24], [0, 0, end + 0.035], { border: 0.1, crown: 0.07, depth: 0.06, spring: 0.78, lobes: 4 });
  plate(root, title, [0.86, 0.15], [0, 2.35, end + 0.03]);

  // Lining, so nothing shows round the edges of the door
  for (const side of [-1, 1]) box(root, [0.03, 2.15, THROUGH + 0.03], kit.walnut, [side * 0.54, 1.075, end - THROUGH / 2 - 0.015], { round: 0 });
  box(root, [1.1, 0.03, THROUGH + 0.03], kit.walnut, [0, 2.135, end - THROUGH / 2 - 0.015], { round: 0 });
}

/** Lime plaster between hoops of brass, with a row of small lamps down each side. */
function tunnel(kit, root) {
  const [radius, middle] = [1.2, 1.42];
  const length = LENGTH + THROUGH;
  const lining = kit.wall('#b5674a').clone();
  lining.side = THREE.BackSide;
  lining.userData.keepMaps = true;
  add(root, new THREE.CylinderGeometry(radius, radius, length, 64, 30, true), lining, [0, middle, -length / 2], { rotate: [Math.PI / 2, 0, 0] });
  for (let step = 0; step < 5; step += 1) {
    const z = -0.3 - step * 1.08;
    ring(root, [radius - 0.012, 0.05], kit.walnut, [0, middle, z]);
    ring(root, [radius - 0.055, 0.012], kit.brass, [0, middle, z]);
  }
  box(root, [1.46, 0.05, length], kit.walnut, [0, 0.5, -length / 2], { round: 0 });
  box(root, [0.8, 0.012, length], kit.woven('#a3324a'), [0, 0.532, -length / 2], { round: 0 });
  for (const side of [-1, 1]) for (let lamp = 0; lamp < 4; lamp += 1) clayLamp(kit, root, [side * 0.58, 0.525, -0.84 - lamp * 1.08], 1.25);
}

/** Swap every material for one that ignores the lamps of the room, and colour it as if lit by its own. */
function paintLight(root, kit, lamps, shade, strength) {
  root.updateMatrixWorld(true);
  const made = new Map();
  const [spot, face, way] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  root.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const { material: old, geometry } = mesh;
    mesh.castShadow = mesh.receiveShadow = false;
    const glows = old === kit.warm || old === kit.flame;
    if (!made.has(old)) {
      const color = glows ? new THREE.Color(old === kit.warm ? '#fff0cf' : '#ffc04d').multiplyScalar(1.5) : old.color.clone();
      const material = new THREE.MeshBasicMaterial({ map: old.map, color, side: old.side, vertexColors: !glows });
      material.userData.keepMaps = kit.isShared(old) || Boolean(old.userData.keepMaps);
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
        light += ((0.35 + 0.65 * Math.abs(face.dot(way.divideScalar(far || 1)))) * strength) / (0.55 + far * far * 0.42);
      }
      colors.set([light, light * 0.965, light * 0.9], index * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  });
}
