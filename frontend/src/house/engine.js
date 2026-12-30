import * as THREE from 'three';
import { breather, canPoint, join, upload } from './merge';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createKit, release } from './kit';
import { attach, buildPassage, cornersBetween, placeIn } from './passage';
import { buildWalker } from './walker';

const EYE = 1.62;
const BODY = 0.3;
const KEYS = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], KeyD: [1, 0] };
const TURNS = { ArrowLeft: 1, ArrowRight: -1 };
const HOLD = 0.28; // seconds of pressing before it means "walk"
const [AISLE, DOORWAY] = [0.45, 0.24]; // how far from the middle of a passage, and of its doors, there is room for you
const STRIDE = 5.2; // how fast a stride turns over, per metre
export const nameOf = (act) => (typeof act.label === 'function' ? act.label() : act.label);
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Walking, looking, using things and moving between places. Knows nothing about vaults or files. */
export class House {
  constructor(canvas, { library, night, still, plain, sound, onAct, onFocus, onVeil, onMove }) {
    this.canvas = canvas;
    this.still = still; // someone who asked their device for less motion
    this.eased = plain; // a large screen with little behind it, such as a TV, starts with the plainer picture
    this.sound = sound;
    this.events = { onAct, onFocus, onVeil, onMove };
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.finest);
    this.frames = [];
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = night ? 1.05 : 0.92;

    this.camera = new THREE.PerspectiveCamera(62, 1, 0.05, 220);
    this.camera.rotation.order = 'YXZ';
    this.scout = this.camera.clone(); // looks into the next place while you walk towards it
    this.ahead = null;
    this.eye = new THREE.Vector3(0, EYE, 0); // where you are; the camera may hang back from it
    this.zoom = 0; // 0 is your own eyes, 1 is far behind you, -1 is looking closer
    this.arm = 0;
    this.touches = new Map();
    this.kit = createKit(night, library);
    this.kit.arrived = () => !this.gone && this.refreshShadows();
    this.walker = buildWalker(this.kit);
    this.maker = new THREE.PMREMGenerator(this.renderer);
    const studio = new RoomEnvironment();
    this.surroundings = this.maker.fromScene(studio, 0.04);
    studio.dispose();

    this.yaw = 0;
    this.pitch = 0;
    this.keys = new Set();
    this.tweens = new Set();
    this.ray = new THREE.Raycaster();
    canPoint(this.ray);
    this.pointer = null;
    this.paused = false; // while a dialog is open
    this.busy = false; // while moving between places
    this.stride = 0;
    this.time = 0;

    this.stop = new AbortController();
    const listen = (target, name, run) => target.addEventListener(name, run, { signal: this.stop.signal });
    listen(window, 'keydown', (event) => this.press(event));
    listen(window, 'keyup', (event) => this.keys.delete(event.code));
    listen(window, 'blur', () => this.keys.clear());
    listen(canvas, 'pointerdown', (event) => this.grab(event));
    listen(canvas, 'pointermove', (event) => this.drag(event));
    listen(canvas, 'pointerup', (event) => this.drop(event));
    listen(canvas, 'pointercancel', (event) => {
      this.touches.delete(event.pointerId);
      this.held = null;
    });
    listen(canvas, 'contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('wheel', (event) => this.scroll(event), { signal: this.stop.signal, passive: false });
    // Safari reports a trackpad pinch in its own way.
    listen(canvas, 'gesturestart', (event) => {
      event.preventDefault();
      this.pinch = event.scale;
    });
    listen(canvas, 'gesturechange', (event) => {
      event.preventDefault();
      if (!this.touches.size) this.zoomBy((this.pinch - event.scale) * 0.9);
      this.pinch = event.scale;
    });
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
    this.leave();
    this.walker.root.removeFromParent();
    release(this.walker.root, this.kit);
    this.kit.dispose();
    this.surroundings.dispose();
    this.maker.dispose();
    this.renderer.dispose();
  }

  resize() {
    const { clientWidth: width, clientHeight: height } = this.canvas.parentElement || {};
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.lens = width < height ? 76 : 62;
    this.camera.updateProjectionMatrix();
  }

  // --- Places ---

  /** Build a place in a scene of its own and send all of it to the graphics card, before anyone sees it. */
  async prepare(build) {
    const place = build(this.kit);
    const rest = breather();
    for (const piece of place.later || []) {
      piece();
      await rest();
    }
    // Give the furniture a moment to arrive, so it is standing there when the door opens.
    await Promise.race([this.kit.arrivals(), new Promise((done) => setTimeout(done, 3500))]);
    if (this.gone) return place;
    await join(place.root, place.acts.flatMap(({ leaf, thing, hide = [] }) => [leaf, thing, ...hide]).filter(Boolean), rest);
    place.lamps?.();
    await upload(this.renderer, place.root, rest);
    if (this.gone) return place;
    const scene = new THREE.Scene();
    scene.environment = this.surroundings.texture;
    scene.environmentIntensity = this.kit.night ? 0.24 : 0.5;
    scene.background = new THREE.Color(this.kit.night ? '#0d1424' : '#eef3f5');
    scene.fog = place.fog ? new THREE.Fog(...place.fog) : null;
    scene.add(place.root);
    place.scene = scene;
    this.walker.root.visible = true;
    const walker = this.walker.root.clone();
    scene.add(walker); // so the first zoom out has nothing left to load
    const camera = this.camera.clone();
    await Promise.race([this.renderer.compileAsync(scene, camera), new Promise((done) => setTimeout(done, 4000))]);
    if (this.gone) return place;
    const culled = [];
    scene.traverse((node) => {
      if (!node.frustumCulled) return;
      node.frustumCulled = false;
      culled.push(node);
    });
    this.refreshShadows();
    this.renderer.render(scene, camera);
    walker.removeFromParent();
    for (const node of culled) node.frustumCulled = true;
    this.reflect(place);
    this.kit.arrivals().then(() => this.reflect(place)); // again, once the last of the furniture is in
    this.refreshShadows();
    if (this.place) this.render(); // in the same frame, so the room above never reaches the screen
    return place;
  }

  /** Photograph the room from its middle, so that polished things show the room they are in. */
  reflect(place) {
    if (this.gone || place.gone) return;
    const { scene, heart = new THREE.Vector3(0, 1.5, 0) } = place;
    const walker = this.walker.root;
    // Neither you nor the lamps: a lamp this close would flood everything that shines.
    const away = [walker];
    place.root.traverse((node) => node.userData.lamp && away.push(node));
    const shown = away.map((node) => node.visible);
    for (const node of away) node.visible = false;
    scene.environment = this.surroundings.texture;
    scene.environmentIntensity = this.kit.night ? 0.24 : 0.5;
    const made = this.maker.fromScene(scene, 0, 0.1, 200, { size: 256, position: heart });
    away.forEach((node, index) => { node.visible = shown[index]; });
    place.reflections?.dispose();
    place.reflections = made;
    scene.environment = made.texture;
    scene.environmentIntensity = this.kit.night ? 0.55 : 0.6;
  }

  /** Free a place nobody is in any more. */
  discard(place) {
    place.gone = true;
    place.reflections?.dispose();
    release(place.root, this.kit);
  }

  /** Take down where we are, any passage out of it, and the room at its other end. */
  leave() {
    const { passage, place } = this;
    this.ahead = null;
    if (passage) {
      this.passage = null;
      passage.root.removeFromParent();
      release(passage.root, this.kit);
      for (const { place: room } of passage.rooms) if (room !== place) this.discard(room);
    }
    if (!place) return;
    this.discard(place);
    this.place = null;
  }

  settle(place) {
    this.place = place;
    place.scene.add(this.walker.root);
    this.arm = 0;
    this.sound.setAir(place.air);
    this.focus = null;
    this.events.onFocus(null);
    this.seat = null;
    place.lamps?.();
    place.tick(0, this.time, this.eye);
    this.refreshShadows();
  }

  /** Appear somewhere, without walking there. */
  async enter(build, spawn = 'start', { veiled = true, spot } = {}) {
    const trip = this.begin();
    if (veiled) await this.veil(true);
    const place = this.gone || trip !== this.trip ? null : await this.prepare(build);
    if (!place) return false;
    if (this.gone || trip !== this.trip) {
      this.discard(place);
      return false;
    }
    this.leave();
    const { point, look } = place.spawns[spawn] || place.spawns.start;
    this.eye.copy(point);
    [this.yaw, this.pitch] = this.aim(point, look);
    this.settle(place);
    // Back where someone stood last time, unless something stands there now
    if (spot && !this.blocked(spot.x, spot.z)) {
      this.eye.set(spot.x, EYE, spot.z);
      [this.yaw, this.pitch] = [spot.yaw, 0];
    } else if (spot && place.within?.(spot.x, spot.z)) this.appear('hall');
    this.render();
    if (veiled) await this.veil(false);
    if (trip === this.trip) this.busy = false;
    return true;
  }

  /** Be somewhere else in the same place, at once. */
  appear(spawn) {
    if (this.passage) this.close(this.passage.host);
    const { point, look } = this.place.spawns[spawn];
    this.path?.done(false);
    this.rise();
    this.eye.copy(point);
    [this.yaw, this.pitch] = this.aim(point, look);
  }

  /** Only the newest journey counts: a later one, such as the vault locking itself, replaces it. */
  begin() {
    this.busy = true;
    this.path?.done(false);
    this.trip = Symbol('trip');
    return this.trip;
  }

  /**
   * Go through a door and along the passage behind it. `end` is the end it is entered at: 0 for the outer room, 1 for the
   * inner one. While it stands there both rooms do, so it can be walked freely, and back again.
   * `onArrive` hears which end's room someone is in, every time that changes.
   */
  async pass(act, build, { from = 'start', route, near, far, end, onOpen, onArrive }) {
    if (this.still) {
      const entered = await this.enter(build, from);
      if (entered) onArrive(1 - end);
      return;
    }
    const trip = this.begin();
    if (this.passage) this.close(this.passage.rooms.findIndex(({ place }) => place === this.place));
    const next = await this.prepare(build);
    const over = () => this.gone || trip !== this.trip;
    if (over()) {
      this.discard(next);
      return;
    }
    const passage = buildPassage(this.kit, route, { round: act.round, near, far });
    await join(passage.root, passage.portals);
    if (over()) {
      release(passage.root, this.kit);
      this.discard(next);
      return;
    }
    const arrival = next.acts.find((entry) => entry.door && entry.from === from) || next.acts.find((entry) => entry.door && entry.from === 'start');
    const already = act.isOpen?.();
    const rooms = [{ place: this.place, act, spawn: act.from }, { place: next, act: arrival, spawn: from }];
    if (end) rooms.reverse();
    rooms.forEach((room, index) => {
      attach(passage.root, passage, room.act.door, index);
      room.matrix = passage.root.matrix.clone();
      // What is usually behind these doors makes way for the real thing
      room.away = [...(room.act.hide || []), room.act.beyond?.()].filter((part) => part?.visible);
      for (const part of room.away) part.visible = false;
    });
    Object.assign(passage, { rooms, act, onArrive, surface: act.round ? 'metal' : 'rug', inside: false });
    this.passage = passage;
    this.host(end);
    this.refreshShadows();

    onOpen();
    if (act.slow) this.sound.vault();
    else if (!already) this.sound.door();
    if (act.swing && !already) await this.tween(act.slow || 0.7, (part) => act.swing(THREE.MathUtils.smootherstep(part, 0, 1)));
    if (over()) return;
    this.busy = false;
    this.stroll(1 - end);
  }

  /** Put the passage in the room at one of its ends. That is the room you are in, as far as anything can tell. */
  host(end) {
    const { passage } = this;
    const { place, matrix } = passage.rooms[end];
    const other = passage.rooms[1 - end];
    passage.host = end;
    passage.portals.forEach((portal, index) => { portal.visible = index !== end; });
    matrix.decompose(passage.root.position, passage.root.quaternion, passage.root.scale);
    place.scene.add(passage.root);
    passage.root.updateMatrixWorld(true);
    this.ahead = { next: other.place, across: other.matrix.clone().multiply(matrix.clone().invert()), portal: passage.portals[1 - end] };
  }

  /** Walk on to an end of the passage and out into the room there. */
  async stroll(end) {
    const { passage } = this;
    const { along } = this.inPassage();
    const { root, total, ends } = passage;
    const { point, look } = passage.rooms[end].place.spawns[passage.rooms[end].spawn] || passage.rooms[end].place.spawns.start;
    // Everything in the room you are in now, though the last of it may be in the other
    const across = passage.host === end ? new THREE.Matrix4() : this.ahead.across.clone().invert();
    const out = new THREE.Vector3(ends[end].at[0], 0, ends[end].at[1]);
    const points = [...cornersBetween(passage, Math.max(0, Math.min(total, along)), end ? total : 0), out].map((spot) => root.localToWorld(spot).setY(EYE));
    points.push(point.clone().applyMatrix4(across).setY(EYE));
    return this.walk(points.at(-1), look.clone().applyMatrix4(across), { free: true, along: points });
  }

  /** Where you are in the passage, if there is one. */
  inPassage() {
    const { passage, eye } = this;
    if (!passage) return null;
    const { x, z } = passage.root.worldToLocal(eye.clone());
    return { ...placeIn(passage, { x, z }), x, z };
  }

  /** On every step: half way the room behind makes way for the one ahead, and once you are out the passage is done with. */
  advance() {
    const { passage } = this;
    if (!passage || this.busy) return;
    const { along } = this.inPassage();
    const { total } = passage;
    if (along > 0.1 && along < total - 0.1) passage.inside = true;
    if (!passage.inside) return;
    const end = along > total / 2 + (passage.host ? -0.2 : 0.2) ? 1 : 0;
    if (end !== passage.host) this.swap(end);
    else if (along < -0.55 || along > total + 0.55) this.close(end);
  }

  swap(end) {
    const { across } = this.ahead;
    const { passage, path } = this;
    const turn = new THREE.Euler().setFromRotationMatrix(across, 'YXZ').y;
    this.eye.applyMatrix4(across);
    this.yaw += turn;
    for (const point of path?.points || []) point.applyMatrix4(across);
    path?.look?.applyMatrix4(across);
    this.host(end);
    this.settle(passage.rooms[end].place);
    passage.onArrive(end);
  }

  /** Someone has come out at one end, so the passage goes, and the room at the other end with it. */
  close(end) {
    const { passage } = this;
    const [here, there] = [passage.rooms[end], passage.rooms[1 - end]];
    this.passage = null;
    this.ahead = null;
    passage.root.removeFromParent();
    release(passage.root, this.kit);
    for (const part of here.away) part.visible = true;
    this.discard(there.place);
    // Back where they came from: the door they opened stays open, or falls shut if it is one that does
    if (here.act === passage.act) {
      if (here.act.standOpen) here.act.standOpen();
      else if (here.act.swing) this.tween(1.2, (part) => here.act.swing(1 - THREE.MathUtils.smootherstep(part, 0, 1)));
    }
    this.refreshShadows();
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
    map.anisotropy = 16;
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

  /** Where someone is: in the room, or in a passage, and then as the passage itself measures it. */
  where() {
    const { eye, yaw, passage } = this;
    const spot = this.inPassage();
    if (spot && spot.along > 0 && spot.along < passage.total) return { passage: true, x: spot.x, z: spot.z, yaw: wrap(yaw - passage.root.rotation.y) };
    return { x: eye.x, z: eye.z, yaw: wrap(yaw) };
  }

  /** Sit down somewhere, until someone starts to walk again. */
  async sit(seat) {
    if (!(await this.walk(seat.front, seat.at)) || !(await this.walk(seat.at, seat.look, { free: true }))) return;
    this.seat = seat;
    if (seat.taken) seat.taken(true);
  }

  rise() {
    this.seat?.taken?.(false);
    this.seat = null;
  }

  /** After the lamps went on or off. */
  relight() {
    this.reflect(this.place);
    this.refreshShadows();
  }

  /** Walk to a point and end up looking at another. Resolves false if something interrupts it. */
  walk(point, look = null, { free = false, steady = false, along = null } = {}) {
    this.path?.done(false);
    const start = this.eye;
    const points = along || (free ? [point] : this.place.route?.(start, point) || [point]);
    if (this.still) {
      this.eye.set(point.x, point.y || EYE, point.z);
      if (look) [this.yaw, this.pitch] = this.aim(this.eye, look);
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const path = { points: points.map((entry) => entry.clone()), look: look?.clone(), free, steady, onward: Boolean(along), stuck: 0, height: look ? point.y : EYE };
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
    const { passage } = this;
    if (passage) {
      const { along, aside } = placeIn(passage, passage.root.worldToLocal(new THREE.Vector3(x, 0, z)));
      const door = along < 0.35 || along > passage.total - 0.35;
      if (along > -0.75 && along < passage.total + 0.75 && Math.abs(aside) < (door ? DOORWAY : AISLE)) return false;
      if (this.where().passage) return true;
    }
    const [left, right, near, far] = this.place.bounds;
    if (x < left + BODY || x > right - BODY || z < near + BODY || z > far - BODY) return true;
    const hits = ([a, b, c, d]) => x > a - BODY && x < b + BODY && z > c - BODY && z < d + BODY;
    return this.place.blocks.some(hits) || Boolean(this.place.gate && hits(this.place.gate));
  }

  step(x, z, free) {
    const spot = this.eye;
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
    const eye = this.eye;
    if (free && !this.path?.steady) {
      let [side, ahead] = [0, this.marching(delta) ? 1 : 0];
      for (const key of this.keys) {
        side += KEYS[key]?.[0] || 0;
        ahead += KEYS[key]?.[1] || 0;
        this.yaw += (TURNS[key] || 0) * delta * 1.9;
      }
      // Whoever just keeps going ahead is taken round the corners of a passage
      if ((side || ahead) && !(this.path?.onward && !side && ahead > 0)) {
        this.path?.done(false);
        const pace = ((this.keys.has('ShiftLeft') ? 5.2 : 3) * delta) / Math.hypot(side, ahead);
        moved = this.step((Math.cos(this.yaw) * side - Math.sin(this.yaw) * ahead) * pace, (-Math.sin(this.yaw) * side - Math.cos(this.yaw) * ahead) * pace);
        this.pushDoor((Math.cos(this.yaw) * side - Math.sin(this.yaw) * ahead) * pace, (-Math.sin(this.yaw) * side - Math.cos(this.yaw) * ahead) * pace);
      }
    }
    if (this.path) moved = this.follow(this.path, delta);
    if (moved && this.seat) this.rise();
    this.advance();
    this.tread(moved);

    const height = this.path ? this.path.height : moved ? EYE : null;
    if (height) this.level = height;
    this.stride += moved;
    const bob = this.still || !moved ? 0 : Math.sin(this.stride * STRIDE) * 0.022;
    eye.y += ((this.level || EYE) + bob - eye.y) * Math.min(1, delta * 7);

    this.kit.library.sway.value = this.time;
    if (this.place.tick(delta, this.time, eye)) this.refreshShadows();
    this.hangBack(delta, moved);
    this.sound.tick(this.time);
    this.animateThing(delta);
    if (this.time - (this.looked || 0) > 0.09) {
      this.looked = this.time;
      this.notice();
    }
    this.events.onMove?.(this);
    this.render();
  }

  follow(path, delta) {
    const eye = this.eye;
    const goal = path.points[0];
    const [x, z] = [goal.x - eye.x, goal.z - eye.z];
    const left = Math.hypot(x, z);
    const total = path.points.length > 1 ? 9 : left;
    // A long passage is walked a little faster, picking up speed and slowing down again
    let speed = THREE.MathUtils.clamp(total * 2.4, 0.7, 3.6);
    if (path.onward) {
      const rest = path.points.reduce((sum, point, index) => sum + point.distanceTo(index ? path.points[index - 1] : eye), 0);
      path.whole ||= rest;
      const most = THREE.MathUtils.clamp(path.whole / 5, 2.7, 6);
      path.speed = Math.min(most, (path.speed || 1.2) + delta * 3.5);
      speed = Math.min(path.speed, Math.max(0.7, rest * 2.2));
    }
    const pace = Math.min(left, delta * speed);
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
      else if (left < (path.onward ? 0.42 : 0.25) && !last) path.points.shift();
    } else if (left < 0.06) {
      path.points.shift();
      if (!path.points.length) path.done(true);
    }
    return moved;
  }

  render() {
    const { x, y, z } = this.eye;
    const lean = Math.min(1, this.arm / 3);
    this.camera.rotation.set(this.pitch - lean * 0.12, this.yaw, 0);
    const [backX, up, backZ] = this.behind();
    this.camera.position.set(x + backX * this.arm, y + up * this.arm, z + backZ * this.arm);
    if (this.seat?.sway) this.camera.position.add(this.seat.sway());
    this.place.view?.(this.camera.position);
    const fov = this.lens * (1 + Math.min(0, this.zoom) * 0.55);
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    if (this.ahead && this.throughOpening()) this.renderAhead();
    else this.renderer.render(this.place.scene, this.camera);
  }

  /**
   * In a passage, before the place behind has gone: draw the place ahead first, as seen from where you
   * will be in it, then this one on top. The passage leaves its far opening clear, so the two join up there.
   */
  renderAhead() {
    const { renderer, camera, place, scout } = this;
    const { next, across } = this.ahead;
    camera.updateMatrixWorld();
    scout.projectionMatrix.copy(camera.projectionMatrix);
    scout.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    scout.matrix.multiplyMatrices(across, camera.matrixWorld).decompose(scout.position, scout.quaternion, scout.scale);
    next.view?.(scout.position);
    const { needsUpdate } = renderer.shadowMap;
    // Only the opening shows it, so only that much of it is drawn.
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissor(...this.opening);
    renderer.setScissorTest(true);
    renderer.shadowMap.needsUpdate = !this.ahead.shaded; // nothing moves in there yet
    this.ahead.shaded = true;
    renderer.render(next.scene, scout);
    renderer.setScissorTest(false);
    renderer.shadowMap.needsUpdate = needsUpdate;
    renderer.clearDepth();
    renderer.autoClear = false;
    const { background } = place.scene;
    place.scene.background = null; // a colour here would wipe out what was just drawn
    renderer.render(place.scene, camera);
    place.scene.background = background;
    renderer.autoClear = true;
  }

  /** The part of the screen that the opening into the other room covers. False when it is out of sight, round a corner or behind you. */
  throughOpening() {
    const { renderer, camera, passage } = this;
    const { portal } = this.ahead;
    const { legs, host } = passage;
    const { along } = this.inPassage();
    // Nobody can look round two corners
    if (legs.length > 2 && (host ? along > legs[1].start + legs[1].length : along < legs.at(-2).start)) return false;
    const { width, height, radius = 0 } = portal.geometry.parameters;
    const [across, up] = [width / 2 || radius, height / 2 || radius];
    const { clientWidth, clientHeight } = renderer.domElement;
    const [low, high, corner] = [[1, 1], [-1, -1], new THREE.Vector3()];
    portal.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    let behind = 0;
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      corner.set(x * across, y * up, 0).applyMatrix4(portal.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      if (corner.z > -0.1) {
        behind += 1;
        continue;
      }
      corner.applyMatrix4(camera.projectionMatrix);
      [corner.x, corner.y].forEach((value, axis) => {
        low[axis] = Math.min(low[axis], value);
        high[axis] = Math.max(high[axis], value);
      });
    }
    if (behind === 4) return false;
    if (behind) [low[0], low[1], high[0], high[1]] = [-1, -1, 1, 1]; // beside us already, so it may cover anything
    if (low[0] >= 1 || high[0] <= -1 || low[1] >= 1 || high[1] <= -1) return false;
    const edge = (value, size) => ((Math.min(1, Math.max(-1, value)) + 1) / 2) * size;
    const [left, bottom] = [edge(low[0], clientWidth) - 2, edge(low[1], clientHeight) - 2];
    this.opening = [left, bottom, Math.max(0, edge(high[0], clientWidth) - left + 2), Math.max(0, edge(high[1], clientHeight) - bottom + 2)];
    return true;
  }

  /**
   * How finely to draw: as finely as the screen shows, and finer than that on plain displays, within reason on
   * huge ones. It is the same walking or standing, because a picture that softens as you move looks out of focus.
   */
  get finest() {
    const { clientWidth, clientHeight } = this.renderer.domElement;
    const [least, most] = this.eased ? [1, 1.6] : [1.5, 2];
    return Math.min(Math.max(window.devicePixelRatio, least), most, Math.max(1, Math.sqrt(9e6 / Math.max(1, clientWidth * clientHeight))));
  }

  /**
   * A device that cannot keep up gets a slightly plainer picture, once, for the rest of the visit.
   * Goes by the middle one of many frames, so a stutter while something loads does not count.
   */
  adapt(real) {
    if (this.eased || this.busy) return;
    this.frames.push(real);
    if (this.frames.length < 90) return;
    const typical = this.frames.sort((a, b) => a - b)[this.frames.length >> 1];
    this.frames = [];
    this.eased = typical > 0.04;
    if (!this.eased) return;
    this.renderer.setPixelRatio(this.finest);
    this.resize();
  }

  // --- Your body ---

  /** One footfall for every dip of the head, on whatever is underfoot. */
  tread(moved) {
    const { x, z } = this.eye;
    this.sound.setAirOnce(this.place.airAt?.(this.eye) || this.place.air);
    const step = Math.floor(((this.stride + moved) * STRIDE) / (Math.PI * 2) + 0.25);
    if (moved && step !== this.footfall && this.footfall !== undefined) this.sound.step(this.where().passage ? this.passage.surface : this.place.surface(x, z));
    this.footfall = step;
  }

  behind() {
    const pitch = this.pitch * 0.6;
    return [Math.sin(this.yaw) * Math.cos(pitch), 0.3 - Math.sin(pitch) * 0.8, Math.cos(this.yaw) * Math.cos(pitch)];
  }

  /** Hold the camera behind you, as far as the zoom asks and the walls allow: in at once, out again gently. */
  hangBack(delta, moved) {
    const { x, y, z } = this.eye;
    const wanted = this.busy || this.passage || this.zoom < 0.05 ? 0 : this.zoom * (this.place.reach?.(this.eye) || 4.2);
    const [backX, up, backZ] = this.behind();
    let clear = 0;
    while (clear < wanted && this.place.roomy(x + backX * (clear + 0.12), y + up * (clear + 0.12), z + backZ * (clear + 0.12))) clear += 0.12;
    const goal = Math.min(clear, wanted);
    this.arm += (goal - this.arm) * (this.still ? 1 : Math.min(1, delta * (goal < this.arm ? 14 : 5)));
    const { root } = this.walker;
    root.visible = this.arm > 0.75;
    if (!root.visible) return;
    root.position.set(x, 0, z);
    root.rotation.y = this.yaw;
    this.effort = (this.effort || 0) + ((moved ? 1 : 0) - (this.effort || 0)) * Math.min(1, delta * 9);
    if (this.seat) this.walker.sit();
    else this.walker.pose((this.stride * STRIDE) / 2, this.effort);
  }

  zoomBy(amount) {
    if (this.busy || this.paused) return;
    this.zoom = THREE.MathUtils.clamp(this.zoom + amount, -1, 1);
  }

  /** Two fingers on a trackpad, or a wheel: up and down zooms, sideways looks round. A pinch arrives here too. */
  scroll(event) {
    event.preventDefault();
    const unit = event.deltaMode ? 24 : 1;
    const [x, y] = [event.deltaX, event.deltaY].map((value) => THREE.MathUtils.clamp(value * unit, -90, 90));
    if (event.ctrlKey) this.zoomBy(y / 110);
    else if (Math.abs(x) > Math.abs(y)) {
      if (!this.busy && !this.paused && !this.path?.steady) this.yaw -= x * 0.0028;
    } else this.zoomBy(y / 700);
  }

  fingers() {
    const [first, second] = [...this.touches.values()];
    return second ? Math.hypot(first[0] - second[0], first[1] - second[1]) : 0;
  }

  /** Pressing and holding still walks ahead. After that, moving the finger steers. */
  marching(delta) {
    const { held } = this;
    if (!held) return false;
    if (held.far < 6) held.time += delta;
    if (held.time > HOLD) held.walking = true;
    return Boolean(held.walking);
  }

  /** Walking at a door opens it. Walking past one, or standing by it, does not. */
  pushDoor(x, z) {
    if (this.passage) return;
    const pace = Math.hypot(x, z);
    if (this.spent && this.spent.look.distanceTo(this.eye) > 3.4) this.spent = null;
    for (const act of this.place.acts) {
      if (!act.door || act === this.spent || (act.enabled && !act.enabled())) continue;
      const out = act.stand.clone().sub(act.look).setY(0);
      const reach = out.length() + 0.15;
      out.normalize();
      const from = this.eye.clone().sub(act.look).setY(0);
      const depth = from.dot(out);
      const aside = Math.abs(from.x * out.z - from.z * out.x);
      if (depth < 0 || depth > reach || aside > 0.85 || -(x * out.x + z * out.z) / pace < 0.75) continue;
      this.spent = act;
      this.held = null;
      this.use(act, { steady: true });
      return;
    }
  }

  // --- Using things ---

  press(event) {
    this.sound.wake();
    if (this.paused || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('input, textarea, [role=dialog]')) return;
    if (event.code === 'KeyE' || (event.code === 'Enter' && event.target === document.body)) {
      if (this.focus) this.use(this.focus);
      return;
    }
    if (event.code === 'KeyC') {
      this.useAlso(this.focus);
      return;
    }
    if (!KEYS[event.code] && !TURNS[event.code] && event.code !== 'ShiftLeft') return;
    if (event.code.startsWith('Arrow')) event.preventDefault();
    this.keys.add(event.code);
  }

  grab(event) {
    this.sound.wake();
    if (event.button) return;
    this.touches.set(event.pointerId, [event.clientX, event.clientY]);
    // Two fingers zoom; they neither look nor tap.
    this.held = this.touches.size > 1 ? null : { x: event.clientX, y: event.clientY, far: 0, time: 0 };
    this.spread = this.fingers();
    this.canvas.setPointerCapture(event.pointerId);
  }

  drag(event) {
    if (this.touches.has(event.pointerId)) this.touches.set(event.pointerId, [event.clientX, event.clientY]);
    if (this.touches.size > 1) {
      const spread = this.fingers();
      this.zoomBy((this.spread - spread) / 260);
      this.spread = spread;
      return;
    }
    const bounds = this.canvas.getBoundingClientRect();
    this.pointer = event.pointerType === 'mouse' ? new THREE.Vector2(((event.clientX - bounds.left) / bounds.width) * 2 - 1, 1 - ((event.clientY - bounds.top) / bounds.height) * 2) : null;
    if (!this.held || this.busy) return;
    const [x, y] = [event.clientX - this.held.x, event.clientY - this.held.y];
    this.held.far += Math.abs(x) + Math.abs(y);
    Object.assign(this.held, { x: event.clientX, y: event.clientY });
    if (this.held.far < 6) return;
    if (this.path?.steady) return;
    if (this.path?.look) this.path.done(false);
    this.yaw += x * 0.0042;
    this.pitch = THREE.MathUtils.clamp(this.pitch + y * 0.0036, -1.25, 1.25);
  }

  drop(event) {
    const { held } = this;
    this.touches.delete(event.pointerId);
    this.held = null;
    if (!held || held.walking || held.far > 8 || this.busy || this.paused) return undefined;
    const bounds = this.canvas.getBoundingClientRect();
    const hit = this.pick(new THREE.Vector2(((event.clientX - bounds.left) / bounds.width) * 2 - 1, 1 - ((event.clientY - bounds.top) / bounds.height) * 2));
    if (hit?.act) this.use(hit.act);
    else if (hit?.floor) {
      const { passage } = this;
      const goal = hit.floor.setY(EYE);
      if (!this.where().passage) return void this.walk(goal);
      const { along } = placeIn(passage, passage.root.worldToLocal(goal.clone()));
      this.walk(goal, null, { along: [...cornersBetween(passage, this.inPassage().along, along).map((corner) => passage.root.localToWorld(corner).setY(EYE)), goal] });
    }
    return undefined;
  }

  pick(spot) {
    this.ray.setFromCamera(spot, this.camera);
    if (this.where().passage) {
      const [first] = this.ray.intersectObject(this.passage.root, true);
      return first?.object.userData.floor ? { floor: first.point.clone() } : null;
    }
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

  async use(act, options) {
    if (this.busy || this.paused) return;
    // What is within reach needs no walking up to
    const close = act.near && Math.hypot(act.look.x - this.eye.x, act.look.z - this.eye.z) < act.near;
    if (close || !act.stand || (await this.walk(act.stand, act.look, options))) this.events.onAct(act.run, act);
  }

  /** The other thing that can be done with something, such as closing a door instead of going through it. */
  useAlso(act) {
    const other = act?.also?.();
    if (other && !this.busy && !this.paused) this.events.onAct(other.run, act);
  }

  /** Tell the page what is under the pointer, or straight ahead when nothing is. */
  notice() {
    if (this.paused || this.busy) return this.setHover(null);
    const hit = this.pointer && !this.held ? this.pick(this.pointer)?.act : null;
    this.canvas.style.cursor = hit ? 'pointer' : this.held ? 'grabbing' : 'grab';
    if (hit) return this.setHover(hit);
    if (this.where().passage) return this.setHover(this.path ? null : this.onward());
    const ahead = new THREE.Vector3(0, 0, -1).applyEuler(this.camera.rotation);
    let [best, least] = [null, 0.5];
    const spot = new THREE.Vector3();
    for (const act of this.place.acts) {
      if (act.pointed || (act.enabled && !act.enabled())) continue;
      act.object.getWorldPosition(spot);
      if (!act.thing) spot.copy(act.look);
      spot.sub(this.eye);
      const far = spot.length();
      const angle = ahead.angleTo(spot);
      if (far < (act.reach || 4.2) && angle < least) [best, least] = [act, angle];
    }
    return this.setHover(best);
  }

  /** Standing still in a passage: the way on, to whichever end you are facing. */
  onward() {
    const { passage } = this;
    const { leg } = this.inPassage();
    const end = Math.cos(this.yaw - passage.root.rotation.y - leg.yaw) > 0 ? 1 : 0;
    const { title } = [passage.near, passage.far][end];
    passage.on ||= [0, 1].map((index) => ({ label: `Walk on to ${[passage.near, passage.far][index].title}`, run: { type: 'do', act: () => this.stroll(index) } }));
    return title && passage.on[end];
  }

  setHover(act) {
    const said = act && `${nameOf(act)} ${act.also?.()?.label}`;
    if (this.focus === act && this.said === said) return;
    [this.focus, this.said] = [act, said];
    this.events.onFocus(act);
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
