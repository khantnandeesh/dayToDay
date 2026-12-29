import * as THREE from 'three';
import { add, ball, box, fluted, grounded, group, plate, pool, random, ring, rod, soften, wall } from './kit';
import { bookcase, closet, curtain, depositBoxes, driveFile, folderDoor, namedBox, painting, pendant, plant, rug, sofa, table, vaultDoor, vaultItem } from './objects';
import { passwordHealth } from '@/lib/vault-health';

/**
 * Each place returns { root, blocks, bounds, acts, spawns, tick }.
 * blocks: boxes on the floor nobody can walk through, as [left, right, near, far].
 * acts: things that can be used, with where to stand and where to look.
 * surface(x, z) names what is underfoot, and roomy(x, y, z) says where the camera may float when zoomed out.
 * An act with a door also has { door, leaf, hide, round }, and `from` names the spawn just inside it:
 * the leaf is out of the way while someone arrives, and `hide` is what fills the opening otherwise.
 */
const EYE = 1.62;
const at = (x, z, y = EYE) => new THREE.Vector3(x, y, z);
const facing = (point, look) => ({ point, look });
const LEFT = Math.PI / 2;
const RIGHT = -Math.PI / 2;

const noRaycast = () => {};
const seeThrough = (mesh) => {
  mesh.raycast = noRaycast;
  mesh.castShadow = false;
  return mesh;
};
const walkable = (mesh) => {
  mesh.userData.floor = true;
  mesh.castShadow = false;
  return mesh;
};
/** A flat piece whose pattern keeps its real size, however large the piece is. */
const sheet = (width, depth) => {
  const geometry = new THREE.PlaneGeometry(width, depth);
  const uv = geometry.attributes.uv;
  for (let index = 0; index < uv.count; index += 1) uv.setXY(index, uv.getX(index) * width, uv.getY(index) * depth);
  return geometry;
};
const floor = (parent, width, depth, material, [x, y, z]) => walkable(add(parent, sheet(width, depth), material, [x, y, z], { rotate: [-Math.PI / 2, 0, 0] }));

function light(root, kind, color, strength, position, distance = 0) {
  const lamp = new THREE[kind](color, strength, distance);
  lamp.position.set(...position);
  root.add(lamp);
  return lamp;
}

function shadows(lamp, [left, right, bottom, top, far], size = matchMedia('(pointer: coarse)').matches ? 2048 : 4096) {
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(size, size);
  Object.assign(lamp.shadow.camera, { left, right, bottom, top, near: 0.5, far });
  lamp.shadow.bias = -0.0004;
  lamp.shadow.normalBias = 0.025;
  lamp.shadow.radius = size / 700;
}

// --- Garden and hall ---

export function buildHome(kit) {
  const { night } = kit;
  const root = new THREE.Group();
  const acts = [];
  const [W, D, H] = [10, 9, 3.2];
  const [x, z] = [W / 2, D / 2];
  const T = 0.16;

  sky(root, night);
  garden(kit, root);

  // House shell. Walls are cut open where the doors and windows are.
  const windows = [-3.1, 3.1].map((place) => ({ x: place, y: 0.75, width: 2, height: 1.65 }));
  floor(root, W, D, kit.floor, [0, 0.02, 0]);
  add(root, new THREE.BoxGeometry(W + 0.7, 0.2, D + 0.7), kit.stone, [0, -0.09, 0]);
  wall(root, W, H, kit.plaster, [0, 0, z], Math.PI, [{ x: 0, width: 1.5, height: 2.35 }, ...windows], T / 2);
  wall(root, W + T * 2, H + 0.1, kit.outside, [0, 0, z + T], 0, [{ x: 0, width: 1.5, height: 2.35 }, ...windows], T / 2);
  wall(root, W, H, kit.limewash, [0, 0, -z], 0, [{ x: 0, y: 1.42, radius: 1.21 }]);
  wall(root, D, H, kit.plaster, [-x, 0, 0], LEFT, [{ x: 0.6, width: 1.1, height: 2.15 }]);
  const side = { x: 0.4, y: 0.75, width: 3, height: 1.65 };
  wall(root, D, H, kit.plaster, [x, 0, 0], RIGHT, [side], T / 2);
  wall(root, D + T * 2, H + 0.1, kit.cladding, [x + T, 0, 0], LEFT, [{ ...side, x: -0.4 }], T / 2);
  // The passage to Drive runs through this side, so it steps aside while someone is in it.
  const annex = wall(root, D + T * 2, H + 0.1, kit.cladding, [-x - 2.4, 0, 0], RIGHT);
  box(root, [2.4, H, 0.1], kit.cladding, [-x - 1.2, H / 2, z + 0.1], { round: 0 });
  add(root, sheet(W, D), kit.ceiling, [0, H, 0], { rotate: [Math.PI / 2, 0, 0] });
  for (let beam = -2; beam <= 2; beam += 1) box(root, [W, 0.16, 0.13], kit.oak, [0, H - 0.08, beam * 1.75], { round: 0.008 });
  for (const [width, position, turn] of [[4.25, [-2.87, 0.06, z - 0.012], 0], [4.25, [2.87, 0.06, z - 0.012], 0], [3.6, [-3.2, 0.06, -z + 0.012], 0], [3.6, [3.2, 0.06, -z + 0.012], 0], [D, [x - 0.012, 0.06, 0], LEFT]]) {
    box(root, [width, 0.12, 0.024], kit.white, position, { rotate: [0, turn, 0], round: 0.004, shadow: false });
  }
  for (const place of windows) windowFrame(kit, root, [place.x, place.y, z + 0.04], 0, place);
  windowFrame(kit, root, [x + 0.04, side.y, 0.4], LEFT, side);
  roof(kit, root, W, D, H);

  // Front door: opens by itself as you walk up.
  const pivot = group(root, [-0.75, 0.02, z + 0.04]);
  for (const place of [-0.78, 0.78]) box(root, [0.1, 2.42, 0.26], kit.walnut, [place, 1.21, z + 0.06]);
  box(root, [1.7, 0.1, 0.26], kit.walnut, [0, 2.38, z + 0.06]);
  box(pivot, [1.48, 2.3, 0.06], kit.walnut, [0.75, 1.16, 0], { round: 0.015 });
  for (let strip = 0; strip < 6; strip += 1) box(pivot, [0.2, 2.2, 0.012], kit.oak, [0.17 + strip * 0.232, 1.16, 0.034], { round: 0.004 });
  rod(pivot, [0.018, 0.018, 1.1], kit.black, [1.34, 1.15, 0.1]);
  const entry = { shut: [-0.75, 0.75, z - 0.1, z + 0.2] };
  plate(root, '3D', [0.34, 0.17], [1.2, 1.75, z + T + 0.012], { back: '#23272c', ink: '#ffe2a8', glow: night ? 0.8 : 0.25 });
  for (const place of [-1.15, 1.15]) {
    rod(root, [0.05, 0.05, 0.22], kit.warm, [place, 2.1, z + T + 0.09], { shadow: false });
    rod(root, [0.06, 0.06, 0.03], kit.black, [place, 2.22, z + T + 0.09], { shadow: false });
  }

  let outside = true;
  acts.push({ object: pivot, label: 'Go inside', stand: at(0, 2.6), look: at(0, -z, 1.45), reach: 24, run: { type: 'none' }, enabled: () => outside });

  // Inside
  rug(kit, root, [3.4, 2.4], [2.6, 0.03, 0.5]);
  sofa(kit, root, [4.35, 0.02, 0.5], RIGHT);
  table(kit, root, [2.75, 0.04, 0.5]);
  kit.put(root, 'chair', [2.1, 0.04, 2.35], { size: 0.92, turn: 2.5 });
  grounded(kit, root, [1.4, 1.4], [2.1, 0.022, 2.35]);
  soften(kit, root, W, D, H);
  for (const place of windows) curtain(kit, root, 2.7, 2.5, [place.x, 2.72, z - 0.13], 0);
  curtain(kit, root, 3.7, 2.5, [x - 0.13, 2.72, 0.4], LEFT);
  // Slatted walnut either side of the vault, lit along its edges
  for (const side of [-1, 1]) {
    fluted(root, 0.95, H - 0.2, kit.walnut, [side * 2.02, H / 2, -z + 0.04]);
    for (const edge of [-1, 1]) {
      box(root, [0.03, H - 0.2, 0.075], kit.walnut, [side * 2.02 + edge * 0.49, H / 2, -z + 0.037], { round: 0.004 });
      box(root, [0.008, H - 0.24, 0.012], kit.warm, [side * 2.02 + edge * 0.512, H / 2, -z + 0.02], { round: 0, shadow: false });
    }
    pool(kit, root, [1.6, 2], [side * 2.02, H - 0.05, -z + 0.06]);
  }
  kit.put(root, 'bust', [-4.35, 1.02, -z + 0.4], { size: 0.95, turn: 0.5 });
  box(root, [0.34, 1, 0.34], kit.limewash, [-4.35, 0.52, -z + 0.4], { round: 0.01 });
  grounded(kit, root, [0.9, 0.9], [-4.35, 0.022, -z + 0.4]);
  plant(kit, root, [-4.4, 0.02, 3.8], 1.35);
  plant(kit, root, [4.4, 0.02, 2.75], 1.15);
  for (const place of [-1.6, 2.7]) pendant(kit, root, [place, H, 0.45], 1.05);
  painting(kit, root, [-3.4, 1.7, -z + 0.002], 0, [1, 1.3], 77);
  painting(kit, root, [-x + 0.002, 1.7, 2.7], LEFT, [1.2, 0.85], 4242);
  sideboard(kit, root, [3.4, 0.02, -z + 0.27]);

  const vault = vaultDoor(kit, root, [0, 1.42, -z + 0.02]);
  box(root, [2.6, 0.06, 0.9], kit.stone, [0, 0.04, -z + 0.42], { round: 0.02 });
  acts.push({ object: vault.door, label: 'Open the vault', stand: at(0, -1.7), look: at(0, -z, 1.42), reach: 8, enabled: () => !outside, run: { type: 'vault' }, door: vault.door, leaf: vault.leaf, swing: vault.swing, slow: 3, round: true, from: 'vault' });
  const drive = folderDoor(kit, root, 'Drive', [-x, 0.02, -0.6], LEFT);
  acts.push({ object: drive.door, label: 'Open Drive', stand: at(-3.2, -0.6), look: at(-x, -0.6, 1.4), reach: 6, enabled: () => !outside, run: { type: 'folder', id: null, name: 'Drive' }, door: drive.door, leaf: drive.leaf, swing: drive.swing, hide: [annex], from: 'drive' });

  // Light
  root.add(new THREE.HemisphereLight(night ? '#7f95c9' : '#dbe9ff', night ? '#2b2a35' : '#cdb99a', night ? 0.55 : 0.75));
  const sun = light(root, 'DirectionalLight', night ? '#a9c0ff' : '#fff0d2', night ? 0.9 : 3.6, [9, 12, 13]);
  sun.target.position.set(0, 0, 1);
  root.add(sun.target);
  shadows(sun, [-14, 14, -12, 13, 45], 3072);
  light(root, 'PointLight', '#ffd9a0', night ? 13 : 5, [-1.6, 2, 0.4], 11);
  light(root, 'PointLight', '#ffd9a0', night ? 13 : 5, [1.8, 2, 0.4], 11);
  light(root, 'PointLight', '#cfe2ff', 5, [0, 1.8, -z + 1.5], 5);
  if (night) light(root, 'PointLight', '#ffcf8c', 12, [0, 2.1, z + 1.5], 9);

  const within = (px, pz) => Math.abs(px) < x && Math.abs(pz) < z;
  let open = 0;
  return {
    root,
    acts,
    vault,
    air: night ? 'night' : 'day',
    airAt: (spot) => (within(spot.x, spot.z) ? 'room' : night ? 'night' : 'day'),
    surface(px, pz) {
      if (within(px, pz)) return Math.abs(px - 2.6) < 1.7 && Math.abs(pz - 0.5) < 1.2 ? 'rug' : 'wood';
      return Math.abs(px) < 0.85 && pz < 16 ? 'stone' : 'grass';
    },
    /** Far enough back to see the whole house from the garden, close behind you indoors. */
    reach: (spot) => (within(spot.x, spot.z) ? 4.2 : 10),
    roomy(px, py, pz) {
      if (within(px, pz)) return Math.abs(px) < x - 0.15 && Math.abs(pz) < z - 0.15 && py > 0.25 && py < H - 0.3;
      return py > 0.3 && Math.hypot(px, pz) < 45 && (pz > z + 1.2 || px > x + 1.2 || px < -x - 3.6);
    },
    fog: night ? ['#1a2338', 22, 75] : ['#cfe3ee', 38, 130],
    bounds: [-13, 13, -z + 0.1, 17],
    blocks: [
      [-x - 2.5, -0.75, z - 0.12, z + 0.22], [0.75, x + 0.2, z - 0.12, z + 0.22],
      [-x - 2.5, -x, -z, z], [x, x + 0.25, -z, z],
      [3.85, 4.9, -0.75, 1.75], [2.25, 3.25, 0, 1], [2.5, 4.3, -z, -z + 0.5], [1.65, 2.6, 1.9, 2.8], [-4.6, -4.1, -z, -z + 0.65], [-4.75, -4.05, 3.45, 4.2],
    ],
    /** Going in or out always leads through the front door. */
    route: (from, to) => (from.z > z === to.z > z ? [to] : [at(0, from.z > z ? z + 1.3 : z - 1.1), at(0, from.z > z ? z - 1.1 : z + 1.3), to]),
    spawns: { start: facing(at(1.1, 14.5), at(0, 0, 2.1)), vault: facing(at(0, -2), at(0, 4)), drive: facing(at(-3.4, -0.6), at(4, 0)) },
    tick(delta, time, eye) {
      outside = eye.z > z;
      const near = Math.hypot(eye.x, eye.z - z) < 3.4 ? 1 : 0;
      open += (near - open) * Math.min(1, delta * 4);
      pivot.rotation.y = open * 1.65;
      this.gate = open < 0.55 ? entry.shut : null;
      for (const cloud of root.userData.clouds) cloud.position.x = ((cloud.position.x + 60 + delta * 0.35) % 120) - 60;
      root.userData.wind.value = time;
      return Math.abs(near - open) > 0.01;
    },
  };
}

function windowFrame(kit, parent, place, turn, { width, height }) {
  const frame = group(parent, place, turn);
  for (const side of [-1, 1]) box(frame, [0.06, height + 0.06, 0.24], kit.white, [(side * width) / 2, height / 2, 0]);
  for (const y of [0, height]) box(frame, [width + 0.1, 0.06, 0.26], kit.white, [0, y, 0]);
  box(frame, [0.035, height, 0.05], kit.white, [0, height / 2, 0]);
  box(frame, [width, 0.035, 0.05], kit.white, [0, height * 0.62, 0]);
  seeThrough(add(frame, new THREE.PlaneGeometry(width, height), kit.glass, [0, height / 2, 0.01]));
}

function roof(kit, root, W, D, H) {
  const rise = 2.1;
  const over = 0.55;
  const span = W / 2 + 2.4 / 2 + over;
  const middle = -1.2;
  const slope = Math.hypot(span, rise);
  const tilt = Math.atan2(rise, span);
  for (const side of [-1, 1]) {
    const slab = group(root, [middle + (side * span) / 2, H + 0.12 + rise / 2, 0]);
    slab.rotation.z = -side * tilt;
    box(slab, [slope + 0.05, 0.14, D + 1.5], kit.roof, [0, 0, 0], { round: 0.02 });
    for (let seam = -5; seam <= 5; seam += 1) box(slab, [slope, 0.05, 0.035], kit.roof, [0, 0.09, seam * 0.95], { round: 0 });
    box(slab, [slope + 0.08, 0.2, 0.08], kit.walnut, [0, -0.01, D / 2 + 0.78], { round: 0.01 });
  }
  const gable = new THREE.Shape();
  gable.moveTo(-span + over, 0).lineTo(span - over, 0).lineTo(0, rise - 0.12).closePath();
  for (const place of [D / 2 + 0.1, -D / 2 - 0.2]) add(root, new THREE.ExtrudeGeometry(gable, { depth: 0.08, bevelEnabled: false }), kit.cladding, [middle, H + 0.08, place]);
  box(root, [0.8, 1.7, 0.8], kit.stone, [2.6, H + 1.6, -1.8]);
  box(root, [0.94, 0.12, 0.94], kit.roof, [2.6, H + 2.48, -1.8]);
}

/** A low fluted cabinet under an arched mirror, dressed with a few finds. */
function sideboard(kit, root, place) {
  const body = group(root, place);
  kit.put(body, 'cabinet', [0, 0, 0], { size: 0.72 });
  const top = 0.49;
  kit.put(body, 'mirror', [0, 1.3, -0.235], { size: 1.5 });
  kit.put(body, 'vase-wide', [-0.62, top, 0.02], { size: 0.95 });
  kit.put(body, 'vase-tall', [-0.4, top, -0.04], { size: 0.8 });
  kit.put(body, 'clock', [0.02, top, 0], { size: 0.95 });
  kit.put(body, 'books', [0.32, top, -0.02], { size: 0.72 });
  kit.put(body, 'vase-brass', [0.76, top, 0.05], { size: 0.4 });
  grounded(kit, body, [2.3, 0.9], [0, 0.006, 0.05]);
}

function sky(root, night) {
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(150, 32, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        high: { value: new THREE.Color(night ? '#070c1c' : '#3d83c9') },
        low: { value: new THREE.Color(night ? '#2a3656' : '#cfe3ee') },
        glow: { value: new THREE.Color(night ? '#93a9dc' : '#fff1c9') },
        sun: { value: new THREE.Vector3(9, 7, -13).normalize() },
      },
      vertexShader: 'varying vec3 way; void main() { way = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 high, low, glow, sun; varying vec3 way;
        void main() {
          float up = pow(max(way.y, 0.0), 0.55);
          float near = max(dot(normalize(way), sun), 0.0);
          vec3 color = mix(low, high, up) + glow * ((pow(near, 40.0) * 0.16 + pow(near, 400.0) * 0.4) + smoothstep(0.99965, 0.9998, near));
          gl_FragColor = vec4(color, 1.0);
          #include <colorspace_fragment>
        }`,
    })
  );
  dome.raycast = noRaycast;
  dome.userData.floor = false;
  root.add(dome);
  const next = random(5);
  if (night) {
    const points = [];
    for (let star = 0; star < 900; star += 1) {
      const spot = new THREE.Vector3().setFromSphericalCoords(140, Math.acos(0.05 + next() * 0.95), next() * Math.PI * 2);
      points.push(spot.x, spot.y, spot.z);
    }
    const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)), new THREE.PointsMaterial({ color: '#ffffff', size: 1.7, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }));
    stars.raycast = noRaycast;
    root.add(stars);
  }
  const white = new THREE.MeshStandardMaterial({ color: night ? '#4a5672' : '#ffffff', roughness: 1, emissive: night ? '#1a2236' : '#b9cbd8', emissiveIntensity: 0.55, fog: false });
  root.userData.clouds = Array.from({ length: 7 }, (_, index) => {
    const cloud = group(root, [-55 + index * 17, 21 + next() * 9, -48 - next() * 25]);
    for (let puff = 0; puff < 7; puff += 1) seeThrough(ball(cloud, 1.6 + next() * 1.9, white, [puff * 1.9 - 5.5, Math.sin(puff * 0.52) * 1.4, next() * 2])).scale.y = 0.62;
    return cloud;
  });
}

const round90 = () => {
  const geometry = new THREE.CircleGeometry(90, 64);
  const { uv } = geometry.attributes;
  for (let index = 0; index < uv.count; index += 1) uv.setXY(index, uv.getX(index) * 180, uv.getY(index) * 180);
  return geometry;
};

function garden(kit, root) {
  const { night } = kit;
  const next = random(17);
  const lawn = walkable(add(root, round90(), kit.grass, [0, -0.02, 0], { rotate: [-Math.PI / 2, 0, 0] }));
  lawn.receiveShadow = true;
  const far = new THREE.MeshStandardMaterial({ color: night ? '#26384a' : '#8fb38a', roughness: 1 });
  for (let hill = 0; hill < 9; hill += 1) seeThrough(ball(root, 1, far, [-72 + hill * 18, -3, -58 - next() * 16])).scale.set(17 + next() * 9, 8 + next() * 8, 13);

  for (let step = 0; step < 9; step += 1) {
    const stone = walkable(rod(root, [0.62, 0.66, 0.08, 9], kit.stone, [Math.sin(step * 0.9) * 0.22, 0.015, 5.95 + step * 1.18]));
    stone.rotation.y = next() * 3;
    stone.scale.x = 1.25;
    stone.receiveShadow = true;
  }
  for (let post = 0; post < 5; post += 1) {
    for (const side of [-1, 1]) {
      const lamp = group(root, [side * 1.5, 0, 6.6 + post * 2.1]);
      rod(lamp, [0.025, 0.03, 0.5], kit.black, [0, 0.25, 0]);
      rod(lamp, [0.05, 0.05, 0.12], kit.warm, [0, 0.54, 0], { shadow: false });
      rod(lamp, [0.02, 0.085, 0.05], kit.black, [0, 0.62, 0]);
    }
  }

  // Hedges, trees and a fence
  const hedge = kit.tint(0.29, 0.35, night ? 0.1 : 0.17, 1);
  for (const side of [-1, 1]) {
    const clumps = Array.from({ length: 6 }, (_, bush) => [side * (1.75 + bush * 0.62) - (side < 0 ? 0.2 : 0), 0.26, 5.25 + next() * 0.12, 0.4 + next() * 0.1]);
    foliage(kit, root, clumps, 170, 0.075, hedge, next);
  }
  for (const [x, z, size] of [[-8.5, 9, 1.2], [8.6, 8, 1.35], [-12.5, 4.5, 1.5], [10.5, -2, 1.4], [-7, 14.5, 1], [7.8, 14, 1.1], [13, 5, 1.6], [-14, 9, 1.7], [-10, -9, 1.8], [9, -10, 1.7], [0, -13, 1.9]]) tree(kit, root, [x, 0, z], size, next);
  for (let post = -9; post <= 9; post += 1) {
    if (Math.abs(post) < 2) continue;
    box(root, [0.09, 0.95, 0.09], kit.white, [post * 1.4, 0.47, 16.6], { round: 0.02 });
    if (post !== -2 && post !== 9) for (const y of [0.4, 0.75]) box(root, [1.4, 0.08, 0.03], kit.white, [post * 1.4 + 0.7, y, 16.6], { round: 0.008 });
  }
  const mail = group(root, [2.5, 0, 15.6], -0.3);
  box(mail, [0.08, 1, 0.08], kit.walnut, [0, 0.5, 0]);
  box(mail, [0.24, 0.24, 0.42], kit.tint(0.02, 0.5, 0.45), [0, 1.12, 0], { round: 0.09 });
  box(mail, [0.015, 0.16, 0.05], kit.gold, [0.13, 1.24, -0.08], { round: 0.004 });

  // Grass that moves in the wind
  const wind = { value: 0 };
  root.userData.wind = wind;
  const blade = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-0.011, 0, 0, 0.011, 0, 0, 0, 0.19, 0.03], 3));
  blade.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  const green = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1 });
  green.onBeforeCompile = (shader) => {
    shader.uniforms.wind = wind;
    shader.vertexShader = `uniform float wind;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n transformed.x += position.y * 0.35 * sin(wind * 1.7 + instanceMatrix[3].x * 0.8 + instanceMatrix[3].z * 0.5);'
    );
  };
  const count = 26000;
  const field = new THREE.InstancedMesh(blade, green, count);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let index = 0; index < count; index += 1) {
    let [x, z] = [0, 0];
    do {
      x = (next() - 0.5) * 32;
      z = -6 + next() * 24;
    } while ((x > -7.9 && x < 5.5 && z < 5.1) || (Math.abs(x) < 1.15 && z > 4) || (x < 0 && Math.abs(z + 0.6) < 1.2));
    dummy.position.set(x, -0.02, z);
    dummy.rotation.set(0, next() * Math.PI, 0);
    dummy.scale.setScalar(0.6 + next() * 0.95);
    dummy.updateMatrix();
    field.setMatrixAt(index, dummy.matrix);
    field.setColorAt(index, color.setHSL(0.23 + next() * 0.06, 0.45, (night ? 0.13 : 0.24) + next() * 0.13));
  }
  field.raycast = noRaycast;
  field.receiveShadow = true;
  root.add(field);
  for (let flower = 0; flower < 70; flower += 1) {
    const [x, z] = [(next() > 0.5 ? 1 : -1) * (1.9 + next() * 6), 6 + next() * 10];
    seeThrough(rod(root, [0.004, 0.006, 0.24, 5], kit.leaf, [x, 0.1, z]));
    seeThrough(ball(root, 0.03, kit.tint([0.02, 0.12, 0.78, 0.92][flower % 4], 0.65, 0.68), [x, 0.23, z])).scale.y = 0.6;
  }
}

function tree(kit, root, place, size, next) {
  const body = group(root, place, next() * 6);
  body.scale.setScalar(size);
  rod(body, [0.07, 0.15, 1.7, 10], kit.cladding, [0, 0.85, 0]);
  for (const turn of [0.6, 2.6, 4.6]) {
    const branch = group(body, [0, 1.35, 0], turn);
    rod(branch, [0.03, 0.06, 0.9, 8], kit.cladding, [0, 0.34, 0.24], { rotate: [0.62, 0, 0] });
  }
  const clumps = Array.from({ length: 10 }, (_, clump) => {
    const reach = clump ? 0.68 : 0;
    return [Math.cos(clump * 2.4) * reach, 1.95 + (clump % 4) * 0.34, Math.sin(clump * 2.4) * reach, 0.48 + next() * 0.24];
  });
  foliage(kit, body, clumps, 150, 0.15, kit.tint(0.27, 0.35, kit.night ? 0.1 : 0.17, 1), next);
}

/** Hundreds of separate leaves over a dark core, drawn in one go. */
function foliage(kit, parent, clumps, each, size, core, next) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0).quadraticCurveTo(size * 0.55, size * 0.5, 0, size * 1.25).quadraticCurveTo(-size * 0.55, size * 0.5, 0, 0);
  const leaves = new THREE.InstancedMesh(new THREE.ShapeGeometry(shape, 4), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 }), clumps.length * each);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const hue = 0.23 + next() * 0.06;
  clumps.forEach(([x, y, z, radius], clump) => {
    seeThrough(ball(parent, radius * 0.86, core, [x, y, z])).castShadow = true;
    for (let index = 0; index < each; index += 1) {
      const way = new THREE.Vector3().setFromSphericalCoords(1, Math.acos(1 - 2 * next()), next() * Math.PI * 2);
      dummy.position.set(x, y, z).addScaledVector(way, radius * (0.84 + next() * 0.2));
      dummy.lookAt(dummy.position.x + way.x, dummy.position.y + way.y + 0.7, dummy.position.z + way.z);
      dummy.rotateX(next() * 0.9 - 0.2);
      dummy.rotateZ(next() * 6);
      dummy.scale.setScalar(0.7 + next() * 0.7);
      dummy.updateMatrix();
      leaves.setMatrixAt(clump * each + index, dummy.matrix);
      leaves.setColorAt(clump * each + index, color.setHSL(hue + next() * 0.05, 0.42, (kit.night ? 0.13 : 0.24) + next() * 0.16 + way.y * 0.05));
    }
  });
  leaves.raycast = noRaycast;
  leaves.castShadow = true;
  leaves.receiveShadow = true;
  leaves.frustumCulled = false;
  parent.add(leaves);
}

// --- Rooms ---

function shell(kit, root, W, L, H, materials, holes) {
  floor(root, W, L, materials.floor, [0, 0, 0]);
  wall(root, W, H, materials.wall, [0, 0, -L / 2], 0, holes.end);
  wall(root, W, H, materials.wall, [0, 0, L / 2], Math.PI, holes.start);
  wall(root, L, H, materials.wall, [-W / 2, 0, 0], LEFT, holes.left);
  wall(root, L, H, materials.wall, [W / 2, 0, 0], RIGHT, holes.right);
}

/** Inside the four walls, under the ceiling and clear of the furniture along the walls. */
const inside = ([left, right, near, far], blocks, height) => (x, y, z) =>
  x > left + 0.12 && x < right - 0.12 && z > near + 0.12 && z < far - 0.12 && y > 0.25 && y < height &&
  !blocks.some(([a, b, c, d]) => y < 2.6 && x > a - 0.15 && x < b + 0.15 && z > c - 0.15 && z < d + 0.15);

const chunk = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, index) => list.slice(index * size, (index + 1) * size));

export function buildVault(kit, items, types) {
  const root = new THREE.Group();
  const acts = [];
  const blocks = [];
  const names = Object.keys(types);
  const rank = (item) => (names.includes(item.type) ? names.indexOf(item.type) : names.length);
  const groups = new Map();
  for (const item of [...items].sort((a, b) => rank(a) - rank(b) || b.isFavorite - a.isFavorite || String(a.title).localeCompare(String(b.title)))) {
    const name = types[item.type]?.label || 'Other';
    groups.set(name, [...(groups.get(name) || []), item]);
  }
  const closets = [...groups].flatMap(([name, list]) => chunk(list, 12).map((part, index, all) => ({ name: all.length > 1 ? `${name} ${index + 1}` : name, items: part })));

  const [W, H] = [6.6, 3.1];
  const rows = Math.max(1, Math.ceil(closets.length / 2));
  const L = Math.max(8, rows * 2.3 + 4.6);
  shell(kit, root, W, L, H, { floor: kit.polished, wall: kit.graphite }, { start: [{ x: 0, y: 1.42, radius: 1.21 }] });
  const lid = add(root, new THREE.PlaneGeometry(W, L), kit.graphite, [0, H, 0], { rotate: [Math.PI / 2, 0, 0], shadow: false });
  lid.receiveShadow = false;

  // Steel ribs and light strips
  for (let rib = 0; rib <= Math.floor(L / 1.15); rib += 1) {
    const z = -L / 2 + rib * 1.15;
    for (const side of [-1, 1]) box(root, [0.06, H, 0.09], kit.dark, [side * (W / 2 - 0.03), H / 2, z], { round: 0.01 });
    box(root, [W, 0.07, 0.09], kit.dark, [0, H - 0.035, z], { round: 0.01, shadow: false });
  }
  for (const side of [-1, 1]) {
    box(root, [0.05, 0.03, L - 0.2], kit.cool, [side * 1.1, H - 0.02, 0], { shadow: false, round: 0 });
    box(root, [0.02, 0.03, L - 0.2], kit.warm, [side * (W / 2 - 0.02), 0.06, 0], { shadow: false, round: 0 });
  }
  box(root, [2.1, 0.012, L - 1.6], kit.linen, [0, 0.008, 0], { round: 0.005 });

  soften(kit, root, W, L, H);

  // Way back
  const exit = group(root, [0, 1.42, L / 2 - 0.02], Math.PI);
  const glow = group(exit);
  ring(exit, [1.3, 0.12], kit.steel);
  add(glow, new THREE.CylinderGeometry(1.2, 1.2, 1.2, 48, 1, true), new THREE.MeshStandardMaterial({ color: '#8d949c', metalness: 0.8, roughness: 0.4, side: THREE.BackSide }), [0, 0, -0.6], { rotate: [Math.PI / 2, 0, 0], shadow: false });
  add(glow, new THREE.CircleGeometry(1.2, 48), kit.warm, [0, 0, -1.15], { shadow: false });
  acts.push({ object: exit, label: 'Leave the vault', stand: at(0, L / 2 - 1.2), look: at(0, L / 2, 1.42), run: { type: 'home', from: 'vault' }, door: exit, hide: [glow], round: true, from: 'start' });

  closets.forEach((entry, index) => {
    const left = index % 2 === 0;
    const z = L / 2 - 3.7 - Math.floor(index / 2) * 2.3;
    const x = (left ? -1 : 1) * (W / 2 - 0.62);
    const made = closet(kit, root, entry.name, [x, 0, z], left ? LEFT : RIGHT);
    const inward = left ? 1 : -1;
    const stand = at(x + inward * 2.05, z, 1.5);
    blocks.push([Math.min(x, x - inward * 0.6), Math.max(x, x - inward * 0.6), z - 0.9, z + 0.9]);
    const cupboard = { object: made.body, label: `Open ${entry.name}`, stand, look: at(x, z, 1.3), open: 0, wanted: 0, reach: 6.5, swing: made.swing };
    cupboard.run = { type: 'closet', cupboard };
    cupboard.enabled = () => !cupboard.wanted;
    acts.push(cupboard);
    // A few things stand at eye level instead of up on the top shelf.
    const first = entry.items.length <= 9 ? 3 : 0;
    entry.items.forEach((item, spot) => {
      const { spot: holder, thing } = vaultItem(kit, made.body, item, made.spots[spot + first]);
      acts.push({ object: holder, thing, label: item.title, stand, look: at(x, z, 1.3), run: { type: 'item', id: item.id }, enabled: () => cupboard.open > 0.6 });
    });
  });

  // The far wall: safe-deposit boxes, with your own in the middle
  const end = -L / 2;
  const bank = group(root, [0, 0, end + 0.03]);
  const base = 0.24;
  const [column, row] = [0.58, 0.265];
  const boxes = [];
  for (const side of [-1, 1]) {
    for (let down = 0; down < 10; down += 1) {
      for (let across = 0; across < 3; across += 1) boxes.push([side * (1.43 + column / 2) + (across - (side < 0 ? 2 : 0)) * column, base + row * (9.5 - down), column, row]);
    }
  }
  const lower = [];
  for (let down = 0; down < 2; down += 1) for (let across = 0; across < 4; across += 1) lower.push([(across - 1.5) * 0.655, base + row * (1.5 - down), 0.655, row, 201 + lower.length]);
  depositBoxes(kit, bank, boxes.map((entry, index) => [...entry, 101 + index]), [W, H]);
  depositBoxes(kit, bank, lower, [W, H]);
  box(bank, [W, base - 0.02, 0.12], kit.walnut, [0, base / 2 - 0.01, 0.04], { round: 0.006 });
  box(bank, [W, 0.1, 0.13], kit.walnut, [0, base + row * 10 + 0.06, 0.045], { round: 0.008 });
  box(bank, [W - 0.2, 0.012, 0.02], kit.warm, [0, base + row * 10 + 0.004, 0.09], { round: 0, shadow: false });
  for (const side of [-1, 1]) box(bank, [0.09, row * 10, 0.12], kit.walnut, [side * 1.365, base + row * 5, 0.04], { round: 0.008 });

  // Ones that need a new password come first, then favourites, then whatever changed last
  const health = passwordHealth(items);
  const urgency = (item) => (health.has(item.id) ? 2 : 0) + (item.isFavorite ? 1 : 0);
  const chosen = [...items].filter((item) => !item.broken).sort((a, b) => urgency(b) - urgency(a) || String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 9);
  for (let index = 0; index < 9; index += 1) {
    const [x, y] = [((index % 3) - 1) * 0.87, 1.87 - Math.floor(index / 3) * 0.415];
    const item = chosen[index];
    if (!item) {
      box(bank, [0.846, 0.39, 0.05], kit.steel, [x, y, 0.03], { round: 0.007 });
      continue;
    }
    const spot = namedBox(kit, bank, item, types[item.type]?.label || 'Other', health.get(item.id), [x, y, 0], [0.87, 0.415]);
    acts.push({ object: spot, label: item.title, stand: at(x * 0.7, end + 1.75), look: at(x, end, y), run: { type: 'item', id: item.id } });
  }

  // What the lights add up to
  const count = (kind) => [...health.values()].filter((value) => value === kind).length;
  const [reused, weak] = [count('reused'), count('weak')];
  const problems = [reused && `${reused} use the same password as another`, weak && `${weak} ${weak > 1 ? 'weak passwords' : 'weak password'}`].filter(Boolean).join(' · ');
  const screen = group(bank, [0, 2.46, 0.07]);
  box(screen, [2.6, 0.62, 0.05], kit.black, [0, 0, 0], { round: 0.012 });
  const face = { back: '#14171b', glow: 0.8 };
  plate(screen, items.length ? `${items.length} ${items.length > 1 ? 'things' : 'thing'} kept safe` : 'Your vault is empty', [2.4, 0.26], [0, 0.12, 0.027], { ...face, ink: '#f4ead8' });
  plate(screen, items.length ? problems || 'Every password is strong and used once' : 'Press Add to keep the first thing here', [2.4, 0.17], [0, -0.14, 0.027], { ...face, ink: problems ? '#ffc266' : '#86dfa8' });

  root.add(new THREE.HemisphereLight('#e2e8f2', '#6b5f52', 1.7));
  const top = light(root, 'DirectionalLight', '#eef4ff', 1.5, [1.5, 9, 3]);
  shadows(top, [-L / 2 - 1, L / 2 + 1, -L / 2 - 1, L / 2 + 1, 24]);
  light(root, 'PointLight', '#ffdcae', 4, [0, 2.7, -L / 2 + 2.6], 7);
  light(root, 'PointLight', '#ffe3bd', 10, [0, 2.3, L / 2 - 2.6], 9);

  const bounds = [-W / 2 + 0.1, W / 2 - 0.1, -L / 2 + 0.1, L / 2 - 0.1];
  return {
    root, acts, blocks, bounds,
    air: 'vault',
    surface: (px) => (Math.abs(px) < 1.05 ? 'rug' : 'stone'),
    roomy: inside(bounds, blocks, H - 0.2),
    spawns: { start: facing(at(0, L / 2 - 0.7), at(0, -L / 2, 1.5)) },
    tick(delta, _time, eye) {
      let moving = false;
      for (const act of acts) {
        if (!act.swing) continue;
        // Closets open as you reach them and stay open.
        if (Math.hypot(act.look.x - eye.x, act.look.z - eye.z) < 2.15) act.wanted = 1;
        if (act.wanted - act.open < 0.002) continue;
        act.open = Math.min(1, act.open + delta * 1.1);
        act.swing(THREE.MathUtils.smootherstep(act.open, 0, 1));
        moving = true;
      }
      return moving;
    },
  };
}

export const MAX_FILES = 144;
export const MAX_FOLDERS = 40;

/** One folder is one room: a door for each folder inside it, and a shelf for its files. */
export function buildFolder(kit, { name, parentName, folders, files, depth }, kindOf) {
  const root = new THREE.Group();
  const acts = [];
  const blocks = [];
  const doors = folders.slice(0, MAX_FOLDERS);
  const shelves = chunk(files.slice(0, MAX_FILES), 12);
  // Doors take the left wall and shelves the right. With only one kind, both walls share it.
  const slots = [];
  const place = (list, kind, sides, size) => list.forEach((entry, index) => slots.push({ entry, kind, side: sides[index % sides.length], row: Math.floor(index / sides.length), size }));
  place(doors, 'door', shelves.length ? [-1] : [-1, 1], 1.95);
  place(shelves, 'shelf', doors.length ? [1] : [1, -1], 2.15);
  const L = Math.max(8.4, ...slots.map((slot) => (slot.row + 1) * slot.size + 5.4));
  const [W, H] = [6, 3];
  const spotOf = (slot) => L / 2 - 3.8 - slot.size / 2 - slot.row * slot.size;

  const holes = { left: [], right: [], start: [{ x: 0, width: 1.1, height: 2.15 }] };
  for (const slot of slots) if (slot.kind === 'door') (slot.side < 0 ? holes.left : holes.right).push({ x: slot.side < 0 ? -spotOf(slot) : spotOf(slot), width: 1.1, height: 2.15 });
  // Each level down has its own paint, so depth can be felt as well as read.
  const paint = kit.plaster.clone();
  paint.color.set(['#fff6ea', '#e3e6d8', '#f0d9c2', '#dbe0e2', '#e9d9d2'][depth % 5]);
  shell(kit, root, W, L, H, { floor: kit.floor, wall: paint }, holes);
  paint.userData.keepMaps = true;

  // Ceiling with a long skylight
  for (const side of [-1, 1]) add(root, sheet(W / 2 - 0.55, L), kit.ceiling, [side * (W / 4 + 0.275), H, 0], { rotate: [Math.PI / 2, 0, 0], shadow: false });
  add(root, new THREE.PlaneGeometry(1.1, L), kit.night ? kit.cool : new THREE.MeshBasicMaterial({ color: '#dcedfa' }), [0, H + 0.35, 0], { rotate: [Math.PI / 2, 0, 0], shadow: false });
  for (const side of [-1, 1]) box(root, [0.05, 0.4, L], kit.white, [side * 0.55, H + 0.17, 0], { shadow: false, round: 0 });
  for (let bar = 0; bar <= Math.floor(L / 1.3); bar += 1) box(root, [1.1, 0.07, 0.05], kit.white, [0, H + 0.1, -L / 2 + bar * 1.3], { shadow: false });
  for (const side of [-1, 1]) if (!slots.some((slot) => slot.side === side && slot.kind === 'door')) box(root, [0.024, 0.12, L], kit.white, [side * (W / 2 - 0.012), 0.06, 0], { shadow: false, round: 0.004 });
  box(root, [W, 0.12, 0.024], kit.white, [0, 0.06, -L / 2 + 0.012], { shadow: false, round: 0.004 });
  rug(kit, root, [1.7, L - 2.6], [0, 0.01, -0.2]);
  soften(kit, root, W, L, H);
  for (const side of [-1, 1]) {
    // Slatted oak along the bottom of the wall, stopping at every door
    const taken = slots.filter((slot) => slot.side === side).map((slot) => [spotOf(slot) - (slot.kind === 'door' ? 0.68 : 0.98), spotOf(slot) + (slot.kind === 'door' ? 0.68 : 0.98)]).sort((a, b) => a[0] - b[0]);
    let from = -L / 2;
    for (const [start, end] of [...taken, [L / 2, L / 2]]) {
      const width = start - from;
      if (width > 0.12) {
        fluted(root, width, 0.95, kit.oak, [side * (W / 2 - 0.03), 0.48, from + width / 2], { rotate: [0, side < 0 ? LEFT : RIGHT, 0] });
        box(root, [0.07, 0.035, width], kit.walnut, [side * (W / 2 - 0.035), 0.975, from + width / 2], { round: 0.006 });
      }
      from = end;
    }
  }

  const spawns = { start: facing(at(0, L / 2 - 1), at(0, -L / 2, 1.45)) };
  const exit = folderDoor(kit, root, `Back to ${parentName}`, [0, 0, L / 2], Math.PI, { back: true });
  acts.push({ object: exit.door, label: `Back to ${parentName}`, stand: at(0, L / 2 - 1.5), look: at(0, L / 2, 1.4), run: { type: 'back' }, door: exit.door, leaf: exit.leaf, swing: exit.swing, from: 'start' });

  const covers = [];
  for (const slot of slots) {
    const z = spotOf(slot);
    const wallX = slot.side * (W / 2);
    const turn = slot.side < 0 ? LEFT : RIGHT;
    if (slot.kind === 'door') {
      const { door, leaf, swing } = folderDoor(kit, root, slot.entry.name, [wallX, 0, z], turn, { order: doors.indexOf(slot.entry) });
      const stand = at(wallX - slot.side * 1.7, z);
      acts.push({ object: door, label: `Open ${slot.entry.name}`, stand, look: at(wallX, z, 1.4), reach: 7, run: { type: 'folder', id: slot.entry.id, name: slot.entry.name }, door, leaf, swing, from: slot.entry.id });
      spawns[slot.entry.id] = facing(at(wallX - slot.side * 1.2, z), at(0, z - 2.5, 1.45));
    } else {
      const x = wallX - slot.side * 0.46;
      const { body, spots } = bookcase(kit, root, [x, 0, z], turn, slot.row + depth);
      blocks.push([Math.min(x, wallX), Math.max(x, wallX), z - 0.95, z + 0.95]);
      const stand = at(x - slot.side * 1.95, z, 1.4);
      slot.entry.forEach((file, index) => {
        const kind = kindOf(file);
        const { spot, thing, cover } = driveFile(kit, body, file, kind, spots[index]);
        if (cover) covers.push({ file, frame: cover, top: !['image', 'photo', 'video'].includes(kind) });
        acts.push({ object: spot, thing, label: file.name, stand, look: at(x, z, 1.2), run: { type: 'file', file } });
      });
    }
  }

  // The far wall: an arched niche with a picture in it, between a tree and a chair
  const end = -L / 2;
  const arch = new THREE.Shape();
  arch.moveTo(-1.05, 0.0).lineTo(-1.05, 1.62).absarc(0, 1.62, 1.05, Math.PI, 0, true).lineTo(1.05, 0).closePath();
  const back = add(root, new THREE.ShapeGeometry(arch, 40), kit.limewash, [0, 0, end + 0.012], { shadow: false });
  back.receiveShadow = true;
  const rim = new THREE.CatmullRomCurve3([[-1.05, 0], [-1.05, 0.8], [-1.05, 1.62], ...Array.from({ length: 15 }, (_, index) => [-Math.cos(((index + 1) / 16) * Math.PI) * 1.05, 1.62 + Math.sin(((index + 1) / 16) * Math.PI) * 1.05]), [1.05, 1.62], [1.05, 0.8], [1.05, 0]].map(([px, py]) => new THREE.Vector3(px, py, end + 0.02)));
  add(root, new THREE.TubeGeometry(rim, 90, 0.028, 10), kit.walnut);
  pool(kit, root, [2, 2.2], [0, 2.62, end + 0.03]);
  painting(kit, root, [0, 1.55, end + 0.014], 0, [1.15, 0.85], (depth + 3) * 991 + name.length);
  plate(root, slots.length ? name : `${name} is empty`, [0.9, 0.13], [0, 0.98, end + 0.025], { back: '#c9a15a', ink: '#2a1d10', rotate: [0, 0, 0] });
  kit.put(root, 'cabinet', [0, 0.02, end + 0.3], { size: 0.7 });
  kit.put(root, 'vase-jug', [-0.6, 0.5, end + 0.3], { size: 0.8 });
  kit.put(root, 'succulent', [0.6, 0.5, end + 0.3], { size: 1.1 });
  grounded(kit, root, [2.2, 1], [0, 0.02, end + 0.3]);
  blocks.push([-0.9, 0.9, end, end + 0.55]);
  plant(kit, root, [-W / 2 + 0.5, 0.01, end + 0.55], 1.1);
  kit.put(root, 'chair', [W / 2 - 0.75, 0.01, end + 0.85], { size: 0.92, turn: -0.75 });
  grounded(kit, root, [1.4, 1.4], [W / 2 - 0.75, 0.01, end + 0.85]);
  blocks.push([-W / 2, -W / 2 + 0.8, end, end + 0.85], [W / 2 - 1.2, W / 2, end, end + 1.35]);

  root.add(new THREE.HemisphereLight(kit.night ? '#a8b8dd' : '#eaf3ff', '#cdb596', kit.night ? 0.7 : 0.95));
  const day = light(root, 'DirectionalLight', kit.night ? '#c6d4ff' : '#fff4dd', kit.night ? 0.8 : 1.9, [1.2, 10, 1.6]);
  shadows(day, [-L / 2 - 1, L / 2 + 1, -L / 2 - 1, L / 2 + 1, 24]);
  light(root, 'PointLight', '#ffdcae', kit.night ? 12 : 4, [0, 2.4, L / 2 - 2.5], 9);
  light(root, 'PointLight', '#ffdcae', kit.night ? 12 : 4, [0, 2.4, -L / 2 + 2], 9);

  const bounds = [-W / 2 + 0.1, W / 2 - 0.1, -L / 2 + 0.1, L / 2 - 0.1];
  return {
    root, acts, blocks, covers, spawns, bounds,
    air: 'room',
    surface: (px, pz) => (Math.abs(px) < 0.85 && Math.abs(pz + 0.2) < L / 2 - 1.3 ? 'rug' : 'wood'),
    roomy: inside(bounds, blocks, H - 0.15),
    tick: () => false,
  };
}
