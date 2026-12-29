/**
 * The floor plan. A room is put on the map once, as near to the door that leads to it as there is space for, and
 * then stays there for good: people find their way by where things are. Only its corridor is worked out again.
 *
 * One unit is about a metre. `way` is the direction someone faces as they walk in.
 */
export const MAX_FILES = 144;
export const MAX_FOLDERS = 40;
const PER_SHELF = 12;
const [HALF, NEAR, FAR] = [3, 4, 26]; // half the width of a room; the shortest corridor; the longest room
const [TURN, CROSS, SHARE] = [2.5, 9, 0.55]; // what a bend, someone else's corridor and one's own hallway cost
const SEARCH = 60_000; // steps before giving up on finding a place

export const WAYS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // north, east, south, west

/** Where the doors and bookcases of a folder's room stand, and how long that makes it. The room itself is built from this too. */
export function arrange(folders, files) {
  const [doors, shelves] = [Math.min(folders, MAX_FOLDERS), Math.ceil(Math.min(files, MAX_FILES) / PER_SHELF)];
  const row = (count, sides, size) => Array.from({ length: count }, (_, index) => ({ side: sides[index % sides.length], row: Math.floor(index / sides.length), size }));
  const made = { doors: row(doors, shelves || doors <= 5 ? [-1] : [-1, 1], 1.95), shelves: row(shelves, doors || shelves <= 3 ? [1] : [1, -1], 2.15) };
  const all = [...made.doors, ...made.shelves];
  const length = Math.max(8.4, ...all.map((slot) => (slot.row + 1) * slot.size + 4.6));
  for (const slot of all) slot.z = length / 2 - 2.7 - slot.size / 2 - slot.row * slot.size;
  return { ...made, length };
}

const HALL = { id: 'hall', name: 'Hall', half: 5, long: 10, x: 0, y: 5, way: 0 };
const VAULT = { id: 'vault', name: 'Vault', parent: 'hall', half: HALF, long: 9, x: 0, y: -10, way: 0 };
const GARDEN = [-9, 13, 6, 18];
export const DRIVE = { id: 'drive', parent: 'hall', x: -10, y: -1, way: 3 };

/** A point in a room, as metres in from its entrance and metres to the right of it, on the map. */
export function spot({ x, y, way }, along, aside) {
  const [dx, dy] = WAYS[way];
  return [x + dx * along - dy * aside, y + dy * along + dx * aside];
}

/** Where someone in a room is on the map, and which way they face, in degrees clockwise from north. */
export function locate(room, length, { x, z, yaw }) {
  const turn = room.way * 90 - (yaw * 180) / Math.PI;
  // The garden is in front of the hall and drawn to scale
  if (room.id === 'hall') return [x, z > 4.5 ? z + 0.5 : (z / 4.5) * 5, turn];
  return [...spot(room, ((length / 2 - z) / length) * room.long, Math.max(-room.half, Math.min(room.half, x))), turn];
}

/** Someone part of the way along a corridor. */
export function between(path, part, back, aside) {
  const line = back ? [...path].reverse() : path;
  const lengths = line.slice(1).map(([x, y], index) => Math.abs(x - line[index][0]) + Math.abs(y - line[index][1]));
  let left = lengths.reduce((sum, length) => sum + length, 0) * Math.max(0, Math.min(1, part));
  let leg = 0;
  while (leg < lengths.length - 1 && left > lengths[leg]) {
    left -= lengths[leg];
    leg += 1;
  }
  const [[fromX, fromY], [toX, toY]] = [line[leg], line[leg + 1]];
  const share = lengths[leg] ? left / lengths[leg] : 0;
  return [fromX + (toX - fromX) * share, fromY + (toY - fromY) * share, (Math.atan2(toX - fromX, fromY - toY) * 180) / Math.PI - (aside * 180) / Math.PI];
}

const at = (x, y) => (x + 30_000) * 65_536 + y + 30_000;
const spread = (room, margin = 0) => {
  const [a, b] = [spot(room, -margin, -room.half - margin), spot(room, room.long + margin, room.half + margin)];
  return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
};
export const outline = (room) => spread(room);
function every([left, right, top, bottom], test) {
  for (let x = left; x <= right; x += 1) for (let y = top; y <= bottom; y += 1) if (!test(x, y)) return false;
  return true;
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

/**
 * `list` is every folder as { id, name, parent, files }, oldest first. `saved` is where rooms already are.
 * Gives back the rooms by id, each with the way to it, and the places to save.
 */
export async function drawPlan(list, saved = [], rest = async () => {}) {
  const known = new Map(list.map((entry) => [entry.id, { ...entry, half: HALF, children: [] }]));
  for (const entry of known.values()) if (entry.id !== 'drive') known.get(entry.parent)?.children.push(entry.id);
  const rooms = new Map([['hall', { ...HALL }], ['vault', { ...VAULT, path: [[0, -5], [0, -10]] }]]);
  const solid = new Set();
  const ways = new Map(); // every point a corridor runs over, and the room it starts from
  const block = (area) => every(area, (x, y) => solid.add(at(x, y)));
  block(spread(HALL));
  block(spread(VAULT));
  block(GARDEN);
  for (let y = -10; y <= -5; y += 1) ways.set(at(0, y), 'hall');

  const lengthOf = (entry) => Math.min(FAR, Math.ceil(arrange(entry.children.length, entry.files).length / 2) * 2);
  const doorOf = (entry) => {
    const parent = rooms.get(entry.parent);
    const { doors, length } = arrange(parent.children.length, parent.files);
    const door = doors[parent.children.indexOf(entry.id)];
    if (!door) return null; // more folders than a room has doors for
    const along = Math.max(1, Math.min(parent.long - 1, Math.round(((length / 2 - door.z) / length) * parent.long)));
    return { from: spot(parent, along, door.side * parent.half), way: (parent.way + (door.side < 0 ? 3 : 1)) % 4 };
  };

  /** Spread out from a door over free ground, cheapest way first, until `found` likes a step. */
  const explore = (owner, { from: [x, y], way }, found, goal) => {
    const [queue, best] = [new Queue(), new Map()];
    const reach = (px, py, facing, cost, steps, before) => {
      const place = at(px, py);
      if (solid.has(place)) return;
      const other = ways.get(place);
      const total = cost + (other === undefined ? 1 : other === owner ? SHARE : CROSS);
      const key = place * 4 + facing;
      if (best.get(key) <= total) return;
      best.set(key, total);
      queue.add({ x: px, y: py, facing, cost: total, steps, before, rank: total + (goal ? (Math.abs(goal[0] - px) + Math.abs(goal[1] - py)) * SHARE : 0) });
    };
    reach(x + WAYS[way][0], y + WAYS[way][1], way, 0, 1, null);
    for (let count = 0; queue.items.length && count < SEARCH; count += 1) {
      const step = queue.take();
      if (step.cost > best.get(at(step.x, step.y) * 4 + step.facing)) continue;
      if (found(step)) return step;
      for (const facing of [step.facing, (step.facing + 1) % 4, (step.facing + 3) % 4]) {
        const [dx, dy] = WAYS[facing];
        reach(step.x + dx, step.y + dy, facing, step.cost + (facing === step.facing ? 0 : TURN), step.steps + 1, step);
      }
    }
    return null;
  };

  const settle = (room, door, last) => {
    const points = [[room.x, room.y]];
    for (let step = last; step; step = step.before) {
      points.push([step.x, step.y]);
      if (!ways.has(at(step.x, step.y))) ways.set(at(step.x, step.y), room.parent);
    }
    points.push(door.from);
    points.reverse();
    // Only the corners matter
    room.path = points.filter(([x, y], index) => {
      const [before, after] = [points[index - 1], points[index + 1]];
      return !before || !after || (after[0] - x) * (y - before[1]) !== (after[1] - y) * (x - before[0]);
    });
    rooms.set(room.id, room);
  };

  // Where things already are. A folder that has moved to another one gets a new place.
  const placed = [];
  for (const { id, parent, x, y, way, long } of saved) {
    const entry = known.get(id);
    if (!entry || entry.parent !== parent || placed.some((room) => room.id === id)) continue;
    placed.push({ ...entry, x, y, way, long, ...(id === 'drive' && DRIVE) });
  }
  if (!placed.some((room) => room.id === 'drive') && known.has('drive')) placed.unshift({ ...known.get('drive'), ...DRIVE, long: 0 });
  for (const room of placed) if (room.long) block(spread(room));

  /** A room with more in it than before gets longer, as far as there is space. */
  const grow = (room) => {
    const wanted = lengthOf(room);
    const free = (x, y) => !solid.has(at(x, y));
    const clear = (x, y) => !ways.has(at(x, y));
    while (room.long < wanted) {
      const [a, b] = [spot(room, room.long + 1, -room.half), spot(room, room.long + 3, room.half)];
      const strip = [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
      if (!every(strip, free) || !every(strip, clear)) break;
      room.long += 2;
      block(spread(room));
    }
  };

  const waiting = [...placed];
  for (let left = Infinity; waiting.length && waiting.length < left;) {
    left = waiting.length;
    for (const room of waiting.splice(0)) {
      if (room.id === 'drive') {
        room.path = [[-5, -1], [-10, -1]];
        for (let x = -10; x <= -5; x += 1) ways.set(at(x, -1), 'hall');
        rooms.set('drive', room);
        continue;
      }
      if (!rooms.has(room.parent)) {
        waiting.push(room);
        continue;
      }
      const door = doorOf(room);
      const [dx, dy] = WAYS[room.way];
      const goal = [room.x - dx, room.y - dy];
      const last = door && explore(room.parent, door, (step) => step.x === goal[0] && step.y === goal[1] && step.facing === room.way, goal);
      if (last) settle(room, door, last);
      else waiting.push(room);
      await rest();
    }
  }
  const order = placed.filter((room) => rooms.has(room.id));
  for (const room of order) grow(room);

  // New ones, oldest first, each after the room it is in
  const queue = known.has('drive') ? ['drive'] : [];
  const fresh = [];
  for (const id of queue) {
    for (const child of known.get(id).children) {
      queue.push(child);
      if (!rooms.has(child)) fresh.push(child);
    }
  }
  for (const id of fresh) {
    const entry = known.get(id);
    const door = rooms.has(entry.parent) && doorOf(entry);
    if (!door) continue;
    const room = { ...entry, long: lengthOf(entry) };
    const last = explore(entry.parent, door, (step) => {
      if (step.steps < NEAR - 1) return false;
      const [dx, dy] = WAYS[step.facing];
      Object.assign(room, { x: step.x + dx, y: step.y + dy, way: step.facing });
      if (!every(spread(room, 1), (x, y) => !solid.has(at(x, y)))) return false;
      const area = spread(room);
      if (!every(area, (x, y) => !ways.has(at(x, y)))) return false;
      for (let before = step; before; before = before.before) if (before.x >= area[0] && before.x <= area[1] && before.y >= area[2] && before.y <= area[3]) return false;
      return true;
    });
    if (last) {
      block(spread(room));
      settle(room, door, last);
      order.push(room);
    }
    await rest();
  }

  const areas = [...rooms.values()].map(outline);
  return {
    rooms,
    bounds: [Math.min(GARDEN[0], ...areas.map((area) => area[0])) - 3, Math.max(GARDEN[1], ...areas.map((area) => area[1])) + 3, Math.min(...areas.map((area) => area[2])) - 3, Math.max(GARDEN[3], ...areas.map((area) => area[3])) + 2],
    plots: order.map(({ id, parent, x, y, way, long }) => ({ id, parent, x, y, way, long })),
  };
}
