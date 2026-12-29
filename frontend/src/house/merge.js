import * as THREE from 'three';

/**
 * Sharing out the work. The graphics card draws one big thing far faster than a hundred small ones, and a
 * long job done in one go makes the picture stick, so pieces that never move are joined and long jobs are cut up.
 */

const ASIDE = 1; // a layer the camera does not look at, but the pointer does
const CELL = 7; // joined pieces stay this local, in metres, so what is behind you can still be left out

export const canPoint = (raycaster) => raycaster.layers.enable(ASIDE);

const frame = () => new Promise((done) => { setTimeout(done, 0); });

/** Call it between small jobs. It lets the screen refresh whenever the jobs so far have taken too long. */
export function breather(budget = 6) {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < budget) return;
    await frame();
    since = performance.now();
  };
}

/** Marks a part that moves on its own. Its own pieces are joined, and carried along with it. */
export function moves(part) {
  part.userData.moves = true;
  return part;
}

/**
 * Join everything under `root` that shares a material. The originals stay where they are for the pointer
 * to find, out of sight. `movers` are parts that move or come and go.
 */
export async function join(root, movers = [], rest = breather()) {
  root.updateMatrixWorld(true);
  const apart = new Set(movers);
  const bundles = new Map();
  const middle = new THREE.Vector3();
  const collect = (node, carrier) => {
    const own = apart.has(node) || node.userData.moves ? node : carrier;
    const { geometry, material } = node;
    if (node.isMesh && !node.isInstancedMesh && node.visible && !Array.isArray(material) && !node.userData.floor && node !== own && geometry.attributes.uv && geometry.attributes.normal && geometry.attributes.position.count < 6000 && node.frustumCulled && node.matrixWorld.determinant() > 0) {
      middle.setFromMatrixPosition(node.matrixWorld);
      const area = own === root ? [Math.floor(middle.x / CELL), Math.floor(middle.z / CELL)] : [];
      const key = [own.uuid, material.uuid, node.castShadow, node.receiveShadow, node.renderOrder, Boolean(geometry.attributes.color), ...area].join();
      if (!bundles.has(key)) bundles.set(key, { carrier: own, parts: [] });
      bundles.get(key).parts.push(node);
    }
    for (const child of node.children) collect(child, own);
  };
  collect(root, root);

  for (const { carrier, parts } of bundles.values()) {
    if (parts.length < 2) continue;
    const [first] = parts;
    const whole = new THREE.Mesh(blend(parts, carrier), first.material);
    for (const trait of ['castShadow', 'receiveShadow', 'renderOrder']) whole[trait] = first[trait];
    whole.raycast = () => {};
    carrier.add(whole);
    whole.updateMatrixWorld(true);
    for (const part of parts) part.layers.set(ASIDE);
    await rest();
  }
}

function blend(parts, carrier) {
  const painted = Boolean(parts[0].geometry.attributes.color);
  const total = parts.reduce((sum, { geometry }) => sum + geometry.attributes.position.count, 0);
  const corners = parts.reduce((sum, { geometry }) => sum + (geometry.index || geometry.attributes.position).count, 0);
  const kinds = { position: 3, normal: 3, uv: 2, ...(painted && { color: 3 }) };
  const made = Object.fromEntries(Object.entries(kinds).map(([name, size]) => [name, new Float32Array(total * size)]));
  const index = total > 65535 ? new Uint32Array(corners) : new Uint16Array(corners);
  const [home, local, turn, value] = [carrier.matrixWorld.clone().invert(), new THREE.Matrix4(), new THREE.Matrix3(), new THREE.Vector3()];
  let [from, corner] = [0, 0];
  for (const { geometry, matrixWorld } of parts) {
    local.multiplyMatrices(home, matrixWorld);
    turn.getNormalMatrix(local);
    const { position, normal, uv, color } = geometry.attributes;
    for (let point = 0; point < position.count; point += 1) {
      value.fromBufferAttribute(position, point).applyMatrix4(local).toArray(made.position, (from + point) * 3);
      value.fromBufferAttribute(normal, point).applyMatrix3(turn).normalize().toArray(made.normal, (from + point) * 3);
      made.uv[(from + point) * 2] = uv.getX(point);
      made.uv[(from + point) * 2 + 1] = uv.getY(point);
      if (painted) value.fromBufferAttribute(color, point).toArray(made.color, (from + point) * 3);
    }
    const order = geometry.index;
    const count = (order || position).count;
    for (let point = 0; point < count; point += 1) index[corner + point] = from + (order ? order.getX(point) : point);
    from += position.count;
    corner += count;
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, size] of Object.entries(kinds)) geometry.setAttribute(name, new THREE.BufferAttribute(made[name], size));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

/** Send every picture in a place to the graphics card, a few at a time, instead of all in the first frame. */
export async function upload(renderer, root, rest = breather()) {
  const seen = new Set();
  root.traverse(({ material }) => {
    for (const one of [material].flat()) if (one) for (const slot of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'bumpMap', 'emissiveMap']) if (one[slot]?.image) seen.add(one[slot]);
  });
  for (const map of seen) {
    renderer.initTexture(map);
    await rest();
  }
}
