import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Photographed materials and scanned furniture (see assets/CREDITS.md), served by this site and loaded once. */
const urls = import.meta.glob('./assets/*.{webp,glb}', { eager: true, query: '?url', import: 'default' });
let loading;

/** Resolves once the materials are in. Furniture keeps arriving after that and is stood in place as it lands. */
export function loadLibrary(onProgress) {
  loading ||= load(onProgress);
  return loading;
}

async function load(onProgress) {
  const [textures, models] = [new Map(), new Map()];
  const images = new THREE.TextureLoader();
  const things = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  // Read pictures as images rather than fetching them, which the site's security rules do not allow for models.
  things.register((parser) => {
    parser.textureLoader = new THREE.TextureLoader(parser.options.manager);
    return { name: 'pictures' };
  });
  const entries = Object.entries(urls).map(([path, url]) => [url, ...path.match(/([^/]+)\.(webp|glb)$/).slice(1)]);
  const pictures = entries.filter((entry) => entry[2] === 'webp');
  // A missing piece is left out; the house stands without it.
  const attempt = (name, work) => work.catch((error) => console.warn(`${name} could not be loaded`, error));
  let done = 0;
  await Promise.all(
    pictures.map(async ([url, name]) => {
      await attempt(name, images.loadAsync(url).then((picture) => textures.set(name, picture)));
      done += 1;
      onProgress?.(done / pictures.length);
    })
  );
  for (const [url, name, type] of entries) {
    if (type === 'glb') models.set(name, attempt(name, things.loadAsync(url).then((thing) => prepare(thing.scene))));
  }
  const ready = new Map();
  for (const [name, model] of models) model.then((scene) => scene && ready.set(name, scene));
  return { textures, models, ready };
}

/** Marked as shared, so leaving a room does not throw it away. */
function prepare(scene) {
  scene.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = node.receiveShadow = true;
    node.geometry.userData.shared = true;
    node.material.userData.shared = true;
    if (node.material.map) node.material.map.anisotropy = 16;
    if (/ceiling/.test(node.material.name)) {
      const globe = node.material.name.includes('globe');
      node.material.emissive.set(globe ? '#ffd9a0' : '#ffe9cf');
      node.material.emissiveIntensity = globe ? 1.1 : 0.4;
      node.castShadow = false;
    }
  });
  return scene;
}
