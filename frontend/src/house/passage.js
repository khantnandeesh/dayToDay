import * as THREE from 'three';
import { ART, identityOf } from './identity';
import { passageTo } from './plan';
import { add, box, plate, ring, rod } from './kit';
import { clayLamp, jaali, mehrab } from './craft';
import { moves } from './merge';
import { painting } from './objects';

/**
 * The way between two rooms, exactly as long and with the same bends as on the plan. It starts at the door of the
 * outer room (z = 0) and leaves along -z. Its light is painted on, so it looks the same from both of the rooms it
 * joins, and nobody sees the moment one is swapped for the other.
 */
export const THROUGH = 0.16; // the thickness of the walls it joins
const [HALF, HEIGHT] = [0.75, 2.55];
const [MIDDLE, RADIUS] = [1.42, 1.2]; // of the round one
const SEEN = 3; // how far round a corner anything can be seen from the door
const QUARTER = Math.PI / 2;

/** What the passage to a room is made from: its course, and the rooms it joins. */
export function wayTo({ rooms }, id) {
  const room = rooms.get(id);
  const named = (entry) => ({ title: entry.name, look: identityOf(entry.id === 'drive' ? null : entry.id) });
  const route = passageTo(room, rooms);
  for (const crossing of route.crossings) crossing.look = identityOf(crossing.other);
  return { route, round: id === 'vault', near: named(rooms.get(room.parent)), far: named(room) };
}

/** The straight parts of a passage, one after the other. */
function legsOf({ points }) {
  let start = 0;
  const legs = points.slice(1).map(([x, z], index) => {
    const [fromX, fromZ] = points[index];
    const length = Math.abs(x - fromX) + Math.abs(z - fromZ);
    start += length;
    return { from: [fromX, fromZ], length, start: start - length, yaw: Math.atan2(fromX - x, fromZ - z) };
  });
  const turn = (one, two) => (one && two ? Math.sign(Math.sin(two.yaw - one.yaw)) : 0); // 1 is to the left
  return legs.map((leg, index) => ({ ...leg, before: turn(legs[index - 1], leg), after: turn(leg, legs[index + 1]) }));
}

/** A place in a passage: how far along it is, and how far to the right of its middle. */
export function placeIn(passage, { x, z }) {
  let best = null;
  for (const leg of passage.legs) {
    const [dx, dz] = [-Math.sin(leg.yaw), -Math.cos(leg.yaw)];
    const [ox, oz] = [x - leg.from[0], z - leg.from[1]];
    const along = ox * dx + oz * dz;
    const aside = oz * dx - ox * dz;
    // Where two parts meet, the nearer one counts
    const off = Math.max(leg.before ? -along : 0, leg.after ? along - leg.length : 0, 0) + Math.abs(aside);
    if (!best || off < best.off) best = { off, along: leg.start + along, aside, leg };
  }
  return best;
}

/** The corners someone comes past between two places in a passage. */
export function cornersBetween({ legs, points }, from, to) {
  const inner = legs.slice(1).map((leg, index) => ({ along: leg.start, point: points[index + 1] }));
  const passed = inner.filter(({ along }) => along > Math.min(from, to) + 0.2 && along < Math.max(from, to) - 0.2).map(({ point }) => new THREE.Vector3(point[0], 0, point[1]));
  return to < from ? passed.reverse() : passed;
}

/** Both ends, each looking out of the passage into the room there. */
const endsOf = (legs, points) => [{ at: points[0], yaw: Math.PI }, { at: points.at(-1), yaw: legs.at(-1).yaw }];

/** Put something on the passage's own ground plan where it belongs next to a door, `end` being which of its ends that door is at. */
export function attach(node, passage, door, end) {
  const spot = door.getWorldPosition(new THREE.Vector3());
  const turn = door.rotation.y;
  const { at: [x, z], yaw } = passage.ends[end];
  // At the far end the door looks back into the passage; at the near end it looks away from it
  node.rotation.y = end ? turn + Math.PI - yaw : turn;
  node.position.set(spot.x, 0.02, spot.z).add(new THREE.Vector3(-Math.sin(turn), 0, -Math.cos(turn)).multiplyScalar(0.02));
  node.position.sub(new THREE.Vector3(x, 0, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), node.rotation.y));
  node.updateMatrixWorld(true);
}

/**
 * `route` comes from passageTo in the plan. `near` and `far` are the rooms at its ends, as { title, look }.
 * With `from`, it is only made as far as can be seen from that end, for a door that stands open.
 */
export function buildPassage(kit, route, { round = false, near, far, from }) {
  const root = new THREE.Group();
  const legs = legsOf(route);
  const passage = { ...route, root, legs, ends: endsOf(legs, route.points), round, near, far };
  const { total } = route;
  let [first, last] = [0, total];
  if (from === 0 && legs.length > 1) last = Math.min(total, legs[1].start + SEEN);
  if (from === 1 && legs.length > 1) first = Math.max(0, legs.at(-1).start - SEEN);
  const frames = passage.ends.map(({ at: [x, z], yaw }) => {
    const frame = new THREE.Group();
    frame.position.set(x, 0, z);
    frame.rotation.y = yaw;
    root.add(frame);
    return frame;
  });
  const lamps = round ? tunnel(kit, root, total) : corridor(kit, root, passage, first, last);
  if (!round) {
    if (first === 0) doorway(kit, frames[0], near);
    if (last === total) doorway(kit, frames[1], far);
  }
  // The door is at the outer end. From the inner one it can be seen there when it is shut.
  if (from === 1 && first === 0) passage.leaf = shutLeaf(kit, frames[0], far.look);
  const other = from === undefined ? null : 1 - from;
  if (other !== null && legs.length === 1) {
    const { look } = [near, far][other];
    roomBeyond(kit, frames[other], look);
    root.updateMatrixWorld(true);
    for (const z of [-2.2, -6]) lamps.push(frames[other].localToWorld(new THREE.Vector3(0, 2, z)));
  }
  paintLight(root, kit, lamps, round ? 0.22 : route.under ? 0.34 : 0.44, round ? 0.34 : route.under ? 0.62 : 0.95);

  // The openings. They draw nothing, and keep what is behind them from being drawn over the room there.
  if (from === undefined) {
    const window = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    passage.portals = frames.map((frame) => {
      const portal = new THREE.Mesh(round ? new THREE.CircleGeometry(1.19, 64) : new THREE.PlaneGeometry(1.06, 2.12), window);
      portal.position.set(0, round ? MIDDLE : 1.06, round ? -0.001 : -0.031);
      portal.renderOrder = -2;
      frame.add(portal);
      return portal;
    });
  }
  return passage;
}

/** The passage behind a door that stands open while you are elsewhere in the room, seen from one `end` of it. */
export function openPassage(kit, parent, door, { route, near, far, end }) {
  const passage = buildPassage(kit, route, { near, far, from: end });
  attach(passage.root, passage, door, end);
  parent.add(passage.root);
  moves(passage.root);
  return passage;
}

function roomBeyond(kit, root, look) {
  const [W, H, L] = [6, 3, 8.4];
  const wall = look.wall ? kit.wall(look.wall) : kit.plaster;
  pane(root, W, L, kit.floor, [0, 0.002, -L / 2], [-QUARTER, 0, 0]);
  pane(root, 1.7, L - 2.6, kit.woven(look.door), [0, 0.01, -L / 2], [-QUARTER, 0, 0]);
  pane(root, W, L, kit.ceiling, [0, H, -L / 2], [QUARTER, 0, 0]);
  pane(root, W, H, wall, [0, H / 2, -L]);
  for (const side of [-1, 1]) {
    pane(root, L, H, wall, [(side * W) / 2, H / 2, -L / 2], [0, -side * QUARTER, 0]);
    pane(root, (W - 1.1) / 2, H, wall, [side * (0.55 + (W - 1.1) / 4), H / 2, 0], [0, Math.PI, 0]);
  }
  mehrab(kit, root, [2.4, 2.78], [0, 0, -L + 0.05], { border: 0.2, crown: 0.18, depth: 0.07, spring: 0.62, lobes: 5 });
  painting(kit, root, [0, 1.76, -L + 0.014], 0, look.art[0], Math.min(1.36, ART[look.art[0]]));
}

const pane = (parent, width, height, material, at, rotate) => {
  const geometry = new THREE.PlaneGeometry(width, height, Math.ceil(width * 4), Math.ceil(height * 4));
  const uv = geometry.attributes.uv;
  for (let index = 0; index < uv.count; index += 1) uv.setXY(index, uv.getX(index) * width, uv.getY(index) * height);
  return add(parent, geometry, material, at, { rotate });
};

/** A list of [from, to] with everything near `gaps` taken out. */
function around(from, to, gaps) {
  const parts = [];
  let start = from;
  for (const gap of [...gaps].sort((a, b) => a - b)) {
    if (gap - HALF > start) parts.push([start, Math.min(to, gap - HALF)]);
    start = Math.max(start, gap + HALF);
  }
  if (to > start) parts.push([start, to]);
  return parts;
}

/** It wears the colour and paintings of the inner of the two rooms, from whichever side someone comes. */
function corridor(kit, root, { legs, total, crossings, under, far: { look } }, first, last) {
  const wall = under ? kit.wall('#c49a76') : look.wall ? kit.wall(look.wall) : kit.plaster;
  const flat = [-QUARTER, 0, 0];
  const lamps = [];
  let shown = 0;
  for (const leg of legs) {
    // Everything here is in metres along this part, from where it starts
    const [from, to] = [Math.max(first - leg.start, 0), Math.min(last - leg.start, leg.length)];
    if (to <= from) continue;
    const part = new THREE.Group();
    part.position.set(leg.from[0], 0, leg.from[1]);
    part.rotation.y = leg.yaw;
    root.add(part);
    const [opens, ends] = [leg.before && from === 0, leg.after && to === leg.length];
    const strip = (width, start, end, material, y, turn) => pane(part, width, end - start, material, [0, y, -(start + end) / 2], turn).userData;
    strip(HALF * 2, opens ? -HALF : from, ends ? to - HALF : to, kit.floor, 0.004, flat).floor = true;
    strip(HALF * 2, opens ? -HALF : from, ends ? to - HALF : to, kit.ceiling, HEIGHT, [QUARTER, 0, 0]);
    strip(0.86, opens ? -0.43 : from + (leg.start ? 0 : 0.35), ends ? to - 0.43 : to - (leg.start + to === total ? 0.35 : 0), kit.woven(look.door), 0.012, flat).floor = true;
    const crossed = crossings.map(({ along, ...rest }) => ({ ...rest, along: along - leg.start })).filter(({ along }) => along > from + HALF && along < to - HALF);
    for (const side of [-1, 1]) {
      // Round a corner the wall on the inside is shorter, and the one on the outside longer
      const start = opens ? (leg.before === -side ? HALF : -HALF) : from;
      const end = ends ? to + (leg.after === -side ? -HALF : HALF) : to;
      for (const [low, high] of around(start, end, crossed.map(({ along }) => along))) {
        const [length, middle] = [high - low, -(low + high) / 2];
        const turn = [0, -side * QUARTER, 0];
        pane(part, length, HEIGHT, wall, [side * HALF, HEIGHT / 2, middle], turn);
        pane(part, length, 0.86, kit.oak, [side * (HALF - 0.012), 0.43, middle], turn);
        // In short pieces, so that each takes the light where it is
        const pieces = Math.ceil(length / 1.5);
        for (let piece = 0; piece < pieces; piece += 1) {
          const at = -(low + ((piece + 0.5) * length) / pieces);
          box(part, [0.035, 0.045, length / pieces], kit.walnut, [side * (HALF - 0.016), 0.88, at], { round: 0 });
          box(part, [0.03, 0.11, length / pieces], kit.walnut, [side * (HALF - 0.014), 0.055, at], { round: 0 });
        }
        for (let post = low + 0.3; post < high - 0.1; post += 1) box(part, [0.02, 0.76, 0.05], kit.walnut, [side * (HALF - 0.014), 0.48, -post], { round: 0.004 });
        // Pictures, with one that faces you as you come up to a corner
        const count = Math.floor((length - 0.5) / 2.1);
        for (let index = 0; index < count; index += 1) {
          const along = low + (length * (index + 0.5)) / count;
          const name = look.art[shown++ % look.art.length];
          if (under) lamps.push(niche(kit, part, side, along));
          else painting(kit, part, [side * (HALF - 0.002), 1.56, -along], turn[1], name, Math.min(0.66, 0.6 * ART[name]));
        }
      }
    }
    for (const met of crossed) lamps.push(...crossing(kit, part, met));
  }
  // Where nothing more is made, nothing can be seen; the lamps go on as they would
  const count = Math.max(1, Math.round(total / 4.8));
  for (let index = 0; index < count; index += 1) {
    const along = ((index + 0.5) * total) / count;
    if (along < first || along > last) continue;
    const leg = legs.filter((entry) => entry.start <= along).at(-1);
    const place = [leg.from[0] - Math.sin(leg.yaw) * (along - leg.start), HEIGHT, leg.from[1] - Math.cos(leg.yaw) * (along - leg.start)];
    ceilingLamp(kit, root, place);
    lamps.push(new THREE.Vector3(place[0], 2.25, place[2]));
  }
  return lamps;
}

/** An opal bowl in a brass ring, brightest in the middle, as glass with a lamp behind it is. */
function ceilingLamp(kit, parent, [x, y, z]) {
  rod(parent, [0.135, 0.15, 0.035, 40], kit.brass, [x, y - 0.017, z]);
  const bowl = new THREE.SphereGeometry(0.13, 40, 14, 0, Math.PI * 2, QUARTER, QUARTER).scale(1, 0.72, 1);
  const { position } = bowl.attributes;
  const [edge, heart, mix] = [new THREE.Color('#e9b877'), new THREE.Color('#fff6e2').multiplyScalar(1.45), new THREE.Color()];
  const colors = [];
  for (let index = 0; index < position.count; index += 1) {
    const out = Math.hypot(position.getX(index), position.getZ(index)) / 0.13;
    colors.push(...mix.lerpColors(heart, edge, out ** 2.6).toArray());
  }
  bowl.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  add(parent, bowl, kit.warm, [x, y - 0.034, z], { shadow: false }).userData.lit = true;
  ring(parent, [0.134, 0.007], kit.brass, [x, y - 0.036, z], { rotate: [QUARTER, 0, 0] });
}

/** Below the house there are no pictures, but small arches in the wall with a clay lamp in each. */
function niche(kit, part, side, along) {
  const turn = -side * QUARTER;
  mehrab(kit, part, [0.44, 0.64], [side * (HALF - 0.022), 1.2, -along], { turn, border: 0.06, crown: 0.06, depth: 0.03, spring: 0.62, lobes: 3 });
  pane(part, 0.38, 0.6, kit.wall('#8a4a33'), [side * (HALF - 0.004), 1.5, -along], [0, turn, 0]);
  box(part, [0.11, 0.03, 0.48], kit.walnut, [side * (HALF - 0.055), 1.185, -along], { round: 0.006 });
  clayLamp(kit, part, [side * (HALF - 0.065), 1.2, -along], 1.15);
  part.updateMatrixWorld(true);
  return part.localToWorld(new THREE.Vector3(side * (HALF - 0.12), 1.5, -along));
}

/** Another passage goes across here. Pierced screens on both sides let you see into it. */
function crossing(kit, part, { along, reach, look }) {
  const wall = look.wall ? kit.wall(look.wall) : kit.plaster;
  const lamps = [];
  for (const side of [-1, 1]) {
    const far = Math.min(reach[side < 0 ? 0 : 1] - 0.005, 6);
    const [depth, middle] = [far - HALF, side * (HALF + (far - HALF) / 2)];
    pane(part, depth, HALF * 2, kit.floor, [middle, 0.004, -along], [-QUARTER, 0, 0]);
    pane(part, depth, 0.86, kit.woven(look.door), [middle, 0.012, -along], [-QUARTER, 0, 0]);
    pane(part, depth, HALF * 2, kit.ceiling, [middle, HEIGHT, -along], [QUARTER, 0, 0]);
    for (const edge of [-1, 1]) pane(part, depth, HEIGHT, wall, [middle, HEIGHT / 2, -along + edge * HALF], [0, edge > 0 ? Math.PI : 0, 0]);
    pane(part, HALF * 2, HEIGHT, wall, [side * far, HEIGHT / 2, -along], [0, -side * QUARTER, 0]);
    jaali(part, [HALF * 2 - 0.12, 1.52], [side * (HALF + 0.03), 1.66, -along], kit.walnut, { turn: QUARTER, cell: 0.17, depth: 0.05 });
    box(part, [0.09, 0.86, HALF * 2], kit.oak, [side * (HALF + 0.03), 0.43, -along], { round: 0.008 });
    part.updateMatrixWorld(true);
    lamps.push(part.localToWorld(new THREE.Vector3(side * Math.max(HALF + 0.12, Math.min(far - 0.3, 2.2)), 2.1, -along)));
  }
  return lamps;
}

/** The wall at an end, with an opening the size of every door and the name of the room behind it. */
function doorway(kit, frame, { title, look }) {
  const wall = look.wall ? kit.wall(look.wall) : kit.plaster;
  const face = THROUGH;
  for (const side of [-1, 1]) pane(frame, HALF - 0.55, HEIGHT, wall, [side * (0.55 + (HALF - 0.55) / 2), HEIGHT / 2, face + 0.012]);
  pane(frame, 1.1, HEIGHT - 2.15, wall, [0, 2.15 + (HEIGHT - 2.15) / 2, face + 0.012]);
  mehrab(kit, frame, [1.26, 2.24], [0, 0, face + 0.035], { border: 0.1, crown: 0.07, depth: 0.06, spring: 0.78, lobes: 4 });
  plate(frame, title, [0.86, 0.15], [0, 2.35, face + 0.03]);
  // Lining, so nothing shows round the edges of the door
  for (const side of [-1, 1]) box(frame, [0.03, 2.15, THROUGH + 0.03], kit.walnut, [side * 0.54, 1.075, THROUGH / 2 - 0.015], { round: 0 });
  box(frame, [1.1, 0.03, THROUGH + 0.03], kit.walnut, [0, 2.135, THROUGH / 2 - 0.015], { round: 0 });
}

/** The back of the door, as plain as the backs of doors are. */
function shutLeaf(kit, frame, look) {
  const leaf = moves(new THREE.Group());
  frame.add(leaf);
  const color = kit.paint(look.door);
  box(leaf, [1.05, 2.12, 0.04], color, [0, 1.07, 0.02], { round: 0 });
  for (const [y, height] of [[0.56, 0.76], [1.56, 0.96]]) box(leaf, [0.74, height, 0.03], color, [0, y, 0.045], { round: 0.012 });
  ring(leaf, [0.05, 0.0075], kit.brass, [-0.44, 1.05, 0.06]);
  leaf.visible = false;
  return leaf;
}

/** Lime plaster between hoops of brass, with a row of small lamps down each side. */
function tunnel(kit, root, length) {
  const lining = kit.wall('#b5674a').clone();
  lining.side = THREE.BackSide;
  lining.userData.keepMaps = true;
  add(root, new THREE.CylinderGeometry(RADIUS, RADIUS, length, 64, 30, true), lining, [0, MIDDLE, -length / 2], { rotate: [QUARTER, 0, 0] });
  const pitch = (length - 0.6) / 4;
  for (let step = 0; step < 5; step += 1) {
    const z = -0.3 - step * pitch;
    ring(root, [RADIUS - 0.012, 0.05], kit.walnut, [0, MIDDLE, z]);
    ring(root, [RADIUS - 0.055, 0.012], kit.brass, [0, MIDDLE, z]);
  }
  box(root, [1.46, 0.05, length], kit.walnut, [0, 0.5, -length / 2], { round: 0 }).userData.floor = true;
  box(root, [0.8, 0.012, length], kit.woven('#a3324a'), [0, 0.532, -length / 2], { round: 0 }).userData.floor = true;
  const lamps = [];
  for (const side of [-1, 1]) {
    for (let lamp = 0; lamp < 4; lamp += 1) {
      const z = -0.3 - (lamp + 0.5) * pitch;
      clayLamp(kit, root, [side * 0.58, 0.525, z], 1.25);
      lamps.push(new THREE.Vector3(side * 0.5, 0.95, z));
    }
  }
  return lamps;
}

/** Swap every material for one that ignores the lamps of the room, and colour it as if lit by its own. */
function paintLight(root, kit, lamps, shade, strength) {
  root.updateMatrixWorld(true);
  const made = new Map();
  const lit = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const [spot, face, way, middle] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  root.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const { material: old } = mesh;
    if (mesh.geometry.userData.shared) {
      mesh.geometry = mesh.geometry.clone();
      mesh.geometry.userData = {};
    }
    const { geometry } = mesh;
    mesh.castShadow = mesh.receiveShadow = false;
    if (mesh.userData.lit) {
      mesh.material = lit;
      return;
    }
    const glows = old === kit.warm || old === kit.flame;
    if (!made.has(old)) {
      const color = glows ? new THREE.Color(old === kit.warm ? '#fff0cf' : '#ffc04d').multiplyScalar(1.5) : old.color.clone();
      const material = new THREE.MeshBasicMaterial({ map: old.map, color, side: old.side, vertexColors: !glows, fog: false });
      material.userData.keepMaps = kit.isShared(old) || Boolean(old.userData.keepMaps);
      made.set(old, material);
    }
    mesh.material = made.get(old);
    if (glows) return;
    // Only the lamps near enough to matter
    geometry.computeBoundingSphere();
    middle.copy(geometry.boundingSphere.center).applyMatrix4(mesh.matrixWorld);
    const close = lamps.filter((lamp) => lamp.distanceTo(middle) < geometry.boundingSphere.radius + 7);
    const { position, normal } = geometry.attributes;
    const colors = new Float32Array(position.count * 3);
    for (let index = 0; index < position.count; index += 1) {
      spot.fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld);
      face.fromBufferAttribute(normal, index).transformDirection(mesh.matrixWorld);
      let light = shade;
      for (const lamp of close) {
        way.copy(lamp).sub(spot);
        const far = way.length();
        light += ((0.35 + 0.65 * Math.abs(face.dot(way.divideScalar(far || 1)))) * strength) / (0.55 + far * far * 0.42);
      }
      colors.set([light, light * 0.965, light * 0.9], index * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  });
}
