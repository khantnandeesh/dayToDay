import * as THREE from 'three';
import { join, moves } from './merge';
import { add, ball, box, fluted, grounded, group, halo, plate, random, ring, rod, soften, wall } from './kit';
import { bell, clayLamp, cusped, jaali, jhoola, kalash, mandalaLeaf, matkas, mehrab, pillar, rangoli, rosette, roundFrame, samai, stand, tiles, toran, tulsi, turned, urli } from './craft';
import { bookcase, closet, curtain, depositBoxes, dial, driveFile, folderDoor, namedBox, painting, pendant, plant, sofa, switches, table, vaultDoor, vaultItem } from './objects';
import { openPassage, wayTo } from './passage';
import { GARDEN_HAS, HALL_HAS, MAX_FILES, aisles, arrange, outline, treesOf, vaultOf } from './plan';
import { ART, identityOf } from './identity';
import { passwordHealth } from '@/lib/vault-health';

/**
 * Each place returns { root, blocks, bounds, acts, spawns, tick }.
 * blocks: boxes on the floor nobody can walk through, as [left, right, near, far].
 * acts: things that can be used, with where to stand and where to look.
 * surface(x, z) names what is underfoot, and roomy(x, y, z) says where the camera may float when zoomed out.
 * later: more to build, piece by piece, before anyone sees the place.
 * An act with a door also has { door, leaf, hide, round }, and `from` names the spawn just inside it:
 * the leaf is out of the way while someone arrives, and `hide` is what fills the opening otherwise.
 */
const EYE = 1.62;
const at = (x, z, y = EYE) => new THREE.Vector3(x, y, z);
const facing = (point, look) => ({ point, look });
const LEFT = Math.PI / 2;
const RIGHT = -Math.PI / 2;

/** A run of something done on the spot: it is given the house itself, to make sounds and moves with. */
const doing = (act) => ({ type: 'do', act });

/**
 * A door that stays as it was left. Open, it shows the passage behind it, and can be closed again.
 * `id` is the inner of the two rooms it joins. The door itself is at the outer one, so on the inner side there is only
 * an opening, with the passage always in view and the door at its other end. `way` is what the passage is made from.
 */
function keepsOpen(kit, root, mind, act, id, way, later) {
  const { door, swing } = act;
  const inner = way.end === 1;
  let beyond = null;
  const show = () => {
    const passage = openPassage(kit, root, door, way);
    beyond = passage.root;
    beyond.leaf = passage.leaf;
    if (inner && passage.leaf) passage.leaf.visible = !mind.has('open', id);
    return beyond;
  };
  if (inner) later.push(show);
  else if (way.stands !== false && mind.has('open', id)) {
    later.push(show);
    swing(1);
  }
  const close = async (engine) => {
    mind.mark('open', id, false);
    engine.sound.door();
    if (inner) {
      if (beyond.leaf) beyond.leaf.visible = true;
      return;
    }
    await engine.tween(0.8, (part) => swing(1 - THREE.MathUtils.smootherstep(part, 0, 1)));
    beyond.visible = false;
    engine.refreshShadows();
  };
  const { label } = act;
  Object.assign(act, {
    label: () => (act.isOpen() ? label.replace(/^Open/, 'Go into') : label),
    beyond: () => beyond,
    isOpen: () => mind.has('open', id) && Boolean(beyond),
    also: () => (act.isOpen() ? { label: 'Close the door', run: doing(close) } : null),
    // Back in the room after a look down the passage: its door still stands open
    standOpen() {
      if (beyond) beyond.visible = true;
      else join(show());
    },
  });
}

/** The lamps of a room, on or off as they were left. The light that comes from anywhere else stays. */
function lampsOf(root, kit, mind, id, { halos = true } = {}) {
  return () => {
    const on = !mind.has('dark', id);
    root.traverse((node) => {
      if (node.isLight) {
        node.userData.full ??= node.intensity;
        node.intensity = node.userData.full * (on ? 1 : node.userData.dim ?? 0);
      } else if (halos && node.material === kit.halo) node.visible = on;
      else if (/ceiling/.test(node.material?.name)) node.material.emissiveIntensity = on ? node.material.userData.glow : 0;
    });
  };
}

/** The switches by the door, and the lamps themselves, turn the light on and off. */
function lampActs(kit, root, mind, id, lamps, place, turn, lit) {
  const plate = switches(kit, root, place, turn);
  const isOn = () => !mind.has('dark', id);
  plate.turn(isOn());
  const act = {
    label: () => (isOn() ? 'Turn the lamps off' : 'Turn the lamps on'),
    look: at(place[0], place[2], place[1]),
    run: doing((engine) => {
      mind.mark('dark', id, isOn());
      plate.turn(isOn());
      engine.sound.click();
      lit();
      engine.relight();
    }),
  };
  const back = at(place[0] + Math.sin(turn) * 1.2, place[2] + Math.cos(turn) * 1.2);
  return [{ ...act, object: plate.body, stand: back, near: 2.6, reach: 2.3 }, ...lamps.map((lamp) => ({ ...act, object: lamp, pointed: true }))];
}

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

export function buildHome(kit, mind, plan) {
  const later = [];
  const { night } = kit;
  const root = new THREE.Group();
  const acts = [];
  const [W, D, H] = [10, 9, 3.2];
  const [x, z] = [W / 2, D / 2];
  const T = 0.16;

  const { wings, built } = buildings(kit, root, plan);
  const follow = [sky(kit, root), ...garden(kit, root, plan, built)];

  const ochre = kit.wall('#e2b87e');
  const teal = kit.paint('#1f6466');
  // House shell. Walls are cut open where the doors and windows are.
  const windows = [-3.1, 3.1].map((place) => ({ x: place, y: 0.75, width: 2, height: 1.65 }));
  floor(root, W, D, kit.floor, [0, 0.02, 0]);
  add(root, new THREE.BoxGeometry(W + 0.7, 0.2, D + 0.7), kit.stone, [0, -0.09, 0]);
  wall(root, W, H, kit.plaster, [0, 0, z], Math.PI, [{ x: 0, width: 1.5, height: 2.35 }, ...windows], T / 2);
  wall(root, W + T * 2, H + 0.1, ochre, [0, 0, z + T], 0, [{ x: 0, width: 1.5, height: 2.35 }, ...windows], T / 2);
  wall(root, W, H, kit.limewash, [0, 0, -z], 0, [{ x: 0, y: 1.42, radius: 1.24 }]);
  wall(root, D, H, kit.plaster, [-x, 0, 0], LEFT, [{ x: -HALL_HAS.drive, width: 1.1, height: 2.15 }]);
  const side = { x: 0.4, y: 0.75, width: 3, height: 1.65 };
  wall(root, D, H, kit.plaster, [x, 0, 0], RIGHT, [side], T / 2);
  wall(root, D + T * 2, H + 0.1, ochre, [x + T, 0, 0], LEFT, [{ ...side, x: -0.4 }], T / 2);
  // The passage to Drive runs through this side, so it steps aside while someone is indoors.
  const west = moves(wall(root, D + T * 2, H + 0.1, ochre, [-x - T, 0, 0], RIGHT, [], T / 2));
  const dado = kit.wall('#9c4a33');
  for (const [from, to] of [[-x - T, -0.86], [0.86, x + T]]) box(root, [to - from, 0.68, 0.02], dado, [(from + to) / 2, 0.34, z + T + 0.012], { round: 0.004 });
  add(root, sheet(W, D), kit.ceiling, [0, H, 0], { rotate: [Math.PI / 2, 0, 0] });
  for (let beam = -2; beam <= 2; beam += 1) box(root, [W, 0.16, 0.13], kit.oak, [0, H - 0.08, beam * 1.75], { round: 0.008 });
  for (const [width, position, turn] of [[4.25, [-2.87, 0.06, z - 0.012], 0], [4.25, [2.87, 0.06, z - 0.012], 0], [3.6, [-3.2, 0.06, -z + 0.012], 0], [3.6, [3.2, 0.06, -z + 0.012], 0], [D, [x - 0.012, 0.06, 0], LEFT]]) {
    box(root, [width, 0.12, 0.024], kit.white, position, { rotate: [0, turn, 0], round: 0.004, shadow: false });
  }
  for (const place of windows) windowFrame(kit, root, [place.x, place.y, z + 0.04], 0, place, teal);
  windowFrame(kit, root, [x + 0.04, side.y, 0.4], LEFT, side, teal);
  roof(kit, root, W, D, H);

  // Front door: opens by itself as you walk up, unless it was locked.
  const pivot = moves(group(root, [-0.75, 0.02, z + 0.04]));
  for (const place of [-0.8, 0.8]) {
    box(root, [0.14, 2.42, 0.28], kit.walnut, [place, 1.21, z + 0.06]);
    for (const face of [-1, 1]) for (const y of [0.35, 1.2, 2.05]) rosette(kit, root, 0.045, [place, y, z + 0.06 + face * 0.146], face < 0 ? Math.PI : 0);
  }
  box(root, [1.78, 0.16, 0.28], kit.walnut, [0, 2.41, z + 0.06]);
  carvedDoor(kit, pivot);
  const bolt = moves(group(pivot, [1.22, 1.36, -0.066]));
  rod(bolt, [0.013, 0.013, 0.26], kit.brass, [0, 0, 0], { rotate: [0, 0, Math.PI / 2] });
  ball(bolt, 0.021, kit.brass, [-0.06, 0, -0.018]);
  for (const place of [-0.09, 0.1]) box(pivot, [0.03, 0.05, 0.03], kit.brass, [1.22 + place, 1.36, -0.064], { round: 0.006 });
  const entry = { shut: [-0.75, 0.75, z - 0.1, z + 0.2] };
  plate(root, '3D', [0.34, 0.17], [1.22, 1.5, z + T + 0.03], { back: '#5a2418', ink: '#ffdf9e', glow: night ? 0.7 : 0.2 });
  porch(kit, root, z + T);

  let outside = true;
  acts.push({ object: pivot, label: 'Go inside', stand: at(0, 2.6), look: at(0, -z, 1.45), reach: 24, run: { type: 'none' }, enabled: () => outside && !mind.state.locked });
  const lock = {
    object: pivot,
    label: () => (mind.state.locked ? 'Unlock the front door' : 'Close and lock the front door'),
    look: at(0, z, 1.35),
    near: 4.5,
    run: doing((engine) => {
      mind.put({ locked: !mind.state.locked });
      engine.sound.click();
    }),
  };
  acts.push({ ...lock, stand: at(0, z + 1.7), reach: 24, enabled: () => outside && mind.state.locked });
  acts.push({ ...lock, stand: at(0, z - 1.6), reach: 3.6, enabled: () => !outside });

  // Inside
  const { walk, rug, sofa: couchAt, table: tableAt, chair: chairAt, swing: swingAt, pots, plants, bowl, cabinet, niches } = HALL_HAS;
  dhurrie(kit, root, [rug[3], rug[2]], [rug[0], 0.03, rug[1]], '#a3432f', LEFT);
  walkway(kit, root, [walk[2], walk[3]], [walk[0], 0.024, walk[1]]);
  const couch = sofa(kit, root, [couchAt[0], 0.02, couchAt[1]], RIGHT);
  table(kit, root, [tableAt[0], 0.04, tableAt[1]]);
  const chair = kit.put(root, 'chair', [chairAt[0], 0.04, chairAt[1]], { size: 0.92, turn: 2.5 });
  grounded(kit, root, [1.4, 1.4], [chairAt[0], 0.022, chairAt[1]]);
  soften(kit, root, W, D, H);
  const swing = jhoola(kit, root, [swingAt[0], 0.02, swingAt[1]], H - 0.18);
  const curtains = [
    ...windows.map((place) => ({ ...curtain(kit, root, 2.7, 2.5, [place.x, 2.72, z - 0.19], 0), look: at(place.x, z, 1.6), stand: at(place.x * 0.72, z - 1.7) })),
    { ...curtain(kit, root, 3.7, 2.5, [x - 0.19, 2.72, 0.4], LEFT), look: at(x, 0.4, 1.7), stand: at(x - 1.6, 2.2) },
  ];
  for (const { holder, look, stand } of curtains) {
    acts.push({
      object: holder, look, stand, near: 5.5, reach: 3.4, enabled: () => !outside,
      label: () => (mind.state.drawn ? 'Open the curtains' : 'Close the curtains'),
      run: doing((engine) => {
        mind.put({ drawn: !mind.state.drawn });
        engine.sound.cloth();
      }),
    });
  }
  const seat = (object, name, front, sitting, look, extra) => {
    const place = { front, at: sitting, look, on: false, taken: (on) => { place.on = on; }, ...extra };
    acts.push({ object, label: `Sit on the ${name}`, look: at(sitting.x, sitting.z, 0.7), reach: 3, enabled: () => !outside && !place.on, run: doing((engine) => engine.sit(place)) });
    return place;
  };
  seat(couch, 'sofa', at(3.55, 2.05), at(4.3, 0.98, 1.16), at(-x, 0.98, 1.3));
  seat(chair, 'chair', at(2.78, 1.5), at(2.08, 2.38, 1.14), at(4.4, -0.72, 1.1));
  const [pole, low] = [H - 0.18, 1.2];
  const swinging = seat(swing, 'swing', at(-2.95, 0.85), at(-2.95, 1.72, low), at(-2.6, -z, 1.2), {
    sway: () => new THREE.Vector3(0, (pole - low) * (1 - Math.cos(swing.rotation.x)), -(pole - low) * Math.sin(swing.rotation.x)),
  });
  // A tall lamp burns in a carved niche on each side of the strongroom
  for (const across of niches) {
    const niche = group(root, [across, 0.02, -z]);
    box(niche, [0.86, 2.5, 0.01], kit.wall('#a34b34'), [0, 1.25, 0.008], { round: 0, shadow: false });
    for (const edge of [-1, 1]) box(niche, [0.04, 2.7, 0.24], kit.walnut, [edge * 0.47, 1.35, 0.12], { round: 0.006 });
    mehrab(kit, niche, [0.98, 2.7], [0, 0, 0.25], { border: 0.09, crown: 0.24, depth: 0.045, spring: 0.72, lobes: 5 });
    box(niche, [0.9, 0.05, 0.28], kit.stone, [0, 0.025, 0.14], { round: 0.008 });
    samai(kit, niche, [0, 0.05, 0.19], { size: 1.18 });
    halo(kit, niche, 1.05, [0, 1.2, 0.02]);
  }
  matkas(kit, root, [pots[0], 0.02, pots[1]], { size: 1.15 });
  grounded(kit, root, [1, 1], [pots[0], 0.022, pots[1]]);
  for (const [px, pz, size] of plants) plant(kit, root, [px, 0.02, pz], size);
  box(root, [0.62, 0.1, 0.62], kit.stone, [bowl[0], 0.07, bowl[1]], { round: 0.015 });
  urli(kit, root, [bowl[0], 0.12, bowl[1]], 1.15);
  const globe = pendant(kit, root, [0, H, 0.45], 1.05, { floor: null, reach: 2.6 });
  const lamps = lampsOf(root, kit, mind, 'hall', { halos: false });
  acts.push(...lampActs(kit, root, mind, 'hall', [globe], [1.08, 1.28, z - 0.004], Math.PI, () => lamps()).map((act) => ({ ...act, enabled: () => !outside })));
  painting(kit, root, [-3.4, 1.78, -z + 0.002], 0, 'procession', 0.86);
  painting(kit, root, [-x + 0.002, 1.72, 2.75], LEFT, 'cows', 1.45);
  sideboard(kit, root, [cabinet[0], 0.02, cabinet[1]]);

  const vault = vaultDoor(kit, root, [0, 1.42, -z + 0.02]);
  toran(kit, root, 1.44, [0, 2.36, z - 0.1], { turn: Math.PI, swags: 3, drop: 0.09, strands: 0.3, size: 0.02 });
  box(root, [2.6, 0.06, 0.9], kit.stone, [0, 0.04, -z + 0.42], { round: 0.02 });
  acts.push({ object: vault.door, label: 'Open the vault', stand: at(0, -1.7), look: at(0, -z, 1.42), reach: 8, enabled: () => !outside, run: { type: 'vault' }, door: vault.door, leaf: vault.leaf, swing: vault.swing, slow: 3, round: true, from: 'vault' });
  const driveZ = HALL_HAS.drive;
  const drive = folderDoor(kit, root, 'Drive', [-x, 0.02, driveZ], LEFT, { look: identityOf(null) });
  const toDrive = { object: drive.door, label: 'Open Drive', stand: at(-3.2, driveZ), look: at(-x, driveZ, 1.4), reach: 6, enabled: () => !outside, run: { type: 'folder', id: null, name: 'Drive' }, door: drive.door, leaf: drive.leaf, swing: drive.swing, from: 'drive' };
  const indoors = group(root); // what must not be seen from the garden
  keepsOpen(kit, indoors, mind, toDrive, 'drive', { ...wayTo(plan, 'drive'), end: 0 }, later);
  acts.push(toDrive);

  // Light
  const bright = night ? 0.5 : 1.05;
  const daylight = new THREE.HemisphereLight(night ? '#7f95c9' : '#dfebff', night ? '#2b2a35' : '#e2d9c9', bright);
  daylight.userData.dim = 1;
  root.add(daylight);
  const sun = light(root, 'DirectionalLight', night ? '#a9c0ff' : '#fff0d2', night ? 0.9 : 3.4, [9, 13.5, 13]);
  sun.userData.dim = 1;
  sun.target.position.set(0, 0, 1);
  root.add(sun.target);
  shadows(sun, [-14, 14, -12, 13, 45], 3072);
  light(root, 'PointLight', night ? '#ffd39a' : '#ffe9cc', night ? 17 : 6, [0, 1.95, 0.45], 14);
  light(root, 'PointLight', '#ffc27a', night ? 3.4 : 2.4, [0, 1.15, -z + 1.5], 5).userData.dim = 1; // the oil lamps
  if (night) light(root, 'PointLight', '#ffc27a', 11, [0, 2, z + 1.3], 9).userData.dim = 1; // the porch

  const within = (px, pz) => Math.abs(px) < x && Math.abs(pz) < z;
  let open = 0;
  let drawn = mind.state.drawn ? 1 : 0;
  let rock = 0.022;
  for (const { draw } of curtains) draw(drawn);
  west.visible = false;
  wings.visible = false;
  return {
    root,
    acts,
    vault,
    lamps,
    later,
    heart: new THREE.Vector3(1, 1.5, 0.8),
    within,
    air: night ? 'night' : 'day',
    airAt: (spot) => (within(spot.x, spot.z) ? 'room' : night ? 'night' : 'day'),
    surface(px, pz) {
      if (within(px, pz)) return Math.abs(px - 2.6) < 1.7 && Math.abs(pz - 0.5) < 1.25 ? 'rug' : Math.abs(px) < 0.95 ? 'stone' : 'wood';
      return Math.abs(px) < 0.85 && pz < 16 ? 'stone' : 'grass';
    },
    /** Far enough back to see the whole house from the garden, close behind you indoors. */
    reach: (spot) => (within(spot.x, spot.z) ? 4.2 : 10),
    roomy(px, py, pz) {
      if (within(px, pz)) return Math.abs(px) < x - 0.15 && Math.abs(pz) < z - 0.15 && py > 0.25 && py < H - 0.3;
      return py > 0.3 && Math.hypot(px, pz) < 45 && (pz > z + 1.2 || px > x + 1.2 || px < -x - 1.2) && (py > 3.6 || !built.some(([left, right, top, bottom]) => px > left - 0.4 && px < right + 0.4 && pz > top - 0.4 && pz < bottom + 0.4));
    },
    fog: night ? ['#20262f', 30, 160] : ['#c4cfcf', 45, 260],
    bounds: [-13, 13, -z + 0.1, 17],
    blocks: [
      [-x - 0.2, -0.75, z - 0.12, z + 0.22], [0.75, x + 0.2, z - 0.12, z + 0.22],
      [-x - 0.25, -x, -z, z], [x, x + 0.25, -z, z], ...built,
      [3.85, 4.9, -0.75, 1.75], [2.25, 3.25, 0, 1], [2.5, 4.3, -z, -z + 0.5], [1.65, 2.6, 1.9, 2.8], [-4.75, -4.05, -z, -z + 0.75], [-3.75, -2.15, 1.38, 2.12], [-1.68, -0.96, 3.5, 4.2], [-2.6, -1.52, -z, -z + 0.32], [1.52, 2.6, -z, -z + 0.32], [-4.75, -4.05, 3.45, 4.2],
      // Out in the garden: the flower beds, the bench, the lamp and the nearer trees
      [-5.4, -1.2, z, 5.85], [1.2, 5.4, z, 5.85], [-3.45, -2.35, 8.4, 9.5], [3.9, 5.3, 7.7, 8.7], ...treesOf(plan).map((tree) => [tree.x - 0.4, tree.x + 0.4, tree.z - 0.4, tree.z + 0.4]),
    ],
    /** Going in or out always leads through the front door. */
    route: (from, to) => (from.z > z === to.z > z ? [to] : [at(0, from.z > z ? z + 1.3 : z - 1.1), at(0, from.z > z ? z - 1.1 : z + 1.3), to]),
    spawns: { start: facing(at(1.1, 14.5), at(0, 0, 2.1)), hall: facing(at(0, 3), at(0, -z, 1.5)), vault: facing(at(0, -2), at(0, 4)), drive: facing(at(-3.4, driveZ), at(4, 0)) },
    view: (spot) => follow.forEach((move) => move(spot)),
    tick(delta, time, eye) {
      const { locked } = mind.state;
      const crossed = outside !== (outside = eye.z > z);
      west.visible = outside;
      wings.visible = outside;
      indoors.visible = !outside;
      const near = !locked && Math.hypot(eye.x, eye.z - z) < 3.4 ? 1 : 0;
      open += (near - open) * Math.min(1, delta * 4);
      pivot.rotation.y = open * 1.65;
      bolt.position.x += ((locked && open < 0.05 ? 1.34 : 1.22) - bolt.position.x) * Math.min(1, delta * 9);
      const goal = mind.state.drawn ? 1 : 0;
      const drawing = Math.abs(goal - drawn) > 0.004;
      if (drawing) {
        drawn += (goal - drawn) * Math.min(1, delta * 2.6);
        for (const { draw } of curtains) draw(drawn);
      }
      daylight.intensity = bright * (night || outside ? 1 : 1 - drawn * 0.4);
      rock += ((swinging.on ? 0.13 : 0.022) - rock) * Math.min(1, delta * 0.7);
      swing.rotation.x = Math.sin(time * 1.35) * rock; // never quite still
      this.gate = open < 0.55 ? entry.shut : null;
      return crossed || drawing || Math.abs(near - open) > 0.01;
    },
  };
}

function windowFrame(kit, parent, place, turn, { width, height }, paint) {
  const frame = group(parent, place, turn);
  for (const side of [-1, 1]) box(frame, [0.06, height + 0.06, 0.24], paint, [(side * width) / 2, height / 2, 0]);
  for (const y of [0, height]) box(frame, [width + 0.1, 0.06, 0.26], paint, [0, y, 0]);
  box(frame, [0.035, height, 0.05], paint, [0, height / 2, 0]);
  box(frame, [width, 0.035, 0.05], paint, [0, height * 0.62, 0]);
  seeThrough(add(frame, new THREE.PlaneGeometry(width, height), kit.glass, [0, height / 2, 0.01]));
}

function roof(kit, root, W, D, H) {
  const rise = 2.1;
  const over = 0.55;
  const span = W / 2 + over;
  const middle = 0;
  const slope = Math.hypot(span, rise);
  const tilt = Math.atan2(rise, span);
  for (const side of [-1, 1]) {
    // Rows run down from the ridge on both sides
    const slab = group(root, [middle + (side * span) / 2, H + 0.12 + rise / 2, 0], side < 0 ? Math.PI : 0);
    const lean = group(slab);
    lean.rotation.z = -tilt;
    box(lean, [slope + 0.05, 0.1, D + 1.5], kit.walnut, [0, -0.02, 0], { round: 0.02 });
    tiles(kit, lean, [slope + 0.12, D + 1.6], [0.03, 0.03, 0]);
    box(lean, [slope + 0.1, 0.24, 0.07], kit.walnut, [0, -0.02, side * (D / 2 + 0.8)], { round: 0.012 });
  }
  const ridge = [middle, H + 0.12 + rise + 0.07];
  rod(root, [0.13, 0.13, D + 1.62, 24], kit.terracotta, [ridge[0], ridge[1], 0], { rotate: [Math.PI / 2, 0, 0] });
  turned(root, FINIAL, kit.brass, [ridge[0], ridge[1] + 0.1, D / 2 + 0.7]);
  const gable = new THREE.Shape();
  gable.moveTo(-span + over, 0).lineTo(span - over, 0).lineTo(0, rise - 0.12).closePath();
  for (const place of [D / 2 + 0.1, -D / 2 - 0.2]) add(root, new THREE.ExtrudeGeometry(gable, { depth: 0.08, bevelEnabled: false }), kit.wall('#e2b87e'), [middle, H + 0.08, place]);
  // A pierced screen lets the loft breathe
  box(root, [1.5, 0.7, 0.02], kit.black, [middle, H + 0.62, D / 2 + 0.19], { round: 0 });
  jaali(root, [1.44, 0.64], [middle, H + 0.62, D / 2 + 0.22], kit.wall('#efe0c4'), { cell: 0.16 });
}

/**
 * The rest of the house from outside: every room and passage of the plan, where it stands and as large as it is, in the
 * colour it has indoors. `wings` are the parts the hall opens on to and the ones behind it, which are not there for
 * someone who is inside.
 */
function buildings(kit, root, { rooms }) {
  // Whatever no window of the hall looks out on is only there for someone in the garden
  const [wings, others] = [moves(group(root)), group(root)];
  const beside = ([, right, , bottom]) => (bottom > 4.7 || right > 5.2 ? others : wings);
  const built = [];
  const [dado, coping, terrace] = [kit.wall('#9c4a33'), kit.wall('#a34b34'), kit.wall('#d9c3a0')];
  const block = (parent, [left, right, top, bottom], height, material) => {
    const [across, deep, px, pz] = [right - left, bottom - top, (left + right) / 2, (top + bottom) / 2];
    for (const [width, turn, spot] of [[across, 0, [px, 0, bottom]], [across, Math.PI, [px, 0, top]], [deep, LEFT, [right, 0, pz]], [deep, RIGHT, [left, 0, pz]]]) wall(parent, width, height, material, spot, turn, [], 0.1);
    add(parent, sheet(across, deep), terrace, [px, height - 0.12, pz], { rotate: [-Math.PI / 2, 0, 0] });
    box(parent, [across + 0.06, 0.62, deep + 0.06], dado, [px, 0.31, pz], { round: 0 });
    for (const [edgeX, edgeZ, wide, long] of [[px, bottom, across + 0.24, 0.2], [px, top, across + 0.24, 0.2], [left, pz, 0.2, deep + 0.24], [right, pz, 0.2, deep + 0.24]]) box(parent, [wide, 0.09, long], coping, [edgeX, height + 0.04, edgeZ], { round: 0.014 });
  };
  for (const room of rooms.values()) {
    if (room.id === 'hall' || Math.hypot(room.x, room.y - 8) > 60) continue;
    const look = identityOf(room.id === 'drive' ? null : room.id);
    const area = outline(room, 0.25);
    built.push(area, ...aisles(room));
    const parent = beside(area);
    block(parent, area, 3.35, kit.wall(room.id === 'vault' ? '#c98a5e' : look.wall));
    for (const part of aisles(room)) block(beside(part), part, 2.8, kit.wall('#e2b87e'));
    // Blind arches break up the walls, as on the front of a haveli
    const [left, right, top, bottom] = area;
    const arch = kit.wall(room.id === 'vault' ? '#a34b34' : look.door);
    const faces = [
      [right - left, 0, (off) => [(left + right) / 2 + off, 0.72, bottom + 0.012]],
      [right - left, Math.PI, (off) => [(left + right) / 2 + off, 0.72, top - 0.012]],
      [bottom - top, LEFT, (off) => [right + 0.012, 0.72, (top + bottom) / 2 + off]],
      [bottom - top, RIGHT, (off) => [left - 0.012, 0.72, (top + bottom) / 2 + off]],
    ];
    for (const [length, turn, spot] of faces) {
      const count = Math.floor((length - 0.8) / 1.9);
      for (let index = 0; index < count; index += 1) add(parent, new THREE.ShapeGeometry(new THREE.Shape(cusped(0.92, 1.75, { spring: 0.62, lobes: 5 }))), arch, spot((index - (count - 1) / 2) * 1.9), { rotate: [0, turn, 0], shadow: false });
    }
  }
  return { wings, built };
}

/** The little brass pot that crowns a roof. */
const FINIAL = [[0.09, 0], [0.1, 0.03], [0.05, 0.07], [0.11, 0.15], [0.12, 0.2], [0.05, 0.27], [0.065, 0.31], [0.03, 0.35], [0.035, 0.4], [0.008, 0.5], [0, 0.56]];

/** Teak, in raised panels with brass studs along every rail. It hangs from its left edge. */
function carvedDoor(kit, pivot) {
  box(pivot, [1.48, 2.3, 0.05], kit.walnut, [0.75, 1.16, 0], { round: 0.012 });
  const studs = [];
  for (const face of [-1, 1]) {
    const turn = face < 0 ? Math.PI : 0;
    for (const column of [0, 1]) {
      const x = 0.4 + column * 0.7;
      for (const [y, height] of [[0.42, 0.56], [1.16, 0.7], [1.9, 0.56]]) {
        box(pivot, [0.54, height, 0.03], kit.walnut, [x, y, face * 0.03], { round: 0.014 });
        box(pivot, [0.42, height - 0.12, 0.03], kit.walnut, [x, y, face * 0.042], { round: 0.014 });
        rosette(kit, pivot, 0.095, [x, y, face * 0.06], turn);
      }
    }
    for (const y of [0.08, 0.755, 1.565, 2.235]) for (let stud = 0; stud < 9; stud += 1) studs.push([0.13 + stud * 0.155, y, face * 0.028]);
    box(pivot, [0.05, 2.26, 0.02], kit.brass, [0.75, 1.16, face * 0.03], { round: 0.006 });
    rosette(kit, pivot, 0.06, [0.88, 1.16, face * 0.058], turn);
    ring(pivot, [0.075, 0.01], kit.brass, [0.88, 1.08, face * 0.085], { rotate: [face * 0.14, 0, 0] });
  }
  const domes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.019, 12, 8), kit.brass, studs.length);
  studs.forEach((spot, index) => domes.setMatrixAt(index, new THREE.Matrix4().makeTranslation(...spot)));
  pivot.add(domes);
}

/** Two turned pillars and a tiled roof over the front door, dressed to welcome someone. */
function porch(kit, root, wallZ) {
  const [half, front] = [1.6, wallZ + 1.45];
  box(root, [3.7, 0.09, 1.72], kit.stone, [0, 0.025, wallZ + 0.88], { round: 0.02 }).userData.floor = true;
  rangoli(root, 0.6, [0, 0.074, wallZ + 0.85]);
  for (const side of [-1, 1]) {
    pillar(kit, root, [side * half, 0.05, front], 2.55);
    box(root, [0.11, 0.14, 1.5], kit.walnut, [side * half, 2.68, wallZ + 0.72], { round: 0.01 });
    bell(kit, root, [side * 1.18, 2.52, front], 0.16, 1.15);
    kit.put(root, 'diya', [side * 1.24, 1.92, wallZ + 0.2], { size: 1.25 });
    box(root, [0.02, 0.02, 0.24], kit.brass, [side * 1.24, 2.4, wallZ + 0.1], { round: 0.004 });
    halo(kit, root, 0.8, [side * 1.24, 2, wallZ + 0.026]);
    clayLamp(kit, root, [side * 0.72, 0.07, wallZ + 1.5], 1.5);
  }
  box(root, [3.6, 0.18, 0.16], kit.walnut, [0, 2.61, front], { round: 0.012 });
  for (let flower = -3; flower <= 3; flower += 1) rosette(kit, root, 0.05, [flower * 0.44, 2.61, front + 0.082]);
  toran(kit, root, 2.8, [0, 2.52, front + 0.03], { swags: 6, drop: 0.12, strands: 0.46 });
  const lean = group(root, [0, 2.98, wallZ + 0.92], RIGHT);
  const slope = group(lean);
  slope.rotation.z = -0.24;
  box(slope, [2.02, 0.05, 3.9], kit.walnut, [0, -0.03, 0], { round: 0.01 });
  tiles(kit, slope, [2.06, 3.96], [0, 0, 0]);
}

/** Patterned tiles set into the wooden floor, with a dark border. */
function walkway(kit, root, [width, length], [px, y, pz]) {
  floor(root, width, length, kit.tile(), [px, y, pz]);
  const edge = kit.wall('#5d2a20');
  for (const side of [-1, 1]) {
    box(root, [0.09, 0.012, length + 0.18], edge, [px + side * (width / 2 + 0.045), y - 0.004, pz], { round: 0.002, shadow: false });
    box(root, [width, 0.012, 0.09], edge, [px, y - 0.004, pz + side * (length / 2 + 0.045)], { round: 0.002, shadow: false });
  }
}

/** A flat-woven cotton rug with a fringe at each end. It runs along z unless it is turned. */
function dhurrie(kit, root, [width, length], place, color, turn = 0) {
  const body = group(root, place, turn);
  floor(body, width, length, kit.dhurrie(color, width), [0, 0.008, 0]);
  const threads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.008, 0.004, 0.075), kit.linen, Math.floor(width / 0.022) * 2);
  const spot = new THREE.Matrix4();
  for (let index = 0; index < threads.count; index += 1) threads.setMatrixAt(index, spot.makeTranslation(-width / 2 + (index >> 1) * 0.022 + 0.01, 0.004, (index % 2 ? 1 : -1) * (length / 2 + 0.034)));
  body.add(seeThrough(threads));
}

/** A low fluted cabinet under an arched mirror, dressed with a few finds. */
function sideboard(kit, root, place) {
  const body = group(root, place);
  kit.put(body, 'cabinet', [0, 0, 0], { size: 0.72 });
  const top = 0.49;
  kit.put(body, 'mirror', [0, 1.3, -0.235], { size: 1.5 });
  kit.put(body, 'ewer', [-0.66, top, 0], { size: 0.75 });
  kit.put(body, 'lota', [-0.42, top, 0.05], { size: 1.1 });
  kit.put(body, 'clock', [0.02, top, 0], { size: 0.95 });
  kit.put(body, 'books', [0.32, top, -0.02], { size: 0.72 });
  kit.put(body, 'pottery', [0.74, top, 0.02], { size: 0.62 });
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
function garden(kit, root, plan, built) {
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

  const { stones, lamps, beds: front, tulsi: holy, bench, post: letters } = GARDEN_HAS;
  for (const [px, pz] of stones) {
    const stone = walkable(add(root, flagstone(next, between(0.5, 0.58)), kit.stone, [px, 0, pz], { rotate: [0, between(-0.3, 0.3), 0] }));
    stone.receiveShadow = true;
  }
  // Lamps on stone posts, as on the way up to a temple
  for (const [px, pz] of lamps) {
    turned(root, [[0.11, 0], [0.11, 0.05], [0.07, 0.08], [0.05, 0.14], [0.055, 0.34], [0.045, 0.4], [0.085, 0.46], [0.09, 0.49], [0, 0.49]], kit.stone, [px, 0, pz], 20);
    clayLamp(kit, root, [px, 0.49, pz], 1.5);
    halo(kit, root, 0.85, [px, 0.035, pz], [-Math.PI / 2, 0, 0]);
  }

  // Flower beds along the front, edged in stone
  const [shrubs, ferns, daisies, flowers] = [[], [], [], []];
  const turn = () => next() * Math.PI * 2;
  for (const [from, to] of front) {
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
  const free = (x, z) => !((x > -5.6 && x < 5.6 && z < 5.95) || (Math.abs(x) < 2.1 && z < 6.5) || Math.hypot(x + 2.9, z - 8.95) < 0.75 || (Math.abs(x) < 0.85 && z > 4 && z < 16.6) || built.some(([left, right, top, bottom]) => x > left - 0.25 && x < right + 0.25 && z > top - 0.25 && z < bottom + 0.25));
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
  sow(5200, ['tiny_a', 'tiny_e', 'tiny_f'], [0.9, 1.7], 13);
  sow(900, ['small_a', 'small_b'], [0.7, 1.2], 11);
  sow(420, ['tall_a', 'tall_c'], [0.5, 0.95], 13);
  sow(110, ['mid_b'], [0.8, 1.2], 9);
  kit.scatter(root, 'gazania', Array.from({ length: 46 * small }, () => ({ x: (next() > 0.5 ? 1 : -1) * between(1.7, 9), y: -0.01, z: between(6.4, 16), turn: turn(), size: between(0.7, 1.1), pick: `gazania_${'cdgf'[Math.floor(next() * 4)]}` })));

  // A low lime-washed wall with pierced screens, and a pot of plenty on each gatepost
  const lime = kit.wall('#e2b87e');
  const coping = kit.wall('#a34b34');
  for (const side of [-1, 1]) {
    for (let bay = 0; bay < 5; bay += 1) {
      const middle = side * (1.93 + 1.08 + bay * 2.2);
      box(root, [1.96, 0.26, 0.16], lime, [middle, 0.13, 16.6], { round: 0.01 });
      jaali(root, [1.84, 0.34], [middle, 0.46, 16.6], lime, { cell: 0.17, depth: 0.07 });
      box(root, [1.96, 0.07, 0.24], coping, [middle, 0.71, 16.6], { round: 0.02 });
      box(root, [0.24, 0.8, 0.24], lime, [side * (4.11 + bay * 2.2), 0.4, 16.6], { round: 0.014 });
      box(root, [0.3, 0.06, 0.3], coping, [side * (4.11 + bay * 2.2), 0.82, 16.6], { round: 0.014 });
    }
    box(root, [0.42, 1.12, 0.42], lime, [side * 1.72, 0.56, 16.6], { round: 0.016 });
    box(root, [0.54, 0.09, 0.54], coping, [side * 1.72, 1.16, 16.6], { round: 0.02 });
    kalash(kit, root, [side * 1.72, 1.2, 16.6], { size: 1.35 });
  }
  letterbox(kit, root, [letters[0], 0, letters[1]], -0.35);
  tulsi(kit, root, [holy[0], 0, holy[1]]);
  kit.put(root, 'bench', [bench[0], 0, bench[1]], { turn: bench[2] });

  const view = trees(kit, root, treesOf(plan));
  return [view];
}

function letterbox(kit, root, place, turn) {
  const mail = group(root, place, turn);
  box(mail, [0.09, 1.05, 0.09], kit.walnut, [0, 0.5, 0], { round: 0.008 });
  box(mail, [0.2, 0.03, 0.44], kit.walnut, [0, 1.04, 0], { round: 0.006 });
  const paint = kit.paint('#8c2f28');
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

/** What goes into each cupboard of the vault: a kind of thing, or a part of it when there is much of it. */
export function cupboardsOf(items, types) {
  const names = Object.keys(types);
  const rank = (item) => (names.includes(item.type) ? names.indexOf(item.type) : names.length);
  const groups = new Map();
  for (const item of [...items].sort((a, b) => rank(a) - rank(b) || b.isFavorite - a.isFavorite || String(a.title).localeCompare(String(b.title)))) {
    const name = types[item.type]?.label || 'Other';
    groups.set(name, [...(groups.get(name) || []), item]);
  }
  return [...groups].flatMap(([name, list]) => chunk(list, 12).map((part, index, all) => ({ name: all.length > 1 ? `${name} ${index + 1}` : name, items: part })));
}

export function buildVault(kit, items, types) {
  const root = new THREE.Group();
  const acts = [];
  const blocks = [];
  const closets = cupboardsOf(items, types);

  const [W, H] = [6.6, 3.1];
  const { long: L, cupboards } = vaultOf(closets.length);
  shell(kit, root, W, L, H, { floor: kit.oxide, wall: kit.wall('#e3cda6') }, { start: [{ x: 0, y: 1.42, radius: 1.24 }] });
  const lid = add(root, sheet(W, L), kit.ceiling, [0, H, 0], { rotate: [Math.PI / 2, 0, 0], shadow: false });
  lid.receiveShadow = false;

  // Teak posts and beams between the closets, with a lamp hung from every second one
  const beams = Array.from({ length: Math.floor((L - 2.8) / 2.3) + 1 }, (_, index) => L / 2 - 2.55 - index * 2.3);
  for (const [index, z] of beams.entries()) {
    box(root, [W, 0.18, 0.16], kit.walnut, [0, H - 0.09, z], { round: 0.012, shadow: false });
    for (const side of [-1, 1]) {
      box(root, [0.12, H - 0.18, 0.16], kit.walnut, [side * (W / 2 - 0.06), (H - 0.18) / 2, z], { round: 0.012 });
      rosette(kit, root, 0.06, [side * (W / 2 - 0.125), 2.62, z], side < 0 ? LEFT : RIGHT);
    }
    if (index % 2 === 0) pendant(kit, root, [0, H - 0.18, z], 0.68, { reach: 2.3, floor: 0.034 });
  }
  dhurrie(kit, root, [1.7, L - 2], [0, 0.006, 0], '#1f6466');

  soften(kit, root, W, L, H);

  // Way back
  const exit = group(root, [0, 1.42, L / 2 - 0.02], Math.PI);
  const glow = group(exit);
  roundFrame(kit, exit, 1.19);
  mandalaLeaf(kit, glow);
  acts.push({ object: exit, label: 'Leave the vault', stand: at(0, L / 2 - 1.2), look: at(0, L / 2, 1.42), run: { type: 'home', from: 'vault' }, door: exit, hide: [glow], round: true, from: 'start' });

  closets.forEach((entry, index) => {
    const left = cupboards[index].side < 0;
    const z = L / 2 - cupboards[index].along;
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
  for (const side of [-1, 1]) box(bank, [0.09, row * 10, 0.12], kit.walnut, [side * 1.365, base + row * 5, 0.04], { round: 0.008 });

  // Ones that need a new password come first, then favourites, then whatever changed last
  const health = passwordHealth(items);
  const urgency = (item) => (health.has(item.id) ? 2 : 0) + (item.isFavorite ? 1 : 0);
  const chosen = [...items].filter((item) => !item.broken).sort((a, b) => urgency(b) - urgency(a) || String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 9);
  for (let index = 0; index < 9; index += 1) {
    const [x, y] = [((index % 3) - 1) * 0.87, 1.87 - Math.floor(index / 3) * 0.415];
    const item = chosen[index];
    if (!item) {
      box(bank, [0.846, 0.39, 0.05], kit.bronze, [x, y, 0.03], { round: 0.007 });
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

  root.add(new THREE.HemisphereLight('#fff0dc', '#8a6a54', 0.95));
  const top = light(root, 'DirectionalLight', '#ffe9cc', 0.9, [1.5, 9, 3]);
  shadows(top, [-L / 2 - 1, L / 2 + 1, -L / 2 - 1, L / 2 + 1, 24]);
  for (const z of new Set([beams[0], beams[(beams.length - 1) & ~1]])) light(root, 'PointLight', '#ffd49c', 8, [0, 1.95, z], 11);
  light(root, 'PointLight', '#ffdcae', 5, [0, 2.4, -L / 2 + 2.4], 6);

  const bounds = [-W / 2 + 0.1, W / 2 - 0.1, -L / 2 + 0.1, L / 2 - 0.1];
  return {
    root, acts, blocks, bounds,
    air: 'vault',
    surface: (px) => (Math.abs(px) < 0.85 ? 'rug' : 'stone'),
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


/** One folder is one room: a door for each folder inside it, and shelves for its files. All of it stands where the plan says. */
export function buildFolder(kit, mind, plan, { id, name, folders, files }, kindOf) {
  const look = identityOf(id);
  const later = [];
  const root = new THREE.Group();
  const acts = [];
  const blocks = [];
  // The first part of an id is the moment it was made.
  const oldestFirst = (a, b) => (a.id < b.id ? -1 : 1);
  const key = id || 'drive';
  const room = plan.rooms.get(key);
  const [W, H, L] = [room.half * 2, 3, room.long];
  const names = new Map(folders.map((folder) => [folder.id, folder.name]));
  const shelves = chunk([...files].sort(oldestFirst).slice(0, MAX_FILES), 12);
  const placed = ({ side, along }) => ({ side, z: L / 2 - along });
  const slots = [
    ...room.doors.filter((door) => names.has(door.id)).map((door) => ({ ...placed(door), kind: 'door', entry: { id: door.id, name: names.get(door.id) } })),
    ...arrange({ ...room, files: files.length }).shelves.slice(0, shelves.length).map((slot, index) => ({ ...placed(slot), row: slot.row, kind: 'shelf', entry: shelves[index] })),
  ];
  const spotOf = (slot) => slot.z;

  const holes = { left: [], right: [], start: [{ x: 0, width: 1.1, height: 2.15 }] };
  for (const slot of slots) if (slot.kind === 'door') (slot.side < 0 ? holes.left : holes.right).push({ x: slot.side < 0 ? -spotOf(slot) : spotOf(slot), width: 1.1, height: 2.15 });
  shell(kit, root, W, L, H, { floor: kit.floor, wall: kit.wall(look.wall) }, holes);

  // Plain ceiling, teak beams, and a lamp or two that light the whole room
  add(root, sheet(W, L), kit.ceiling, [0, H, 0], { rotate: [Math.PI / 2, 0, 0], shadow: false });
  const spans = Math.max(2, Math.round(L / 2.1));
  for (let beam = 1; beam < spans; beam += 1) box(root, [W, 0.15, 0.13], kit.walnut, [0, H - 0.075, -L / 2 + (beam * L) / spans], { round: 0.01, shadow: false });
  const enough = Math.max(1, Math.round(L / 5));
  const lamps = Array.from({ length: enough }, (_, index) => -L / 2 + ((index + 0.5) * L) / enough);
  const globes = lamps.map((z) => pendant(kit, root, [0, H, z], 0.8, { reach: 2.7, floor: 0.034 }));
  const lit = lampsOf(root, kit, mind, key);
  acts.push(...lampActs(kit, root, mind, key, globes, [0.98, 1.28, L / 2 - 0.004], Math.PI, lit));
  for (const side of [-1, 1]) if (!slots.some((slot) => slot.side === side && slot.kind === 'door')) box(root, [0.024, 0.12, L], kit.white, [side * (W / 2 - 0.012), 0.06, 0], { shadow: false, round: 0.004 });
  box(root, [W, 0.12, 0.024], kit.white, [0, 0.06, -L / 2 + 0.012], { shadow: false, round: 0.004 });
  dhurrie(kit, root, [1.7, L - 2.6], [0, 0.006, -0.2], look.door);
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
  const way = wayTo(plan, key);
  const outer = room.parent === 'hall' ? 'the hall' : way.near.title;
  const exit = folderDoor(kit, root, `Back to ${outer}`, [0, 0, L / 2], Math.PI, { back: true, bare: true });
  const back = { object: exit.door, label: `Back to ${outer}`, stand: at(0, L / 2 - 1.5), look: at(0, L / 2, 1.4), run: { type: 'back' }, door: exit.door, from: 'start' };
  keepsOpen(kit, root, mind, back, key, { ...way, end: 1 }, later);
  acts.push(back);

  // Every door left open shows its passage, up to a number any device can draw
  const standing = new Set(mind.state.open.filter((entry) => names.has(entry)).slice(-12));

  const covers = [];
  for (const slot of slots) {
    const z = spotOf(slot);
    const wallX = slot.side * (W / 2);
    const turn = slot.side < 0 ? LEFT : RIGHT;
    if (slot.kind === 'door') {
      const { door, leaf, swing } = folderDoor(kit, root, slot.entry.name, [wallX, 0, z], turn, { look: identityOf(slot.entry.id) });
      const stand = at(wallX - slot.side * 1.7, z);
      const act = { object: door, label: `Open ${slot.entry.name}`, stand, look: at(wallX, z, 1.4), reach: 7, run: { type: 'folder', id: slot.entry.id, name: slot.entry.name }, door, leaf, swing, from: slot.entry.id };
      keepsOpen(kit, root, mind, act, slot.entry.id, { ...wayTo(plan, slot.entry.id), end: 0, stands: standing.has(slot.entry.id) }, later);
      acts.push(act);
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

  // The far wall: a cusped arch with a picture in it, between a tree and something for the corner
  const end = -L / 2;
  add(root, new THREE.ShapeGeometry(new THREE.Shape(cusped(2, 2.62, { spring: 0.62, lobes: 5 }))), kit.wall(look.door), [0, 0, end + 0.01], { shadow: false });
  mehrab(kit, root, [2.4, 2.78], [0, 0, end + 0.05], { border: 0.2, crown: 0.18, depth: 0.07, spring: 0.62, lobes: 5 });
  painting(kit, root, [0, 1.76, end + 0.014], 0, look.art[0], Math.min(1.36, 1 * ART[look.art[0]]));
  box(root, [0.86, 0.13, 0.012], kit.brass, [0, 1.1, end + 0.018], { round: 0.004 });
  plate(root, slots.length ? name : `${name} is empty`, [0.83, 0.105], [0, 1.1, end + 0.026]);
  kit.put(root, 'cabinet', [0, 0.02, end + 0.3], { size: 0.7 });
  const [statue, size, face] = look.statue;
  stand(kit, root, statue, [0, 0.5, end + 0.32], { size, turn: face });
  for (const side of [-1, 1]) clayLamp(kit, root, [side * 0.55, 0.5, end + 0.4], 1.3);
  grounded(kit, root, [2.2, 1], [0, 0.02, end + 0.3]);
  blocks.push([-0.9, 0.9, end, end + 0.55]);
  plant(kit, root, [-W / 2 + 0.5, 0.01, end + 0.55], 1.1);
  let tell = null;
  if (look.corner === 'grandfather') {
    kit.put(root, 'grandfather', [W / 2 - 0.62, 0.01, end + 0.24]);
    tell = dial(kit, root, [W / 2 - 0.62, 1.745, end + 0.24 + 0.128], 0.15);
  }
  const large = { matkas: 1.15, samai: 1.35, basket: 2.1 }[look.corner];
  if (large) stand(kit, root, look.corner, [W / 2 - 0.62, 0.01, end + 0.55], { size: large });
  else if (look.corner !== 'grandfather') kit.put(root, look.corner, [W / 2 - 0.75, 0.01, end + 0.85], { size: 0.92, turn: -0.75 });
  grounded(kit, root, [1.4, 1.4], [W / 2 - 0.7, 0.01, end + (look.corner === 'grandfather' ? 0.3 : 0.8)]);

  // Paintings by the way in, and along a wall that has nothing else on it
  const pictures = [look.art[1], look.art[2], look.art[0]];
  for (const side of [-1, 1]) {
    const bare = !slots.some((slot) => slot.side === side);
    const places = bare ? Array.from({ length: Math.floor((L - 3) / 2.6) }, (_, index) => L / 2 - 1.6 - index * 2.6) : [L / 2 - 1.5];
    for (const [index, z] of places.entries()) {
      const shown = pictures[(index + (side < 0 ? 0 : 1)) % 3];
      painting(kit, root, [side * (W / 2 - 0.002), 1.78, z], side < 0 ? LEFT : RIGHT, shown, Math.min(1.5, 0.96 * ART[shown]));
    }
  }
  blocks.push([-W / 2, -W / 2 + 0.8, end, end + 0.85], [W / 2 - 1.2, W / 2, end, end + 1.35]);

  const { night } = kit;
  const around = new THREE.HemisphereLight(night ? '#d9cfc4' : '#fff6ea', night ? '#7a6656' : '#d8c8b4', night ? 0.6 : 1.15);
  around.userData.dim = 0.3;
  root.add(around);
  const soft = light(root, 'DirectionalLight', '#ffedd2', night ? 0.35 : 0.8, [1.2, 10, 1.6]);
  soft.userData.dim = 0.2;
  shadows(soft, [-L / 2 - 1, L / 2 + 1, -L / 2 - 1, L / 2 + 1, 24]);
  // However long the room, three lamps are the most that need working out
  for (const z of new Set([lamps[0], lamps[lamps.length >> 1], lamps.at(-1)])) light(root, 'PointLight', '#ffdcae', night ? 11 : 6.5, [0, 1.95, z], 12);

  const bounds = [-W / 2 + 0.1, W / 2 - 0.1, -L / 2 + 0.1, L / 2 - 0.1];
  return {
    root, acts, blocks, covers, spawns, bounds,
    lamps: lit,
    later,
    air: 'room',
    surface: (px, pz) => (Math.abs(px) < 0.85 && Math.abs(pz + 0.2) < L / 2 - 1.3 ? 'rug' : 'wood'),
    roomy: inside(bounds, blocks, H - 0.15),
    tick() {
      tell?.();
      return false;
    },
  };
}
