import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Photographed materials, scanned furniture and museum paintings (see assets/CREDITS.md), all served by this site. */
const urls = new Map(
  Object.entries(import.meta.glob('./assets/*.{webp,glb}', { eager: true, query: '?url&no-inline', import: 'default' })).map(([path, url]) => [path.match(/([^/]+)\.\w+$/)[1], url])
);
const MATERIAL = /-[dnr]$/;

const images = new THREE.TextureLoader();
const PLAIN = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };

/** Whether this browser can unpack pictures away from the page, and turn them the way up the graphics card wants. */
const unpacks = (async () => {
  try {
    const [from, to] = [0, 1].map(() => Object.assign(document.createElement('canvas'), { width: 1, height: 2 }));
    from.getContext('2d').fillRect(0, 0, 1, 1);
    const drawn = to.getContext('2d');
    drawn.drawImage(await createImageBitmap(from, { ...PLAIN, imageOrientation: 'flipY' }), 0, 0);
    return drawn.getImageData(0, 1, 1, 1).data[3] === 255;
  } catch {
    return false;
  }
})();

const asTexture = (bitmap) => Object.assign(new THREE.Texture(bitmap), { flipY: false, needsUpdate: true });

async function image(url, options) {
  if (!(await unpacks)) return images.loadAsync(url);
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  return asTexture(await createImageBitmap(await answer.blob(), { ...PLAIN, imageOrientation: 'flipY', ...options }));
}

/** Some televisions do not let a page run WebAssembly. There the models are unpacked in plain JavaScript, only slower. */
const unpacker = Promise.resolve(MeshoptDecoder.ready).then(
  () => (MeshoptDecoder.supported ? MeshoptDecoder : Promise.reject(new Error('No WebAssembly')))
).catch(async () => (await import('./meshopt')).MeshoptDecoder);
const things = new GLTFLoader().setMeshoptDecoder({
  supported: true,
  ready: unpacker,
  decodeGltfBufferAsync: async (...parts) => (await unpacker).decodeGltfBufferAsync(...parts),
});
// Pictures inside a model are unpacked from memory: fetching them back, as usual, is not allowed by the site's security rules.
things.register((parser) => {
  parser.textureLoader = new THREE.TextureLoader(parser.options.manager);
  const usual = parser.loadImageSource.bind(parser);
  parser.loadImageSource = async (index, loader) => {
    const { bufferView, mimeType } = parser.json.images[index];
    if (bufferView === undefined || !(await unpacks)) return usual(index, loader);
    const bytes = await parser.getDependency('bufferView', bufferView);
    return asTexture(await createImageBitmap(new Blob([bytes], { type: mimeType }), PLAIN));
  };
  return { name: 'pictures' };
});

/** A missing piece is left out; the house stands without it. */
const attempt = (name, work) =>
  work.catch((error) => {
    console.warn(`${name} could not be loaded`, error);
    return null;
  });

/** Ask for something once, however often it is wanted. `now` has the ones that have already landed. */
function shelf(fetchOne) {
  const [asked, now] = [new Map(), new Map()];
  const get = (name) => {
    if (!asked.has(name)) {
      const work = urls.has(name) ? attempt(name, fetchOne(urls.get(name))) : Promise.resolve(null);
      asked.set(name, work.then((found) => {
        if (found) now.set(name, found);
        return found;
      }));
    }
    return asked.get(name);
  };
  return { get, now };
}

const textures = shelf((url) => image(url));
const models = shelf(async (url) => prepare((await things.loadAsync(url)).scene));
const pictures = shelf(async (url) => {
  const picture = await image(url, /-view/.test(url) ? { premultiplyAlpha: 'premultiply' } : {});
  picture.colorSpace = THREE.SRGBColorSpace;
  picture.anisotropy = 16;
  return picture;
});
const library = { textures: textures.now, models, pictures, sway: { value: 0 }, fetchFor };

/** Things every folder room has. */
const COMMON = ['cabinet', 'lamp', 'succulent', 'tree', 'plant', 'books', 'ewer', 'pottery', 'lota', 'handi', 'crate', 'camera', 'cassette', 'carton'];

/** Start bringing in what a room needs before anyone opens its door. */
function fetchFor({ art, statue, corner }) {
  for (const name of [...COMMON, statue[0], corner]) models.get(name);
  for (const name of art) pictures.get(`art-${name}`);
}

/** Resolves once the materials and the sky are in. Furniture is asked for by the room that needs it. */
export async function loadLibrary(night, onProgress) {
  const first = [...urls.keys()].filter((name) => MATERIAL.test(name)).map((name) => textures.get(name));
  first.push(pictures.get(night ? 'sky-night' : 'sky-day'));
  let done = 0;
  await Promise.all(first.map((work) => work.then(() => onProgress?.((done += 1) / first.length))));
  return library;
}

/** Marked as shared, so leaving a room does not throw it away. */
function prepare(scene) {
  scene.updateMatrixWorld(true);
  scene.traverse((node) => {
    if (!node.isMesh) return;
    const { material } = node;
    node.castShadow = node.receiveShadow = true;
    node.geometry.userData.shared = true;
    material.userData.shared = true;
    if (material.map) material.map.anisotropy = 16;
    if (/ceiling/.test(material.name)) {
      const globe = material.name.includes('globe');
      material.emissive.set(globe ? '#ffd9a0' : '#ffe9cf');
      material.userData.glow = globe ? 1.1 : 0.4;
      material.emissiveIntensity = material.userData.glow;
      node.castShadow = false;
    }
    if (material.transparent && /glass/.test(material.name)) {
      Object.assign(material, { map: null, opacity: 0.12, roughness: 0.05, metalness: 0, depthWrite: false });
      node.castShadow = false;
    }
    if (/grass|shrub|fern|periwinkle|gazania/.test(material.name)) grow(material);
  });
  return scene;
}

/** Leaves have clean edges and move in the wind, more the higher they are. */
function grow(material) {
  material.transparent = false;
  material.depthWrite = true;
  material.alphaTest = 0.4;
  material.side = THREE.DoubleSide;
  const grass = /grass/.test(material.name);
  if (grass) {
    material.color.setRGB(1.5, 1.95, 1.05);
    material.normalMap = null;
    material.roughness = 1;
  }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.sway = library.sway;
    shader.vertexShader = `uniform float sway;\n${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      `vec4 mvPosition = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
        float reach = max(mvPosition.y, 0.0);
        mvPosition.x += reach * reach * 0.6 * sin(sway * 1.6 + instanceMatrix[3].x * 0.8 + instanceMatrix[3].z * 0.5);
        mvPosition.z += reach * reach * 0.25 * sin(sway * 2.3 + instanceMatrix[3].x);
      #endif
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;`
    );
    // Blades are lit like the ground they grow from, whichever side of them you see.
    if (grass) {
      shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);');
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\n vec3 nonPerturbedNormal = normal;');
    }
  };
}
