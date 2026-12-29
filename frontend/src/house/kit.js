import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { stock } from './craft';

/** Textures, materials and shapes shared by every room. */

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
  map.anisotropy = 16;
  if (repeat) {
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(...repeat);
  }
  return map;
}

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

/** One set of materials for the whole visit, freed together at the end. */
export function createKit(night, library) {
  const made = [];
  const standard = (options) => {
    const material = new THREE.MeshStandardMaterial(options);
    made.push(material);
    return material;
  };
  /** A photographed material. `size` is how many metres one copy covers. */
  const real = (name, size, { bumps = 1, ...options } = {}) => {
    const layer = (kind, color) => {
      const source = library.textures.get(`${name}-${kind}`);
      if (!source) return null;
      const map = source.clone();
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(1 / size, 1 / size);
      map.anisotropy = 16;
      if (color) map.colorSpace = THREE.SRGBColorSpace;
      return map;
    };
    const { plain, ...rest } = options;
    return standard({ map: plain ? null : layer('d', true), normalMap: layer('n'), roughnessMap: layer('r'), normalScale: new THREE.Vector2(bumps, bumps), ...rest });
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
    floor: real('floor', 1.9, { color: new THREE.Color('#fff0dc').multiplyScalar(1.4), roughness: 0.85, bumps: 0.6 }),
    oak: real('oak', 1.1, { color: '#fff4e6', roughness: 0.9, bumps: 0.5 }),
    walnut: real('walnut', 1.1, { color: '#b9aca0', roughness: 1.4, bumps: 0.35 }),
    plaster: real('plaster', 1.4, { color: new THREE.Color('#fff8ee').multiplyScalar(1.35), bumps: 0.55 }),
    limewash: real('limewash', 2.6, { color: new THREE.Color('#fff0dc').multiplyScalar(2.1), roughness: 1, bumps: 0.5 }),
    ceiling: real('plaster', 2, { color: new THREE.Color('#fffaf2').multiplyScalar(1.4), bumps: 0.3 }),
    stone: real('stone', 1.1, { color: new THREE.Color('#fff4e6').multiplyScalar(1.35) }),
    grass: real('grass', 2.4, { color: night ? '#5f8a55' : '#86b358', roughness: 1 }),
    boucle: real('boucle', 0.34, { color: '#fffaf2', bumps: 0.9 }),
    bronze: metal('#8d6f4a', 0.42),
    copper: metal('#b8693f', 0.35),
    terracotta: real('plaster', 0.7, { color: new THREE.Color('#b65a36').multiplyScalar(1.15), roughness: 0.95, bumps: 0.5 }),
    coir: real('linen', 0.12, { color: '#8a5f38', roughness: 1, bumps: 1.6 }),
    mango: standard({ color: '#3f6b2f', roughness: 0.55, side: THREE.DoubleSide }),
    flame: standard({ color: '#ffd27a', emissive: '#ff9a2e', emissiveIntensity: 2.2 }),
    water: standard({ color: '#17343a', roughness: 0.06, metalness: 0.1 }),
    mount: standard({ color: '#f6f1e6', roughness: 0.95 }),
    throw: real('corduroy', 0.3, { color: '#8f9b85', bumps: 1.2, side: THREE.DoubleSide }),
    linen: real('linen', 0.35, { color: '#f3e6d2', side: THREE.DoubleSide }),
    drape: real('linen', 0.35, { color: '#dccbb0', side: THREE.DoubleSide, emissive: '#fff1dc', emissiveIntensity: night ? 0.02 : 0.14 }),
    /** The old red floor, polished by years of feet. */
    oxide: real('limewash', 2.6, { color: new THREE.Color('#9a2f1e').multiplyScalar(1.5), roughness: 0.5, bumps: 0.12 }),
    soil: rough('#54402f', 10, [2, 2]),
    steel: metal('#c3c8ce', 0.42),
    brass: metal('#d2a452', 0.4),
    gold: metal('#ffc34d', 0.36),
    white: standard({ color: '#f7f5f0', roughness: 0.5 }),
    black: standard({ color: '#16181c', roughness: 0.4 }),
    paper: standard({ color: '#fbf8f0', roughness: 0.9 }),
    warm: standard({ color: '#fff1d6', emissive: '#ffca7a', emissiveIntensity: night ? 2.6 : 1.4 }),
    green: standard({ color: '#5cf09a', emissive: '#2fe07d', emissiveIntensity: 2 }),
    amber: standard({ color: '#ffab3d', emissive: '#ff9a1f', emissiveIntensity: 1.8 }),
    glass: standard({ color: '#dcebf2', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false }),
  };

  /** Painted wood: a flat colour with the grain just showing through. */
  const paints = new Map();
  kit.paint = (color) => {
    if (!paints.has(color)) paints.set(color, real('oak', 0.9, { plain: true, color, roughness: 0.75, bumps: 0.45 }));
    return paints.get(color);
  };

  /** Wall paint and woven cloth in any colour. */
  const dyed = (from, lift = 1) => {
    const known = new Map();
    return (color) => {
      if (!known.has(color)) {
        const material = from().clone();
        material.color.set(color).multiplyScalar(lift);
        made.push(material);
        known.set(color, material);
      }
      return known.get(color);
    };
  };
  kit.wall = dyed(() => kit.plaster, 1.3);
  kit.woven = dyed(() => kit.linen);
  stock(kit, (material) => {
    made.push(material);
    return material;
  });

  // Light and shade that would be too slow to work out: soft dark in the corners, warm pools near lamps.
  const fade = (paint) => texture(draw(128, 128, paint));
  const ghost = (map, options) => {
    const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, ...options });
    made.push(material);
    return material;
  };
  kit.corner = ghost(fade((context) => {
    const dark = context.createLinearGradient(0, 128, 0, 0);
    [[0, 0.34], [0.25, 0.16], [0.6, 0.04], [1, 0]].forEach(([at, alpha]) => dark.addColorStop(at, `rgba(45,30,18,${alpha})`));
    context.fillStyle = dark;
    context.fillRect(0, 0, 128, 128);
  }), { side: THREE.DoubleSide });
  kit.under = ghost(fade((context) => {
    const dark = context.createRadialGradient(64, 64, 20, 64, 64, 64);
    [[0, 0.5], [0.45, 0.3], [1, 0]].forEach(([at, alpha]) => dark.addColorStop(at, `rgba(35,22,12,${alpha})`));
    context.fillStyle = dark;
    context.fillRect(0, 0, 128, 128);
  }));

  // Lamplight brightens whatever it lands on, fades with distance, and is gone before the edge of its patch.
  const { smoothstep } = THREE.MathUtils;
  const lamplight = (strength) => {
    const next = random(21);
    const map = texture(draw(160, 160, (context, width, height) => {
      const image = context.createImageData(width, height);
      for (let index = 0; index < width * height; index += 1) {
        const across = (((index % width) + 0.5) / width) * 2 - 1;
        const down = (Math.floor(index / width) + 0.5) / height;
        const lift = (1 + strength(across, down)) ** (1 / 2.2) - 1;
        [1, 0.84, 0.6].forEach((share, channel) => { image.data[index * 4 + channel] = lift * share * 255 + next() - 0.5; });
        image.data[index * 4 + 3] = 255;
      }
      context.putImageData(image, 0, 0);
    }));
    const material = ghost(map, { fog: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor });
    material.color.setScalar(night ? 1 : 0.7);
    return material;
  };
  /** From a spotlight near the ceiling: a soft arch of light down the wall. */
  kit.pool = lamplight((across, down) => {
    const [x, y, away] = [across * 0.95, down * 1.9, 0.3];
    const far = Math.hypot(x, y, away);
    const cone = smoothstep((y * 0.94 + away * 0.34) / far, 0.6, 0.97);
    return ((2.6 * cone * away) / (0.1 + far ** 3)) * (1 - smoothstep(Math.abs(across), 0.65, 1)) * (1 - smoothstep(down, 0.45, 1));
  });
  /** Round a bare globe. */
  kit.halo = lamplight((across, down) => {
    const far = Math.hypot(across, down * 2 - 1);
    return (1.15 / (1 + (far / 0.34) ** 2) ** 1.5) * (1 - smoothstep(far, 0.45, 1));
  });
  /** Under a shelf: even from side to side. */
  kit.strip = lamplight((across, down) => 1.7 * Math.exp(-down * 4.2) * (1 - smoothstep(down, 0.5, 1)) * (1 - smoothstep(Math.abs(across), 0.8, 1)));

  /** A copy of a scanned piece of furniture, standing at `at`. */
  kit.put = (parent, name, at = [0, 0, 0], { size = 1, turn = 0 } = {}) => {
    const holder = group(parent, at, turn);
    kit.once(library.models, name, (scene) => holder.add(scene.clone()));
    holder.scale.setScalar(size);
    return holder;
  };

  /** Do something with a model or picture: now if it is here, otherwise when it lands. */
  const coming = new Set();
  kit.once = (from, name, apply) => {
    const found = from.now.get(name);
    if (found) {
      apply(found);
      return;
    }
    const wait = from.get(name).then((late) => {
      coming.delete(wait);
      if (!late) return;
      apply(late);
      kit.arrived?.();
    });
    coming.add(wait);
  };
  kit.arrivals = () => Promise.all(coming);
  kit.library = library;

  /** Many copies of one plant, drawn together. Each spot is { x, y, z, turn, size, pick }, and `pick` names a variety. */
  kit.scatter = (parent, name, spots, { shadow = false } = {}) => {
    const holder = group(parent);
    kit.once(library.models, name, (scene) => {
      const kinds = new Map();
      for (const spot of spots) {
        if (!kinds.has(spot.pick)) kinds.set(spot.pick, []);
        kinds.get(spot.pick).push(spot);
      }
      const [put, bounds, middle] = [new THREE.Object3D(), new THREE.Box3(), new THREE.Vector3()];
      for (const [pick, list] of kinds) {
        const kind = scene.children.find((child) => child.name.includes(pick));
        if (!kind) continue;
        bounds.setFromObject(kind).getCenter(middle);
        const settle = new THREE.Matrix4().makeTranslation(-middle.x, -Math.max(0, bounds.min.y), -middle.z);
        kind.traverse((node) => {
          if (!node.isMesh) return;
          const base = settle.clone().multiply(node.matrixWorld);
          const copies = new THREE.InstancedMesh(node.geometry, node.material, list.length);
          list.forEach(({ x, y = 0, z, turn = 0, size = 1 }, index) => {
            put.position.set(x, y, z);
            put.rotation.y = turn;
            put.scale.setScalar(size);
            put.updateMatrix();
            copies.setMatrixAt(index, put.matrix.multiply(base));
          });
          copies.castShadow = shadow;
          copies.receiveShadow = true;
          copies.raycast = () => {};
          holder.add(copies);
        });
      }
    });
    return holder;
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
      for (const slot of ['map', 'bumpMap', 'roughnessMap', 'normalMap']) material[slot]?.dispose();
      material.dispose();
    }
  };
  const mine = new Set(made);
  kit.isShared = (material) => mine.has(material) || made.includes(material) || Boolean(material.userData.shared);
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

/** Lay a pattern over a shape at its real size, with the grain running along the longest side of each face. */
function inMetres(geometry, size) {
  const { position, normal, uv } = geometry.attributes;
  const shift = ((size[0] * 7.3 + size[1] * 3.1 + size[2] * 11.7 + seeds++ * 0.37) % 1) * 2;
  const read = [(index) => position.getX(index), (index) => position.getY(index), (index) => position.getZ(index)];
  for (let index = 0; index < position.count; index += 1) {
    const facing = [Math.abs(normal.getX(index)), Math.abs(normal.getY(index)), Math.abs(normal.getZ(index))];
    const axis = facing.indexOf(Math.max(...facing));
    const [one, two] = [0, 1, 2].filter((entry) => entry !== axis);
    const [across, along] = size[one] > size[two] ? [two, one] : [one, two];
    uv.setXY(index, read[across](index) + shift, read[along](index) + shift * 0.6);
  }
  return geometry;
}
let seeds = 0;

/** A box with softened edges, which catch the light the way real furniture does. */
export const box = (parent, size, material, at, { round = 0.012, steps = 2, puff = 0, ...options } = {}) => {
  const [width, height, depth] = size;
  const geometry = round ? new RoundedBoxGeometry(width, height, depth, steps, Math.min(round, width / 2.01, height / 2.01, depth / 2.01)) : new THREE.BoxGeometry(width, height, depth);
  inMetres(geometry, size);
  if (puff) {
    // Cushions are fuller in the middle.
    const { position } = geometry.attributes;
    for (let index = 0; index < position.count; index += 1) {
      const [x, y, z] = [position.getX(index) / width, position.getY(index) / height, position.getZ(index) / depth];
      const full = [1 - 4 * x * x, 1 - 4 * y * y, 1 - 4 * z * z].map((value) => Math.max(0, value));
      position.setXYZ(index, position.getX(index) + x * puff * full[1] * full[2], position.getY(index) + y * 2 * puff * full[0] * full[2], position.getZ(index) + z * 2 * puff * full[0] * full[1]);
    }
    geometry.computeVertexNormals();
  }
  return add(parent, geometry, material, at, options);
};

/** A panel of slender half-round slats. */
/** Something soft and stitched: round at the edges, fuller in the middle, and drawn in a little between its corners. */
export function pad(parent, size, material, at, { round = 0.06, puff = 0.02, pinch = 0, rotate } = {}) {
  const geometry = new THREE.BoxGeometry(2, 2, 2, 20, 20, 20);
  const { position, normal, uv } = geometry.attributes;
  const half = size.map((length) => length / 2);
  const thin = size.indexOf(Math.min(...size));
  const [one, two] = [0, 1, 2].filter((axis) => axis !== thin);
  const spots = new Map();
  for (let index = 0; index < position.count; index += 1) {
    // Closer together near the edges, where it curves
    const spot = [0, 1, 2].map((axis) => Math.sin((position.getComponent(index, axis) * Math.PI) / 2) * half[axis]);
    const flat = [0, 1, 2].filter((axis) => Math.abs(normal.getComponent(index, axis)) < 0.5);
    uv.setXY(index, spot[flat[0]], spot[flat[1]]);
    const core = spot.map((value, axis) => Math.min(Math.max(value, round - half[axis]), half[axis] - round));
    const away = spot.map((value, axis) => value - core[axis]);
    const far = Math.hypot(...away) || 1;
    const [a, b] = [spot[one] / half[one], spot[two] / half[two]];
    const moved = core.map((value, axis) => value + (away[axis] / far) * round);
    moved[thin] += (spot[thin] / half[thin]) * puff * ((1 - a * a) * (1 - b * b)) ** 0.6;
    moved[one] *= 1 - pinch * (1 - b * b);
    moved[two] *= 1 - pinch * (1 - a * a);
    position.setXYZ(index, ...moved);
    const key = moved.map((value) => Math.round(value * 5000)).join();
    if (!spots.has(key)) spots.set(key, []);
    spots.get(key).push(index);
  }
  geometry.computeVertexNormals();
  // No seam where two sides meet
  const [sum, face] = [new THREE.Vector3(), new THREE.Vector3()];
  for (const same of spots.values()) {
    if (same.length < 2) continue;
    sum.set(0, 0, 0);
    for (const index of same) sum.add(face.fromBufferAttribute(normal, index));
    sum.normalize();
    for (const index of same) normal.setXYZ(index, sum.x, sum.y, sum.z);
  }
  return add(parent, geometry, material, at, { rotate });
}

export function fluted(parent, width, height, material, at, { pitch = 0.036, rotate } = {}) {
  const holder = group(parent, at);
  if (rotate) holder.rotation.set(...rotate);
  const count = Math.max(1, Math.round(width / pitch));
  const real = width / count;
  const slat = new THREE.CylinderGeometry(real * 0.48, real * 0.48, height, 9, 1, true, -Math.PI / 2, Math.PI);
  const uv = slat.attributes.uv;
  for (let index = 0; index < uv.count; index += 1) uv.setXY(index, uv.getX(index) * real, uv.getY(index) * height);
  const slats = new THREE.InstancedMesh(slat, material, count);
  const [place, color] = [new THREE.Matrix4(), new THREE.Color()];
  const next = random(count + 7);
  for (let index = 0; index < count; index += 1) {
    slats.setMatrixAt(index, place.makeTranslation(-width / 2 + real * (index + 0.5), 0, 0));
    slats.setColorAt(index, color.setScalar(0.84 + next() * 0.24));
  }
  slats.castShadow = false;
  slats.receiveShadow = true;
  holder.add(slats);
  add(holder, new THREE.PlaneGeometry(width, height), material, [0, 0, 0.001], { shadow: false });
  return holder;
}

/** Shade where walls meet the floor, the ceiling and each other. */
export function soften(kit, parent, width, depth, height) {
  const strip = (length, reach, at, rotate) => add(parent, new THREE.PlaneGeometry(length, reach), kit.corner, at, { shadow: false, rotate }).raycast = () => {};
  const flat = -Math.PI / 2;
  const [x, z] = [width / 2, depth / 2];
  const near = 0.004;
  for (const side of [-1, 1]) {
    strip(width, 0.7, [0, 0.026, side * (z - 0.35)], [flat, 0, side < 0 ? Math.PI : 0]);
    strip(depth, 0.7, [side * (x - 0.35), 0.026, 0], [flat, 0, (side * Math.PI) / 2]);
    strip(width, 0.5, [0, height - 0.25, side * (z - near)], [0, 0, Math.PI]);
    strip(depth, 0.5, [side * (x - near), height - 0.25, 0], [0, Math.PI / 2, Math.PI]);
    for (const end of [-1, 1]) {
      strip(height, 0.45, [side * (x - 0.225), height / 2, end * (z - near)], [0, 0, (side * Math.PI) / 2]);
      strip(height, 0.45, [side * (x - near), height / 2, end * (z - 0.225)], [0, Math.PI / 2, (-end * Math.PI) / 2]);
    }
  }
}

/** The dark a heavy thing leaves on the floor under it. */
/** Light round a lamp, on the surface nearest to it. */
export const halo = (kit, parent, radius, at, rotate) => {
  add(parent, new THREE.PlaneGeometry(radius * 2, radius * 2), kit.halo, at, { shadow: false, rotate }).raycast = () => {};
};
export const grounded = (kit, parent, [width, depth], [x, y, z]) => {
  add(parent, new THREE.PlaneGeometry(width, depth), kit.under, [x, y + 0.006, z], { shadow: false, rotate: [-Math.PI / 2, 0, 0] }).raycast = () => {};
};

/** Light falling down a surface from a lamp just above it. */
/** Light falling down a wall, from its top edge at `at`. */
export const pool = (kit, parent, [width, height], [x, y, z], material = kit.pool) => {
  add(parent, new THREE.PlaneGeometry(width, height), material, [x, y - height / 2, z], { shadow: false }).raycast = () => {};
};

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
  return crisp(new THREE.MeshStandardMaterial({ map: texture(canvas), roughness: 0.7, ...options }));
}

/** Seen from across a room, lettering and pictures would be averaged into a blur. This keeps to a finer copy of them. */
function sharper(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'texture2D( map, vMapUv, -0.8 )'))
    .replace('#include <emissivemap_fragment>', THREE.ShaderChunk.emissivemap_fragment.replace('texture2D( emissiveMap, vEmissiveMapUv )', 'texture2D( emissiveMap, vEmissiveMapUv, -0.8 )'));
}
export function crisp(material) {
  material.onBeforeCompile = sharper;
  return material;
}

/** Text on a small plate, cut to fit. */
export function plate(parent, text, [width, height], at, { back = '#fbf8f0', ink = '#1d1f23', glow = 0, rotate, bold = 600 } = {}) {
  // Letters keep their shape however long the plate is.
  const scale = Math.min(160 / height, 2048 / width);
  const tall = Math.round(height * scale);
  const canvas = draw(Math.round(width * scale), tall, (context, across, down) => {
    context.fillStyle = back;
    context.fillRect(0, 0, across, down);
    context.fillStyle = ink;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    let shown = String(text);
    const room = across - tall * 0.3;
    // As large as fits, and a little smaller before anything is cut
    for (let size = 0.62; size > 0.43; size -= 0.03) {
      context.font = `${bold} ${Math.round(tall * size)}px "Geist Variable", system-ui, sans-serif`;
      if (context.measureText(shown).width <= room) break;
    }
    if (context.measureText(shown).width > room) {
      while (shown.length > 1 && context.measureText(`${shown}…`).width > room) shown = shown.slice(0, -1);
      shown = `${shown.trimEnd()}…`;
    }
    context.fillText(shown, across / 2, down * 0.525);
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
    if (!node.geometry?.userData.shared) node.geometry?.dispose();
    if (node.isInstancedMesh) node.dispose();
    for (const material of [node.material].flat()) {
      if (!material || kit.isShared(material)) continue;
      if (!material.userData.keepMaps) material.map?.dispose();
      material.dispose();
    }
    if (node.isLight) node.dispose();
  });
}
