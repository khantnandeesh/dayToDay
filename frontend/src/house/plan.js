/**
 * The floor plan, in metres, and the only one there is: the 3D rooms and passages are built from it and the map is
 * drawn from it, so what is on the map is what someone walks through.
 *
 * North is up. The hall stands in the middle, and places in the house and the garden are given from there. A room is put
 * down once, as near to the door that leads to it as there is space for, and then stays where it is: people find their
 * way by where things are. Every door has a passage of its own. `way` is the direction someone faces as they walk in.
 */
export const MAX_FILES = 144;
export const MAX_FOLDERS = 40;
const PER_SHELF = 12;
const [CLEAR, SHELF, END] = [3, 2.15, 1.9]; // free floor inside the entrance; the wall a bookcase takes up; what stands at the far end
const [SHORTEST, NEAR, ROOMY] = [9, 5, 24]; // the shortest room, the shortest passage, and from where on a room feels long
const [TURN, CROSS, LONGER, TOO_LONG, FRONT] = [2.5, 9, 0.6, 1.6, 0.6]; // what things cost, next to a metre of passage
const GAP = 2; // between rooms, so that a passage fits
const REACH = 14; // how much longer a room may get to make space for one more door
const SEARCH = 60_000; // steps before giving up on finding a place

export const WAYS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // north, east, south, west

/**
 * What stands where in a folder's room: { side, along } for each door and bookcase, in metres from the entrance.
 * Doors are where the plan put them. Bookcases fill the wall on the right, and later the left, and go round the doors.
 */
export function arrange(room) {
  const { long, doors, files } = room;
  const spots = [];
  for (const side of [1, -1]) {
    for (let along = CLEAR + SHELF / 2; along + SHELF / 2 <= long - END; along += SHELF) {
      if (!doors.some((door) => door.side === side && Math.abs(door.along - along) < SHELF / 2 + 0.72)) spots.push({ side, along, row: Math.round(along), rank: along + (side < 0 ? 7 : 0) });
    }
  }
  const wanted = Math.ceil(Math.min(files, MAX_FILES) / PER_SHELF);
  return { shelves: spots.sort((a, b) => a.rank - b.rank).slice(0, wanted), wanted };
}

const fits = (room) => {
  const { shelves, wanted } = arrange(room);
  return shelves.length >= wanted;
};

/** How long a room has to be for all of its files, and for the doors it will get. */
function lengthFor(room) {
  const coming = room.children.length - room.doors.length;
  const doors = [...room.doors];
  if (!room.long) for (let count = 0; count < coming; count += 1) doors.push({ side: -1, along: CLEAR + 1 + count * 2 });
  let long = Math.max(SHORTEST, room.long || 0, ...doors.map((door) => door.along + 2)) + (room.long ? 0 : room.more);
  while (!fits({ ...room, long, doors })) long += 1;
  return long;
}

// --- The parts that are always there ---

const HALL = { id: 'hall', name: 'Hall', half: 5, long: 9, x: 0, y: 4.5, way: 0 };
const VAULT = { id: 'vault', name: 'Vault', parent: 'hall', half: 3.3, long: 8, cupboards: [], x: 0, y: -9.5, way: 0, path: [[0, -4.5], [0, -9.5]], crossings: [] };
const DRIVE = { x: -10, y: -1, way: 3, path: [[-5, -1], [-10, -1]], crossings: [] };
const KEPT = [[-5, 12, -5, 5], [-10, 13, 5, 18], [-4, 4, -60, -9], [-1, 1, -9, -5]]; // the hall, the garden, the vault however full, the way to it
const EDGE = [-10, 13, 4, 17]; // of the garden

/** The vault grows with what is kept in it: a cupboard on the left, then one on the right, and so on. */
export const vaultOf = (count) => ({
  long: Math.max(8, Math.ceil(Math.ceil(count / 2) * 2.3 + 4.6)),
  cupboards: Array.from({ length: count }, (_, index) => ({ side: index % 2 ? 1 : -1, along: 3.7 + Math.floor(index / 2) * 2.3 })),
});

/** Things in the hall: [x, z], or [x, z, width, depth]. */
export const HALL_HAS = {
  drive: -1, walk: [0, 0.05, 1.9, 8.2], rug: [2.6, 0.5, 3.4, 2.5], sofa: [4.35, 0.5, 1.05, 2.5], table: [2.75, 0.5], chair: [2.1, 2.35], swing: [-2.95, 1.75, 1.6, 0.74],
  pots: [-4.4, -4.08], plants: [[-4.4, 3.8, 1.35], [4.4, 2.75, 1.15]], bowl: [-1.32, 3.85], cabinet: [3.4, -4.23, 1.5, 0.42], niches: [-2.06, 2.06], windows: [[-3.1, 2], [3.1, 2]], side: [0.4, 3], door: 1.5,
};
/** And in the garden, where a tree is { kind, x, z, size }. */
export const GARDEN_HAS = {
  stones: Array.from({ length: 9 }, (_, index) => [Math.sin((index + 1) * 0.9) * 0.2, 6.71 + index * 1.16]),
  lamps: [0, 1, 2, 3].flatMap((post) => [-1.4, 1.4].map((x) => [x, 7.6 + post * 2.4])),
  beds: [[-5.2, -1.35], [1.35, 5.2]], tulsi: [-2.9, 8.95], bench: [4.6, 8.2, -0.35], post: [2.3, 15.9], wall: 16.6, gate: 1.72, ends: 12.91,
  trees: [
    { kind: 'ash', x: -8.6, z: 9.4, size: 1.35 }, { kind: 'oak', x: 9, z: 6.4, size: 1.55 }, { kind: 'oak', x: -12.8, z: 3.4, size: 1.7 },
    { kind: 'ash', x: 11.5, z: 12.2, size: 1.45 }, { kind: 'ash', x: 8.4, z: -6.5, size: 1.7 }, { kind: 'oak', x: -12.5, z: 14.5, size: 1.5 },
    { kind: 'ash', x: -13, z: -7, size: 1.9 }, { kind: 'oak', x: 16, z: -2, size: 1.9 },
  ],
};

// --- From a room to the map and back ---

/** A point in a room, as metres in from its entrance and metres to the right of it, on the map. */
export function spot({ x, y, way }, along, aside) {
  const [dx, dy] = WAYS[way];
  return [x + dx * along - dy * aside, y + dy * along + dx * aside];
}

/** Where someone in a room is on the map, and which way they face, in degrees clockwise from north. */
export const locate = (room, { x, z, yaw }) => [...spot(room, room.long / 2 - z, x), room.way * 90 - (yaw * 180) / Math.PI];

/** The ground a room covers: [left, right, top, bottom]. */
export function outline(room, margin = 0) {
  const [a, b] = [spot(room, -margin, -room.half - margin), spot(room, room.long + margin, room.half + margin)];
  return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
}

const facing = ([ax, ay], [bx, by]) => WAYS.findIndex(([dx, dy]) => dx === Math.sign(bx - ax) && dy === Math.sign(by - ay));

/**
 * The passage to a room, as someone at the door it starts from sees it: it leaves along -z, and x is to the right.
 * `crossings` are how far along it meets another passage, and how far that one can be seen to the left and to the right:
 * up to its next bend, or half way to the next passage it meets.
 */
export function passageTo(room, rooms) {
  const { path, under = false } = room;
  const [start] = path;
  const [dx, dy] = WAYS[facing(start, path[1])];
  const points = path.map(([x, y]) => [-(x - start[0]) * dy + (y - start[1]) * dx, -((x - start[0]) * dx + (y - start[1]) * dy)]);
  let total = 0;
  const crossings = [];
  for (let leg = 1; leg < path.length; leg += 1) {
    const [[ax, ay], [bx, by]] = [path[leg - 1], path[leg]];
    const [wx, wy] = WAYS[facing([ax, ay], [bx, by])];
    const length = Math.abs(bx - ax) + Math.abs(by - ay);
    for (const { at: [x, y], other } of room.crossings) {
      const along = (x - ax) * wx + (y - ay) * wy;
      if (along <= 0 || along >= length || (x - ax) * wy !== (y - ay) * wx) continue;
      const { path: way, crossings: met } = rooms.get(other);
      const end = way.findIndex(([ex, ey], index) => index && (ex - x) * wx + (ey - y) * wy === 0 && (way[index - 1][0] - x) * wx + (way[index - 1][1] - y) * wy === 0 && (ex - x) * (way[index - 1][0] - x) + (ey - y) * (way[index - 1][1] - y) <= 0);
      const sides = [way[end - 1], way[end]].map(([ex, ey]) => (ey - y) * wx - (ex - x) * wy); // to the right is more than 0
      const next = met.filter(({ at: [ex, ey] }) => (ex - x) * wx + (ey - y) * wy === 0).map(({ at: [ex, ey] }) => (ey - y) * wx - (ex - x) * wy);
      const reach = [-1, 1].map((side, index) => Math.min(Math.abs([Math.min(...sides), Math.max(...sides)][index]) + 0.75, ...next.filter((away) => away * side > 0).map((away) => Math.abs(away) / 2)));
      crossings.push({ along: total + along, reach, other });
    }
    total += length;
  }
  return { points, total, crossings, under };
}

/** The ground every passage above it covers, as [left, right, top, bottom] for each of its straight parts. */
export const aisles = (room, half = 0.9) => (!room.path || room.under ? [] : room.path.slice(1).map(([bx, by], index) => {
  const [ax, ay] = room.path[index];
  return [Math.min(ax, bx) - half, Math.max(ax, bx) + half, Math.min(ay, by) - half, Math.max(ay, by) + half];
}));

/** The trees there is still room for, now that the house has grown. */
export function treesOf({ rooms }) {
  const built = [...rooms.values()].flatMap((room) => [outline(room, 0.9), ...aisles(room, 1.6)]);
  return GARDEN_HAS.trees.filter(({ x, z }) => !built.some(([left, right, top, bottom]) => x > left && x < right && z > top && z < bottom));
}

/** The same for someone in the passage: where they are in it, put on the map. */
export function locateIn(room, spotIn) {
  const [[x, y], next] = room.path;
  return locate({ x, y, way: facing([x, y], next), long: 0 }, spotIn);
}

// --- Laying it out ---

const at = (x, y) => (x + 30_000) * 65_536 + y + 30_000;
function every([left, right, top, bottom], test) {
  for (let x = Math.floor(left); x <= Math.ceil(right); x += 1) for (let y = Math.floor(top); y <= Math.ceil(bottom); y += 1) if (!test(at(x, y), x, y)) return false;
  return true;
}
/** Every square metre a passage runs over. */
function squares(path) {
  const all = [path[0]];
  for (let index = 1; index < path.length; index += 1) {
    let [x, y] = path[index - 1];
    const [toX, toY] = path[index];
    while (x !== toX || y !== toY) {
      x += Math.sign(toX - x);
      y += Math.sign(toY - y);
      all.push([x, y]);
    }
  }
  return all;
}

/** Cheapest first. */
class Queue {
  items = [];

  add(item) {
    const { items } = this;
    let index = items.push(item) - 1;
    while (index) {
      const up = (index - 1) >> 1;
      if (items[up].rank <= item.rank) break;
      items[index] = items[up];
      index = up;
    }
    items[index] = item;
  }

  take() {
    const { items } = this;
    const [first, last] = [items[0], items.pop()];
    if (!items.length) return first;
    let index = 0;
    for (;;) {
      let next = index * 2 + 1;
      if (next >= items.length) break;
      if (next + 1 < items.length && items[next + 1].rank < items[next].rank) next += 1;
      if (items[next].rank >= last.rank) break;
      items[index] = items[next];
      index = next;
    }
    items[index] = last;
    return first;
  }
}

/** The ground as it fills up. Everything is kept by square metre. */
class Ground {
  solid = new Set(); // under a room
  lanes = new Map(); // under the middle of a passage: whose, and which way it runs (null at a bend or a crossing)
  beside = new Set(); // so close to a passage that another would run into it
  under = new Set(); // under the middle of a passage that goes below everything else
  spare = new Set(); // before a wall that may get doors, and where a room may grow: better left free

  room(room) {
    every(outline(room), (key) => this.solid.add(key));
  }

  /** The strip before the wall on the left, where doors come first, and the ground a room can grow over. */
  reserve(room) {
    every(outline({ ...room, long: room.long + (room.id === 'drive' ? 18 : 5) }), (key) => this.spare.add(key));
    const [x, y] = spot(room, CLEAR, -room.half - 3);
    every(outline({ ...room, x, y, half: 3, long: room.long }), (key) => this.spare.add(key));
  }

  open(key) {
    return !this.solid.has(key) && !this.beside.has(key);
  }

  /** A passage in the cellar, below everything else. */
  tunnel(path) {
    for (const [x, y] of squares(path)) every([x - 1, x + 1, y - 1, y + 1], (key) => this.under.add(key));
  }

  /** Put down a passage. Gives back where it meets others. */
  lane(id, path) {
    const points = squares(path);
    const met = [];
    points.forEach(([x, y], index) => {
      const [before, after] = [points[index - 1] || points[index], points[index + 1] || points[index]];
      const [level, upright] = [before[1] === after[1], before[0] === after[0]];
      const other = this.lanes.get(at(x, y));
      if (other) met.push({ at: [x, y], other: other.id });
      this.lanes.set(at(x, y), { id, axis: other || level === upright ? null : level ? 1 : 0 });
      every([x - 1, x + 1, y - 1, y + 1], (key) => this.beside.add(key));
    });
    return met;
  }

  /** Straight on over passages that run the other way. Gives back where that comes out, or null where it cannot be. */
  over(x, y, way) {
    const [dx, dy] = WAYS[way];
    const straight = (px, py) => this.lanes.get(at(px, py))?.axis === (way + 1) % 2;
    let met = 0;
    for (let step = 1; step < 16; step += 1) {
      const [px, py] = [x + dx * step, y + dy * step];
      const key = at(px, py);
      if (this.solid.has(key)) return null;
      if (!this.beside.has(key)) return met ? { x: px, y: py, far: step, met } : null;
      if (this.lanes.has(key)) {
        if (!straight(px, py) || !straight(px + dy, py + dx) || !straight(px - dy, py - dx)) return null;
        met += 1;
      } else if (this.lanes.has(at(px + dy, py + dx)) || this.lanes.has(at(px - dy, py - dx))) return null;
    }
    return null;
  }
}

/**
 * `list` is every folder as { id, name, parent, files }, oldest first. `saved` is what this gave back as `plots` before.
 * Gives back the rooms by id, each with its doors and the way to it.
 */
export async function drawPlan(list, saved = [], rest = async () => {}, more = new Map(), retries = 0) {
  const known = new Map(list.map((entry) => [entry.id, { ...entry, half: 3, children: [], doors: [], crossings: [], more: more.get(entry.id) || 0 }]));
  for (const entry of known.values()) if (entry.id !== 'drive' && known.get(entry.parent)?.children.length < MAX_FOLDERS) known.get(entry.parent).children.push(entry.id);
  const rooms = new Map([['hall', { ...HALL }], ['vault', { ...VAULT, crossings: [] }]]);
  const ground = new Ground();
  for (const area of KEPT) every(area, (key) => ground.solid.add(key));

  const doorOf = ({ path: [[x, y]], id }, parent) => {
    const [dx, dy] = WAYS[parent.way];
    return { id, side: Math.sign(-(x - parent.x) * dy + (y - parent.y) * dx), along: (x - parent.x) * dx + (y - parent.y) * dy };
  };
  const settle = (room) => {
    rooms.set(room.id, room);
    if (room.under) return void ground.tunnel(room.path);
    for (const { at: place, other } of ground.lane(room.id, room.path)) {
      room.crossings.push({ at: place, other });
      rooms.get(other)?.crossings.push({ at: place, other: room.id });
    }
    return undefined;
  };
  /** Whether a room could reach this far, with a little ground left around it. */
  const ahead = (room, along) => {
    const [x, y] = spot(room, along, 0);
    return every(outline({ ...room, x, y, long: 1 }), (key) => !ground.solid.has(key) && !ground.beside.has(key));
  };
  /** Make a room longer, as far as there is space. */
  const grow = (room, wanted) => {
    while (room.long < wanted) {
      if (!ahead(room, room.long + 1)) break;
      room.long += 1;
      ground.room(room);
    }
  };

  // What is there already stays: rooms, doors and passages. A folder that has moved to another one starts afresh.
  const drive = known.get('drive');
  if (drive) {
    Object.assign(drive, DRIVE, { crossings: [], long: saved.find((entry) => entry.id === 'drive' && entry.path)?.long || lengthFor(drive) });
    ground.room(drive);
    settle(drive);
  }
  const waiting = saved.filter(({ id, parent, path }) => id !== 'drive' && path?.length > 1 && known.get(id)?.parent === parent);
  for (let left = Infinity; waiting.length && waiting.length < left;) {
    left = waiting.length;
    for (const plot of waiting.splice(0)) {
      const { id, parent, x, y, way, long, path, under } = plot;
      if (rooms.has(id)) continue;
      if (!rooms.has(parent)) {
        waiting.push(plot);
        continue;
      }
      const room = Object.assign(known.get(id), { x, y, way, long, path, under });
      const door = doorOf(room, rooms.get(parent));
      if (!every(outline(room), (key) => !ground.solid.has(key)) || !door.side || door.along >= rooms.get(parent).long) continue;
      rooms.get(parent).doors.push(door);
      ground.room(room);
      settle(room);
    }
  }
  const order = [...rooms.values()].filter((room) => room.parent && room.id !== 'vault');
  for (const room of order) {
    grow(room, lengthFor(room));
    ground.reserve(room);
  }

  /** Every spot on the walls of a room that could take one more door, and what it costs to have it there. */
  const doorways = (room) => {
    const found = [];
    for (let along = CLEAR + 1; along <= room.long + REACH; along += 1) {
      const longer = Math.max(0, along + 2 - room.long);
      if (longer && !ahead(room, along + 2)) break;
      for (const side of [-1, 1]) {
        // The wall on the right is for files, unless nothing else is left
        if (room.doors.some((door) => door.side === side && Math.abs(door.along - along) < 2)) continue;
        if (!fits({ ...room, long: room.long + longer, doors: [...room.doors, { side, along }] })) continue;
        const from = spot(room, along, side * room.half);
        found.push({ x: from[0], y: from[1], facing: (room.way + (side < 0 ? 3 : 1)) % 4, cost: longer * LONGER + Math.max(0, along + 2 - Math.max(ROOMY, room.long)) * TOO_LONG + (side > 0 && room.files ? 9 : side > 0 ? 1 : 0), run: 0, steps: 0, before: null, along, side });
      }
    }
    return found;
  };

  /** Spread out from every possible door at once, cheapest way first, until no better place can turn up. */
  const explore = (entry, parent, under = 0) => {
    const [queue, best] = [new Queue(), new Map()];
    let [found, least] = [null, Infinity];
    const push = (step) => {
      step.key = at(step.x, step.y) * 8 + step.facing * 2 + (step.run > 1 ? 1 : 0);
      if (best.get(step.key) <= step.cost) return;
      best.set(step.key, step.cost);
      step.rank = step.cost;
      queue.add(step);
    };
    const go = (before, facing) => {
      const [dx, dy] = WAYS[facing];
      const [x, y] = [before.x + dx, before.y + dy];
      const straight = facing === before.facing;
      const cost = before.cost + 1 + (straight ? 0 : TURN);
      const key = at(x, y);
      if (under > 1 || (under ? !ground.under.has(key) : ground.open(key))) {
        push({ x, y, facing, cost: cost + (ground.spare.has(key) && before.steps > 4 ? FRONT : 0), run: straight ? Math.min(2, before.run + 1) : 1, steps: before.steps + 1, before });
        return;
      }
      const over = straight && !under && ground.over(before.x, before.y, facing);
      if (over) push({ x: over.x, y: over.y, facing, cost: cost + over.far - 1 + CROSS * over.met, run: 2, steps: before.steps + over.far, before });
    };
    const corners = ([left, right, top, bottom]) => [[left, top], [right, top], [left, bottom], [right, bottom]].some(([x, y]) => ground.solid.has(at(x, y)));
    const price = (step) => {
      if (step.steps < NEAR - 1) return null;
      const [dx, dy] = WAYS[step.facing];
      const room = { ...entry, x: step.x + dx, y: step.y + dy, way: step.facing };
      const area = outline(room);
      if (corners(outline(room, GAP)) || !every(outline(room, GAP), (key) => !ground.solid.has(key)) || !every(area, (key) => !ground.beside.has(key))) return null;
      let first = step;
      while (first.before) first = first.before;
      // Its own parent may grow to reach the new door. Neither that nor the new room may end up on top of the passage.
      const grown = outline({ ...parent, long: Math.max(parent.long, first.along + 2) });
      if (area[0] <= grown[1] + 1 && area[1] >= grown[0] - 1 && area[2] <= grown[3] + 1 && area[3] >= grown[2] - 1) return null;
      for (let before = step; before.before; before = before.before) {
        for (const near of [area, grown]) if (before.x > near[0] - 1 && before.x < near[1] + 1 && before.y > near[2] - 1 && before.y < near[3] + 1) return null;
      }
      let taken = 0;
      every(area, (key) => { taken += ground.spare.has(key) ? 1 : 0; return true; });
      return { cost: taken * 0.09, room: under ? { ...room, under: true } : room, first };
    };
    for (const door of doorways(parent)) go(door, door.facing);
    for (let count = 0; queue.items.length && count < SEARCH; count += 1) {
      const step = queue.take();
      if (step.cost >= least) break;
      if (step.cost > best.get(step.key)) continue;
      const end = price(step);
      if (end && step.cost + end.cost < least) [found, least] = [{ step, ...end }, step.cost + end.cost];
      go(step, step.facing);
      if (step.run > 1) for (const turn of [1, 3]) go(step, (step.facing + turn) % 4);
    }
    return found;
  };

  // New ones, oldest first, each after the room it is in
  const queue = drive ? ['drive'] : [];
  const full = new Set();
  for (const id of queue) {
    for (const child of known.get(id).children) {
      queue.push(child);
      if (rooms.has(child) || !rooms.has(id)) continue;
      const parent = rooms.get(id);
      const entry = known.get(child);
      entry.long = lengthFor(entry);
      const found = explore(entry, parent) || explore(entry, parent, 1) || explore(entry, parent, 2);
      if (found) {
        const { room, first, step: last } = found;
        const points = [[room.x, room.y]];
        for (let step = last; step; step = step.before) points.push([step.x, step.y]);
        points.reverse();
        // Only the corners matter
        room.path = points.filter(([x, y], index) => {
          const [before, after] = [points[index - 1], points[index + 1]];
          return !before || !after || (after[0] - x) * (y - before[1]) !== (after[1] - y) * (x - before[0]);
        });
        grow(parent, first.along + 2);
        parent.doors.push({ id: child, side: first.side, along: first.along });
        ground.room(room);
        settle(room);
        ground.reserve(room);
        ground.reserve(parent);
        order.push(room);
      } else full.add(id);
      await rest();
    }
  }

  // A room that is hemmed in and cannot have one more door gets a better place, and what is behind it comes along
  if (full.size && retries < 4) {
    for (const id of full) more.set(id, (more.get(id) || 0) + 6);
    const behind = (id) => Boolean(id) && (full.has(id) || behind(known.get(id)?.parent));
    return drawPlan(list, order.filter((room) => !behind(room.id)), rest, more, retries + 1);
  }

  const all = [...rooms.values()].flatMap((room) => [outline(room), ...(room.path || []).map(([x, y]) => [x, x, y, y])]);
  const most = (pick, index, start) => all.reduce((value, area) => pick(value, area[index]), start);
  return {
    rooms,
    bounds: [most(Math.min, 0, EDGE[0]) - 3, most(Math.max, 1, EDGE[1]) + 7, most(Math.min, 2, -22) - 3, most(Math.max, 3, EDGE[3]) + 2],
    plots: order.map(({ id, parent, x, y, way, long, path, under }) => ({ id, parent, x, y, way, long, path, ...(under && { under }) })),
  };
}
