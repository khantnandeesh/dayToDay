import { memo, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { identityOf } from './identity';
import { GARDEN_HAS, HALL_HAS, WAYS, arrange, spot, treesOf } from './plan';

/** The map, drawn the way an architect draws a plan by hand: ink lines that run past the corners, and a wash of each room's own colour. */

const SMALL = 5.4; // pixels to the metre on the small one
const LEAST = 11; // and at the least on the large one
const paper = { day: { paper: '#f5ecd9', ink: '#33261f', faint: '#33261f55', garden: '#b9c98f', wash: 0.85 }, night: { paper: '#1c2733', ink: '#e9dcc0', faint: '#e9dcc055', garden: '#3f5a45', wash: 0.42 } };
const WASHES = { hall: '#efcf96', vault: '#d9a45c' };
const BRASS = '#c58a2a';

const round = (value) => Math.round(value * 100) / 100;
const join = (points) => points.map(([x, y]) => `${round(x)} ${round(y)}`).join('L');

/** A hand is never quite steady, but it is the same hand every time. */
function shaky(seed) {
  let state = [...String(seed)].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7);
  return (size) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state / 2 ** 32 - 0.5) * 2 * size;
  };
}

/** One line drawn by hand, a little past both of its ends. */
function stroke([ax, ay], [bx, by], shake, over = 0) {
  const length = Math.hypot(bx - ax, by - ay) || 1;
  const [ux, uy] = [(bx - ax) / length, (by - ay) / length];
  const [from, to] = [[ax - ux * over, ay - uy * over], [bx + ux * over, by + uy * over]];
  const [bend, at] = [shake(0.07), 0.5 + shake(0.2)];
  return `M${join([from])}Q${join([[ax + (bx - ax) * at - uy * bend * 2, ay + (by - ay) * at + ux * bend * 2]])} ${join([to])}`;
}

const shape = (room, corners) => `M${join(corners.map(([aside, along]) => spot(room, along, aside)))}Z`;
const block = (room, [left, right, near, far]) => shape(room, [[left, near], [right, near], [right, far], [left, far]]);

/** The walls of a room as separate lines, open where the doors are. */
function walls(room, doors, shake) {
  const { half, long } = room;
  const lines = [];
  const side = (at, openings, length) => {
    let from = 0;
    for (const opening of [...openings].sort((a, b) => a - b)) {
      if (opening - 0.6 > from) lines.push([at(from), at(opening - 0.6)]);
      from = opening + 0.6;
    }
    if (from < length) lines.push([at(from), at(length)]);
  };
  side((value) => spot(room, value, -half), doors.filter((door) => door.side < 0).map((door) => door.along), long);
  side((value) => spot(room, value, half), doors.filter((door) => door.side > 0).map((door) => door.along), long);
  side((value) => spot(room, 0, value - half), [half], half * 2);
  // The round door of the strongroom is wider than the others
  side((value) => spot(room, long, value - half), room.id === 'hall' ? [half - 0.62, half, half + 0.62] : [], half * 2);
  return lines.map(([a, b]) => stroke(a, b, shake, 0.12)).join('');
}

/** Lines the pencil drew before the ink, crossing at the corners. */
function guides({ half, long, ...room }, shake) {
  const corner = (aside, along) => spot(room, along, aside);
  return [[corner(-half, 0), corner(-half, long)], [corner(half, 0), corner(half, long)], [corner(-half, 0), corner(half, 0)], [corner(-half, long), corner(half, long)]].map(([a, b]) => stroke(a, b, shake, 0.85)).join('');
}

/** A door, seen from above: its leaf, and the sweep it makes when it stands open. */
function Door({ from: [x, y], way, open, ink }) {
  const [dx, dy] = WAYS[way];
  const [sx, sy] = [-dy, dx];
  const [hinge, latch] = [[x - sx * 0.55, y - sy * 0.55], [x + sx * 0.55, y + sy * 0.55]];
  if (!open) return <path d={`M${join([hinge, latch])}`} stroke={BRASS} strokeWidth="0.3" />;
  const end = [hinge[0] - dx * 1.09, hinge[1] - dy * 1.09];
  return (
    <>
      <path d={`M${join([latch])}A1.09 1.09 0 0 0 ${join([end])}`} stroke={ink} strokeWidth="0.08" strokeDasharray="0.25 0.2" />
      <path d={`M${join([hinge, end])}`} stroke={BRASS} strokeWidth="0.26" />
    </>
  );
}

function FolderRoom({ room, look, ink, shake }) {
  const { long } = room;
  const cases = arrange(room).shelves.map(({ side, along }) => {
    const [near, far] = [along - 0.95, along + 0.95];
    const [wall, front] = [side * 2.98, side * 2.5];
    const books = [0.14, 0.27, 0.36, 0.5, 0.62, 0.71, 0.86].map((part) => near + (far - near) * (part + shake(0.03)));
    return { box: block(room, [Math.min(wall, front), Math.max(wall, front), near, far]), books: books.map((along) => `M${join([spot(room, along, wall), spot(room, along, front)])}`).join('') };
  });
  return (
    <>
      <path d={block(room, [-0.85, 0.85, 1.5, long - 1.1])} fill={look.door} fillOpacity="0.55" />
      <path d={`M${join([spot(room, 1.8, 0), spot(room, long - 1.3, 0)])}`} stroke="#f7e6bd" strokeWidth="0.5" strokeDasharray="0.12 0.42" />
      <g stroke={ink} strokeWidth="0.07">
        {cases.map((entry) => <path key={entry.box} d={entry.box} fill="#8a5a34" fillOpacity="0.55" />)}
        <path d={cases.map((entry) => entry.books).join('')} strokeWidth="0.05" />
        <path d={block(room, [-0.7, 0.7, long - 0.5, long - 0.06])} fill="#8a5a34" fillOpacity="0.55" />
        <path d={block(room, [1.95, 2.8, long - 0.95, long - 0.15])} fill={look.door} fillOpacity="0.45" />
      </g>
      <circle {...dot(spot(room, long - 0.3, 0))} r="0.15" fill={BRASS} />
      <Plant at={spot(room, long - 0.55, -2.5)} size={0.42} ink={ink} shake={shake} />
    </>
  );
}

const dot = ([cx, cy]) => ({ cx: round(cx), cy: round(cy) });

/** A leafy ring with its stems. */
function Plant({ at: [x, y], size, ink, shake }) {
  const petals = Math.max(6, Math.round(size * 7));
  const point = (step, reach) => [x + Math.cos((step * 2 * Math.PI) / petals) * reach, y + Math.sin((step * 2 * Math.PI) / petals) * reach];
  const edge = Array.from({ length: petals }, (_, index) => `Q${join([point(index + 0.5, size * (1.28 + shake(0.12)))])} ${join([point(index + 1, size)])}`).join('');
  const stems = Array.from({ length: Math.ceil(petals / 2) }, (_, index) => `M${round(x)} ${round(y)}L${join([point(index * 2 + 0.5, size * 0.72)])}`).join('');
  return <path d={`M${join([point(0, size)])}${edge}${stems}`} fill="#6f8f4e" fillOpacity="0.55" stroke={ink} strokeWidth="0.07" />;
}

/** A box from its middle and its size, as things in the hall are listed. */
const place = ([x, y, width, depth]) => `M${round(x - width / 2)} ${round(y - depth / 2)}h${width}v${depth}h${-width}Z`;

function Hall({ ink, shake }) {
  const { walk, rug, sofa, table, chair, swing, pots, plants, bowl, cabinet, niches } = HALL_HAS;
  const tiles = Array.from({ length: 9 }, (_, index) => walk[1] - 3.6 + index * 0.9);
  const [back, seat] = [sofa[0] + sofa[2] / 2 - 0.25, sofa[3] / 2];
  return (
    <>
      <path d={place(walk)} fill="#f7ead0" fillOpacity="0.8" stroke="#9c4a33" strokeWidth="0.12" />
      <path d={tiles.map((y) => `M0 ${round(y - 0.38)}L0.38 ${round(y)}L0 ${round(y + 0.38)}L-0.38 ${round(y)}Z`).join('')} fill="#a8432f" fillOpacity="0.75" />
      <path d={place(rug)} fill="#a3432f" fillOpacity="0.5" />
      <g stroke={ink} strokeWidth="0.08" fill="#fbf2df">
        <path d={`${place(sofa)}M${back} ${sofa[1] - seat}v${sofa[3]}M${sofa[0] - sofa[2] / 2} ${sofa[1]}H${back}`} />
        <circle cx={table[0]} cy={table[1]} r="0.48" />
        <path d="M-0.36 -0.34H0.36V0.3Q0 0.5 -0.36 0.3Z" transform={`translate(${chair[0]} ${chair[1]}) rotate(-143)`} />
        <path d={`${place(swing)}M${swing[0] - swing[2] / 2} ${swing[1] - 0.12}h${swing[2]}`} fill="#c98a24" fillOpacity="0.55" />
        <path d={place(cabinet)} fill="#8a5a34" fillOpacity="0.55" />
        <circle cx={bowl[0]} cy={bowl[1]} r="0.27" fill={BRASS} />
        <circle cx={pots[0]} cy={pots[1]} r="0.3" fill="#a8432f" />
        <circle cx={pots[0] + 0.02} cy={pots[1]} r="0.14" fill="#a8432f" />
        {niches.map((x) => <path key={x} d={place([x, -4.36, 0.94, 0.28])} fill="#a34b34" />)}
      </g>
      {niches.map((x) => <circle key={x} cx={x} cy="-4.34" r="0.09" fill="#f6c559" />)}
      {plants.map(([x, y, size]) => <Plant key={x} at={[x, y]} size={size * 0.36} ink={ink} shake={shake} />)}
    </>
  );
}

/** Windows are two thin lines in the wall. */
const WINDOWS = `${HALL_HAS.windows.map(([x, width]) => `M${x - width / 2} 4.5h${width}`).join('')}M5 ${HALL_HAS.side[0] - HALL_HAS.side[1] / 2}v${HALL_HAS.side[1]}`;

function Vault({ room, ink }) {
  const { long, cupboards } = room;
  const closets = cupboards.map(({ side, along }) => block(room, [Math.min(side * 2.68, side * 3.26), Math.max(side * 2.68, side * 3.26), along - 0.86, along + 0.86]));
  const boxes = Array.from({ length: 11 }, (_, index) => `M${join([spot(room, long - 0.3, -3 + index * 0.6), spot(room, long, -3 + index * 0.6)])}`).join('');
  return (
    <>
      <path d={block(room, [-0.85, 0.85, 1, long - 1])} fill="#1f6466" fillOpacity="0.6" />
      <path d={`M${join([spot(room, 1.3, 0), spot(room, long - 1.2, 0)])}`} stroke="#f7e6bd" strokeWidth="0.5" strokeDasharray="0.12 0.42" />
      <g stroke={ink} strokeWidth="0.08">
        {closets.map((closet) => <path key={closet} d={closet} fill="#8a5a34" fillOpacity="0.6" />)}
        <path d={block(room, [-3.24, 3.24, long - 0.3, long - 0.02])} fill={BRASS} fillOpacity="0.7" />
        <path d={boxes} strokeWidth="0.05" />
      </g>
    </>
  );
}

/** Everything out here stands where it does in the garden you walk through. */
function Garden({ plan, colors, shake, go }) {
  const { ink, garden } = colors;
  const { stones, lamps, beds, tulsi, bench, post, wall, gate, ends } = GARDEN_HAS;
  const blooms = beds.flatMap(([from, to]) => Array.from({ length: Math.floor((to - from) / 0.42) }, (_, index) => [from + 0.25 + index * 0.42, 5.2 + shake(0.2)]));
  return (
    <g>
      <g {...go}>
        <path d="M-9.8 4.6Q-10.3 11 -9.9 16.6Q1 17.1 12.9 16.6Q13.4 11 12.9 4.6Z" fill={garden} fillOpacity="0.55" className="transition-[fill-opacity] group-hover:[fill-opacity:0.9] group-focus-visible:[fill-opacity:0.9]" />
        <path d={beds.map(([from, to]) => `M${from} 4.7H${to}V5.8H${from}Z`).join('')} fill="#8a5a34" fillOpacity="0.45" stroke={ink} strokeWidth="0.06" />
        {blooms.map(([x, y], index) => <circle key={x} cx={round(x)} cy={round(y)} r="0.17" fill={['#c98a24', '#a8325a', '#6f8f4e'][index % 3]} />)}
        <path d="M-1.85 4.66H1.85V6.4H-1.85Z" fill={colors.paper} stroke={ink} strokeWidth="0.08" />
        <path d="M0 5L0.5 5.5L0 6L-0.5 5.5Z" fill="#a8432f" fillOpacity="0.7" />
        {[-1.6, 1.6].map((x) => <circle key={x} cx={x} cy="6.1" r="0.16" fill={ink} />)}
        {stones.map(([x, y], index) => <ellipse key={y} cx={round(x)} cy={round(y)} rx={round(0.62 + shake(0.05))} ry="0.46" fill={colors.paper} stroke={ink} strokeWidth="0.07" transform={`rotate(${round(shake(12))} ${round(x)} ${round(y)})`} data-step={index} />)}
        {lamps.map(([x, y]) => <circle key={`${x} ${y}`} cx={x} cy={y} r="0.15" fill="#f6c559" stroke={ink} strokeWidth="0.06" />)}
        <path d={place([tulsi[0], tulsi[1], 0.8, 0.8])} fill="#a8432f" stroke={ink} strokeWidth="0.08" />
        <Plant at={tulsi} size={0.24} ink={ink} shake={shake} />
        <path d={place([0, 0, 1.4, 0.55])} transform={`translate(${bench[0]} ${bench[1]}) rotate(${round((-bench[2] * 180) / Math.PI)})`} fill="#8a5a34" fillOpacity="0.7" stroke={ink} strokeWidth="0.08" />
        <path d={place([post[0], post[1], 0.24, 0.42])} fill="#8c2f28" stroke={ink} strokeWidth="0.06" />
      </g>
      <path d={`M${-ends} ${wall}H${-gate}M${gate} ${wall}H${ends}`} stroke="#9c4a33" strokeWidth="0.26" strokeDasharray="1.9 0.3" />
      {[-gate, gate].map((x) => <path key={x} d={place([x, wall, 0.5, 0.5])} fill={BRASS} stroke={ink} strokeWidth="0.08" />)}
      {treesOf(plan).map(({ x, z, size }) => <Plant key={`${x} ${z}`} at={[x, z]} size={size * 0.95} ink={ink} shake={shake} />)}
    </g>
  );
}

/** Everything that does not move. */
const Drawing = memo(function Drawing({ plan, seen, open, night, names, onGo }) {
  const colors = night ? paper.night : paper.day;
  const { ink } = colors;
  const rooms = [...plan.rooms.values()];
  const drawn = useMemo(() => rooms.map((room) => {
    const shake = shaky(room.id);
    const doors = room.id === 'hall' ? [{ side: -1, along: 4.5 - HALL_HAS.drive }] : room.doors || [];
    return { room, shake, look: identityOf(room.id === 'drive' ? null : room.id), walls: walls(room, doors, shake), guides: guides(room, shake) };
    // The rooms only change together with the plan
  }), [plan]); // eslint-disable-line react-hooks/exhaustive-deps
  const known = (id) => id === 'hall' || seen.includes(id);
  const going = (id, name) => onGo && { role: 'button', tabIndex: 0, 'aria-label': `Go to ${name}`, className: 'group cursor-pointer outline-none', onClick: () => onGo(id), onKeyDown: (event) => ['Enter', ' '].includes(event.key) && onGo(id) };
  const corridors = rooms.filter((room) => room.path);
  const level = corridors.filter((room) => !room.under);
  const runner = (room) => WASHES[room.id] || identityOf(room.id === 'drive' ? null : room.id).door;
  return (
    <g fill="none" strokeLinecap="butt">
      <Garden plan={plan} colors={colors} shake={shaky('garden')} go={going('garden', 'the garden')} />
      <g strokeLinejoin="miter">
        {level.map((room) => <path key={room.id} d={`M${join(room.path)}`} stroke={known(room.id) ? ink : colors.faint} strokeWidth="1.9" />)}
        {level.map((room) => <path key={room.id} d={`M${join(room.path)}`} stroke={colors.paper} strokeWidth="1.5" />)}
        {level.map((room) => known(room.id) && <path key={room.id} d={`M${join(room.path)}`} stroke={runner(room)} strokeOpacity="0.5" strokeWidth="0.8" />)}
        {/* Where two of them cross, each looks into the other through pierced screens */}
        <path d={level.flatMap((room) => room.crossings.map(({ at: [x, y] }) => place([x, y, 1.5, 1.5]))).join('')} stroke={ink} strokeWidth="0.16" strokeDasharray="0.14 0.12" />
      </g>
      {drawn.map(({ room, shake, look, walls: lines, guides: pencil }) => {
        const been = known(room.id);
        const wash = block(room, [-room.half, room.half, 0, room.long]);
        return (
          <g key={room.id} {...going(room.id, room.name)}>
            <path d={wash} fill={colors.paper} />
            <path d={wash} fill={WASHES[room.id] || look.wall} fillOpacity={been ? colors.wash : 0.16} transform={`translate(${round(shake(0.12))} ${round(shake(0.12))})`} className="transition-[fill-opacity] group-hover:[fill-opacity:1] group-focus-visible:[fill-opacity:1]" />
            {been && room.id === 'hall' && <Hall ink={ink} shake={shaky('hall')} />}
            {been && room.id === 'vault' && <Vault room={room} ink={ink} />}
            {been && room.path && room.id !== 'vault' && <FolderRoom room={room} look={look} ink={ink} shake={shaky(room.id)} />}
            <path d={pencil} stroke={ink} strokeOpacity={been ? 0.35 : 0.25} strokeWidth="0.06" />
            <path d={lines} stroke={been ? ink : colors.faint} strokeWidth={been ? 0.42 : 0.2} strokeDasharray={been ? undefined : '0.7 0.45'} />
            {room.id === 'hall' && <path d={WINDOWS} stroke={colors.paper} strokeWidth="0.16" />}
            {names && <Name room={room} colors={colors} been={been} />}
          </g>
        );
      })}
      {/* One that runs below the house is dashed, as on any plan */}
      {corridors.map((room) => room.under && (
        <g key={room.id}>
          <path d={`M${join(room.path)}`} stroke={colors.paper} strokeOpacity="0.75" strokeWidth="0.75" />
          <path d={`M${join(room.path)}`} stroke={known(room.id) ? runner(room) : colors.faint} strokeWidth="0.4" strokeDasharray="0.55 0.35" />
        </g>
      ))}
      {/* The round door of the strongroom, from above */}
      <path d={place([0, -4.5, 2.4, 0.34])} fill={BRASS} stroke={ink} strokeWidth="0.08" />
      <path d="M-0.75 -4.5Q-0.38 -4.1 0 -4.5Q0.38 -4.1 0.75 -4.5Q0.38 -4.9 0 -4.5Q-0.38 -4.9 -0.75 -4.5Z" fill="#f0cf86" stroke={ink} strokeWidth="0.05" />
      {corridors.map((room) => room.id !== 'vault' && <Door key={room.id} from={room.path[0]} way={wayOut(room.path)} open={open.includes(room.id)} ink={ink} />)}
    </g>
  );
});

const wayOut = ([[ax, ay], [bx, by]]) => WAYS.findIndex(([dx, dy]) => dx === Math.sign(bx - ax) && dy === Math.sign(by - ay));

function Name({ room, colors, been }) {
  const across = (room.way % 2 ? room.long : room.half * 2) - 0.7;
  // A long word gets smaller letters before it is cut
  const longest = Math.max(...room.name.split(/\s+/).map((word) => word.length));
  const size = Math.max(0.78, Math.min(1.08, across / (longest * 0.6)));
  const fits = Math.max(6, Math.floor(across / (size * 0.6)));
  const lines = [];
  for (const word of room.name.split(/\s+/)) {
    if (lines.length && `${lines.at(-1)} ${word}`.length <= fits) lines[lines.length - 1] += ` ${word}`;
    else lines.push(word);
  }
  const shown = lines.slice(0, 2).map((line) => (line.length > fits ? `${line.slice(0, fits - 1)}…` : line));
  if (lines.length > 2 && !shown[1].endsWith('…')) shown[1] = `${shown[1].slice(0, fits - 1)}…`;
  const [x, y] = spot(room, room.long / 2, 0);
  const note = room.files ? `${room.files} ${room.files > 1 ? 'files' : 'file'}` : null;
  const top = y - ((shown.length - 1) * size * 1.1 + (note ? 0.95 : 0)) / 2 + size * 0.36;
  return (
    <g fill={colors.ink} fillOpacity={been ? 1 : 0.7} stroke={colors.paper} strokeWidth="0.42" strokeLinejoin="round" textAnchor="middle" style={{ paintOrder: 'stroke' }} className="pointer-events-none">
      <title>{room.name}</title>
      {shown.map((line, index) => <text key={index} x={x} y={round(top + index * size * 1.1)} fontSize={size} fontWeight="600">{line}</text>)}
      {note && <text x={x} y={round(top + (shown.length - 1) * size * 1.1 + 0.98)} fontSize="0.74" fontWeight="500">{note}</text>}
    </g>
  );
}

const ARROW = 'M0 -9.5L6.6 7.4Q0 3.6 -6.6 7.4Z';

/** You, and what you can see. */
const Arrow = ({ night }) => (
  <>
    <defs>
      <radialGradient id="sight" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="42">
        <stop offset="0" stopColor={BRASS} stopOpacity="0.55" />
        <stop offset="1" stopColor={BRASS} stopOpacity="0" />
      </radialGradient>
    </defs>
    <path d="M0 0L-24 -34A42 42 0 0 1 24 -34Z" fill="url(#sight)" />
    <path d={ARROW} fill={night ? '#ffc860' : '#b3541e'} stroke={night ? '#1c2733' : '#fff8e8'} strokeWidth="1.8" strokeLinejoin="round" />
  </>
);

/** The small map in the corner. It follows you, and north stays up, so rooms keep their place in your head. `ref.move` is called on every frame. */
export function MiniMap({ ref, plan, seen, open, night, onOpen }) {
  const card = useRef(null);
  const sheet = useRef(null);
  const arrow = useRef(null);
  const colors = night ? paper.night : paper.day;
  const [left, right, top, bottom] = plan.bounds;
  useImperativeHandle(ref, () => ({
    move([x, y, turn]) {
      if (!card.current) return;
      const middle = card.current.clientWidth / 2;
      sheet.current.style.transform = `translate3d(${middle - (x - left) * SMALL}px, ${middle - (y - top) * SMALL}px, 0)`;
      arrow.current.style.transform = `rotate(${turn}deg)`;
    },
  }), [left, top]);
  return (
    <button ref={card} type="button" onClick={onOpen} aria-label="Open the map" className="pointer-events-auto absolute bottom-4 left-4 size-44 overflow-hidden rounded-2xl shadow-lg ring-1 ring-black/15 transition-transform outline-none hover:scale-[1.03] focus-visible:ring-3 focus-visible:ring-ring motion-reduce:transition-none max-sm:top-16 max-sm:bottom-auto max-sm:left-3 max-sm:size-28" style={{ background: colors.paper }}>
      <svg ref={sheet} width={(right - left) * SMALL} height={(bottom - top) * SMALL} viewBox={`${left} ${top} ${right - left} ${bottom - top}`} className="absolute top-0 left-0 max-w-none will-change-transform" aria-hidden="true">
        <Drawing plan={plan} seen={seen} open={open} night={night} />
      </svg>
      <span className="absolute inset-0 rounded-2xl" style={{ boxShadow: `inset 0 0 26px ${night ? '#0b1119' : '#d9bd8a'}` }} />
      <svg ref={arrow} viewBox="-44 -44 88 88" className="absolute top-1/2 left-1/2 -mt-11 -ml-11 size-22" aria-hidden="true"><Arrow night={night} /></svg>
      <svg viewBox="0 0 16 22" className="absolute top-2 right-2.5 h-5.5 w-4" fill={colors.ink} aria-hidden="true"><path d="M8 0L10.6 8H5.4Z" fill={BRASS} /><text x="8" y="19" fontSize="10.5" fontWeight="700" textAnchor="middle">N</text></svg>
    </button>
  );
}

/** The whole house on one sheet. Pick a room to go there. */
export function FullMap({ plan, seen, open, night, here: [x, y, turn], onGo }) {
  const frame = useRef(null);
  const [scale, setScale] = useState(null);
  const colors = night ? paper.night : paper.day;
  const [left, right, top, bottom] = plan.bounds;
  useEffect(() => {
    const fit = () => {
      const { clientWidth, clientHeight } = frame.current;
      setScale(Math.min(26, Math.max(LEAST, Math.min(clientWidth / (right - left), clientHeight / (bottom - top)))));
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(frame.current);
    return () => watch.disconnect();
  }, [left, right, top, bottom]);
  // Too large to show at once: start where you are
  useLayoutEffect(() => {
    if (!scale) return;
    const { clientWidth, clientHeight } = frame.current;
    frame.current.scrollTo((x - left) * scale - clientWidth / 2, (y - top) * scale - clientHeight / 2);
  }, [scale, x, y, left, top]);
  return (
    <div ref={frame} className="grid h-[min(74svh,760px)] overflow-auto" style={{ background: colors.paper }}>
      {scale && (
        <svg width={(right - left) * scale} height={(bottom - top) * scale} viewBox={`${left} ${top} ${right - left} ${bottom - top}`} className="m-auto block max-w-none select-none" role="group" aria-label="Map of the house">
          <Drawing plan={plan} seen={seen} open={open} night={night} names onGo={onGo} />
          <g transform={`translate(${round(x)} ${round(y)}) rotate(${round(turn)}) scale(${round(1.35 / scale)})`} className="pointer-events-none"><Arrow night={night} /></g>
        </svg>
      )}
    </div>
  );
}
