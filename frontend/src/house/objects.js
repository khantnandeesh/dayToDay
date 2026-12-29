import * as THREE from 'three';
import { add, ball, box, canvasOf, group, hash, letter, picture, plate, random, ring, rod } from './kit';

/** Furniture, doors and the little things on the shelves. Everything faces +z. */

// --- Doors ---

/** Folder doors carry a tab on top, like the folder they stand for. */
export function folderDoor(kit, parent, name, at, turn, { back = false, order = 0 } = {}) {
  const door = group(parent, at, turn);
  const color = back ? kit.oak : kit.tint((0.42 + order * 0.382) % 1, 0.34, 0.36);
  passage(kit, door, 1.1, 2.15);
  for (const side of [-1, 1]) box(door, [0.09, 2.24, 0.24], kit.walnut, [side * 0.58, 1.12, -0.02]);
  box(door, [1.28, 0.09, 0.24], kit.walnut, [0, 2.2, -0.02]);

  const leaf = group(door, [-0.55, 0, 0.03]);
  box(leaf, [1.09, 2.14, 0.055], color, [0.55, 1.08, 0], { round: 0.02 });
  for (const [y, height] of [[0.55, 0.72], [1.5, 0.86]]) {
    box(leaf, [0.78, height, 0.02], color, [0.55, y, 0.034], { round: 0.03 });
    box(leaf, [0.68, height - 0.1, 0.02], color, [0.55, y, 0.044], { round: 0.03 });
  }
  handle(kit, leaf, 0.98, 1.05);

  const tab = group(door, [0, 2.24, 0.06]);
  if (!back) box(tab, [0.5, 0.12, 0.06], color, [-0.36, 0.3, 0], { round: 0.03 });
  box(tab, [1.24, 0.27, 0.07], color, [0, 0.14, 0], { round: 0.03 });
  plate(tab, name, [1.1, 0.19], [0, 0.14, 0.037]);
  return { door, swing: (amount) => { leaf.rotation.y = -amount * 1.75; } };
}

function handle(kit, leaf, x, y) {
  for (const side of [1, -1]) {
    rod(leaf, [0.032, 0.032, 0.012], kit.brass, [x, y, side * 0.034], { rotate: [Math.PI / 2, 0, 0] });
    rod(leaf, [0.011, 0.011, 0.05], kit.brass, [x, y, side * 0.058], { rotate: [Math.PI / 2, 0, 0] });
    box(leaf, [0.13, 0.02, 0.02], kit.brass, [x - 0.05, y, side * 0.08], { round: 0.009 });
  }
}

/** What you glimpse behind an open door: more doorways, one inside the other. */
function passage(kit, parent, width, height) {
  const depth = 2.2;
  const inner = new THREE.MeshStandardMaterial({ color: '#e9dfcf', roughness: 0.9, side: THREE.BackSide });
  add(parent, new THREE.BoxGeometry(width, height, depth), inner, [0, height / 2, -depth / 2 - 0.02], { shadow: false });
  for (let step = 1; step <= 3; step += 1) {
    const z = -0.5 * step - 0.1;
    const size = 1 - step * 0.13;
    for (const side of [-1, 1]) box(parent, [0.05, height * size, 0.05], kit.walnut, [side * (width * size) / 2, (height * size) / 2, z], { shadow: false });
    box(parent, [width * size + 0.05, 0.05, 0.05], kit.walnut, [0, height * size, z], { shadow: false });
  }
  add(parent, new THREE.PlaneGeometry(width * 0.62, height * 0.62), kit.warm, [0, height * 0.31, -1.95], { shadow: false });
}

export function vaultDoor(kit, parent, at) {
  const holder = group(parent, at);
  const tunnel = new THREE.CylinderGeometry(1.2, 1.2, 1.7, 64, 1, true);
  add(holder, tunnel, new THREE.MeshStandardMaterial({ color: '#8d949c', metalness: 0.8, roughness: 0.4, side: THREE.BackSide }), [0, 0, -0.86], { rotate: [Math.PI / 2, 0, 0], shadow: false });
  for (let step = 0; step < 4; step += 1) ring(holder, [1.18, 0.022], step % 2 ? kit.cool : kit.dark, [0, 0, -0.25 - step * 0.38], { shadow: false });
  add(holder, new THREE.CircleGeometry(1.19, 48), kit.cool, [0, 0, -1.7], { shadow: false });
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

  const pad = group(holder, [1.95, 0, 0.03]);
  box(pad, [0.3, 0.46, 0.07], kit.black, [0, 0, 0], { round: 0.03 });
  const status = plate(pad, 'LOCKED', [0.22, 0.07], [0, 0.155, 0.037], { back: '#1d0d0c', ink: '#ff8a75', glow: 1.1, bold: 700 });
  for (let key = 0; key < 12; key += 1) box(pad, [0.052, 0.045, 0.02], kit.graphite, [-0.07 + (key % 3) * 0.07, 0.07 - Math.floor(key / 3) * 0.066, 0.04], { round: 0.008 });
  return {
    door: holder,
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

/** A wardrobe with lit shelves. Returns the spot on each shelf where something can stand. */
export function closet(kit, parent, name, at, turn) {
  const [width, height, depth] = [1.7, 2.45, 0.56];
  const body = group(parent, at, turn);
  box(body, [width, height, 0.04], kit.walnut, [0, height / 2 + 0.06, -depth + 0.02]);
  for (const side of [-1, 1]) box(body, [0.045, height, depth], kit.walnut, [side * (width / 2 - 0.022), height / 2 + 0.06, -depth / 2]);
  box(body, [width, 0.05, depth], kit.walnut, [0, 0.085, -depth / 2]);
  box(body, [width + 0.06, 0.06, depth + 0.05], kit.walnut, [0, height + 0.08, -depth / 2]);
  box(body, [width - 0.1, 0.06, depth - 0.1], kit.black, [0, 0.03, -depth / 2]);
  const spots = [];
  for (let row = 0; row < 4; row += 1) {
    const y = 1.98 - row * 0.57;
    if (row < 4) box(body, [width - 0.09, 0.028, depth - 0.07], kit.oak, [0, y - 0.15, -depth / 2 - 0.02]);
    box(body, [width - 0.16, 0.012, 0.02], kit.warm, [0, y + 0.385, -depth + 0.07], { shadow: false, round: 0 });
    for (let column = 0; column < 3; column += 1) spots.push([-0.52 + column * 0.52, y - 0.135, -depth / 2 + 0.02]);
  }
  const hinges = [-1, 1].map((side) => {
    const hinge = group(body, [(side * width) / 2, 0, 0.02]);
    const x = (-side * width) / 4;
    box(hinge, [width / 2 - 0.008, height - 0.05, 0.035], kit.walnut, [x, height / 2 + 0.06, 0.012], { round: 0.014 });
    box(hinge, [width / 2 - 0.2, height - 0.3, 0.012], kit.oak, [x, height / 2 + 0.06, 0.034], { round: 0.005 });
    rod(hinge, [0.012, 0.012, 0.34], kit.brass, [-side * (width / 2 - 0.07), 1.2, 0.07]);
    for (const y of [1.06, 1.34]) box(hinge, [0.02, 0.02, 0.05], kit.brass, [-side * (width / 2 - 0.07), y, 0.05], { round: 0.004 });
    return { hinge, side };
  });
  box(body, [1, 0.2, 0.03], kit.brass, [0, height + 0.24, -0.05], { round: 0.012 });
  plate(body, name, [0.94, 0.15], [0, height + 0.24, -0.032]);
  return { body, spots, swing: (amount) => { for (const { hinge, side } of hinges) hinge.rotation.y = side * amount * 1.9; } };
}

export function bookcase(kit, parent, at, turn) {
  const [width, height, depth] = [1.8, 2.4, 0.42];
  const body = group(parent, at, turn);
  box(body, [width, height, 0.03], kit.oak, [0, height / 2, -depth + 0.015]);
  for (const side of [-1, 1]) box(body, [0.045, height, depth], kit.walnut, [side * (width / 2), height / 2, -depth / 2]);
  box(body, [width + 0.1, 0.05, depth + 0.03], kit.walnut, [0, height, -depth / 2]);
  box(body, [width, 0.12, depth - 0.04], kit.walnut, [0, 0.06, -depth / 2 - 0.02]);
  const spots = [];
  for (let row = 0; row < 4; row += 1) {
    const y = 1.86 - row * 0.56;
    box(body, [width - 0.03, 0.035, depth - 0.02], kit.walnut, [0, y - 0.018, -depth / 2 + 0.005]);
    for (let column = 0; column < 3; column += 1) spots.push([-0.57 + column * 0.57, y, -depth / 2 + 0.03]);
  }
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
    [[-0.09, 5], [0.03, 8], [0.13, 3]].forEach(([x, count]) => {
      for (let coin = 0; coin < count; coin += 1) rod(spot, [0.055, 0.055, 0.015, 32], kit.gold, [x + Math.sin(coin * 3) * 0.005, 0.009 + coin * 0.0165, Math.cos(coin * 5) * 0.005 - Math.abs(x) * 0.3]);
    });
    const coin = group(spot, [-0.02, 0.075, 0.1]);
    coin.rotation.set(-0.25, 0.3, 0);
    rod(coin, [0.07, 0.07, 0.014, 40], kit.gold, [0, 0, 0], { rotate: [Math.PI / 2, 0, 0] });
    ring(coin, [0.055, 0.005], kit.brass, [0, 0, 0.008]);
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
    const reel = group(thing, [0.12, 0.2, -0.06]);
    reel.rotation.y = 0.25;
    for (const z of [-0.018, 0.018]) {
      ring(reel, [0.1, 0.009], kit.steel, [0, 0, z]);
      for (let spoke = 0; spoke < 5; spoke += 1) box(reel, [0.016, 0.1, 0.006], kit.steel, [Math.sin(spoke * 1.257) * 0.05, Math.cos(spoke * 1.257) * 0.05, z], { rotate: [0, 0, -spoke * 1.257], round: 0.003 });
    }
    rod(reel, [0.08, 0.08, 0.026, 40], kit.black, [0, 0, 0], { rotate: [Math.PI / 2, 0, 0] });
    const screen = group(thing, [0, 0.13, 0.04]);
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
    const record = group(thing, [0.03, 0.165, 0.02]);
    record.rotation.x = -0.15;
    rod(record, [0.15, 0.15, 0.007, 56], kit.black, [0, 0, 0], { rotate: [Math.PI / 2, 0, 0] });
    for (const radius of [0.075, 0.095, 0.115, 0.135]) ring(record, [radius, 0.0012], kit.graphite, [0, 0, 0.004], { shadow: false });
    rod(record, [0.052, 0.052, 0.009, 32], kit.tint(hueOf(name), 0.55, 0.55), [0, 0, 0], { rotate: [Math.PI / 2, 0, 0] });
    box(thing, [0.3, 0.3, 0.018], kit.tint(hueOf(name), 0.4, 0.36), [-0.04, 0.155, -0.035], { rotate: [-0.15, 0, 0], round: 0.004 });
  },
  archive(kit, thing) {
    box(thing, [0.3, 0.2, 0.22], kit.oak, [0, 0.11, 0], { round: 0.004 });
    for (const y of [0.03, 0.11, 0.19]) box(thing, [0.32, 0.055, 0.236], kit.deck, [0, y, 0], { round: 0.006 });
    for (const x of [-0.135, 0.135]) box(thing, [0.04, 0.22, 0.25], kit.walnut, [x, 0.112, 0], { round: 0.006 });
    box(thing, [0.05, 0.06, 0.012], kit.brass, [0, 0.13, 0.124], { round: 0.008 });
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
    box(thing, [0.3, 0.19, 0.24], kit.card, [0, 0.097, 0], { round: 0.004 });
    box(thing, [0.055, 0.194, 0.244], kit.linen, [0, 0.097, 0], { round: 0 });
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
  const body = group(parent, at);
  body.scale.setScalar(size);
  rod(body, [0.2, 0.14, 0.34, 32], kit.pot, [0, 0.17, 0]);
  ring(body, [0.195, 0.018], kit.pot, [0, 0.34, 0], { rotate: [Math.PI / 2, 0, 0] });
  rod(body, [0.18, 0.18, 0.02], kit.soil, [0, 0.33, 0]);
  const next = random(hash(at.join()));
  const shape = new THREE.Shape();
  shape.moveTo(0, 0).quadraticCurveTo(0.11, 0.2, 0, 0.5).quadraticCurveTo(-0.11, 0.2, 0, 0);
  for (let index = 0; index < 22; index += 1) {
    const leaf = new THREE.ShapeGeometry(shape, 10);
    const spots = leaf.attributes.position;
    for (let point = 0; point < spots.count; point += 1) spots.setZ(point, -(spots.getY(point) ** 2) * 0.9 + Math.abs(spots.getX(point)) * 0.5);
    leaf.computeVertexNormals();
    const stem = group(body, [0, 0.33 + next() * 0.28, 0], index * 2.4);
    add(stem, leaf, kit.leaf, [0, 0, 0.02], { rotate: [0.35 + next() * 0.75, 0, 0] }).scale.setScalar(0.75 + next() * 0.65);
  }
  rod(body, [0.014, 0.022, 0.5], kit.soil, [0, 0.52, 0]);
  return body;
}

export function pendant(kit, parent, at, drop = 0.9) {
  const body = group(parent, at);
  rod(body, [0.05, 0.05, 0.03], kit.brass, [0, -0.015, 0], { shadow: false });
  rod(body, [0.005, 0.005, drop], kit.black, [0, -drop / 2, 0], { shadow: false });
  add(body, new THREE.LatheGeometry([[0.03, 0.16], [0.07, 0.14], [0.2, 0.03], [0.24, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 48), new THREE.MeshStandardMaterial({ color: '#33383d', roughness: 0.4, metalness: 0.4, side: THREE.DoubleSide }), [0, -drop - 0.14, 0], { shadow: false });
  ball(body, 0.07, kit.warm, [0, -drop - 0.1, 0], { shadow: false });
  return body;
}

export function sofa(kit, parent, at, turn) {
  const body = group(parent, at, turn);
  box(body, [2.1, 0.2, 0.85], kit.linen, [0, 0.26, 0], { round: 0.06 });
  for (const x of [-0.5, 0.5]) {
    box(body, [0.96, 0.19, 0.76], kit.linen, [x, 0.43, 0.05], { round: 0.075 });
    box(body, [0.94, 0.46, 0.2], kit.linen, [x, 0.68, -0.29], { round: 0.09, rotate: [-0.16, 0, 0] });
  }
  for (const side of [-1, 1]) box(body, [0.2, 0.46, 0.86], kit.linen, [side * 1.08, 0.42, 0], { round: 0.08 });
  box(body, [0.42, 0.42, 0.14], kit.cloth, [-0.72, 0.68, -0.08], { round: 0.065, rotate: [-0.3, 0.35, 0.1] });
  box(body, [0.38, 0.38, 0.13], kit.tint(0.05, 0.45, 0.55, 1), [0.74, 0.66, -0.08], { round: 0.06, rotate: [-0.3, -0.35, -0.12] });
  for (const x of [-0.95, 0.95]) for (const z of [-0.32, 0.32]) rod(body, [0.022, 0.014, 0.16], kit.walnut, [x, 0.08, z]);
  return body;
}

export function table(kit, parent, at) {
  const body = group(parent, at);
  rod(body, [0.46, 0.46, 0.035, 64], kit.oak, [0, 0.38, 0]);
  for (let leg = 0; leg < 3; leg += 1) {
    const holder = group(body, [0, 0, 0], leg * 2.094);
    rod(holder, [0.018, 0.013, 0.38], kit.walnut, [0, 0.19, 0.29], { rotate: [-0.18, 0, 0] });
  }
  box(body, [0.27, 0.035, 0.2], kit.tint(0.58, 0.3, 0.4), [-0.12, 0.415, 0.05], { rotate: [0, 0.3, 0], round: 0.004 });
  box(body, [0.23, 0.03, 0.17], kit.tint(0.08, 0.5, 0.55), [-0.11, 0.448, 0.05], { rotate: [0, 0.05, 0], round: 0.004 });
  const cup = [[0.028, 0], [0.036, 0.01], [0.04, 0.07], [0.036, 0.07], [0.032, 0.012], [0, 0.012]].map(([x, y]) => new THREE.Vector2(x, y));
  add(body, new THREE.LatheGeometry(cup, 32), kit.white, [0.17, 0.4, 0.1]);
  ring(body, [0.022, 0.005], kit.white, [0.217, 0.436, 0.1]);
  return body;
}

export function rug(kit, parent, [width, depth], at) {
  box(parent, [width, 0.016, depth], kit.cloth, at, { round: 0.008 });
  box(parent, [width - 0.3, 0.018, depth - 0.3], kit.linen, [at[0], at[1] + 0.001, at[2]], { round: 0.008 });
}

export function painting(kit, parent, at, turn, [width, height], seed) {
  const body = group(parent, at, turn);
  const next = random(seed);
  box(body, [width + 0.08, height + 0.08, 0.035], kit.walnut, [0, 0, 0.018], { round: 0.006 });
  const art = canvasOf(384, Math.round((384 * height) / width), (context, across, down) => {
    context.fillStyle = '#efe6d6';
    context.fillRect(0, 0, across, down);
    const colors = ['#c9785a', '#7f8e7c', '#d9b36c', '#46525e', '#b9c4bd'];
    for (let shape = 0; shape < 6; shape += 1) {
      context.fillStyle = colors[Math.floor(next() * colors.length)];
      context.globalAlpha = 0.88;
      context.beginPath();
      context.arc(next() * across, down * (0.3 + next() * 0.7), 30 + next() * 90, Math.PI * (next() > 0.5 ? 1 : 0), Math.PI * 2);
      context.fill();
    }
  });
  add(body, new THREE.PlaneGeometry(width, height), picture(art), [0, 0, 0.037], { shadow: false });
}
