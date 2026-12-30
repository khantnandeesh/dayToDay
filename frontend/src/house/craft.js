import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { moves } from './merge';
import { add, ball, box, canvasOf, group, grounded, pad, random, ring, rod } from './kit';

/** Things an Indian home is made of: cusped arches, pierced screens, turned brass, garlands, tiles and prints. */

const TURN = Math.PI * 2;

// --- Drawing ---

/** Petals in a ring. `paint(context, index)` colours each one; it is drawn pointing up from the middle. */
export function petals(context, count, [inner, outer], wide, paint) {
  for (let index = 0; index < count; index += 1) {
    context.save();
    context.rotate((index / count) * TURN);
    context.beginPath();
    context.moveTo(0, -inner);
    context.bezierCurveTo(wide, -inner - (outer - inner) * 0.3, wide * 0.9, -inner - (outer - inner) * 0.72, 0, -outer);
    context.bezierCurveTo(-wide * 0.9, -inner - (outer - inner) * 0.72, -wide, -inner - (outer - inner) * 0.3, 0, -inner);
    paint(context, index);
    context.restore();
  }
}

export function beads(context, count, radius, size, color) {
  context.fillStyle = color;
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * TURN;
    context.beginPath();
    context.arc(Math.cos(angle) * radius, Math.sin(angle) * radius, size, 0, TURN);
    context.fill();
  }
}

const circle = (context, radius, color) => {
  context.fillStyle = color;
  context.beginPath();
  context.arc(0, 0, radius, 0, TURN);
  context.fill();
};

const band = (context, radius, width, color) => {
  context.strokeStyle = color;
  context.lineWidth = width;
  context.beginPath();
  context.arc(0, 0, radius, 0, TURN);
  context.stroke();
};

/** A paisley, the block printer's favourite, about `size` tall. */
function paisley(context, size, color, ink) {
  const shape = (scale) => {
    context.beginPath();
    context.moveTo(-0.1 * scale, 0.5 * scale);
    context.bezierCurveTo(-0.55 * scale, 0.42 * scale, -0.42 * scale, -0.2 * scale, 0.02 * scale, -0.32 * scale);
    context.bezierCurveTo(0.22 * scale, -0.38 * scale, 0.3 * scale, -0.52 * scale, 0.16 * scale, -0.6 * scale);
    context.bezierCurveTo(0.5 * scale, -0.56 * scale, 0.5 * scale, -0.2 * scale, 0.4 * scale, 0.1 * scale);
    context.bezierCurveTo(0.32 * scale, 0.4 * scale, 0.1 * scale, 0.54 * scale, -0.1 * scale, 0.5 * scale);
    context.fill();
  };
  context.fillStyle = color;
  shape(size);
  context.fillStyle = ink;
  context.save();
  context.translate(0, size * 0.08);
  shape(size * 0.62);
  context.restore();
  context.save();
  context.translate(0.02 * size, size * 0.12);
  beads(context, 7, size * 0.11, size * 0.034, color);
  circle(context, size * 0.05, color);
  context.restore();
}

const repeating = (canvas, across, down = across) => {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1 / across, 1 / down);
  map.anisotropy = 16;
  return map;
};

// --- Materials ---

/** Adds the patterned materials to a kit. Everything here is made once and kept for the visit. */
export function stock(kit, keep) {
  const known = new Map();
  const once = (name, make) => (...options) => {
    const key = [name, ...options].join();
    if (!known.has(key)) known.set(key, keep(make(...options)));
    return known.get(key);
  };

  /** Handmade cement tiles, as in the great houses of Chettinad: polished, and never two quite the same. */
  kit.tile = once('tile', (first = '#8f3b2b', second = '#2f5d62', third = '#c9973b') => {
    const next = random(5);
    const canvas = canvasOf(1024, 1024, (context) => {
      for (let cell = 0; cell < 4; cell += 1) {
        const [x, y] = [(cell % 2) * 512, (cell >> 1) * 512];
        context.save();
        context.beginPath();
        context.rect(x, y, 512, 512);
        context.clip();
        context.translate(x + 256, y + 256);
        context.fillStyle = ['#efe3cb', '#ece0c6', '#f1e6d0', '#eadcc1'][cell];
        context.fillRect(-256, -256, 512, 512);
        for (const [cx, cy] of [[-256, -256], [256, -256], [-256, 256], [256, 256]]) {
          context.save();
          context.translate(cx, cy);
          circle(context, 150, first);
          circle(context, 132, '#efe3cb');
          petals(context, 16, [30, 120], 17, (ink) => { ink.fillStyle = second; ink.fill(); });
          circle(context, 34, third);
          context.restore();
        }
        context.save();
        context.rotate(Math.PI / 8);
        petals(context, 8, [40, 196], 50, (ink) => { ink.fillStyle = first; ink.fill(); });
        context.restore();
        petals(context, 8, [36, 160], 34, (ink) => { ink.fillStyle = third; ink.fill(); });
        petals(context, 8, [50, 128], 16, (ink) => { ink.fillStyle = '#efe3cb'; ink.fill(); });
        circle(context, 44, second);
        circle(context, 22, '#efe3cb');
        context.fillStyle = `rgba(60,40,20,${0.02 + next() * 0.05})`;
        context.fillRect(-256, -256, 512, 512);
        context.strokeStyle = 'rgba(70,52,36,0.55)';
        context.lineWidth = 4;
        context.strokeRect(-256, -256, 512, 512);
        context.restore();
      }
    });
    return new THREE.MeshStandardMaterial({ map: repeating(canvas, 0.6), roughness: 0.34, metalness: 0.02 });
  });

  /** Cotton printed by hand with carved blocks. */
  kit.print = once('print', (cloth = '#efe4cf', ink = '#a8432f', leaf = '#2f5d62') => {
    const canvas = canvasOf(512, 512, (context) => {
      context.fillStyle = cloth;
      context.fillRect(0, 0, 512, 512);
      const spots = [[128, 128, 1], [384, 384, 1], [384, 128, -1], [128, 384, -1]];
      for (const [x, y, side] of spots) {
        context.save();
        context.translate(x, y);
        context.scale(side, 1);
        paisley(context, 118, side > 0 ? ink : leaf, cloth);
        context.restore();
      }
      for (const [x, y] of [[0, 0], [256, 0], [512, 0], [0, 256], [256, 256], [512, 256], [0, 512], [256, 512], [512, 512]]) {
        context.save();
        context.translate(x, y);
        petals(context, 8, [6, 26], 7, (brush) => { brush.fillStyle = (x + y) % 512 ? leaf : ink; brush.fill(); });
        context.restore();
      }
    });
    const material = kit.linen.clone();
    material.color.set('#ffffff');
    material.map = repeating(canvas, 0.2);
    return material;
  });

  /** A flat-woven rug: bands of diamonds between borders. One repeat is as long as the rug is wide. */
  kit.dhurrie = once('dhurrie', (color, width = 1.7) => {
    const base = new THREE.Color(color);
    const shade = (amount) => `#${base.clone().lerp(new THREE.Color(amount > 0 ? '#f3e7cf' : '#1d1512'), Math.abs(amount)).getHexString()}`;
    const [deep, pale, cream, gold] = [shade(-0.35), shade(0.45), '#f1e4c9', '#c8963c'];
    const canvas = canvasOf(1024, 1024, (context) => {
      context.fillStyle = `#${base.getHexString()}`;
      context.fillRect(0, 0, 1024, 1024);
      const diamond = (x, y, across, down, fill) => {
        context.fillStyle = fill;
        // Stepped, because it is woven
        for (let step = -12; step <= 12; step += 1) {
          const reach = across * (1 - Math.abs(step) / 12.5);
          context.fillRect(x - reach, y + (step * down) / 12.5 - down / 25, reach * 2, down / 12 + 1);
        }
      };
      for (let y = 0; y <= 1024; y += 256) {
        for (const x of [330, 694]) {
          diamond(x, y, 150, 112, deep);
          diamond(x, y, 112, 84, cream);
          diamond(x, y, 78, 58, gold);
          diamond(x, y, 42, 32, deep);
        }
        diamond(512, y + 128, 96, 70, pale);
        diamond(512, y + 128, 58, 42, deep);
      }
      for (const side of [0, 1]) {
        const at = (from, wide) => (side ? 1024 - from - wide : from);
        context.fillStyle = deep;
        context.fillRect(at(0, 128), 0, 128, 1024);
        context.fillStyle = cream;
        context.fillRect(at(16, 9), 0, 9, 1024);
        context.fillRect(at(112, 9), 0, 9, 1024);
        for (let y = 0; y < 1024; y += 64) {
          diamond(side ? 1024 - 68 : 68, y + 32, 30, 28, gold);
          diamond(side ? 1024 - 68 : 68, y + 32, 13, 12, deep);
        }
      }
      // Threads
      for (let y = 0; y < 1024; y += 4) {
        context.fillStyle = y % 8 ? 'rgba(255,245,225,0.05)' : 'rgba(20,10,5,0.09)';
        context.fillRect(0, y, 1024, 2);
      }
    });
    const material = kit.linen.clone();
    material.color.set('#ffffff');
    material.map = repeating(canvas, width);
    return material;
  });
}

/** A mandala in teak and brass: one drawing gives the colour, the shine and the relief. */
function mandala(kit) {
  const side = 2048;
  const wood = kit.library.textures.get('walnut-d')?.image;
  const layer = (look) => canvasOf(side, side, (context) => {
    const unit = side / 2;
    if (look.ground) {
      context.fillStyle = '#6b4128';
      context.fillRect(0, 0, side, side);
      if (wood) {
        context.globalAlpha = 0.9;
        context.drawImage(wood, 0, 0, side, side);
        context.globalAlpha = 0.45;
        context.globalCompositeOperation = 'multiply';
        context.fillStyle = '#b0683c';
        context.fillRect(0, 0, side, side);
        context.globalCompositeOperation = 'source-over';
        context.globalAlpha = 1;
      }
    } else {
      context.fillStyle = look.flat;
      context.fillRect(0, 0, side, side);
    }
    context.translate(unit, unit);
    const { brass, carve } = look;
    const at = (part) => part * unit;
    const outline = (count, [inner, outer], wide, thick) => petals(context, count, [at(inner), at(outer)], at(wide), (ink) => { ink.strokeStyle = brass; ink.lineWidth = at(thick); ink.stroke(); });
    const raised = (count, [inner, outer], wide) => petals(context, count, [at(inner), at(outer)], at(wide), (ink) => {
      const shine = ink.createLinearGradient(-at(wide), 0, at(wide), 0);
      [[0, carve[0]], [0.5, carve[1]], [1, carve[0]]].forEach(([stop, color]) => shine.addColorStop(stop, color));
      ink.fillStyle = shine;
      ink.fill();
    });
    const inlay = (count, [inner, outer], wide) => petals(context, count, [at(inner), at(outer)], at(wide), (ink) => { ink.fillStyle = brass; ink.fill(); });
    const turned = (angle, work) => {
      context.save();
      context.rotate(angle);
      work();
      context.restore();
    };

    band(context, at(0.975), at(0.05), brass);
    beads(context, 96, at(0.925), at(0.0085), brass);
    band(context, at(0.89), at(0.008), brass);
    // An arcade of small arches
    turned(Math.PI / 32, () => raised(32, [0.68, 0.88], 0.062));
    turned(Math.PI / 32, () => outline(32, [0.68, 0.88], 0.062, 0.006));
    inlay(32, [0.79, 0.875], 0.016);
    turned(Math.PI / 32, () => inlay(32, [0.73, 0.82], 0.014));
    band(context, at(0.665), at(0.016), brass);
    beads(context, 64, at(0.635), at(0.008), brass);
    band(context, at(0.61), at(0.006), brass);
    // Two rows of lotus petals
    turned(Math.PI / 16, () => raised(16, [0.34, 0.6], 0.092));
    turned(Math.PI / 16, () => outline(16, [0.34, 0.6], 0.092, 0.007));
    raised(16, [0.33, 0.55], 0.078);
    outline(16, [0.33, 0.55], 0.078, 0.008);
    inlay(16, [0.4, 0.5], 0.02);
    band(context, at(0.325), at(0.014), brass);
    beads(context, 40, at(0.298), at(0.007), brass);
    band(context, at(0.275), at(0.005), brass);
    raised(12, [0.1, 0.27], 0.055);
    outline(12, [0.1, 0.27], 0.055, 0.006);
  });
  const color = new THREE.CanvasTexture(layer({ ground: true, brass: '#d8a94e', carve: ['rgba(38,18,8,0.75)', 'rgba(214,142,84,0.38)'] }));
  color.colorSpace = THREE.SRGBColorSpace;
  const shine = new THREE.CanvasTexture(layer({ flat: '#00b000', brass: '#0058ff', carve: ['rgba(0,190,0,1)', 'rgba(0,130,0,1)'] })); // roughness in green, metal in blue
  const relief = new THREE.CanvasTexture(layer({ flat: '#6a6a6a', brass: '#c8c8c8', carve: ['#383838', '#f4f4f4'] }));
  for (const map of [color, shine, relief]) map.anisotropy = 16;
  return new THREE.MeshStandardMaterial({ map: color, metalnessMap: shine, metalness: 1, roughnessMap: shine, roughness: 0.78, bumpMap: relief, bumpScale: 5 });
}

// --- Arches and screens ---

/** The outline of a cusped arch, from its left foot over the top to its right one. */
export function cusped(width, height, { spring = 0.6, lobes = 4, step = 0.07 } = {}) {
  const half = width / 2;
  const low = height * spring;
  const reach = half * (1 - step);
  const knot = (index) => {
    const angle = ((index / lobes) * Math.PI) / 2;
    return new THREE.Vector2(-reach * Math.cos(angle), low + (height - low) * Math.sin(angle) ** 0.92);
  };
  const left = [new THREE.Vector2(-half, 0), new THREE.Vector2(-half, low * 0.98), new THREE.Vector2(-reach, low)];
  for (let lobe = 0; lobe < lobes; lobe += 1) {
    const [from, to] = [knot(lobe), knot(lobe + 1)];
    const along = to.clone().sub(from);
    const out = new THREE.Vector2(-along.y, along.x).normalize();
    const last = lobe === lobes - 1;
    const sag = along.length() * (last ? 0.16 : 0.27);
    for (let part = 1; part <= 10; part += 1) {
      const t = part / 10;
      const bulge = last ? Math.sin(Math.PI * t ** 0.7) : 4 * t * (1 - t);
      left.push(from.clone().addScaledVector(along, t).addScaledVector(out, sag * bulge));
    }
  }
  const right = left.slice(0, -1).reverse().map((point) => new THREE.Vector2(-point.x, point.y));
  return [...left, ...right];
}

/** A thin line of metal or wood that follows an outline. */
export function trace(parent, points, radius, material, at) {
  const line = points.filter((point, index) => !index || point.distanceTo(points[index - 1]) > 0.001);
  const AROUND = 5;
  const [position, normal, uv, index] = [[], [], [], []];
  line.forEach((point, step) => {
    const ahead = (line[step + 1] || point).clone().sub(line[step - 1] || point).normalize();
    for (let side = 0; side <= AROUND; side += 1) {
      const angle = (side / AROUND) * TURN;
      const [out, up] = [Math.cos(angle), Math.sin(angle)];
      position.push(point.x - ahead.y * out * radius, point.y + ahead.x * out * radius, up * radius);
      normal.push(-ahead.y * out, ahead.x * out, up);
      uv.push(side / AROUND, step / line.length);
      const at0 = step * (AROUND + 1) + side;
      if (step && side) index.push(at0 - AROUND - 2, at0 - 1, at0 - AROUND - 1, at0 - 1, at0, at0 - AROUND - 1);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return add(parent, geometry, material, at, { shadow: false });
}

/** A carved panel with a cusped arch cut out of it, a brass line round the opening and a flower in each corner. */
export function mehrab(kit, parent, [width, height], at, { turn = 0, border = 0.14, crown = 0.2, depth = 0.05, material = kit.walnut, spring = 0.66, lobes = 4 } = {}) {
  const body = group(parent, at, turn);
  const opening = cusped(width - border * 2, height - crown, { spring, lobes });
  const panel = new THREE.Shape();
  panel.moveTo(-width / 2, 0);
  for (const point of opening) panel.lineTo(point.x, point.y);
  panel.lineTo(width / 2, 0).lineTo(width / 2, height).lineTo(-width / 2, height).closePath();
  add(body, new THREE.ExtrudeGeometry(panel, { depth, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 }), material, [0, 0, -depth / 2]);
  for (const face of [-1, 1]) {
    trace(body, opening, 0.007, kit.brass, [0, 0, face * (depth / 2 + 0.004)]);
    for (const side of [-1, 1]) rosette(kit, body, Math.min(0.1, width * 0.05), [side * (width / 2 - border * 0.5 - width * 0.07), height - crown * 0.5 - width * 0.05, face * (depth / 2 + 0.004)], face < 0 ? Math.PI : 0);
  }
  return { body, opening };
}

let bloom = null;

/** A small brass flower. They are all the same one, in different sizes. */
export function rosette(kit, parent, radius, at, turn = 0) {
  if (!bloom) {
    const petals = Array.from({ length: 8 }, (_, index) => new THREE.SphereGeometry(1, 8, 6).scale(0.4, 0.2, 0.12).translate(0.6, 0, 0).rotateZ((index / 8) * TURN));
    bloom = mergeGeometries([...petals, new THREE.SphereGeometry(0.22, 10, 8).translate(0, 0, 0.06)]);
    bloom.userData.shared = true;
  }
  const flower = group(parent, at, turn);
  add(flower, bloom, kit.brass).scale.setScalar(radius);
  return flower;
}

/** A stone screen pierced with stars. */
export function jaali(parent, [width, height], at, material, { turn = 0, cell = 0.16, depth = 0.05 } = {}) {
  const holder = group(parent, at, turn);
  const [across, down] = [Math.round(width / cell), Math.round(height / cell)];
  const [wide, tall] = [width / across, height / down];
  const tile = new THREE.Shape();
  tile.moveTo(-wide / 2, -tall / 2).lineTo(wide / 2, -tall / 2).lineTo(wide / 2, tall / 2).lineTo(-wide / 2, tall / 2).closePath();
  const star = new THREE.Path();
  for (let point = 0; point <= 16; point += 1) {
    const angle = (point / 16) * TURN;
    const reach = cell * (point % 2 ? 0.27 : 0.44);
    star[point ? 'lineTo' : 'moveTo'](Math.cos(angle) * reach, Math.sin(angle) * reach);
  }
  tile.holes.push(star);
  const screen = new THREE.InstancedMesh(new THREE.ExtrudeGeometry(tile, { depth, bevelEnabled: false }), material, across * down);
  const place = new THREE.Matrix4();
  for (let index = 0; index < across * down; index += 1) screen.setMatrixAt(index, place.makeTranslation(-width / 2 + wide * ((index % across) + 0.5), -height / 2 + tall * (Math.floor(index / across) + 0.5), -depth / 2));
  screen.castShadow = screen.receiveShadow = true;
  holder.add(screen);
  for (const side of [-1, 1]) {
    box(holder, [0.06, height + 0.12, depth + 0.04], material, [side * (width / 2 + 0.03), 0, 0], { round: 0.008 });
    box(holder, [width + 0.12, 0.06, depth + 0.04], material, [0, side * (height / 2 + 0.03), 0], { round: 0.008 });
  }
  return holder;
}

/** Turned on a lathe from a list of [radius, height], smoothed between the marked points. */
export function turned(parent, profile, material, at = [0, 0, 0], sides = 40) {
  const line = new THREE.SplineCurve(profile.map(([radius, height]) => new THREE.Vector2(Math.max(0.0001, radius), height)));
  const points = line.getPoints(profile.length * 6).map((point) => new THREE.Vector2(Math.max(0.0001, point.x), point.y));
  const geometry = new THREE.LatheGeometry(points, sides);
  const { uv, position } = geometry.attributes;
  for (let index = 0; index < uv.count; index += 1) uv.setXY(index, uv.getX(index) * 0.8, position.getY(index));
  return add(parent, geometry, material, at);
}

// --- Flowers and light ---

/** Marigolds, drawn together. Each spot is [x, y, z, size?]. */
export function marigolds(parent, spots, size = 0.03, colors = ['#f08a1d', '#f6b221', '#ea6a16']) {
  const flower = new THREE.SphereGeometry(1, 16, 11);
  const { position } = flower.attributes;
  const point = new THREE.Vector3();
  for (let index = 0; index < position.count; index += 1) {
    point.fromBufferAttribute(position, index);
    const [around, up] = [Math.atan2(point.z, point.x), Math.asin(point.y)];
    point.multiplyScalar(0.84 + 0.16 * Math.sin(around * 8 + Math.sin(up * 9) * 2) * Math.sin(up * 7 + 1));
    position.setXYZ(index, point.x, point.y * 0.8, point.z);
  }
  flower.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(flower, new THREE.MeshStandardMaterial({ roughness: 0.9 }), spots.length);
  const [place, color] = [new THREE.Object3D(), new THREE.Color()];
  spots.forEach(([x, y, z, scale = 1], index) => {
    place.position.set(x, y, z);
    place.rotation.set(index * 1.7, index * 2.3, index);
    place.scale.setScalar(size * scale);
    place.updateMatrix();
    mesh.setMatrixAt(index, place.matrix);
    mesh.setColorAt(index, color.set(colors[index % colors.length]));
  });
  mesh.castShadow = true;
  mesh.raycast = () => {};
  parent.add(mesh);
  return mesh;
}

function leaves(kit, parent, spots, length) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0).bezierCurveTo(0.16, -0.25, 0.15, -0.7, 0, -1).bezierCurveTo(-0.15, -0.7, -0.16, -0.25, 0, 0);
  const geometry = new THREE.ShapeGeometry(shape, 8);
  const { position } = geometry.attributes;
  for (let index = 0; index < position.count; index += 1) position.setZ(index, Math.abs(position.getX(index)) * 0.5 - position.getY(index) ** 2 * 0.12);
  geometry.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(geometry, kit.mango, spots.length);
  const place = new THREE.Object3D();
  spots.forEach(([x, y, z, tilt = 0], index) => {
    place.position.set(x, y, z);
    place.rotation.set(0.12, 0, tilt);
    place.scale.setScalar(length);
    place.updateMatrix();
    mesh.setMatrixAt(index, place.matrix);
  });
  mesh.castShadow = true;
  mesh.raycast = () => {};
  parent.add(mesh);
}

/** A garland of marigolds and mango leaves, hung over a doorway for luck. */
export function toran(kit, parent, width, at, { turn = 0, swags = 4, drop = 0.13, strands = 0.42, size = 0.024 } = {}) {
  const holder = group(parent, at, turn);
  const [flowers, green] = [[], []];
  const step = size * 1.75;
  for (let swag = 0; swag < swags; swag += 1) {
    const span = width / swags;
    const count = Math.round((span * 1.12) / step);
    for (let index = 0; index <= count; index += 1) {
      const t = index / count;
      flowers.push([-width / 2 + span * (swag + t), -drop * 4 * t * (1 - t), 0]);
    }
  }
  for (let knot = 0; knot <= swags; knot += 1) {
    const x = -width / 2 + (width / swags) * knot;
    const long = knot === 0 || knot === swags ? strands : strands * 0.36;
    for (let down = step; down < long; down += step) flowers.push([x, -down, 0.004]);
    flowers.push([x, -long - size * 0.6, 0.004, 1.5]);
  }
  for (let leaf = 0; leaf < swags * 4; leaf += 1) {
    const t = (leaf % 4) / 4 + 0.125;
    green.push([-width / 2 + (width / swags) * (Math.floor(leaf / 4) + t), -drop * 4 * t * (1 - t) - size * 0.6, -0.006, (t - 0.5) * 0.4]);
  }
  marigolds(holder, flowers, size);
  leaves(kit, holder, green, 0.13);
  return holder;
}

/** A flame that is only lit up, and casts no light of its own. */
function flame(kit, parent, at, size = 1) {
  turned(parent, [[0, 0], [0.007 * size, 0.008 * size], [0.0055 * size, 0.02 * size], [0, 0.042 * size]], kit.flame, at, 10).castShadow = false;
}

/** The tall brass lamp lit at dusk, with five wicks. */
export function samai(kit, parent, at, { size = 1 } = {}) {
  const body = group(parent, at);
  turned(body, [[0, 0], [0.17, 0], [0.172, 0.012], [0.13, 0.03], [0.06, 0.055], [0.03, 0.09], [0.042, 0.13], [0.024, 0.17], [0.02, 0.3], [0.036, 0.34], [0.036, 0.36], [0.02, 0.4], [0.019, 0.58], [0.034, 0.62], [0.034, 0.64], [0.018, 0.68], [0.018, 0.8], [0.03, 0.835], [0.1, 0.852], [0.135, 0.875], [0.132, 0.882], [0.09, 0.868], [0.02, 0.862]], kit.brass);
  turned(body, [[0.018, 0.86], [0.026, 0.885], [0.012, 0.91], [0.02, 0.94], [0.026, 0.97], [0.01, 1.01], [0.004, 1.06], [0, 1.075]], kit.brass);
  for (let wick = 0; wick < 5; wick += 1) {
    const angle = (wick / 5) * TURN + 0.3;
    flame(kit, body, [Math.cos(angle) * 0.118, 0.88, Math.sin(angle) * 0.118], 1.15);
  }
  body.scale.setScalar(size);
  return body;
}

/** A clay lamp no bigger than a palm. */
export function clayLamp(kit, parent, at, size = 1) {
  const body = group(parent, at);
  turned(body, [[0, 0], [0.022, 0], [0.04, 0.012], [0.05, 0.026], [0.046, 0.027], [0.034, 0.015], [0, 0.012]], kit.terracotta);
  flame(kit, body, [0.03, 0.022, 0]);
  body.scale.setScalar(size);
  return body;
}

/** A wide brass bowl of water with marigolds and a few lamps afloat. */
export function urli(kit, parent, at, size = 1) {
  const body = group(parent, at);
  turned(body, [[0, 0], [0.09, 0], [0.13, 0.012], [0.19, 0.05], [0.215, 0.09], [0.235, 0.1], [0.235, 0.106], [0.208, 0.102], [0.18, 0.06], [0.12, 0.024], [0, 0.018]], kit.brass);
  add(body, new THREE.CircleGeometry(0.196, 48), kit.water, [0, 0.082, 0], { shadow: false, rotate: [-Math.PI / 2, 0, 0] });
  const next = random(9);
  const spots = Array.from({ length: 15 }, (_, index) => {
    const angle = index * 2.4;
    const far = 0.03 + Math.sqrt(index / 15) * 0.145;
    return [Math.cos(angle) * far, 0.09, Math.sin(angle) * far, 0.75 + next() * 0.45];
  });
  marigolds(body, spots.filter((_, index) => index % 5 !== 2), 0.026);
  for (const [index, spot] of spots.entries()) if (index % 5 === 2) clayLamp(kit, body, [spot[0], 0.078, spot[2]], 0.62);
  for (const side of [-1, 1]) ring(body, [0.03, 0.006], kit.brass, [side * 0.25, 0.085, 0], { rotate: [Math.PI / 2.6, 0, 0] });
  body.scale.setScalar(size);
  return body;
}

// --- Vessels and instruments ---

/** A brass pot crowned with mango leaves and a coconut, for a good beginning. */
export function kalash(kit, parent, at, { size = 1 } = {}) {
  const body = group(parent, at);
  turned(body, [[0, 0], [0.06, 0], [0.062, 0.01], [0.04, 0.022], [0.075, 0.05], [0.11, 0.1], [0.105, 0.15], [0.06, 0.185], [0.052, 0.2], [0.075, 0.222], [0.072, 0.226], [0.045, 0.21]], kit.brass);
  for (const y of [0.075, 0.13]) ring(body, [y < 0.1 ? 0.0985 : 0.1125, 0.0028], kit.copper, [0, y, 0], { rotate: [Math.PI / 2, 0, 0] });
  for (let leaf = 0; leaf < 8; leaf += 1) {
    const stem = group(body, [0, 0.21, 0], (leaf / 8) * TURN);
    const shape = new THREE.Shape();
    shape.moveTo(0, 0).bezierCurveTo(0.034, 0.03, 0.03, 0.1, 0, 0.14).bezierCurveTo(-0.03, 0.1, -0.034, 0.03, 0, 0);
    add(stem, new THREE.ShapeGeometry(shape, 8), kit.mango, [0, 0, 0.045], { rotate: [0.75, 0, 0] });
  }
  const nut = turned(body, [[0, 0], [0.045, 0.012], [0.062, 0.05], [0.05, 0.09], [0.018, 0.118], [0, 0.128]], kit.coir, [0, 0.215, 0]);
  nut.castShadow = true;
  body.scale.setScalar(size);
  return body;
}

/** Water pots, stacked the way they are carried home from the well. */
export function matkas(kit, parent, at, { size = 1 } = {}) {
  const body = group(parent, at);
  const pot = [[0, 0], [0.09, 0.004], [0.2, 0.07], [0.25, 0.17], [0.22, 0.27], [0.12, 0.335], [0.1, 0.36], [0.135, 0.39], [0.13, 0.396], [0.09, 0.366]];
  let y = 0;
  for (const [index, scale] of [1, 0.78, 0.58].entries()) {
    const one = group(body, [0, y, 0], index);
    turned(one, pot, kit.terracotta);
    const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0065, 8, 6), kit.white, 72);
    const place = new THREE.Matrix4();
    for (let dot = 0; dot < 72; dot += 1) {
      const angle = (dot / 36) * TURN;
      const upper = dot >= 36;
      const reach = upper ? 0.231 : 0.2505;
      dots.setMatrixAt(dot, place.makeTranslation(Math.cos(angle) * reach, upper ? 0.249 : 0.176, Math.sin(angle) * reach));
    }
    one.add(dots);
    for (const [reach, at_] of [[0.244, 0.214], [0.247, 0.148]]) ring(one, [reach, 0.004], kit.white, [0, at_, 0], { rotate: [Math.PI / 2, 0, 0] });
    one.scale.setScalar(scale);
    y += 0.372 * scale;
  }
  body.scale.setScalar(size);
  return body;
}

/** A pair of tabla on their cushions. */
export function tabla(kit, parent, at, { size = 1, turn = 0 } = {}) {
  const body = group(parent, at, turn);
  const drum = (x, material, profile, top, reach, cloth) => {
    const one = group(body, [x, 0, 0]);
    ring(one, [0.085, 0.026], cloth, [0, 0.026, 0], { rotate: [Math.PI / 2, 0, 0] });
    turned(one, profile, material, [0, 0.03, 0]);
    turned(one, [[0, 0], [reach - 0.004, 0], [reach + 0.004, -0.006], [reach + 0.003, -0.016]], kit.mount, [0, top + 0.03, 0]);
    ring(one, [reach + 0.002, 0.0055], kit.coir, [0, top + 0.022, 0], { rotate: [Math.PI / 2, 0, 0] });
    add(one, new THREE.CircleGeometry(reach * 0.42, 32), kit.black, [x < 0 ? 0 : reach * 0.18, top + 0.0318, 0], { shadow: false, rotate: [-Math.PI / 2, 0, 0] });
    for (let strap = 0; strap < 16; strap += 1) {
      const angle = (strap / 16) * TURN;
      const lace = group(one, [0, 0.03, 0], angle);
      const low = profile[2];
      const high = [reach, top - 0.01];
      const long = Math.hypot(high[0] - low[0], high[1] - low[1]);
      const mid = profile[Math.floor(profile.length / 2)];
      box(lace, [0.006, long, 0.0025], kit.coir, [0, (low[1] + high[1]) / 2, Math.max((low[0] + high[0]) / 2, mid[0]) + 0.003], { round: 0, shadow: false, rotate: [Math.atan2(low[0] - high[0], high[1] - low[1]) * -1, 0, 0] });
    }
  };
  drum(-0.13, kit.walnut, [[0, 0], [0.07, 0], [0.085, 0.01], [0.09, 0.09], [0.082, 0.19], [0.072, 0.23]], 0.23, 0.072, kit.woven('#a8322f'));
  drum(0.13, kit.brass, [[0, 0], [0.05, 0], [0.085, 0.03], [0.125, 0.11], [0.122, 0.17], [0.105, 0.21]], 0.21, 0.106, kit.woven('#2f5d62'));
  body.scale.setScalar(size);
  return body;
}

/** A temple bell on a chain. */
export function bell(kit, parent, at, chain = 0.3, size = 1) {
  const body = group(parent, at);
  for (let link = 0; link < chain / 0.026; link += 1) ring(body, [0.011, 0.0028], kit.brass, [0, -0.013 - link * 0.026, 0], { rotate: [0, link % 2 ? Math.PI / 2 : 0, 0] });
  const hung = group(body, [0, -chain, 0]);
  turned(hung, [[0.008, 0], [0.014, -0.006], [0.02, -0.016], [0.045, -0.032], [0.052, -0.07], [0.058, -0.1], [0.075, -0.128], [0.073, -0.132], [0.052, -0.1], [0.044, -0.05]], kit.brass);
  ball(hung, 0.013, kit.brass, [0, -0.128, 0]);
  hung.scale.setScalar(size);
  return body;
}

// --- Bigger pieces ---

/** A turned teak pillar on a stone foot, with a bracket on each side to carry the beam. */
export function pillar(kit, parent, at, height) {
  const body = group(parent, at);
  box(body, [0.32, 0.16, 0.32], kit.stone, [0, 0.08, 0], { round: 0.015 });
  box(body, [0.25, 0.14, 0.25], kit.walnut, [0, 0.23, 0], { round: 0.012 });
  const top = height - 0.42;
  turned(body, [[0.105, 0.3], [0.118, 0.33], [0.095, 0.37], [0.13, 0.45], [0.142, 0.53], [0.108, 0.62], [0.082, 0.68], [0.1, 0.72], [0.1, 0.75], [0.084, 0.79], [0.088, top * 0.6], [0.08, top - 0.16], [0.1, top - 0.13], [0.1, top - 0.1], [0.08, top - 0.07], [0.125, top - 0.01], [0.13, top + 0.02]], kit.walnut, [0, 0, 0], 32);
  for (const y of [0.735, top - 0.115]) ring(body, [0.1, 0.008], kit.brass, [0, y, 0], { rotate: [Math.PI / 2, 0, 0] });
  box(body, [0.24, 0.1, 0.24], kit.walnut, [0, top + 0.07, 0], { round: 0.01 });
  box(body, [0.18, height - top - 0.12, 0.18], kit.walnut, [0, (height + top + 0.12) / 2, 0], { round: 0.008 });
  for (const side of [-1, 1]) {
    const arm = new THREE.Shape();
    arm.moveTo(0, 0).bezierCurveTo(0.05, 0.02, 0.06, 0.1, 0.12, 0.12).bezierCurveTo(0.17, 0.13, 0.19, 0.2, 0.3, 0.21).lineTo(0.3, 0.3).lineTo(0, 0.3).closePath();
    const bracket = add(body, new THREE.ExtrudeGeometry(arm, { depth: 0.09, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 }), kit.walnut, [side * 0.08, top + 0.12, side * -0.045]);
    if (side < 0) bracket.rotation.y = Math.PI;
  }
  return body;
}

/** A swing seat on brass chains, for the best place in the house. Returns the part that swings. */
export function jhoola(kit, parent, at, ceiling, turn = 0) {
  const frame = group(parent, at, turn);
  const swing = moves(group(frame, [0, ceiling, 0]));
  const [width, depth, seat] = [1.55, 0.66, 0.5 - ceiling];
  box(swing, [width, 0.05, depth], kit.walnut, [0, seat, 0], { round: 0.012 });
  for (const side of [-1, 1]) {
    box(swing, [width, 0.03, 0.02], kit.brass, [0, seat - 0.004, side * (depth / 2 + 0.004)], { round: 0.006 });
    // Low carved ends
    const end = new THREE.Shape();
    end.moveTo(-depth / 2, 0).lineTo(-depth / 2, 0.16).bezierCurveTo(-depth / 2, 0.24, -0.16, 0.2, -0.12, 0.27).bezierCurveTo(-0.08, 0.33, 0.08, 0.33, 0.12, 0.27).bezierCurveTo(0.16, 0.2, depth / 2, 0.24, depth / 2, 0.16).lineTo(depth / 2, 0).closePath();
    const board = add(swing, new THREE.ExtrudeGeometry(end, { depth: 0.032, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 2 }), kit.walnut, [side * (width / 2 - 0.02) - 0.016, seat + 0.02, 0]);
    board.rotation.y = Math.PI / 2;
    rosette(kit, swing, 0.045, [side * (width / 2 + 0.004) + (side > 0 ? 0.016 : -0.024), seat + 0.17, 0], (side * Math.PI) / 2);
    for (const edge of [-1, 1]) {
      const [x, z] = [side * (width / 2 - 0.05), edge * (depth / 2 - 0.05)];
      const links = Math.floor((-seat - 0.02) / 0.05);
      const chain = new THREE.InstancedMesh(new THREE.TorusGeometry(0.017, 0.0045, 8, 16).scale(0.72, 1.25, 1), kit.brass, links);
      const place = new THREE.Object3D();
      for (let link = 0; link < links; link += 1) {
        const t = (link + 0.5) / links;
        place.position.set(x, seat * (1 - t) + 0.02, z * (1 - t * 0.82));
        place.rotation.set(edge * Math.atan2((depth / 2 - 0.05) * 0.82, -seat), link % 2 ? Math.PI / 2 : 0, 0);
        place.updateMatrix();
        chain.setMatrixAt(link, place.matrix);
      }
      chain.castShadow = true;
      swing.add(chain);
      for (const y of [0.42, 0.95]) turned(swing, [[0, 0], [0.016, 0.004], [0.026, 0.03], [0.02, 0.055], [0.03, 0.075], [0.012, 0.1], [0, 0.104]], kit.brass, [x, seat + y, z * (1 - (y / -seat) * 0.82)], 20);
    }
    box(frame, [0.09, 0.02, 0.14], kit.brass, [side * (width / 2 - 0.05), ceiling - 0.006, 0], { round: 0.004 });
  }
  pad(swing, [width - 0.12, 0.09, depth - 0.06], kit.print('#f0e2c6', '#a8432f', '#2f5d62'), [0, seat + 0.068, 0], { round: 0.035, puff: 0.012 });
  const bolster = (x, cloth) => {
    const roll = add(swing, new THREE.CapsuleGeometry(0.085, 0.3, 10, 28), cloth, [x, seat + 0.19, 0], { rotate: [Math.PI / 2, 0, 0] });
    for (const end of [-1, 1]) rod(swing, [0.012, 0.02, 0.03], kit.woven('#c8963c'), [x, seat + 0.19, end * 0.235], { rotate: [Math.PI / 2, 0, 0] });
    return roll;
  };
  bolster(-width / 2 + 0.18, kit.woven('#a3324a'));
  bolster(width / 2 - 0.18, kit.woven('#c98a24'));
  grounded(kit, frame, [2, 1.1], [0, 0.008, 0]);
  return swing;
}

/** Holy basil in its painted planter, the heart of the yard. */
export function tulsi(kit, parent, at) {
  const body = group(parent, at);
  const clay = kit.wall('#b5563a');
  box(body, [0.86, 0.1, 0.86], kit.stone, [0, 0.05, 0], { round: 0.015 });
  box(body, [0.62, 0.12, 0.62], clay, [0, 0.16, 0], { round: 0.012 });
  box(body, [0.46, 0.5, 0.46], clay, [0, 0.47, 0], { round: 0.01 });
  box(body, [0.6, 0.07, 0.6], clay, [0, 0.75, 0], { round: 0.012 });
  box(body, [0.52, 0.07, 0.52], clay, [0, 0.81, 0], { round: 0.012 });
  box(body, [0.42, 0.02, 0.42], kit.soil, [0, 0.84, 0]);
  for (let side = 0; side < 4; side += 1) {
    const face = group(body, [0, 0, 0], (side * Math.PI) / 2);
    trace(face, cusped(0.24, 0.34, { spring: 0.55, lobes: 3 }), 0.009, kit.white, [0, 0.28, 0.232]);
    clayLamp(kit, face, [0, 0.222, 0.27]);
  }
  kit.scatter(group(body, [0, 0.84, 0]), 'periwinkle', Array.from({ length: 9 }, (_, index) => ({ x: Math.cos(index * 2.4) * 0.03 * Math.sqrt(index), y: 0, z: Math.sin(index * 2.4) * 0.03 * Math.sqrt(index), turn: index, size: 1.35 - index * 0.05, pick: `plant_0${1 + (index % 3)}` })), { shadow: true });
  grounded(kit, body, [1.7, 1.7], [0, 0.012, 0]);
  return body;
}

/** A welcome drawn on the doorstep in coloured powder. */
export function rangoli(parent, radius, at) {
  const canvas = canvasOf(1024, 1024, (context) => {
    context.translate(512, 512);
    const fill = (color) => (ink) => { ink.fillStyle = color; ink.fill(); ink.strokeStyle = '#fdf8ee'; ink.lineWidth = 7; ink.stroke(); };
    context.save();
    context.rotate(Math.PI / 16);
    petals(context, 16, [330, 490], 62, fill('#c2255c'));
    context.restore();
    petals(context, 16, [300, 440], 50, fill('#f08c00'));
    circle(context, 330, '#fdf8ee');
    circle(context, 318, '#1c7c7d');
    petals(context, 8, [90, 306], 92, fill('#f2b705'));
    context.save();
    context.rotate(Math.PI / 8);
    petals(context, 8, [80, 250], 56, fill('#c2255c'));
    context.restore();
    petals(context, 8, [70, 190], 40, fill('#fdf8ee'));
    circle(context, 88, '#f08c00');
    circle(context, 52, '#fdf8ee');
    circle(context, 30, '#c2255c');
    beads(context, 16, 506, 6, '#fdf8ee');
    // Powder never lies perfectly even
    context.globalCompositeOperation = 'destination-out';
    const next = random(3);
    for (let grain = 0; grain < 2600; grain += 1) {
      context.fillStyle = `rgba(0,0,0,${next() * 0.5})`;
      context.fillRect((next() - 0.5) * 1024, (next() - 0.5) * 1024, 2 + next() * 3, 2 + next() * 3);
    }
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;
  const mesh = add(parent, new THREE.PlaneGeometry(radius * 2, radius * 2), new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }), at, { shadow: false, rotate: [-Math.PI / 2, 0, 0] });
  mesh.raycast = () => {};
  return mesh;
}

// --- The strongroom ---

/** A carved sandstone ring with scalloped edges, to go round a round door. */
export function roundFrame(kit, parent, inner) {
  const lobes = 28;
  const shape = new THREE.Shape();
  for (let part = 0; part <= lobes * 10; part += 1) {
    const angle = (part / (lobes * 10)) * TURN;
    const reach = inner + 0.27 + Math.abs(Math.sin((angle * lobes) / 2)) * 0.055;
    shape[part ? 'lineTo' : 'moveTo'](Math.cos(angle) * reach, Math.sin(angle) * reach);
  }
  const hole = new THREE.Path();
  hole.absarc(0, 0, inner, 0, TURN, true);
  shape.holes.push(hole);
  const stone = kit.wall('#cf9a72');
  add(parent, new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3, curveSegments: 72 }), stone, [0, 0, 0]);
  for (const [radius, tube, material] of [[inner + 0.03, 0.03, stone], [inner + 0.105, 0.009, kit.brass], [inner + 0.215, 0.009, kit.brass]]) add(parent, new THREE.TorusGeometry(radius, tube, 12, 96), material, [0, 0, 0.085]);
  const place = new THREE.Object3D();
  const many = (geometry, material, count, reach, scale) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    for (let index = 0; index < count; index += 1) {
      const angle = ((index + 0.5) / count) * TURN;
      place.position.set(Math.cos(angle) * reach, Math.sin(angle) * reach, 0.086);
      place.rotation.z = angle;
      place.scale.set(...scale);
      place.updateMatrix();
      mesh.setMatrixAt(index, place.matrix);
    }
    mesh.receiveShadow = true;
    parent.add(mesh);
  };
  many(new THREE.SphereGeometry(1, 14, 10), stone, lobes * 2, inner + 0.16, [0.042, 0.024, 0.014]);
  many(new THREE.SphereGeometry(1, 12, 8), kit.brass, lobes, inner + 0.272, [0.015, 0.015, 0.012]);
}

/** The leaf of the strongroom door: a mandala in teak and brass with a lotus at its heart. Returns how to open the lotus. */
export function mandalaLeaf(kit, leaf) {
  const flat = { rotate: [Math.PI / 2, 0, 0] };
  rod(leaf, [1.17, 1.12, 0.26, 96], kit.walnut, [0, 0, 0.05], flat);
  add(leaf, new THREE.CircleGeometry(1.165, 96), mandala(kit), [0, 0, 0.1815]);
  for (const [radius, tube] of [[1.165, 0.024], [0.776, 0.011], [0.378, 0.01]]) add(leaf, new THREE.TorusGeometry(radius, tube, 12, 96), kit.brass, [0, 0, 0.184]);
  // Domed brass studs, as on the gates of old forts
  const studs = [...Array.from({ length: 48 }, (_, index) => [(index / 48) * TURN, 1.077, 0.02]), ...Array.from({ length: 16 }, (_, index) => [((index + 0.5) / 16) * TURN, 0.722, 0.022])];
  const dome = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 10), kit.brass, studs.length);
  const place = new THREE.Object3D();
  studs.forEach(([angle, reach, size], index) => {
    place.position.set(Math.cos(angle) * reach, Math.sin(angle) * reach, 0.184);
    place.scale.set(size, size, size * 0.8);
    place.updateMatrix();
    dome.setMatrixAt(index, place.matrix);
  });
  leaf.add(dome);

  const lotus = moves(group(leaf, [0, 0, 0.19]));
  const rows = [[12, 0.15, 0.115, 0.05, 1.25], [10, 0.095, 0.1, 0.044, 0.85], [8, 0.05, 0.08, 0.036, 0.45]].map(([count, reach, long, wide, lean], row) =>
    Array.from({ length: count }, (_, index) => {
      const stem = group(lotus);
      stem.rotation.z = ((index + (row % 2) * 0.5) / count) * TURN;
      const hinge = moves(group(stem, [0, reach * 0.35, 0.01 + row * 0.012]));
      hinge.rotation.x = -lean + Math.PI / 2;
      const petal = add(hinge, new THREE.SphereGeometry(1, 16, 12), row === 1 ? kit.copper : kit.brass, [0, 0, -long * 0.8]);
      petal.scale.set(wide, 0.011, long);
      return { hinge, lean, row };
    })
  ).flat();
  ball(lotus, 0.04, kit.brass, [0, 0, 0.04]);
  // The pull, a heavy ring held under the lotus
  const pull = moves(group(leaf, [0, -0.2, 0.225]));
  ring(pull, [0.13, 0.015], kit.brass, [0, -0.13, 0]);
  ball(pull, 0.026, kit.brass, [0, 0, 0]);
  pull.rotation.x = 0.12;
  return (amount) => {
    lotus.rotation.z = amount * Math.PI * 1.5;
    for (const { hinge, lean, row } of rows) hinge.rotation.x = -lean + Math.PI / 2 - amount * (0.35 + row * 0.22);
    pull.rotation.x = 0.12 + Math.sin(amount * Math.PI) * 0.7;
  };
}

const MADE = { samai, kalash, matkas, tabla };

/** Stand a landmark somewhere, whether it was made here or scanned. */
export function stand(kit, parent, name, at, { size = 1, turn = 0 } = {}) {
  if (!MADE[name]) return kit.put(parent, name, at, { size, turn });
  const holder = group(parent, at, turn);
  MADE[name](kit, holder, [0, 0, 0], { size });
  return holder;
}

/** Clay tiles, laid in overlapping rows. The slope runs along x, and each tile is a shade of its own. */
export function tiles(kit, parent, [slope, depth], at) {
  const [across, along] = [0.21, 0.36];
  const [columns, rows] = [Math.round(depth / across), Math.round(slope / along)];
  const tile = new THREE.CylinderGeometry(0.098, 0.116, along * 1.18, 9, 1, true, 0, Math.PI).rotateZ(Math.PI / 2);
  const roof = new THREE.InstancedMesh(tile, new THREE.MeshStandardMaterial({ roughness: 0.92, side: THREE.DoubleSide }), columns * rows * 2);
  const [place, color, next] = [new THREE.Object3D(), new THREE.Color(), random(31)];
  let index = 0;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      for (const under of [0, 1]) {
        // Every other tile lies on its back, and catches the rain
        place.position.set(-slope / 2 + (row + 0.5) * (slope / rows), under ? 0.045 : 0.03, -depth / 2 + (column + 0.5 + under * 0.5) * (depth / columns));
        place.rotation.set(under ? Math.PI : 0, 0, under ? -0.045 : 0.045);
        place.updateMatrix();
        roof.setMatrixAt(index, place.matrix);
        const old = next();
        roof.setColorAt(index, color.setHSL(0.035 + next() * 0.02, 0.5 + next() * 0.14, (old > 0.93 ? 0.2 : 0.33) + next() * 0.1));
        index += 1;
      }
    }
  }
  roof.position.set(...at);
  roof.receiveShadow = true;
  roof.raycast = () => {};
  parent.add(roof);
  return roof;
}
