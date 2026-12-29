import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ART } from './identity';
import { add, ball, box, canvasOf, fluted, grounded, group, hash, letter, pad, picture, plate, pool, random, ring, rod } from './kit';

/** Furniture, doors and the little things on the shelves. Everything faces +z. */

// --- Doors ---

/** Folder doors carry a tab on top, like the folder they stand for, and wear the colour and painting of the room behind. */
export function folderDoor(kit, parent, name, at, turn, { back = false, look } = {}) {
  const door = group(parent, at, turn);
  const color = back ? kit.walnut : kit.paint(look.door);
  // Casing in two steps, on plinth blocks
  for (const side of [-1, 1]) {
    box(door, [0.12, 2.2, 0.2], kit.walnut, [side * 0.595, 1.1, -0.04], { round: 0.006 });
    box(door, [0.045, 2.2, 0.03], kit.walnut, [side * 0.635, 1.1, 0.068], { round: 0.01 });
    box(door, [0.15, 0.2, 0.05], kit.walnut, [side * 0.605, 0.1, 0.062], { round: 0.008 });
  }
  box(door, [1.34, 0.12, 0.2], kit.walnut, [0, 2.215, -0.04], { round: 0.006 });
  box(door, [1.4, 0.04, 0.12], kit.walnut, [0, 2.29, 0.03], { round: 0.01 });

  const leaf = group(door, [-0.55, 0, 0.03]);
  box(leaf, [1.09, 2.14, 0.05], color, [0.55, 1.08, 0], { round: 0.01 });
  for (const [y, height] of [[0.52, 0.66], [1.44, 0.98]]) {
    // A fielded panel: a rim, a groove, and a raised middle
    for (const side of [-1, 1]) {
      box(leaf, [0.024, height, 0.022], color, [0.55 + side * 0.37, y, 0.03], { round: 0.008 });
      box(leaf, [0.764, 0.024, 0.022], color, [0.55, y + (side * height) / 2, 0.03], { round: 0.008 });
    }
    box(leaf, [0.62, height - 0.12, 0.024], color, [0.55, y, 0.024], { round: 0.011 });
  }
  if (!back) painting(kit, leaf, [0.55, 1.46, 0.036], 0, look.art[0], Math.min(0.46, 0.62 * ART[look.art[0]]), { slim: true });
  box(leaf, [0.045, 0.24, 0.008], kit.brass, [0.985, 1.05, 0.029], { round: 0.004 });
  rod(leaf, [0.019, 0.019, 0.02], kit.brass, [0.985, 1.09, 0.04], { rotate: [Math.PI / 2, 0, 0] });
  rod(leaf, [0.009, 0.009, 0.05], kit.brass, [0.985, 1.09, 0.06], { rotate: [Math.PI / 2, 0, 0] });
  rod(leaf, [0.0095, 0.008, 0.13], kit.brass, [0.925, 1.09, 0.083], { rotate: [0, 0, Math.PI / 2] });
  ball(leaf, 0.0095, kit.brass, [0.99, 1.09, 0.083]);
  for (const y of [0.25, 1.08, 1.9]) rod(leaf, [0.012, 0.012, 0.1], kit.brass, [0.004, y, 0.028]);

  const tab = group(door, [0, 2.31, 0.05]);
  if (!back) box(tab, [0.46, 0.1, 0.04], color, [-0.37, 0.27, 0], { round: 0.018 });
  box(tab, [1.24, 0.25, 0.045], color, [0, 0.125, 0], { round: 0.018 });
  box(tab, [0.98, 0.17, 0.012], kit.brass, [0, 0.125, 0.025], { round: 0.005 });
  plate(tab, name, [0.95, 0.142], [0, 0.125, 0.0325]);
  // A small brass lamp reads the name to you
  for (const side of [-1, 1]) rod(tab, [0.006, 0.006, 0.16], kit.brass, [side * 0.16, 0.36, 0.06], { rotate: [Math.PI / 2.6, 0, 0] });
  rod(tab, [0.02, 0.02, 0.5], kit.brass, [0, 0.4, 0.12], { rotate: [0, 0, Math.PI / 2], shadow: false });
  box(tab, [0.46, 0.008, 0.02], kit.warm, [0, 0.38, 0.118], { shadow: false, round: 0 });
  pool(kit, tab, [1.5, 1.1], [0, 0.4, 0.036]);
  grounded(kit, door, [1.4, 0.5], [0, 0.022, 0.14]);
  return { door, leaf, swing: (amount) => { leaf.rotation.y = -amount * 1.75; } };
}

export function vaultDoor(kit, parent, at) {
  const holder = group(parent, at);
  ring(holder, [1.3, 0.13], kit.steel, [0, 0, 0.02]);
  ring(holder, [1.42, 0.03], kit.dark, [0, 0, 0.03]);
  for (let bolt = 0; bolt < 24; bolt += 1) {
    const angle = (bolt / 24) * Math.PI * 2;
    rod(holder, [0.028, 0.028, 0.04, 6], kit.dark, [Math.cos(angle) * 1.3, Math.sin(angle) * 1.3, 0.15], { rotate: [Math.PI / 2, 0, 0] });
  }

  const hinge = group(holder, [-1.38, 0, 0.12]);
  const leaf = group(hinge, [1.38, 0, 0]);
  const flat = { rotate: [Math.PI / 2, 0, 0] };
  rod(leaf, [1.18, 1.12, 0.34, 72], kit.steel, [0, 0, 0.05], flat);
  rod(leaf, [1.02, 1.02, 0.05, 72], kit.dark, [0, 0, 0.235], flat);
  rod(leaf, [0.94, 0.98, 0.06, 72], kit.steel, [0, 0, 0.27], flat);
  ring(leaf, [0.72, 0.018], kit.brass, [0, 0, 0.3]);
  ring(leaf, [0.44, 0.03], kit.dark, [0, 0, 0.3]);
  const bolts = [];
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2;
    const arm = group(leaf, [0, 0, 0.3]);
    arm.rotation.z = angle;
    box(arm, [0.3, 0.075, 0.05], kit.dark, [0.6, 0, 0], { round: 0.02 });
    bolts.push(rod(arm, [0.045, 0.045, 0.34], kit.steel, [0.98, 0, -0.18], { rotate: [0, 0, Math.PI / 2] }));
    ball(arm, 0.022, kit.brass, [0.84, 0, 0.02]);
  }
  const wheel = group(leaf, [0, 0, 0.42]);
  rod(wheel, [0.1, 0.13, 0.16], kit.brass, [0, 0, -0.03], flat);
  ball(wheel, 0.065, kit.brass, [0, 0, 0.06]);
  ring(wheel, [0.36, 0.026], kit.steel);
  for (let index = 0; index < 5; index += 1) {
    const spoke = group(wheel);
    spoke.rotation.z = (index / 5) * Math.PI * 2;
    rod(spoke, [0.017, 0.022, 0.5], kit.steel, [0, 0.25, 0]);
    ball(spoke, 0.045, kit.brass, [0, 0.51, 0]);
  }
  for (const y of [0.55, -0.55]) {
    rod(hinge, [0.09, 0.09, 0.4], kit.dark, [0, y, 0.02]);
    box(hinge, [0.7, 0.16, 0.1], kit.dark, [0.36, y, 0.16], { round: 0.04 });
  }

  const pad = group(holder, [1.95, 0, 0.07]);
  box(pad, [0.3, 0.46, 0.07], kit.black, [0, 0, 0], { round: 0.03 });
  const status = plate(pad, 'LOCKED', [0.22, 0.07], [0, 0.155, 0.037], { back: '#1d0d0c', ink: '#ff8a75', glow: 1.1, bold: 700 });
  for (let key = 0; key < 12; key += 1) box(pad, [0.052, 0.045, 0.02], kit.graphite, [-0.07 + (key % 3) * 0.07, 0.07 - Math.floor(key / 3) * 0.066, 0.04], { round: 0.008 });
  return {
    door: holder,
    leaf: hinge,
    /** 0 is shut. The wheel turns first, then the bolts draw back, then the door swings. */
    swing(amount) {
      const part = (from, to) => THREE.MathUtils.smoothstep(amount, from, to);
      wheel.rotation.z = -part(0, 0.45) * Math.PI * 3;
      for (const bolt of bolts) bolt.position.x = 0.98 - part(0.25, 0.5) * 0.14;
      hinge.rotation.y = -part(0.5, 1) * 1.95;
    },
    opened() {
      status.material.map.dispose();
      status.material.dispose();
      status.removeFromParent();
      plate(pad, 'OPEN', [0.22, 0.07], [0, 0.155, 0.037], { back: '#0b1d12', ink: '#6dffa6', glow: 1.1, bold: 700 });
    },
  };
}

// --- Storage ---

/** Shelf lighting: a strip under the shelf above, and its glow down the back. */
function lit(kit, body, width, y, back) {
  box(body, [width - 0.1, 0.012, 0.014], kit.warm, [0, y, back + 0.03], { shadow: false, round: 0 });
  pool(kit, body, [width * 1.1, 0.5], [0, y, back + 0.006]);
}

/** A walnut wardrobe with fluted doors and lit shelves. Returns the spot on each shelf where something can stand. */
export function closet(kit, parent, name, at, turn) {
  const [width, height, depth] = [1.7, 2.45, 0.56];
  const body = group(parent, at, turn);
  box(body, [width, height, 0.03], kit.walnut, [0, height / 2 + 0.06, -depth + 0.015]);
  box(body, [width - 0.08, height - 0.1, 0.01], kit.woven('#bfae97'), [0, height / 2 + 0.06, -depth + 0.034], { round: 0, shadow: false });
  for (const side of [-1, 1]) {
    box(body, [0.045, height, depth], kit.walnut, [side * (width / 2 - 0.022), height / 2 + 0.06, -depth / 2], { round: 0.006 });
    box(body, [0.008, height - 0.1, 0.01], kit.brass, [side * (width / 2 - 0.05), height / 2 + 0.06, -0.02], { round: 0.002 });
  }
  box(body, [width, 0.05, depth], kit.walnut, [0, 0.085, -depth / 2], { round: 0.006 });
  box(body, [width + 0.05, 0.035, depth + 0.05], kit.walnut, [0, height + 0.075, -depth / 2 + 0.01], { round: 0.008 });
  box(body, [width + 0.1, 0.03, depth + 0.09], kit.walnut, [0, height + 0.108, -depth / 2 + 0.015], { round: 0.012 });
  box(body, [width - 0.1, 0.06, depth - 0.1], kit.black, [0, 0.03, -depth / 2]);
  box(body, [width - 0.2, 0.01, 0.01], kit.warm, [0, 0.052, -0.05], { shadow: false, round: 0 });
  const spots = [];
  for (let row = 0; row < 4; row += 1) {
    const y = 1.98 - row * 0.57;
    box(body, [width - 0.09, 0.026, depth - 0.07], kit.walnut, [0, y - 0.15, -depth / 2 - 0.02], { round: 0.004 });
    box(body, [width - 0.1, 0.012, 0.006], kit.brass, [0, y - 0.15, -0.054], { round: 0.002 });
    lit(kit, body, width, y + 0.39, -depth + 0.04);
    for (let column = 0; column < 3; column += 1) spots.push([-0.52 + column * 0.52, y - 0.135, -depth / 2 + 0.02]);
  }
  const hinges = [-1, 1].map((side) => {
    const hinge = group(body, [(side * width) / 2, 0, 0.02]);
    const x = (-side * width) / 4;
    const [across, tall] = [width / 2 - 0.008, height - 0.05];
    const middle = height / 2 + 0.06;
    box(hinge, [across, tall, 0.026], kit.walnut, [x, middle, 0.006], { round: 0.006 });
    for (const edge of [-1, 1]) {
      box(hinge, [0.07, tall, 0.018], kit.walnut, [x + edge * (across / 2 - 0.035), middle, 0.026], { round: 0.005 });
      box(hinge, [across, 0.09, 0.018], kit.walnut, [x, middle + edge * (tall / 2 - 0.045), 0.026], { round: 0.005 });
    }
    fluted(hinge, across - 0.14, tall - 0.18, kit.walnut, [x, middle, 0.02], { pitch: 0.03 });
    box(hinge, [across - 0.14, 0.014, 0.022], kit.brass, [x, 1.72, 0.03], { round: 0.003 });
    // A full-length pull, and brass butt hinges
    const pull = -side * (width / 2 - 0.035);
    rod(hinge, [0.009, 0.009, 0.9], kit.brass, [pull, 1.2, 0.07]);
    for (const y of [0.8, 1.6]) rod(hinge, [0.006, 0.006, 0.045], kit.brass, [pull, y, 0.05], { rotate: [Math.PI / 2, 0, 0] });
    for (const y of [0.3, 1.25, 2.25]) rod(hinge, [0.01, 0.01, 0.08], kit.brass, [side * 0.002, y, 0.02]);
    return { hinge, side };
  });
  box(body, [0.94, 0.19, 0.03], kit.brass, [0, height + 0.24, -0.05], { round: 0.008 });
  plate(body, name, [0.9, 0.152], [0, height + 0.24, -0.033]);
  pool(kit, body, [1.3, 0.8], [0, height + 0.5, -0.03]);
  grounded(kit, body, [2.3, 1.3], [0, 0, -0.15]);
  return { body, spots, swing: (amount) => { for (const { hinge, side } of hinges) hinge.rotation.y = side * amount * 1.9; } };
}

const ORNAMENTS = [['vase-tall', 0.85], ['plant', 0.42], ['vase-wide', 0.95], ['books', 0.8], ['vase-brass', 0.55], ['vase-jug', 0.95], ['succulent', 1.3]];

/** Open shelves in walnut, fluted at the sides and lit from within, with a few things kept on top. */
export function bookcase(kit, parent, at, turn, seed = 1, lining = kit.linen) {
  const [width, height, depth] = [1.8, 2.4, 0.42];
  const body = group(parent, at, turn);
  box(body, [width, height, 0.03], kit.walnut, [0, height / 2, -depth + 0.015]);
  box(body, [width - 0.04, height - 0.1, 0.01], lining, [0, height / 2 + 0.02, -depth + 0.034], { round: 0, shadow: false });
  for (const side of [-1, 1]) {
    box(body, [0.06, height, depth], kit.walnut, [side * (width / 2 + 0.01), height / 2, -depth / 2], { round: 0.006 });
    fluted(body, depth - 0.08, height - 0.2, kit.walnut, [side * (width / 2 + 0.041), height / 2 + 0.03, -depth / 2], { rotate: [0, (side * Math.PI) / 2, 0] });
    box(body, [0.008, height - 0.16, 0.008], kit.brass, [side * (width / 2 + 0.01), height / 2 + 0.03, 0.002], { round: 0.002 });
  }
  box(body, [width + 0.12, 0.04, depth + 0.03], kit.walnut, [0, height, -depth / 2 + 0.005], { round: 0.008 });
  box(body, [width + 0.18, 0.025, depth + 0.06], kit.walnut, [0, height + 0.032, -depth / 2 + 0.01], { round: 0.01 });
  box(body, [width, 0.13, depth - 0.02], kit.walnut, [0, 0.065, -depth / 2 - 0.01], { round: 0.006 });
  const spots = [];
  for (let row = 0; row < 4; row += 1) {
    const y = 1.86 - row * 0.56;
    box(body, [width - 0.03, 0.03, depth - 0.03], kit.walnut, [0, y - 0.016, -depth / 2 - 0.002], { round: 0.004 });
    lit(kit, body, width, y + 0.505, -depth + 0.04);
    for (let column = 0; column < 3; column += 1) spots.push([-0.57 + column * 0.57, y, -depth / 2 + 0.03]);
  }
  for (const [index, x] of [-0.58, 0.1, 0.62].entries()) {
    const [thing, size] = ORNAMENTS[(seed * 3 + index * 2) % ORNAMENTS.length];
    kit.put(body, thing, [thing === 'books' ? x - 0.2 : x, height + 0.045, -depth / 2], { size, turn: thing === 'books' ? 0 : index * 1.7 });
  }
  grounded(kit, body, [2.3, 1], [0, 0, -0.12]);
  return { body, spots };
}

const nameplate = (kit, parent, name) => {
  box(parent, [0.44, 0.085, 0.014], kit.brass, [0, -0.052, 0.185], { round: 0.004, shadow: false });
  plate(parent, name, [0.42, 0.07], [0, -0.052, 0.193]);
};

// --- Vault items ---

const initial = (name) => ([...String(name).trim()][0] || '?').toUpperCase();
const hueOf = (name) => (hash(name) % 97) / 97;
const css = (hue, saturation, lightness) => `hsl(${hue * 360} ${saturation}% ${lightness}%)`;

const VAULT = {
  website(kit, spot, name) {
    const screen = group(spot, [0, 0.19, 0]);
    screen.rotation.x = -0.1;
    box(screen, [0.36, 0.25, 0.022], kit.graphite, [0, 0, 0], { round: 0.01 });
    add(screen, new THREE.PlaneGeometry(0.335, 0.192), kit.tint(hueOf(name), 0.45, 0.42), [0, -0.014, 0.012], { shadow: false });
    add(screen, new THREE.PlaneGeometry(0.13, 0.13), letter(initial(name), css(Math.round(hueOf(name) * 24) / 24, 45, 42)), [0, -0.014, 0.013], { shadow: false });
    ['#ff6b5e', '#ffc04a', '#53cf6d'].forEach((color, index) => ball(screen, 0.0065, picture(canvasOf(4, 4, (context) => { context.fillStyle = color; context.fillRect(0, 0, 4, 4); })), [-0.15 + index * 0.022, 0.1, 0.012], { shadow: false }));
    rod(spot, [0.014, 0.014, 0.07], kit.steel, [0, 0.04, -0.02]);
    rod(spot, [0.08, 0.085, 0.012], kit.steel, [0, 0.007, -0.02]);
  },
  bank(kit, spot) {
    const side = new THREE.Shape();
    side.moveTo(-0.055, 0).lineTo(0.055, 0).lineTo(0.036, 0.062).lineTo(-0.036, 0.062).closePath();
    for (const [z, y] of [[0.062, 0], [-0.062, 0], [0, 0.07]]) {
      const bar = new THREE.ExtrudeGeometry(side, { depth: 0.25, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 });
      bar.translate(0, 0.004, -0.125);
      add(spot, bar, kit.gold, [0, y, z], { rotate: [0, Math.PI / 2, 0] });
    }
  },
  wifi(kit, spot) {
    box(spot, [0.32, 0.055, 0.2], kit.white, [0, 0.035, 0], { round: 0.024 });
    for (const x of [-0.13, 0, 0.13]) {
      rod(spot, [0.008, 0.011, 0.24], kit.white, [x, 0.17, -0.09], { rotate: [0, 0, -x * 1.2] });
    }
    for (let light = 0; light < 4; light += 1) ball(spot, 0.006, kit.green, [-0.06 + light * 0.04, 0.042, 0.101], { shadow: false });
  },
  wallet(kit, spot) {
    kit.put(spot, 'chest', [0.02, 0, -0.03], { size: 0.32 });
    for (let coin = 0; coin < 6; coin += 1) rod(spot, [0.026, 0.026, 0.007, 28], kit.gold, [-0.1 + Math.sin(coin * 3) * 0.004, 0.005 + coin * 0.0076, 0.11]);
    for (const [x, z] of [[-0.03, 0.12], [0.045, 0.105]]) rod(spot, [0.026, 0.026, 0.007, 28], kit.gold, [x, 0.005, z]);
    rod(spot, [0.026, 0.026, 0.007, 28], kit.gold, [0.075, 0.018, 0.115], { rotate: [1.1, 0, 0.3] });
  },
  note(kit, spot, name) {
    const cover = kit.tint(hueOf(name), 0.35, 0.32, 0.8);
    const book = group(spot, [0, 0.03, 0]);
    book.rotation.y = 0.25;
    box(book, [0.24, 0.05, 0.3], kit.paper, [0.006, 0, 0], { round: 0.004 });
    for (const y of [-0.028, 0.028]) box(book, [0.26, 0.009, 0.32], cover, [0, y, 0], { round: 0.004 });
    box(book, [0.012, 0.064, 0.32], cover, [-0.127, 0, 0], { round: 0.005 });
    box(book, [0.014, 0.068, 0.324], kit.brass, [0.075, 0, 0], { round: 0.004 });
    rod(spot, [0.007, 0.007, 0.25], kit.black, [0.02, 0.075, 0.02], { rotate: [Math.PI / 2, 0, 0.5] });
    add(spot, new THREE.ConeGeometry(0.007, 0.03, 12), kit.brass, [0.086, 0.075, 0.142], { rotate: [Math.PI / 2, 0, 0.5] });
  },
  other(kit, spot, name) {
    box(spot, [0.28, 0.05, 0.22], kit.tint(hueOf(name), 0.45, 0.34, 0.95), [0, 0.03, 0], { round: 0.024 });
    const key = group(spot, [0, 0.13, 0]);
    key.rotation.z = -0.5;
    ring(key, [0.045, 0.012], kit.brass, [-0.08, 0, 0]);
    rod(key, [0.01, 0.01, 0.19], kit.brass, [0.06, 0, 0], { rotate: [0, 0, Math.PI / 2] });
    for (const x of [0.11, 0.14]) box(key, [0.013, 0.045, 0.012], kit.brass, [x, -0.025, 0], { round: 0.003 });
  },
};

export function vaultItem(kit, parent, item, at) {
  const spot = group(parent, at);
  const thing = group(spot, [0, 0, 0]);
  (VAULT[item.type] || VAULT.other)(kit, thing, item.title);
  if (item.isFavorite) {
    const shape = new THREE.Shape();
    for (let point = 0; point < 10; point += 1) {
      const angle = Math.PI / 2 + (point * Math.PI) / 5;
      const reach = point % 2 ? 0.017 : 0.038;
      shape[point ? 'lineTo' : 'moveTo'](Math.cos(angle) * reach, Math.sin(angle) * reach);
    }
    add(thing, new THREE.ExtrudeGeometry(shape, { depth: 0.01, bevelSize: 0.003, bevelThickness: 0.003 }), kit.gold, [0.185, 0.27, 0.05]);
  }
  nameplate(kit, spot, item.title);
  return { spot, thing };
}

// --- Safe-deposit boxes ---

/** Rows of steel boxes with two locks each, the way banks keep them. `boxes` are [x, y, width, height, number]. */
export function depositBoxes(kit, parent, boxes, [width, height]) {
  const place = new THREE.Object3D();
  const many = (geometry, material, count, spot) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    for (let index = 0; index < count; index += 1) {
      place.position.set(0, 0, 0);
      place.rotation.set(0, 0, 0);
      place.scale.setScalar(1);
      spot(index);
      place.updateMatrix();
      mesh.setMatrixAt(index, place.matrix);
    }
    mesh.receiveShadow = true;
    parent.add(mesh);
  };
  const [first] = boxes;
  const [wide, tall] = [first[2] - 0.022, first[3] - 0.022];
  const front = new RoundedBoxGeometry(wide, tall, 0.05, 3, 0.007);
  many(front, kit.steel, boxes.length, (index) => place.position.set(boxes[index][0], boxes[index][1], 0.03));
  // A raised panel, so each door catches the light twice
  many(new RoundedBoxGeometry(wide - 0.05, tall - 0.05, 0.014, 2, 0.005), kit.steel, boxes.length, (index) => place.position.set(boxes[index][0], boxes[index][1], 0.057));
  const lock = new THREE.CylinderGeometry(0.017, 0.019, 0.014, 24).rotateX(Math.PI / 2);
  many(lock, kit.brass, boxes.length * 2, (index) => {
    const [x, y] = boxes[index >> 1];
    place.position.set(x + wide * 0.18 + (index % 2) * 0.052, y - 0.012, 0.07);
  });
  many(new THREE.BoxGeometry(0.0035, 0.015, 0.003), kit.black, boxes.length * 2, (index) => {
    const [x, y] = boxes[index >> 1];
    place.position.set(x + wide * 0.18 + (index % 2) * 0.052, y - 0.012, 0.078);
  });
  many(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 10), kit.dark, boxes.length * 2, (index) => {
    const [x, y] = boxes[index >> 1];
    place.position.set(x - wide / 2 - 0.004, y + (index % 2 ? 1 : -1) * tall * 0.3, 0.056);
  });
  many(new RoundedBoxGeometry(0.1, 0.05, 0.006, 2, 0.003), kit.brass, boxes.length, (index) => place.position.set(boxes[index][0] - wide * 0.2, boxes[index][1], 0.066));

  // All the numbers are one picture laid over the whole bank
  const scale = 600;
  const canvas = canvasOf(Math.round(width * scale), Math.round(height * scale), (context) => {
    context.fillStyle = '#2a1d10';
    context.font = '600 22px "Geist Variable", system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    for (const [x, y, , , number] of boxes) context.fillText(String(number), (x - wide * 0.2 + width / 2) * scale, (height - y) * scale + 1);
  });
  add(parent, new THREE.PlaneGeometry(width, height), picture(canvas, { transparent: true, depthWrite: false }), [0, height / 2, 0.0705], { shadow: false }).raycast = () => {};
}

const WARNINGS = { reused: 'Reused password', weak: 'Weak password' };

/** One of your own things in a box: its name on brass, and a light that is green when its password is sound. */
export function namedBox(kit, parent, item, kind, warning, at, [width, height]) {
  const spot = group(parent, at);
  const [wide, tall] = [width - 0.024, height - 0.024];
  box(spot, [wide, tall, 0.05], kit.steel, [0, 0, 0.03], { round: 0.007 });
  for (const side of [-1, 1]) {
    box(spot, [wide - 0.03, 0.008, 0.01], kit.brass, [0, side * (tall / 2 - 0.018), 0.056], { round: 0.003, shadow: false });
    box(spot, [0.008, tall - 0.03, 0.01], kit.brass, [side * (wide / 2 - 0.018), 0, 0.056], { round: 0.003, shadow: false });
  }
  box(spot, [wide - 0.12, 0.1, 0.012], kit.brass, [0, tall * 0.18, 0.058], { round: 0.004, shadow: false });
  plate(spot, item.title, [wide - 0.14, 0.082], [0, tall * 0.18, 0.0655], { bold: 650 });
  plate(spot, warning ? WARNINGS[warning] : kind, [wide * 0.56, 0.05], [-wide * 0.13, -tall * 0.24, 0.0565], { back: '#23272d', ink: warning ? '#ffc266' : '#d6dbe2', glow: 0.5 });
  for (const x of [wide * 0.24, wide * 0.32]) {
    rod(spot, [0.018, 0.02, 0.016, 28], kit.brass, [x, -tall * 0.24, 0.062], { rotate: [Math.PI / 2, 0, 0], shadow: false });
    box(spot, [0.004, 0.017, 0.003], kit.black, [x, -tall * 0.24, 0.071], { round: 0, shadow: false });
  }
  ring(spot, [0.011, 0.003], kit.brass, [wide * 0.41, -tall * 0.24, 0.057], { shadow: false });
  ball(spot, 0.0095, warning ? kit.amber : kit.green, [wide * 0.41, -tall * 0.24, 0.057]).castShadow = false;
  return spot;
}

// --- Drive files ---

const BOOKS = { pdf: ['PDF', '#b5423a'], word: ['DOC', '#3a64a8'], sheet: ['XLS', '#3f8558'], slides: ['PPT', '#c9713a'], reading: ['TXT', '#6d5a9a'], web: ['WEB', '#3b8d96'] };

const FILES = {
  image(kit, thing) {
    const frame = group(thing, [0, 0.185, 0]);
    frame.rotation.x = -0.13;
    box(frame, [0.4, 0.33, 0.025], kit.walnut, [0, 0, 0], { round: 0.008 });
    box(frame, [0.36, 0.29, 0.02], kit.paper, [0, 0, 0.005], { round: 0 });
    const art = picture(
      canvasOf(128, 96, (context) => {
        const sky = context.createLinearGradient(0, 0, 0, 96);
        sky.addColorStop(0, '#9cc4de');
        sky.addColorStop(1, '#f3dfc1');
        context.fillStyle = sky;
        context.fillRect(0, 0, 128, 96);
        context.fillStyle = '#fff3c4';
        context.beginPath();
        context.arc(92, 30, 10, 0, 7);
        context.fill();
        context.fillStyle = '#6f8f7d';
        context.beginPath();
        context.moveTo(0, 96);
        context.lineTo(38, 42);
        context.lineTo(70, 80);
        context.lineTo(90, 58);
        context.lineTo(128, 96);
        context.fill();
      })
    );
    return add(frame, new THREE.PlaneGeometry(0.32, 0.25), art, [0, 0, 0.017], { shadow: false });
  },
  video(kit, thing) {
    kit.put(thing, 'camera', [0.13, 0, -0.045], { size: 1.75, turn: 0.4 });
    const screen = group(thing, [-0.035, 0.13, 0.05]);
    screen.rotation.x = -0.12;
    box(screen, [0.37, 0.23, 0.028], kit.black, [0, 0, 0], { round: 0.012 });
    const still = picture(canvasOf(160, 90, (context) => {
      context.fillStyle = '#2f3742';
      context.fillRect(0, 0, 160, 90);
      context.fillStyle = '#f4f1ea';
      context.beginPath();
      context.moveTo(68, 28);
      context.lineTo(98, 45);
      context.lineTo(68, 62);
      context.fill();
    }));
    return add(screen, new THREE.PlaneGeometry(0.34, 0.2), still, [0, 0, 0.0155], { shadow: false });
  },
  audio(kit, thing, name) {
    kit.put(thing, 'cassette', [0.075, 0.112, 0.05], { size: 1, turn: -0.25 });
    const sleeve = group(thing, [-0.05, 0.155, -0.02]);
    sleeve.rotation.x = -0.12;
    box(sleeve, [0.29, 0.29, 0.012], kit.tint(hueOf(name), 0.35, 0.36, 0.8), [0, 0, 0], { round: 0.003 });
    rod(sleeve, [0.135, 0.135, 0.005, 56], kit.black, [0.07, 0, -0.01], { rotate: [Math.PI / 2, 0, 0] });
    ring(sleeve, [0.075, 0.004], kit.gold, [-0.03, 0.02, 0.007], { shadow: false });
  },
  archive(kit, thing) {
    kit.put(thing, 'crate', [0, 0, 0], { size: 0.44 });
  },
  text(kit, thing, name) {
    const next = random(hash(name));
    for (let sheet = 0; sheet < 9; sheet += 1) box(thing, [0.21, 0.005, 0.28], kit.paper, [0, 0.005 + sheet * 0.0062, 0], { rotate: [0, (next() - 0.5) * 0.35, 0], round: 0 });
    const page = add(thing, new THREE.PlaneGeometry(0.2, 0.26), picture(canvasOf(96, 128, (context) => {
      context.fillStyle = '#fbf8f0';
      context.fillRect(0, 0, 96, 128);
      context.fillStyle = '#8b8f98';
      for (let line = 0; line < 13; line += 1) context.fillRect(12, 14 + line * 8, 30 + next() * 42, 2.5);
    })), [0, 0.062, 0], { rotate: [-Math.PI / 2, 0, 0.1], shadow: false });
    rod(thing, [0.006, 0.006, 0.2, 6], kit.gold, [0.05, 0.068, 0.02], { rotate: [Math.PI / 2, 0, 0.6] });
    return page;
  },
  font(kit, thing, name) {
    add(thing, new THREE.BoxGeometry(0.22, 0.22, 0.22), letter('Aa', css(hueOf(name), 35, 40)), [0, 0.112, 0], { rotate: [0, 0.4, 0] });
  },
  other(kit, thing) {
    kit.put(thing, 'carton', [0, 0.005, 0], { size: 0.68, turn: 0.35 });
  },
};
FILES.photo = FILES.image;

function books(kit, thing, name, [mark, color]) {
  const next = random(hash(name));
  const cover = kit.tint(new THREE.Color(color).getHSL({}).h, 0.45, 0.42, 0.7);
  const book = group(thing, [0.01, 0.16, 0.01]);
  book.rotation.set(-0.12, -0.32 + next() * 0.14, 0);
  box(book, [0.21, 0.29, 0.045], kit.paper, [0.004, 0, 0], { round: 0.002 });
  for (const z of [-0.027, 0.027]) box(book, [0.23, 0.31, 0.009], cover, [0, 0, z], { round: 0.004 });
  box(book, [0.012, 0.31, 0.062], cover, [-0.112, 0, 0], { round: 0.005 });
  add(book, new THREE.PlaneGeometry(0.13, 0.13), letter(mark, `#${cover.color.getHexString()}`), [0.008, 0.045, 0.0325], { shadow: false });
  for (const y of [-0.075, -0.1]) box(book, [0.13, 0.006, 0.002], kit.gold, [0.008, y, 0.032], { round: 0, shadow: false });
  // The first page goes here once it is known, over the plain cover.
  const front = add(book, new THREE.PlaneGeometry(0.2, 0.286), new THREE.MeshStandardMaterial({ roughness: 0.75 }), [0.007, 0, 0.0345], { shadow: false });
  front.visible = false;
  return front;
}

export function driveFile(kit, parent, file, kind, at) {
  const spot = group(parent, at);
  const thing = group(spot);
  const cover = BOOKS[kind] ? books(kit, thing, file.name, BOOKS[kind]) : (FILES[kind] || FILES.other)(kit, thing, file.name);
  nameplate(kit, spot, file.name);
  return { spot, thing, cover };
}

// --- Furniture ---

export function plant(kit, parent, at, size = 1) {
  const small = size < 1;
  grounded(kit, parent, [0.9 * size, 0.9 * size], at);
  return kit.put(parent, small ? 'plant' : 'tree', at, { size: small ? 0.85 : size * 0.95, turn: hash(at.join()) % 6 });
}

export const pendant = (kit, parent, [x, y, z], size = 1) => kit.put(parent, 'lamp', [x, y - 1.165 * size, z], { size });

/** Deep, rounded and covered in bouclé. */
export function sofa(kit, parent, at, turn) {
  const body = group(parent, at, turn);
  pad(body, [2.2, 0.22, 0.9], kit.boucle, [0, 0.25, 0], { round: 0.06, puff: 0 });
  pad(body, [2.2, 0.54, 0.24], kit.boucle, [0, 0.51, -0.35], { round: 0.11, puff: 0.01 });
  for (const side of [-1, 1]) pad(body, [0.24, 0.42, 0.92], kit.boucle, [side * 1.06, 0.4, 0], { round: 0.11, puff: 0.01 });
  for (const x of [-0.47, 0.47]) {
    pad(body, [0.93, 0.15, 0.74], kit.boucle, [x, 0.425, 0.1], { round: 0.055, puff: 0.03 });
    pad(body, [0.9, 0.42, 0.14], kit.boucle, [x, 0.68, -0.17], { round: 0.06, puff: 0.05, pinch: 0.02, rotate: [-0.2, 0, 0] });
  }
  const pillow = { round: 0.02, puff: 0.075, pinch: 0.055 };
  pad(body, [0.48, 0.48, 0.045], kit.cloth, [-0.7, 0.7, 0.02], { ...pillow, rotate: [-0.36, 0.3, 0.1] });
  pad(body, [0.4, 0.4, 0.045], kit.woven('#b06a4c'), [-0.4, 0.66, 0.12], { ...pillow, rotate: [-0.42, 0.1, -0.12] });
  pad(body, [0.54, 0.34, 0.045], kit.linen, [0.68, 0.63, 0.06], { ...pillow, rotate: [-0.38, -0.28, 0.05] });
  // A throw folded over one arm
  for (const [step, inset] of [[0, 0], [1, 0.03]]) {
    const lift = 0.008 + step * 0.013;
    const drape = new THREE.Shape();
    const outer = [[0.95, 0.36], [0.945, 0.52], [0.985, 0.6], [1.06, 0.618], [1.14, 0.6], [1.186, 0.52], [1.188, 0.24 + inset]];
    drape.moveTo(outer[0][0], outer[0][1]);
    drape.splineThru(outer.slice(1).map(([x, y]) => new THREE.Vector2(x, y)));
    const points = drape.getPoints(24);
    const cloth = new THREE.PlaneGeometry(1, 1, points.length - 1, 14);
    const { position, uv } = cloth.attributes;
    for (let index = 0; index < position.count; index += 1) {
      const along = Math.round((position.getX(index) + 0.5) * (points.length - 1));
      const across = position.getY(index);
      const fold = Math.sin(across * 21 + step * 2) * 0.003;
      position.setXYZ(index, points[along].x + (along > 14 ? lift + fold : along < 8 ? -lift - fold : 0), points[along].y + (along > 5 && along < 18 ? lift : 0), 0.1 + across * (0.46 - inset));
      uv.setXY(index, along * 0.035, across * 0.46);
    }
    cloth.computeVertexNormals();
    const weave = kit.throw;
    add(body, cloth, weave, [0, 0, 0]);
  }
  for (const x of [-0.98, 0.98]) for (const z of [-0.36, 0.36]) rod(body, [0.024, 0.018, 0.15], kit.walnut, [x, 0.075, z]);
  grounded(kit, body, [2.9, 1.6], [0, 0.012, 0]);
  return body;
}

/** A book lying down: covers, a spine and the pages between them. */
function book(parent, [width, height, depth], cover, pages, at, turn) {
  const body = group(parent, at, turn);
  for (const side of [0, 1]) box(body, [width, 0.004, depth], cover, [0, 0.002 + side * (height - 0.004), 0], { round: 0.001 });
  rod(body, [height / 2, height / 2, depth, 14], cover, [-width / 2, height / 2, 0], { rotate: [Math.PI / 2, 0, 0] });
  box(body, [width - 0.008, height - 0.008, depth - 0.014], pages, [-0.003, height / 2, 0], { round: 0.001 });
}

export function table(kit, parent, at) {
  const body = group(parent, at);
  kit.put(body, 'table', [0, 0, 0], { size: 0.8 });
  const top = 0.395;
  book(body, [0.23, 0.032, 0.3], kit.woven('#3f5a63'), kit.mount, [-0.14, top, 0.06], 0.3);
  book(body, [0.19, 0.024, 0.25], kit.woven('#b8703f'), kit.mount, [-0.135, top + 0.032, 0.06], 0.08);
  kit.put(body, 'succulent', [0.2, top, -0.12], { size: 0.8 });
  const cup = [[0.028, 0], [0.036, 0.01], [0.04, 0.07], [0.036, 0.07], [0.032, 0.012], [0, 0.012]].map(([x, y]) => new THREE.Vector2(x, y));
  add(body, new THREE.LatheGeometry(cup, 32), kit.white, [0.14, top, 0.18]);
  ring(body, [0.022, 0.005], kit.white, [0.187, top + 0.036, 0.18]);
  grounded(kit, body, [1.5, 1.5], [0, 0.012, 0]);
  return body;
}

export function rug(kit, parent, [width, depth], at, { pile = kit.boucle, trim = kit.cloth } = {}) {
  box(parent, [width, 0.02, depth], pile, at, { round: 0.009 });
  for (const inset of [0.12, 0.17]) {
    for (const side of [-1, 1]) {
      box(parent, [width - inset * 2, 0.004, 0.018], trim, [at[0], at[1] + 0.0105, at[2] + side * (depth / 2 - inset)], { round: 0, shadow: false });
      box(parent, [0.018, 0.004, depth - inset * 2], trim, [at[0] + side * (width / 2 - inset), at[1] + 0.0105, at[2]], { round: 0, shadow: false });
    }
  }
}

/** Linen in soft folds, on a brass rail. `at` is the middle of the rail. */
export function curtain(kit, parent, width, height, at, turn) {
  const holder = group(parent, at, turn);
  rod(holder, [0.012, 0.012, width], kit.brass, [0, 0, 0], { rotate: [0, 0, Math.PI / 2] });
  for (const side of [-1, 1]) ball(holder, 0.024, kit.brass, [(side * width) / 2, 0, 0]);
  for (const side of [-1, 1]) rod(holder, [0.008, 0.008, 0.1], kit.brass, [side * (width / 2 - 0.04), 0, -0.05], { rotate: [Math.PI / 2, 0, 0] });
  const wide = width * 0.2;
  for (const side of [-1, 1]) {
    const cloth = new THREE.PlaneGeometry(wide, height, 70, 12);
    const { position, uv } = cloth.attributes;
    for (let index = 0; index < position.count; index += 1) {
      const x = position.getX(index) / wide;
      const down = 0.5 - position.getY(index) / height;
      position.setZ(index, Math.sin(x * 34 + side) * (0.026 + down * 0.012) + Math.sin(x * 13) * 0.012 * down);
      position.setX(index, position.getX(index) * (1 - Math.sin(down * Math.PI) * 0.06));
      uv.setXY(index, uv.getX(index) * wide * 2.2, uv.getY(index) * height);
    }
    cloth.computeVertexNormals();
    const middle = side * (width / 2 - wide / 2 - 0.03);
    add(holder, cloth, kit.drape, [middle, -height / 2 - 0.035, 0]);
    for (let hook = 0; hook < 7; hook += 1) ring(holder, [0.019, 0.0028], kit.brass, [middle - wide / 2 + (wide * (hook + 0.5)) / 7, -0.008, 0], { rotate: [0, Math.PI / 2, 0] });
  }
}

/** A clock face that tells the time where you are. */
export function dial(kit, parent, at, radius) {
  const body = group(parent, at);
  const face = canvasOf(512, 512, (context) => {
    context.fillStyle = '#f3ead6';
    context.fillRect(0, 0, 512, 512);
    context.translate(256, 256);
    context.fillStyle = context.strokeStyle = '#2a2018';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = '600 50px Georgia, serif';
    ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((hour, index) => {
      context.save();
      context.rotate((index * Math.PI) / 6);
      context.fillText(hour, 0, -186);
      context.restore();
    });
    for (let minute = 0; minute < 60; minute += 1) {
      context.save();
      context.rotate((minute * Math.PI) / 30);
      context.fillRect(-1.5, -238, 3, minute % 5 ? 10 : 18);
      context.restore();
    }
  });
  add(body, new THREE.CircleGeometry(radius, 48), picture(face), [0, 0, 0], { shadow: false });
  ring(body, [radius, 0.006], kit.brass, [0, 0, 0.002]);
  const [hours, minutes] = [[0.5, 0.012], [0.8, 0.007]].map(([length, width], index) => {
    const hand = group(body, [0, 0, 0.004 + index * 0.003]);
    box(hand, [width, radius * length, 0.002], kit.black, [0, radius * length * 0.42, 0], { round: 0.0005 });
    return hand;
  });
  ball(body, 0.007, kit.brass, [0, 0, 0.008]);
  return () => {
    const now = new Date();
    const minute = now.getMinutes() + now.getSeconds() / 60;
    minutes.rotation.z = (-minute / 30) * Math.PI;
    hours.rotation.z = (-(now.getHours() % 12) - minute / 60) * (Math.PI / 6);
  };
}

/** A museum painting in a moulded frame. The canvas is blank until the picture lands. */
export function painting(kit, parent, at, turn, name, width, { slim = false } = {}) {
  const height = width / ART[name];
  const body = group(parent, at, turn);
  const border = slim ? 0.016 : 0.075;
  const [W, H] = [width + border * 2, height + border * 2];
  // An outer moulding in two steps, then a thin gilt slip
  const steps = slim ? [[0.014, 0.016, kit.brass, 0]] : [[0.034, 0.045, kit.walnut, 0.014], [0.018, 0.034, kit.walnut, 0], [0.008, 0.027, kit.brass, -0.006]];
  for (const [lip, deep, material, out] of steps) {
    for (const side of [-1, 1]) {
      box(body, [W + (lip + out) * 2, lip, deep], material, [0, side * (H / 2 + out + lip / 2), deep / 2], { round: 0.004 });
      box(body, [lip, H + out * 2, deep], material, [side * (W / 2 + out + lip / 2), 0, deep / 2], { round: 0.004 });
    }
  }
  add(body, new THREE.PlaneGeometry(W, H), kit.mount, [0, 0, 0.008], { shadow: false });
  if (!slim) box(body, [width + 0.012, height + 0.012, 0.004], kit.linen, [0, 0, 0.009], { round: 0, shadow: false });
  const paint = new THREE.MeshStandardMaterial({ color: '#d9cdb6', roughness: 0.6 });
  paint.userData.keepMaps = true;
  const canvas = add(body, new THREE.PlaneGeometry(width, height), paint, [0, 0, 0.0125], { shadow: false });
  kit.once(kit.library.pictures, `art-${name}`, (map) => {
    canvas.material.map = map;
    canvas.material.color.set('#ffffff');
    canvas.material.needsUpdate = true;
  });
  return body;
}
