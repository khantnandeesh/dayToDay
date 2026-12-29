import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** Textures, materials and shapes shared by every room. All of it is drawn here, so nothing is downloaded. */

export function random(seed = 1) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

export function hash(text = '') {
  let value = 7;
  for (const char of String(text)) value = (value * 31 + char.codePointAt(0)) % 2147483647;
  return value || 1;
}

function draw(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'), width, height);
  return canvas;
}

function texture(canvas, { repeat, color = true } = {}) {
  const map = new THREE.CanvasTexture(canvas);
  if (color) map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  if (repeat) {
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(...repeat);
  }
  return map;
}

const shade = (hex, amount) => `#${new THREE.Color(hex).offsetHSL(0, 0, amount).getHexString()}`;

function grain(context, x, y, width, height, color, next) {
  context.save();
  context.beginPath();
  context.rect(x, y, width, height);
  context.clip();
  context.fillStyle = shade(color, (next() - 0.5) * 0.07);
  context.fillRect(x, y, width, height);
  for (let line = 0; line < width / 2.2; line += 1) {
    const start = x + next() * width;
    const bend = (next() - 0.5) * 10;
    context.strokeStyle = shade(color, -0.04 - next() * 0.1);
    context.globalAlpha = 0.1 + next() * 0.28;
    context.lineWidth = 0.4 + next() * 1.5;
    context.beginPath();
    context.moveTo(start, y);
    context.bezierCurveTo(start + bend, y + height * 0.3, start - bend, y + height * 0.7, start + bend * 0.4, y + height);
    context.stroke();
  }
  context.restore();
}

const planks = (color, count, seed) =>
  draw(1024, 1024, (context, width, height) => {
    const next = random(seed);
    const size = width / count;
    for (let column = 0; column < count; column += 1) {
      const split = height * (0.2 + next() * 0.6);
      grain(context, column * size, 0, size, split, color, next);
      grain(context, column * size, split, size, height - split, color, next);
      context.fillStyle = 'rgba(0,0,0,.4)';
      context.fillRect(column * size, 0, 2, height);
      context.fillRect(column * size, split, size, 2);
    }
  });

const speckle = (base, seed, strength, dots = 26000) =>
  draw(512, 512, (context, width, height) => {
    const next = random(seed);
    context.fillStyle = base;
    context.fillRect(0, 0, width, height);
    for (let dot = 0; dot < dots; dot += 1) {
      context.fillStyle = next() > 0.5 ? `rgba(255,255,255,${next() * strength})` : `rgba(0,0,0,${next() * strength})`;
      context.fillRect(next() * width, next() * height, 1 + next() * 2, 1 + next() * 2);
    }
  });

const brushed = () =>
  draw(512, 512, (context, width, height) => {
    const next = random(9);
    context.fillStyle = '#999';
    context.fillRect(0, 0, width, height);
    for (let line = 0; line < 1500; line += 1) {
      context.fillStyle = `rgba(${next() > 0.5 ? '255,255,255' : '0,0,0'},${next() * 0.16})`;
      context.fillRect(0, next() * height, width, 1);
    }
  });

const weave = (first, second) =>
  draw(512, 512, (context, width) => {
    const next = random(3);
    for (let y = 0; y < width; y += 4) {
      for (let x = 0; x < width; x += 4) {
        context.fillStyle = shade((x / 4 + y / 4) % 2 ? first : second, (next() - 0.5) * 0.07);
        context.fillRect(x, y, 4, 4);
      }
    }
  });

/** One set of materials for the whole visit, freed together at the end. */
export function createKit(night) {
  const made = [];
  const standard = (options) => {
    const material = new THREE.MeshStandardMaterial(options);
    made.push(material);
    return material;
  };
  const wood = (color, count, seed, repeat, roughness = 0.62) => {
    const canvas = planks(color, count, seed);
    return standard({ map: texture(canvas, { repeat }), bumpMap: texture(canvas, { repeat, color: false }), bumpScale: 0.6, roughness });
  };
  const rough = (base, seed, repeat, options = {}) => {
    const canvas = speckle(base, seed, 0.09);
    return standard({ map: texture(canvas, { repeat }), bumpMap: texture(canvas, { repeat, color: false }), bumpScale: 0.5, roughness: 0.95, ...options });
  };
  const streaks = brushed();
  const metal = (color, roughness, repeat = [1, 1]) =>
    standard({ color, metalness: 0.95, roughness, roughnessMap: texture(streaks, { repeat, color: false }), bumpMap: texture(streaks, { repeat, color: false }), bumpScale: 0.12 });

  const kit = {
    night,
    floor: wood('#b98d5f', 8, 11, [0.42, 0.42], 0.5),
    oak: wood('#c39a6b', 3, 21, [1, 1]),
    walnut: wood('#6d4a33', 3, 31, [1, 1], 0.5),
    cladding: wood('#8d6a4c', 9, 41, [0.5, 0.5], 0.8),
    deck: wood('#93775b', 6, 51, [0.8, 0.8], 0.8),
    plaster: rough('#efe9df', 5, [0.5, 0.5]),
    outside: rough('#f3efe8', 6, [0.4, 0.4]),
    ceiling: rough('#f6f2ea', 7, [0.4, 0.4]),
    stone: rough('#a9a59d', 8, [0.8, 0.8]),
    grass: rough(night ? '#4a6a48' : '#5f8a40', 9, [28, 28], { roughness: 1 }),
    soil: rough('#54402f', 10, [2, 2]),
    pot: rough('#c7785a', 12, [1, 1]),
    cloth: standard({ map: texture(weave('#8b9a88', '#7f8e7c'), { repeat: [2, 2] }), roughness: 1 }),
    linen: standard({ map: texture(weave('#e2d8c6', '#d6cab5'), { repeat: [2, 2] }), roughness: 1 }),
    steel: metal('#c3c8ce', 0.42),
    dark: metal('#4c5158', 0.55),
    brass: metal('#d2a452', 0.4),
    gold: metal('#ffc34d', 0.36),
    graphite: standard({ color: '#2b2f36', roughness: 0.6, metalness: 0.35 }),
    polished: standard({ color: '#23262c', roughness: 0.24, metalness: 0.25 }),
    roof: standard({ color: '#3d4148', roughness: 0.55, metalness: 0.35 }),
    white: standard({ color: '#f7f5f0', roughness: 0.5 }),
    black: standard({ color: '#16181c', roughness: 0.4 }),
    paper: standard({ color: '#fbf8f0', roughness: 0.9 }),
    card: rough('#c59b6d', 13, [2, 2]),
    leaf: standard({ color: '#5d8a4b', roughness: 0.85, side: THREE.DoubleSide }),
    warm: standard({ color: '#fff1d6', emissive: '#ffca7a', emissiveIntensity: night ? 2.6 : 1.4 }),
    cool: standard({ color: '#eaf3ff', emissive: '#bcd8ff', emissiveIntensity: 1.8 }),
    green: standard({ color: '#5cf09a', emissive: '#2fe07d', emissiveIntensity: 2 }),
    glass: standard({ color: '#dcebf2', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false }),
  };

  const colors = new Map();
  /** A calm colour that is always the same for the same name. */
  kit.tint = (hue, saturation = 0.42, lightness = 0.5, roughness = 0.6) => {
    const id = [Math.round(hue * 24) / 24, saturation, lightness, roughness].join();
    if (!colors.has(id)) colors.set(id, standard({ color: new THREE.Color().setHSL(Math.round(hue * 24) / 24, saturation, lightness), roughness }));
    return colors.get(id);
  };
  kit.dispose = () => {
    for (const material of made) {
      for (const slot of ['map', 'bumpMap', 'roughnessMap']) material[slot]?.dispose();
      material.dispose();
    }
  };
  kit.isShared = (material) => made.includes(material);
  return kit;
}

// --- Shapes ---

export function add(parent, geometry, material, [x = 0, y = 0, z = 0] = [], { shadow = true, rotate } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  if (rotate) mesh.rotation.set(...rotate);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** A box with softened edges, which catch the light the way real furniture does. */
export const box = (parent, [width, height, depth], material, at, { round = 0.012, ...options } = {}) =>
  add(parent, round ? new RoundedBoxGeometry(width, height, depth, 2, Math.min(round, width / 2.01, height / 2.01, depth / 2.01)) : new THREE.BoxGeometry(width, height, depth), material, at, options);

export const rod = (parent, [top, bottom, height, sides = 24], material, at, options) =>
  add(parent, new THREE.CylinderGeometry(top, bottom, height, sides), material, at, options);

export const ball = (parent, radius, material, at, options) => add(parent, new THREE.SphereGeometry(radius, 24, 16), material, at, options);

export const ring = (parent, [radius, tube], material, at, options) => add(parent, new THREE.TorusGeometry(radius, tube, 12, 48), material, at, options);

export function group(parent, [x = 0, y = 0, z = 0] = [], turn = 0) {
  const made = new THREE.Group();
  made.position.set(x, y, z);
  made.rotation.y = turn;
  parent.add(made);
  return made;
}

/** A wall standing on the floor, with real openings cut through it. Its front faces +z. */
export function wall(parent, width, height, material, at, turn, holes = [], thickness = 0.16) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0).lineTo(width / 2, 0).lineTo(width / 2, height).lineTo(-width / 2, height).closePath();
  for (const hole of holes) {
    const path = new THREE.Path();
    if (hole.radius) path.absarc(hole.x, hole.y, hole.radius, 0, Math.PI * 2, true);
    else {
      const [left, right, low, high] = [hole.x - hole.width / 2, hole.x + hole.width / 2, hole.y || 0.001, (hole.y || 0) + hole.height];
      path.moveTo(left, low).lineTo(left, high).lineTo(right, high).lineTo(right, low).closePath();
    }
    shape.holes.push(path);
  }
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 48 });
  geometry.translate(0, 0, -thickness);
  const holder = group(parent, at, turn);
  add(holder, geometry, material);
  return holder;
}

export function picture(canvas, options = {}) {
  return new THREE.MeshStandardMaterial({ map: texture(canvas), roughness: 0.7, ...options });
}

/** Text on a small plate, cut to fit. */
export function plate(parent, text, [width, height], at, { back = '#fbf8f0', ink = '#1d1f23', glow = 0, rotate, bold = 500 } = {}) {
  const scale = 128 / height;
  const canvas = draw(Math.min(1024, Math.round(width * scale)), 128, (context, across, down) => {
    context.fillStyle = back;
    context.fillRect(0, 0, across, down);
    context.fillStyle = ink;
    context.font = `${bold} 62px "Geist Variable", system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    let shown = String(text);
    const room = across - 36;
    if (context.measureText(shown).width > room) {
      while (shown.length > 1 && context.measureText(`${shown}…`).width > room) shown = shown.slice(0, -1);
      shown = `${shown.trimEnd()}…`;
    }
    context.fillText(shown, across / 2, down / 2 + 3);
  });
  const material = picture(canvas, glow ? { emissive: '#ffffff', emissiveIntensity: glow } : {});
  if (glow) material.emissiveMap = material.map;
  return add(parent, new THREE.PlaneGeometry(width, height), material, at, { shadow: false, rotate });
}

export const letter = (text, back, ink = '#ffffff') =>
  picture(
    draw(256, 256, (context) => {
      context.fillStyle = back;
      context.fillRect(0, 0, 256, 256);
      context.fillStyle = ink;
      context.font = `600 ${text.length > 2 ? 92 : 150}px "Geist Variable", system-ui, sans-serif`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(text, 128, 138);
    })
  );

export const canvasOf = draw;

/** Free everything in a room except what other rooms still use. */
export function release(root, kit) {
  root.traverse((node) => {
    node.geometry?.dispose();
    for (const material of [node.material].flat()) {
      if (!material || kit.isShared(material)) continue;
      if (!material.userData.keepMaps) material.map?.dispose();
      material.dispose();
    }
    if (node.isLight) node.dispose();
  });
}
