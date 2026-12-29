import * as THREE from 'three';
import { add, ball, box, fluted, grounded, group, plate, pool, random, ring, rod, soften, wall } from './kit';
import { bookcase, closet, curtain, depositBoxes, dial, driveFile, folderDoor, namedBox, painting, pendant, plant, rug, sofa, table, vaultDoor, vaultItem } from './objects';
import { ART, identityOf } from './identity';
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

  const follow = [sky(kit, root), ...garden(kit, root)];

  // House shell. Walls are cut open where the doors and windows are.
  const windows = [-3.1, 3.1].map((place) => ({ x: place, y: 0.75, width: 2, height: 1.65 }));
  floor(root, W, D, kit.floor, [0, 0.02, 0]);
  add(root, new THREE.BoxGeometry(W + 0.7, 0.2, D + 0.7), kit.stone, [0, -0.09, 0]);
  wall(root, W, H, kit.plaster, [0, 0, z], Math.PI, [{ x: 0, width: 1.5, height: 2.35 }, ...windows], T / 2);
  wall(root, W + T * 2, H + 0.1, kit.outside, [0, 0, z + T], 0, [{ x: 0, width: 1.5, height: 2.35 }, ...windows], T / 2);
  wall(root, W, H, kit.limewash, [0, 0, -z], 0, [{ x: 0, y: 1.42, radius: 1.24 }]);
  wall(root, D, H, kit.plaster, [-x, 0, 0], LEFT, [{ x: 0.6, width: 1.1, height: 2.15 }]);
  const side = { x: 0.4, y: 0.75, width: 3, height: 1.65 };
  wall(root, D, H, kit.plaster, [x, 0, 0], RIGHT, [side], T / 2);
  wall(root, D + T * 2, H + 0.1, kit.cladding, [x + T, 0, 0], LEFT, [{ ...side, x: -0.4 }], T / 2);
  // The passage to Drive runs through this side, so it steps aside while someone is in it.
  const annex = wall(root, D + T * 2, H + 0.1, kit.cladding, [-x - 2.4, 0, 0], RIGHT);
  box(root, [2.4, H + 0.1, 0.1], kit.cladding, [-x - 1.2, H / 2 + 0.05, z + 0.1], { round: 0 });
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
  for (const face of [-1, 1]) {
    for (let strip = 0; strip < 6; strip += 1) box(pivot, [0.2, 2.2, 0.012], kit.oak, [0.17 + strip * 0.232, 1.16, face * 0.034], { round: 0.004 });
    rod(pivot, [0.016, 0.016, 1.1], kit.black, [1.34, 1.15, face * 0.1]);
    for (const y of [0.7, 1.6]) rod(pivot, [0.01, 0.01, 0.07], kit.black, [1.34, y, face * 0.065], { rotate: [Math.PI / 2, 0, 0] });
  }
  rug(kit, root, [1.3, 0.75], [0, 0.03, z - 0.75], { pile: kit.woven('#8a7a63'), trim: kit.woven('#4d4336') });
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
  painting(kit, root, [-3.4, 1.78, -z + 0.002], 0, 'bouquet', 0.86);
  painting(kit, root, [-x + 0.002, 1.72, 2.75], LEFT, 'park', 1.7);
  sideboard(kit, root, [3.4, 0.02, -z + 0.27]);

  const vault = vaultDoor(kit, root, [0, 1.42, -z + 0.02]);
  box(root, [2.6, 0.06, 0.9], kit.stone, [0, 0.04, -z + 0.42], { round: 0.02 });
  acts.push({ object: vault.door, label: 'Open the vault', stand: at(0, -1.7), look: at(0, -z, 1.42), reach: 8, enabled: () => !outside, run: { type: 'vault' }, door: vault.door, leaf: vault.leaf, swing: vault.swing, slow: 3, round: true, from: 'vault' });
  const drive = folderDoor(kit, root, 'Drive', [-x, 0.02, -0.6], LEFT, { look: identityOf(null) });
  acts.push({ object: drive.door, label: 'Open Drive', stand: at(-3.2, -0.6), look: at(-x, -0.6, 1.4), reach: 6, enabled: () => !outside, run: { type: 'folder', id: null, name: 'Drive' }, door: drive.door, leaf: drive.leaf, swing: drive.swing, hide: [annex], from: 'drive' });

  // Light
  root.add(new THREE.HemisphereLight(night ? '#7f95c9' : '#dfebff', night ? '#2b2a35' : '#e2d9c9', night ? 0.55 : 1.35));
  const sun = light(root, 'DirectionalLight', night ? '#a9c0ff' : '#fff0d2', night ? 0.9 : 3.6, [9, 13.5, 13]);
  sun.target.position.set(0, 0, 1);
  root.add(sun.target);
  shadows(sun, [-14, 14, -12, 13, 45], 3072);
  light(root, 'PointLight', night ? '#ffd9a0' : '#ffeed8', night ? 13 : 4.5, [-1.6, 2, 0.4], 11);
  light(root, 'PointLight', night ? '#ffd9a0' : '#ffeed8', night ? 13 : 4.5, [1.8, 2, 0.4], 11);
  light(root, 'PointLight', '#cfe2ff', 5, [0, 1.8, -z + 1.5], 5);
  if (night) light(root, 'PointLight', '#ffcf8c', 12, [0, 2.1, z + 1.5], 9);

  const within = (px, pz) => Math.abs(px) < x && Math.abs(pz) < z;
  let open = 0;
  return {
    root,
    acts,
    vault,
    heart: new THREE.Vector3(1, 1.5, 0.8),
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
    fog: night ? ['#20262f', 30, 160] : ['#c4cfcf', 45, 260],
    bounds: [-13, 13, -z + 0.1, 17],
    blocks: [
      [-x - 2.5, -0.75, z - 0.12, z + 0.22], [0.75, x + 0.2, z - 0.12, z + 0.22],
      [-x - 2.5, -x, -z, z], [x, x + 0.25, -z, z],
      [3.85, 4.9, -0.75, 1.75], [2.25, 3.25, 0, 1], [2.5, 4.3, -z, -z + 0.5], [1.65, 2.6, 1.9, 2.8], [-4.6, -4.1, -z, -z + 0.65], [-4.75, -4.05, 3.45, 4.2],
      // Out in the garden: the flower beds, the bench, the lamp and the nearer trees
      [-7.5, -1.2, z, 5.85], [1.2, 5.4, z, 5.85], [3.9, 5.3, 7.7, 8.7], [-2.3, -1.9, 14.5, 14.9], [-9, -8.2, 9, 9.8], [8.5, 9.5, 5.9, 6.9], [11.1, 11.9, 11.8, 12.6],
    ],
    /** Going in or out always leads through the front door. */
    route: (from, to) => (from.z > z === to.z > z ? [to] : [at(0, from.z > z ? z + 1.3 : z - 1.1), at(0, from.z > z ? z - 1.1 : z + 1.3), to]),
    spawns: { start: facing(at(1.1, 14.5), at(0, 0, 2.1)), vault: facing(at(0, -2), at(0, 4)), drive: facing(at(-3.4, -0.6), at(4, 0)) },
    view: (spot) => follow.forEach((move) => move(spot)),
    tick(delta, _time, eye) {
      outside = eye.z > z;
      const near = Math.hypot(eye.x, eye.z - z) < 3.4 ? 1 : 0;
      open += (near - open) * Math.min(1, delta * 4);
      pivot.rotation.y = open * 1.65;
      this.gate = open < 0.55 ? entry.shut : null;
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

/** A photographed park, or the same kind of place by moonlight. It stays around you, so its horizon is always level. */
function sky(kit, root) {
  const { night } = kit;
  // The picture stops a little below the horizon, where the lawn takes over.
  const dome = new THREE.SphereGeometry(150, 64, 40, 0, Math.PI * 2, 0, (102 / 180) * Math.PI).scale(-1, 1, 1);
  const material = new THREE.MeshBasicMaterial({ map: kit.library.pictures.now.get(night ? 'sky-night' : 'sky-day'), color: night ? '#8f9bb8' : '#ffffff', fog: false, toneMapped: false, depthWrite: false });
  material.userData.keepMaps = true;
  const mesh = seeThrough(new THREE.Mesh(dome, material));
  // Turned so that the sun in the picture stands where the light comes from
  mesh.rotation.y = night ? 2.51 : 2.78;
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  mesh.userData.floor = false;
  root.add(mesh);
  return (eye) => mesh.position.copy(eye);
}

const TREES = {
  oak: { half: 2.472, middle: [0.055, 0.92], picture: 'oak-view' },
  ash: { half: 2.347, middle: [0.15, 0.76], picture: 'ash-view' },
};

/**
 * Trees far too fine to draw leaf by leaf. Each was photographed from eight sides, and shows the side you are on.
 * A second copy that only the sun can see gives it its shadow.
 */
function trees(kit, root, list) {
  const sides = Array.from({ length: 8 }, (_, side) => {
    const plane = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const { uv } = plane.attributes;
    for (let index = 0; index < 4; index += 1) uv.setXY(index, (uv.getX(index) + (side % 4)) / 4, (uv.getY(index) + (side < 4 ? 1 : 0)) / 2);
    plane.userData.shared = true;
    return plane;
  });
  const turns = [];
  for (const [kind, { half, middle, picture: name }] of Object.entries(TREES)) {
    const own = list.filter((entry) => entry.kind === kind);
    if (!own.length) continue;
    kit.once(kit.library.pictures, name, (map) => {
      map.premultiplyAlpha = true;
      const material = new THREE.MeshBasicMaterial({ map, color: kit.night ? '#2c3547' : '#f4f0e6', alphaTest: 0.35, alphaToCoverage: true, toneMapped: false, side: THREE.DoubleSide });
      // Leaf edges keep the colour of the leaf instead of fading to black.
      material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb /= max(diffuseColor.a, 0.02);');
      };
      const unseen = new THREE.MeshBasicMaterial({ map, alphaTest: 0.35, side: THREE.DoubleSide, colorWrite: false, depthWrite: false });
      for (const entry of [material, unseen]) entry.userData.keepMaps = true;
      for (const { x, z, size } of own) {
        const [across, deep] = [x + middle[0] * size, z + middle[1] * size];
        const tree = seeThrough(new THREE.Mesh(sides[0], material));
        tree.position.set(across, -0.04, deep);
        tree.scale.set(half * 2 * size, half * 2 * size, 1);
        const shade = seeThrough(new THREE.Mesh(sides[1], unseen));
        shade.position.copy(tree.position);
        shade.scale.copy(tree.scale);
        shade.rotation.y = Math.PI / 4;
        shade.castShadow = true;
        root.add(tree, shade);
        add(root, new THREE.PlaneGeometry(size * 1.5, size * 1.5), kit.under, [x, 0.012, z], { shadow: false, rotate: [-Math.PI / 2, 0, 0] }).raycast = noRaycast;
        turns.push((eye) => {
          const angle = Math.atan2(eye.x - across, eye.z - deep);
          tree.rotation.y = angle;
          tree.geometry = sides[(Math.round(angle / (Math.PI / 4)) + 8) % 8];
        });
      }
    });
  }
  return (eye) => turns.forEach((turn) => turn(eye));
}

const lawnShape = () => {
  const geometry = new THREE.CircleGeometry(60, 64);
  const { uv } = geometry.attributes;
  for (let index = 0; index < uv.count; index += 1) uv.setXY(index, uv.getX(index) * 120, uv.getY(index) * 120);
  return geometry;
};

/** An uneven slab of stone with worn edges. */
function flagstone(next, radius) {
  const points = Array.from({ length: 9 }, (_, index) => {
    const angle = ((index + (next() - 0.5) * 0.5) / 9) * Math.PI * 2;
    const reach = radius * (0.86 + next() * 0.22);
    return new THREE.Vector2(Math.cos(angle) * reach * 1.25, Math.sin(angle) * reach);
  });
  const outline = new THREE.Shape(new THREE.SplineCurve([...points, points[0]]).getPoints(40));
  return new THREE.ExtrudeGeometry(outline, { depth: 0.035, bevelSize: 0.02, bevelThickness: 0.015, bevelSegments: 3 }).rotateX(-Math.PI / 2);
}

/** Returns what has to move with the person looking. */
function garden(kit, root) {
  const { night } = kit;
  const next = random(17);
  const between = (low, high) => low + next() * (high - low);

  // The lawn fades into the grass of the photograph, so there is no edge to see.
  const lawn = kit.grass.clone();
  lawn.userData.keepMaps = true;
  lawn.transparent = true;
  lawn.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec2 spot;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n spot = position.xy;');
    shader.fragmentShader = `varying vec2 spot;\n${shader.fragmentShader}`.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      #ifdef USE_MAP
        float patches = texture2D(map, vMapUv * 0.083).r + texture2D(map, vMapUv * 0.031 + 0.4).r;
        diffuseColor.rgb *= 0.55 + patches;
      #endif
      diffuseColor.a *= 1.0 - smoothstep(16.0, 46.0, length(spot));`
    );
  };
  const ground = walkable(add(root, lawnShape(), lawn, [0, -0.02, 0], { rotate: [-Math.PI / 2, 0, 0] }));
  ground.receiveShadow = true;

  for (let step = 0; step < 10; step += 1) {
    const stone = walkable(add(root, flagstone(next, between(0.5, 0.58)), kit.stone, [Math.sin(step * 0.9) * 0.2, 0, 5.55 + step * 1.16], { rotate: [0, between(-0.3, 0.3), 0] }));
    stone.receiveShadow = true;
  }
  for (let post = 0; post < 5; post += 1) {
    for (const side of [-1, 1]) {
      const lamp = group(root, [side * 1.35, 0, 6.6 + post * 2.1]);
      rod(lamp, [0.022, 0.026, 0.5], kit.black, [0, 0.25, 0]);
      rod(lamp, [0.045, 0.045, 0.11], kit.warm, [0, 0.54, 0], { shadow: false });
      for (let bar = 0; bar < 4; bar += 1) rod(lamp, [0.004, 0.004, 0.12, 6], kit.black, [Math.cos(bar * 1.571) * 0.048, 0.54, Math.sin(bar * 1.571) * 0.048], { shadow: false });
      rod(lamp, [0.055, 0.055, 0.014], kit.black, [0, 0.48, 0]);
      rod(lamp, [0.012, 0.08, 0.05], kit.black, [0, 0.62, 0]);
    }
  }

  // Flower beds along the front, edged in stone
  const [shrubs, ferns, daisies, flowers] = [[], [], [], []];
  const turn = () => next() * Math.PI * 2;
  for (const side of [-1, 1]) {
    const [from, to] = side < 0 ? [-7.3, -1.35] : [1.35, 5.2];
    const [width, middle] = [to - from, (from + to) / 2];
    box(root, [width, 0.1, 0.95], kit.soil, [middle, 0.02, 5.22], { round: 0.02 });
    for (let edge = 0; edge < width / 0.34; edge += 1) box(root, [0.32, 0.14, 0.12], kit.stone, [from + 0.17 + edge * 0.34, 0.045, 5.75], { round: 0.03, rotate: [0, between(-0.05, 0.05), between(-0.03, 0.03)] });
    for (let x = from + 0.2; x < to - 0.1; x += 0.17) shrubs.push({ x, y: 0.05, z: between(4.92, 5.16), turn: turn(), size: between(1.35, 1.95), pick: `shrub_03_${'abcd'[Math.floor(next() * 4)]}` });
    for (let x = from + 0.35; x < to - 0.2; x += 0.62) ferns.push({ x: x + between(-0.1, 0.1), y: 0.06, z: between(5.25, 5.4), turn: turn(), size: between(0.6, 0.85), pick: `fern_02_${'bcad'[Math.floor(next() * 4)]}` });
    for (let x = from + 0.2; x < to - 0.1; x += 0.24) daisies.push({ x: x + between(-0.05, 0.05), y: 0.06, z: between(5.5, 5.62), turn: turn(), size: between(1.1, 1.7), pick: `gazania_${'cdhgfe'[Math.floor(next() * 6)]}` });
    for (let x = from + 0.3; x < to - 0.1; x += 0.3) flowers.push({ x: x + between(-0.1, 0.1), y: 0.05, z: between(5.2, 5.5), turn: turn(), size: between(1, 1.4), pick: `plant_0${1 + Math.floor(next() * 4)}` });
  }
  kit.scatter(root, 'shrub', shrubs, { shadow: true });
  kit.scatter(root, 'fern', ferns, { shadow: true });
  kit.scatter(root, 'gazania', daisies);
  kit.scatter(root, 'periwinkle', flowers, { shadow: true });

  // A lawn that wants mowing, thickest where you walk
  const small = matchMedia('(pointer: coarse)').matches ? 0.5 : 1;
  const free = (x, z) => !((x > -7.9 && x < 5.6 && z < 5.95) || (Math.abs(x) < 0.85 && z > 4 && z < 16.6) || (x < 0 && Math.abs(z + 0.6) < 1.2));
  const sow = (count, picks, [low, high], reach) => {
    // Three beds, so the ones behind you need not be drawn
    const beds = [[], [], []];
    for (let index = 0; index < count * small; index += 1) {
      let [x, z] = [0, 0];
      do {
        const out = next() ** 1.5 * reach;
        x = (next() > 0.5 ? 1 : -1) * (0.7 + out);
        z = between(-3, 19);
      } while (!free(x, z));
      beds[z < 6 ? 0 : x < 0 ? 1 : 2].push({ x, y: -0.02, z, turn: turn(), size: between(low, high), pick: picks[Math.floor(next() * picks.length)] });
    }
    for (const bed of beds) if (bed.length) kit.scatter(root, 'grass', bed);
  };
  sow(6500, ['tiny_a', 'tiny_e', 'tiny_f'], [0.9, 1.7], 13);
  sow(1100, ['small_a', 'small_b'], [0.7, 1.2], 11);
  sow(420, ['tall_a', 'tall_c'], [0.5, 0.95], 13);
  sow(110, ['mid_b'], [0.8, 1.2], 9);
  kit.scatter(root, 'gazania', Array.from({ length: 46 * small }, () => ({ x: (next() > 0.5 ? 1 : -1) * between(1.7, 9), y: -0.01, z: between(6.4, 16), turn: turn(), size: between(0.7, 1.1), pick: `gazania_${'cdgf'[Math.floor(next() * 4)]}` })));

  // A picket fence with a gate-wide gap, a letterbox and somewhere to sit
  const pickets = [];
  for (let picket = 0; picket < 74; picket += 1) for (const side of [-1, 1]) pickets.push([side * (1.75 + picket * 0.15), 0.44, 16.62]);
  const board = new THREE.Shape();
  board.moveTo(-0.036, -0.4).lineTo(0.036, -0.4).lineTo(0.036, 0.36).lineTo(0, 0.42).lineTo(-0.036, 0.36).closePath();
  const fence = new THREE.InstancedMesh(new THREE.ExtrudeGeometry(board, { depth: 0.014, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1 }), kit.white, pickets.length);
  pickets.forEach((spot, index) => fence.setMatrixAt(index, new THREE.Matrix4().makeTranslation(...spot)));
  fence.castShadow = fence.receiveShadow = true;
  root.add(seeThrough(fence));
  for (const side of [-1, 1]) {
    for (const y of [0.24, 0.66]) box(root, [11.1, 0.07, 0.03], kit.white, [side * 7.2, y, 16.6], { round: 0.006 });
    for (let post = 0; post < 6; post += 1) {
      box(root, [0.1, 1, 0.1], kit.white, [side * (1.66 + post * 2.22), 0.48, 16.57], { round: 0.012 });
      box(root, [0.14, 0.03, 0.14], kit.white, [side * (1.66 + post * 2.22), 0.99, 16.57], { round: 0.01 });
    }
  }
  letterbox(kit, root, [2.3, 0, 15.9], -0.35);
  kit.put(root, 'bench', [4.6, 0, 8.2], { turn: -0.35 });
  kit.put(root, 'streetlamp', [-2.1, 0, 14.7], { size: 0.72, turn: 0.4 });
  if (night) light(root, 'PointLight', '#ffd08a', 14, [-2.1, 2.55, 14.7], 9);

  const view = trees(kit, root, [
    { kind: 'ash', x: -8.6, z: 9.4, size: 1.35 }, { kind: 'oak', x: 9, z: 6.4, size: 1.55 }, { kind: 'oak', x: -12.8, z: 3.4, size: 1.7 },
    { kind: 'ash', x: 11.5, z: 12.2, size: 1.45 }, { kind: 'ash', x: 8.4, z: -6.5, size: 1.7 }, { kind: 'oak', x: -12.5, z: 14.5, size: 1.5 },
    { kind: 'ash', x: -13, z: -7, size: 1.9 }, { kind: 'oak', x: 16, z: -2, size: 1.9 },
  ]);
  return [view];
}

function letterbox(kit, root, place, turn) {
  const mail = group(root, place, turn);
  box(mail, [0.09, 1.05, 0.09], kit.walnut, [0, 0.5, 0], { round: 0.008 });
  box(mail, [0.2, 0.03, 0.44], kit.walnut, [0, 1.04, 0], { round: 0.006 });
  const paint = kit.paint('#3d464f');
  const outline = new THREE.Shape();
  outline.moveTo(-0.1, 0).lineTo(-0.1, 0.12).absarc(0, 0.12, 0.1, Math.PI, 0, true).lineTo(0.1, 0).closePath();
  add(mail, new THREE.ExtrudeGeometry(outline, { depth: 0.42, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 24 }), paint, [0, 1.06, -0.21]);
  add(mail, new THREE.ExtrudeGeometry(outline, { depth: 0.01, bevelSize: 0.012, bevelThickness: 0.005, bevelSegments: 2, curveSegments: 24 }), paint, [0, 1.06, 0.218]);
  rod(mail, [0.006, 0.006, 0.03], kit.brass, [0, 1.25, 0.245], { rotate: [Math.PI / 2, 0, 0] });
  ball(mail, 0.012, kit.brass, [0, 1.25, 0.262]);
  box(mail, [0.008, 0.15, 0.022], kit.brass, [0.112, 1.24, -0.05], { round: 0.003 });
  box(mail, [0.008, 0.05, 0.07], kit.brass, [0.112, 1.3, -0.028], { round: 0.003 });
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
  shell(kit, root, W, L, H, { floor: kit.polished, wall: kit.graphite }, { start: [{ x: 0, y: 1.42, radius: 1.24 }] });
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
/** Doors on the left, shelves on the right, both in the order they were made, so nothing moves when something is added. */
export function buildFolder(kit, { id, name, parentName, folders, files }, kindOf) {
  const look = identityOf(id);
  const root = new THREE.Group();
  const acts = [];
  const blocks = [];
  // The first part of an id is the moment it was made.
  const oldestFirst = (a, b) => (a.id < b.id ? -1 : 1);
  const doors = folders.slice(0, MAX_FOLDERS).sort(oldestFirst);
  const shelves = chunk(files.slice(0, MAX_FILES).sort(oldestFirst), 12);
  const slots = [];
  const place = (list, kind, sides, size) => list.forEach((entry, index) => slots.push({ entry, kind, side: sides[index % sides.length], row: Math.floor(index / sides.length), size }));
  place(doors, 'door', shelves.length || doors.length <= 5 ? [-1] : [-1, 1], 1.95);
  place(shelves, 'shelf', doors.length || shelves.length <= 3 ? [1] : [1, -1], 2.15);
  const L = Math.max(8.4, ...slots.map((slot) => (slot.row + 1) * slot.size + 4.6));
  const [W, H] = [6, 3];
  const spotOf = (slot) => L / 2 - 2.7 - slot.size / 2 - slot.row * slot.size;

  const holes = { left: [], right: [], start: [{ x: 0, width: 1.1, height: 2.15 }] };
  for (const slot of slots) if (slot.kind === 'door') (slot.side < 0 ? holes.left : holes.right).push({ x: slot.side < 0 ? -spotOf(slot) : spotOf(slot), width: 1.1, height: 2.15 });
  shell(kit, root, W, L, H, { floor: kit.floor, wall: kit.wall(look.wall) }, holes);

  // Ceiling with a long skylight, and the real sky above it
  const view = sky(kit, root);
  for (const side of [-1, 1]) add(root, sheet(W / 2 - 0.55, L), kit.ceiling, [side * (W / 4 + 0.275), H, 0], { rotate: [Math.PI / 2, 0, 0], shadow: false });
  for (const side of [-1, 1]) box(root, [0.05, 0.4, L], kit.white, [side * 0.55, H + 0.17, 0], { shadow: false, round: 0 });
  for (let bar = 0; bar <= Math.floor(L / 1.3); bar += 1) box(root, [1.1, 0.07, 0.05], kit.white, [0, H + 0.1, -L / 2 + bar * 1.3], { shadow: false });
  for (const side of [-1, 1]) if (!slots.some((slot) => slot.side === side && slot.kind === 'door')) box(root, [0.024, 0.12, L], kit.white, [side * (W / 2 - 0.012), 0.06, 0], { shadow: false, round: 0.004 });
  box(root, [W, 0.12, 0.024], kit.white, [0, 0.06, -L / 2 + 0.012], { shadow: false, round: 0.004 });
  rug(kit, root, [1.7, L - 2.6], [0, 0.01, -0.2], { pile: kit.woven(look.door), trim: kit.mount });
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
      const { door, leaf, swing } = folderDoor(kit, root, slot.entry.name, [wallX, 0, z], turn, { look: identityOf(slot.entry.id) });
      const stand = at(wallX - slot.side * 1.7, z);
      acts.push({ object: door, label: `Open ${slot.entry.name}`, stand, look: at(wallX, z, 1.4), reach: 7, run: { type: 'folder', id: slot.entry.id, name: slot.entry.name }, door, leaf, swing, from: slot.entry.id });
      spawns[slot.entry.id] = facing(at(wallX - slot.side * 1.2, z), at(0, z - 2.5, 1.45));
    } else {
      const x = wallX - slot.side * 0.46;
      const { body, spots } = bookcase(kit, root, [x, 0, z], turn, slot.row, kit.wall(look.wall));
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
  painting(kit, root, [0, 1.76, end + 0.014], 0, look.art[0], Math.min(1.36, 1 * ART[look.art[0]]));
  box(root, [0.86, 0.13, 0.012], kit.brass, [0, 1.1, end + 0.018], { round: 0.004 });
  plate(root, slots.length ? name : `${name} is empty`, [0.83, 0.105], [0, 1.1, end + 0.026]);
  kit.put(root, 'cabinet', [0, 0.02, end + 0.3], { size: 0.7 });
  const [statue, size, face] = look.statue;
  kit.put(root, statue, [0, 0.5, end + 0.32], { size, turn: face });
  kit.put(root, 'vase-jug', [-0.62, 0.5, end + 0.3], { size: 0.8 });
  kit.put(root, 'succulent', [0.62, 0.5, end + 0.3], { size: 1.1 });
  grounded(kit, root, [2.2, 1], [0, 0.02, end + 0.3]);
  blocks.push([-0.9, 0.9, end, end + 0.55]);
  plant(kit, root, [-W / 2 + 0.5, 0.01, end + 0.55], 1.1);
  let tell = null;
  if (look.corner === 'grandfather') {
    kit.put(root, 'grandfather', [W / 2 - 0.62, 0.01, end + 0.24]);
    tell = dial(kit, root, [W / 2 - 0.62, 1.745, end + 0.24 + 0.128], 0.15);
  }
  if (look.corner === 'barrel') {
    kit.put(root, 'barrel', [W / 2 - 0.62, 0.01, end + 0.6]);
    kit.put(root, 'plant', [W / 2 - 0.62, 0.88, end + 0.6], { size: 0.7 });
  } else if (look.corner !== 'grandfather') kit.put(root, look.corner, [W / 2 - 0.75, 0.01, end + 0.85], { size: 0.92, turn: -0.75 });
  grounded(kit, root, [1.4, 1.4], [W / 2 - 0.7, 0.01, end + (look.corner === 'grandfather' ? 0.3 : 0.8)]);

  // Paintings by the way in, and along a wall that has nothing else on it
  const pictures = [look.art[1], look.art[2], look.art[0]];
  for (const side of [-1, 1]) {
    const bare = !slots.some((slot) => slot.side === side);
    const places = bare ? Array.from({ length: Math.floor((L - 3) / 2.6) }, (_, index) => L / 2 - 1.6 - index * 2.6) : [L / 2 - 1.5];
    for (const [index, z] of places.entries()) {
      const shown = pictures[(index + (side < 0 ? 0 : 1)) % 3];
      painting(kit, root, [side * (W / 2 - 0.002), 1.78, z], side < 0 ? LEFT : RIGHT, shown, Math.min(1.5, 0.96 * ART[shown]));
      pool(kit, group(root, [side * (W / 2 - 0.012), 0, z], side < 0 ? LEFT : RIGHT), [1.9, 1.7], [0, 2.75, 0]);
    }
  }
  blocks.push([-W / 2, -W / 2 + 0.8, end, end + 0.85], [W / 2 - 1.2, W / 2, end, end + 1.35]);

  root.add(new THREE.HemisphereLight(kit.night ? '#a8b8dd' : '#eaf3ff', '#f1ebe0', kit.night ? 0.7 : 1.75));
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
    view,
    tick() {
      tell?.();
      return false;
    },
  };
}
