import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createKit, release } from './kit';

const EYE = 1.62;
const BODY = 0.3;
const KEYS = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], KeyD: [1, 0] };
const TURNS = { ArrowLeft: 1, ArrowRight: -1 };
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Walking, looking, using things and moving between places. Knows nothing about vaults or files. */
export class House {
  constructor(canvas, { night, still, onAct, onFocus, onVeil }) {
    this.canvas = canvas;
    this.still = still; // someone who asked their device for less motion
    this.events = { onAct, onFocus, onVeil };
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.ratio = Math.min(window.devicePixelRatio, 1.75);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = night ? 1.05 : 0.92;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.05, 220);
    this.camera.rotation.order = 'YXZ';
    this.kit = createKit(night);
    const maker = new THREE.PMREMGenerator(this.renderer);
    const studio = new RoomEnvironment();
    this.surroundings = maker.fromScene(studio, 0.04);
    studio.dispose();
    maker.dispose();
    this.scene.environment = this.surroundings.texture;
    this.scene.environmentIntensity = night ? 0.22 : 0.38;

    this.yaw = 0;
    this.pitch = 0;
    this.keys = new Set();
    this.tweens = new Set();
    this.ray = new THREE.Raycaster();
    this.pointer = null;
    this.paused = false; // while a dialog is open
    this.busy = false; // while moving between places
    this.stride = 0;
    this.time = 0;
    this.slow = 0;

    this.stop = new AbortController();
    const listen = (target, name, run) => target.addEventListener(name, run, { signal: this.stop.signal });
    listen(window, 'keydown', (event) => this.press(event));
    listen(window, 'keyup', (event) => this.keys.delete(event.code));
    listen(window, 'blur', () => this.keys.clear());
    listen(canvas, 'pointerdown', (event) => this.grab(event));
    listen(canvas, 'pointermove', (event) => this.drag(event));
    listen(canvas, 'pointerup', (event) => this.drop(event));
    listen(canvas, 'pointercancel', () => { this.held = null; });
    listen(canvas, 'pointerleave', () => { this.pointer = null; });
    this.sizes = new ResizeObserver(() => this.resize());
    this.sizes.observe(canvas.parentElement);
    this.resize();
    this.clock = performance.now();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  dispose() {
    this.gone = true;
    this.stop.abort();
    this.sizes.disconnect();
    this.renderer.setAnimationLoop(null);
    if (this.place) release(this.place.root, this.kit);
    this.kit.dispose();
    this.surroundings.dispose();
    this.renderer.dispose();
  }

  resize() {
    const { clientWidth: width, clientHeight: height } = this.canvas.parentElement;
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.fov = width < height ? 76 : 62;
    this.camera.updateProjectionMatrix();
  }

  // --- Places ---

  /** Swap the room while the screen is veiled. */
  async enter(build, spawn = 'start') {
    this.busy = true;
    await this.veil(true);
    if (this.gone) return;
    if (this.place) {
      this.scene.remove(this.place.root);
      release(this.place.root, this.kit);
    }
    this.place = build(this.kit);
    this.scene.add(this.place.root);
    this.scene.fog = this.place.fog ? new THREE.Fog(...this.place.fog) : null;
    this.scene.background = new THREE.Color(this.kit.night ? '#0d1424' : '#eef3f5');
    const { point, look } = this.place.spawns[spawn] || this.place.spawns.start;
    this.camera.position.copy(point);
    [this.yaw, this.pitch] = this.aim(point, look);
    this.path = null;
    this.focus = null;
    this.setHover(null);
    this.place.tick(0, this.time, this.camera.position);
    this.refreshShadows();
    this.renderer.compile(this.scene, this.camera);
    this.render();
    await this.veil(false);
    this.busy = false;
  }

  veil(on) {
    this.events.onVeil(on);
    return new Promise((done) => setTimeout(done, this.still ? 0 : 320));
  }

  refreshShadows() {
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Put a picture on a frame, a screen or a book, filling it. Pages keep their top, photos their middle. */
  showCover({ frame, top }, picture) {
    const { width: across, height: down } = frame.geometry.parameters;
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [384, Math.round((384 * down) / across)];
    const scale = Math.max(canvas.width / picture.width, canvas.height / picture.height);
    const [width, height] = [picture.width * scale, picture.height * scale];
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(picture, (canvas.width - width) / 2, top ? 0 : (canvas.height - height) / 2, width, height);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    frame.material.map?.dispose();
    frame.material.map = map;
    frame.material.needsUpdate = true;
    frame.visible = true;
  }

  // --- Moving ---

  aim(from, to) {
    const way = to.clone().sub(from);
    return [Math.atan2(-way.x, -way.z), Math.atan2(way.y, Math.hypot(way.x, way.z))];
  }

  /** Walk to a point and end up looking at another. Resolves false if something interrupts it. */
  walk(point, look = null, { free = false } = {}) {
    this.path?.done(false);
    const start = this.camera.position;
    const points = free ? [point] : this.place.route?.(start, point) || [point];
    if (this.still) {
      this.camera.position.set(point.x, point.y || EYE, point.z);
      if (look) [this.yaw, this.pitch] = this.aim(this.camera.position, look);
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const path = { points: points.map((entry) => entry.clone()), look, free, stuck: 0, height: look ? point.y : EYE };
      path.done = (reached) => {
        if (this.path === path) this.path = null;
        resolve(reached);
      };
      this.path = path;
    });
  }

  tween(seconds, step) {
    if (this.still) {
      step(1);
      this.refreshShadows();
      return Promise.resolve();
    }
    return new Promise((done) => this.tweens.add({ seconds, step, done, at: 0 }));
  }

  blocked(x, z) {
    const [left, right, near, far] = this.place.bounds;
    if (x < left + BODY || x > right - BODY || z < near + BODY || z > far - BODY) return true;
    const hits = ([a, b, c, d]) => x > a - BODY && x < b + BODY && z > c - BODY && z < d + BODY;
    return this.place.blocks.some(hits) || Boolean(this.place.gate && hits(this.place.gate));
  }

  step(x, z, free) {
    const spot = this.camera.position;
    const [fromX, fromZ] = [spot.x, spot.z];
    // Someone standing inside a block, for example after a camera move, may always walk out.
    const loose = free || this.blocked(fromX, fromZ);
    if (loose || !this.blocked(fromX + x, fromZ)) spot.x += x;
    if (loose || !this.blocked(spot.x, fromZ + z)) spot.z += z;
    return Math.hypot(spot.x - fromX, spot.z - fromZ);
  }

  frame() {
    const now = performance.now();
    const real = (now - this.clock) / 1000;
    const delta = Math.min(0.05, real);
    this.clock = now;
    if (!this.place || document.hidden) return;
    this.time += delta;
    this.adapt(real);

    for (const tween of [...this.tweens]) {
      tween.at = Math.min(1, tween.at + delta / tween.seconds);
      tween.step(tween.at);
      this.refreshShadows();
      if (tween.at === 1) {
        this.tweens.delete(tween);
        tween.done();
      }
    }

    const free = !this.paused && !this.busy;
    let moved = 0;
    const eye = this.camera.position;
    if (free) {
      let [side, ahead] = [0, 0];
      for (const key of this.keys) {
        side += KEYS[key]?.[0] || 0;
        ahead += KEYS[key]?.[1] || 0;
        this.yaw += (TURNS[key] || 0) * delta * 1.9;
      }
      if (side || ahead) {
        this.path?.done(false);
        const pace = ((this.keys.has('ShiftLeft') ? 5.2 : 3) * delta) / Math.hypot(side, ahead);
        moved = this.step((Math.cos(this.yaw) * side - Math.sin(this.yaw) * ahead) * pace, (-Math.sin(this.yaw) * side - Math.cos(this.yaw) * ahead) * pace);
      }
    }
    if (this.path) moved = this.follow(this.path, delta);

    const height = this.path ? this.path.height : moved ? EYE : null;
    if (height) this.level = height;
    this.stride += moved;
    const bob = this.still || !moved ? 0 : Math.sin(this.stride * 5.2) * 0.022;
    eye.y += ((this.level || EYE) + bob - eye.y) * Math.min(1, delta * 7);

    if (this.place.tick(delta, this.time, eye)) this.refreshShadows();
    this.animateThing(delta);
    if (this.time - (this.looked || 0) > 0.09) {
      this.looked = this.time;
      this.notice();
    }
    this.render();
  }

  follow(path, delta) {
    const eye = this.camera.position;
    const goal = path.points[0];
    const [x, z] = [goal.x - eye.x, goal.z - eye.z];
    const left = Math.hypot(x, z);
    const total = path.points.length > 1 ? 9 : left;
    const pace = Math.min(left, delta * THREE.MathUtils.clamp(total * 2.4, 0.7, 3.6));
    const moved = left > 0.001 ? this.step((x / left) * pace, (z / left) * pace, path.free) : 0;
    path.stuck = moved < pace * 0.35 && left > 0.05 ? path.stuck + delta : 0;
    if (path.stuck > 0.25) {
      // Something to use is worth stepping round furniture for. An empty spot is not.
      if (path.look) path.free = true;
      else {
        path.done(false);
        return moved;
      }
    }
    if (path.look) {
      const last = path.points.length === 1;
      const [yaw, pitch] = this.aim(eye, last ? path.look : goal.clone().setY(EYE));
      const ease = Math.min(1, delta * 4.5);
      this.yaw += wrap(yaw - this.yaw) * ease;
      this.pitch += ((last ? pitch : 0) - this.pitch) * ease;
      if (left < 0.05 && last && Math.abs(wrap(yaw - this.yaw)) < 0.03) path.done(true);
      else if (left < 0.25 && !last) path.points.shift();
    } else if (left < 0.06) {
      path.points.shift();
      if (!path.points.length) path.done(true);
    }
    return moved;
  }

  render() {
    this.camera.rotation.set(this.pitch, this.yaw, 0);
    this.renderer.render(this.scene, this.camera);
  }

  /** Trade sharpness for smoothness on slower devices. */
  adapt(real) {
    this.slow = this.slow * 0.97 + Math.min(real, 0.2) * 0.03;
    if (this.time < 3 || this.slow < 0.034 || this.time - (this.adapted || 0) < 3) return;
    this.adapted = this.time;
    if (this.ratio > 0.8) {
      this.ratio = Math.max(0.8, this.ratio * 0.75);
      this.renderer.setPixelRatio(this.ratio);
      this.resize();
    }
  }

  // --- Using things ---

  press(event) {
    if (this.paused || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('input, textarea, [role=dialog]')) return;
    if (event.code === 'KeyE' || (event.code === 'Enter' && event.target === document.body)) {
      if (this.focus) this.use(this.focus);
      return;
    }
    if (!KEYS[event.code] && !TURNS[event.code] && event.code !== 'ShiftLeft') return;
    if (event.code.startsWith('Arrow')) event.preventDefault();
    this.keys.add(event.code);
  }

  grab(event) {
    if (event.button) return;
    this.held = { x: event.clientX, y: event.clientY, far: 0 };
    this.canvas.setPointerCapture(event.pointerId);
  }

  drag(event) {
    const bounds = this.canvas.getBoundingClientRect();
    this.pointer = event.pointerType === 'mouse' ? new THREE.Vector2(((event.clientX - bounds.left) / bounds.width) * 2 - 1, 1 - ((event.clientY - bounds.top) / bounds.height) * 2) : null;
    if (!this.held || this.busy) return;
    const [x, y] = [event.clientX - this.held.x, event.clientY - this.held.y];
    this.held.far += Math.abs(x) + Math.abs(y);
    Object.assign(this.held, { x: event.clientX, y: event.clientY });
    if (this.held.far < 6) return;
    if (this.path?.look) this.path.done(false);
    this.yaw += x * 0.0042;
    this.pitch = THREE.MathUtils.clamp(this.pitch + y * 0.0036, -1.25, 1.25);
  }

  drop(event) {
    const { held } = this;
    this.held = null;
    if (!held || held.far > 8 || this.busy || this.paused) return;
    const bounds = this.canvas.getBoundingClientRect();
    const hit = this.pick(new THREE.Vector2(((event.clientX - bounds.left) / bounds.width) * 2 - 1, 1 - ((event.clientY - bounds.top) / bounds.height) * 2));
    if (hit?.act) this.use(hit.act);
    else if (hit?.floor) this.walk(hit.floor.setY(EYE));
  }

  pick(spot) {
    this.ray.setFromCamera(spot, this.camera);
    for (const { object, point } of this.ray.intersectObject(this.place.root, true)) {
      for (let node = object; node && node !== this.place.root; node = node.parent) {
        const act = this.place.acts.find((entry) => entry.object === node && (!entry.enabled || entry.enabled()));
        if (act) return { act };
      }
      if (object.userData.floor) return { floor: point.clone() };
      return null;
    }
    return null;
  }

  async use(act) {
    if (this.busy || this.paused) return;
    if (await this.walk(act.stand, act.look)) this.events.onAct(act.run, act);
  }

  /** Open a door and walk through it. */
  async pass(act) {
    this.busy = true;
    if (act.swing) await this.tween(0.75, (part) => act.swing(THREE.MathUtils.smootherstep(part, 0, 1)));
    if (act.through) await this.walk(act.through, act.through.clone().add(act.through.clone().sub(act.stand)), { free: true });
  }

  /** Tell the page what is under the pointer, or straight ahead when nothing is. */
  notice() {
    if (this.paused || this.busy) return this.setHover(null);
    const hit = this.pointer && !this.held ? this.pick(this.pointer)?.act : null;
    this.canvas.style.cursor = hit ? 'pointer' : this.held ? 'grabbing' : 'grab';
    if (hit) return this.setHover(hit);
    const ahead = new THREE.Vector3(0, 0, -1).applyEuler(this.camera.rotation);
    let [best, least] = [null, 0.5];
    const spot = new THREE.Vector3();
    for (const act of this.place.acts) {
      if (act.enabled && !act.enabled()) continue;
      act.object.getWorldPosition(spot);
      if (!act.thing) spot.copy(act.look);
      spot.sub(this.camera.position);
      const far = spot.length();
      const angle = ahead.angleTo(spot);
      if (far < (act.reach || 4.2) && angle < least) [best, least] = [act, angle];
    }
    return this.setHover(best);
  }

  setHover(act) {
    if (this.focus === act) return;
    this.focus = act;
    this.events.onFocus(act ? act.label : null);
  }

  /** The thing in focus lifts off its shelf a little. */
  animateThing(delta) {
    for (const act of this.place.acts) {
      if (!act.thing) continue;
      const goal = act === this.focus ? 1 : 0;
      const lift = act.lift || 0;
      if (!goal && lift < 0.002) continue;
      act.lift = lift + (goal - lift) * Math.min(1, delta * 9);
      act.thing.position.y = act.lift * 0.035;
      act.thing.position.z = act.lift * 0.05;
      act.thing.scale.setScalar(1 + act.lift * 0.1);
      act.thing.rotation.y = this.still ? 0 : Math.sin(this.time * 1.6) * 0.22 * act.lift;
    }
  }
}
