import { memo, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { identityOf } from './identity';
import { WAYS, arrange, spot } from './plan';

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
  side((value) => spot(room, long, value - half), room.id === 'hall' ? [half] : [], half * 2);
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
  const [hinge, latch] = [[x - sx * 0.6, y - sy * 0.6], [x + sx * 0.6, y + sy * 0.6]];
  if (!open) return <path d={`M${join([hinge, latch])}`} stroke={BRASS} strokeWidth="0.3" />;
  const end = [hinge[0] - dx * 1.2, hinge[1] - dy * 1.2];
  return (
    <>
      <path d={`M${join([latch])}A1.2 1.2 0 0 0 ${join([end])}`} stroke={ink} strokeWidth="0.08" strokeDasharray="0.25 0.2" />
      <path d={`M${join([hinge, end])}`} stroke={BRASS} strokeWidth="0.26" />
    </>
  );
}

function FolderRoom({ room, look, ink, shake }) {
  const { shelves, length } = arrange(room.children.length, room.files);
  const scale = room.long / length;
  const cases = shelves.map((slot) => {
    const middle = ((length / 2 - slot.z) / length) * room.long;
    const [near, far] = [middle - 0.94 * scale, middle + 0.94 * scale];
    const [wall, front] = [slot.side * 2.85, slot.side * 2.05];
    const books = [0.2, 0.36, 0.5, 0.66, 0.82].map((part) => near + (far - near) * (part + shake(0.03)));
    return { box: block(room, [Math.min(wall, front), Math.max(wall, front), near, far]), books: books.map((along) => `M${join([spot(room, along, wall), spot(room, along, front)])}`).join('') };
  });
  const [rugFrom, rugTo] = [1.1, room.long - 1.9];
  return (
    <>
      <path d={block(room, [-0.85, 0.85, rugFrom, rugTo])} fill={look.door} fillOpacity="0.55" />
      <path d={`M${join([spot(room, rugFrom + 0.35, 0), spot(room, rugTo - 0.2, 0)])}`} stroke="#f7e6bd" strokeWidth="0.5" strokeDasharray="0.12 0.42" />
      <g stroke={ink} strokeWidth="0.09">
        {cases.map((entry) => <path key={entry.box} d={entry.box} fill="#8a5a34" fillOpacity="0.5" />)}
        <path d={cases.map((entry) => entry.books).join('')} strokeWidth="0.06" />
        <path d={block(room, [-0.95, 0.95, room.long - 0.75, room.long - 0.2])} fill="#8a5a34" fillOpacity="0.5" />
      </g>
      <circle {...dot(spot(room, room.long - 0.47, 0))} r="0.2" fill={BRASS} />
      <Plant at={spot(room, room.long - 0.75, -2.2)} size={0.52} ink={ink} shake={shake} />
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

function Hall({ ink, shake }) {
  const tiles = Array.from({ length: 9 }, (_, index) => -4 + index);
  return (
    <>
      <path d="M-0.95 -4.7H0.95V4.7H-0.95Z" fill="#f7ead0" fillOpacity="0.8" stroke="#9c4a33" strokeWidth="0.14" />
      <path d={tiles.map((y) => `M0 ${y - 0.4}L0.4 ${y}L0 ${y + 0.4}L-0.4 ${y}Z`).join('')} fill="#a8432f" fillOpacity="0.75" />
      <path d="M1.35 -0.75H4.3V1.9H1.35Z" fill="#a3432f" fillOpacity="0.5" />
      <g stroke={ink} strokeWidth="0.1" fill="#fbf2df">
        <path d="M3.75 -0.8H4.8V1.95H3.75ZM3.75 0.57H4.55M4.55 -0.8V1.95" />
        <circle cx="2.7" cy="0.57" r="0.52" />
        <path d="M1.75 2.35Q2.1 2 2.6 2.4L2.45 3Q2 3.2 1.65 2.95Z" />
        <path d="M-3.75 1.5H-2.15V2.4H-3.75ZM-3.75 1.5L-2.15 2.4M-2.15 1.5L-3.75 2.4" fill="#c98a24" fillOpacity="0.5" />
        <path d="M2.5 -4.8H4.3V-4.3H2.5Z" fill="#8a5a34" fillOpacity="0.5" />
      </g>
      <Plant at={[-4.3, 4.2]} size={0.5} ink={ink} shake={shake} />
      <Plant at={[4.3, 3.3]} size={0.42} ink={ink} shake={shake} />
      {[-4.3, -1.6, 1.6].map((x, index) => <circle key={x} cx={x} cy={-4.45} r={index ? 0.16 : 0.34} fill={index ? BRASS : '#a8432f'} stroke={ink} strokeWidth="0.06" />)}
      {/* The round door of the strongroom */}
      <g stroke={ink} strokeWidth="0.07" transform="translate(0 -5)">
        <circle r="1.22" fill={BRASS} />
        {Array.from({ length: 12 }, (_, index) => <ellipse key={index} cx="0" cy="-0.72" rx="0.17" ry="0.38" fill="#8a5a34" transform={`rotate(${index * 30})`} />)}
        <circle r="0.28" fill="#f0cf86" />
      </g>
    </>
  );
}

/** Windows are two thin lines in the wall. */
const WINDOWS = 'M-4.1 5H-2.1M2.1 5H4.1M5 -1.2V2';

function Vault({ room, ink }) {
  const closets = [2, 4.1, 6.2].flatMap((along) => [-1, 1].map((side) => block(room, [Math.min(side * 2.85, side * 1.9), Math.max(side * 2.85, side * 1.9), along - 0.85, along + 0.85])));
  const boxes = Array.from({ length: 9 }, (_, index) => `M${join([spot(room, 8.35, -2.4 + index * 0.6), spot(room, 8.85, -2.4 + index * 0.6)])}`).join('');
  return (
    <>
      <path d={block(room, [-0.85, 0.85, 0.8, 7.8])} fill="#1f6466" fillOpacity="0.6" />
      <path d={`M${join([spot(room, 1.1, 0), spot(room, 7.6, 0)])}`} stroke="#f7e6bd" strokeWidth="0.5" strokeDasharray="0.12 0.42" />
      <g stroke={ink} strokeWidth="0.09">
        {closets.map((closet) => <path key={closet} d={closet} fill="#8a5a34" fillOpacity="0.6" />)}
        <path d={block(room, [-2.85, 2.85, 8.35, 8.85])} fill={BRASS} fillOpacity="0.7" />
        <path d={boxes} strokeWidth="0.06" />
      </g>
    </>
  );
}

function Garden({ colors, shake, go }) {
  const { ink, garden } = colors;
  return (
    <g {...go}>
      <path d="M-9.3 6.1Q-10.4 11 -9.2 17.6Q1 18.9 13 17.7Q14 11 12.9 5.9Q2 6.7 -9.3 6.1Z" fill={garden} fillOpacity="0.55" className="transition-[fill-opacity] group-hover:[fill-opacity:0.9] group-focus-visible:[fill-opacity:0.9]" />
      <path d="M-9 17.6H-1.6M1.6 17.6H13" stroke="#9c4a33" strokeWidth="0.34" strokeDasharray="1.5 0.22" />
      {Array.from({ length: 8 }, (_, index) => <ellipse key={index} cx={round(shake(0.22))} cy={6.4 + index * 1.42} rx="0.72" ry="0.44" fill={colors.paper} stroke={ink} strokeWidth="0.07" />)}
      <path d="M-3.4 8.9H-2.4V9.9H-3.4Z" fill="#a8432f" stroke={ink} strokeWidth="0.08" />
      <Plant at={[-2.9, 9.4]} size={0.34} ink={ink} shake={shake} />
      <path d="M3.9 8.4H5.3V9H3.9Z" fill="#8a5a34" fillOpacity="0.7" stroke={ink} strokeWidth="0.08" />
      {[[-7.6, 9.6, 1.5], [9.2, 8, 1.6], [11, 13.6, 1.7], [-6.4, 14.8, 1.2], [6, 14.4, 1.1]].map(([x, y, size]) => <Plant key={x} at={[x, y]} size={size} ink={ink} shake={shake} />)}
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
    const doors = room.id === 'hall'
      ? [{ side: -1, along: 6 }]
      : rooms.filter((child) => child.parent === room.id).map((child) => {
        const [x, y] = child.path[0];
        const [dx, dy] = WAYS[room.way];
        return { along: (x - room.x) * dx + (y - room.y) * dy, side: -(x - room.x) * dy + (y - room.y) * dx < 0 ? -1 : 1 };
      });
    return { room, shake, look: identityOf(room.id === 'drive' ? null : room.id), walls: walls(room, doors, shake), guides: guides(room, shake) };
    // The rooms only change together with the plan
  }), [plan]); // eslint-disable-line react-hooks/exhaustive-deps
  const known = (id) => id === 'hall' || seen.includes(id);
  const going = (id, name) => onGo && { role: 'button', tabIndex: 0, 'aria-label': `Go to ${name}`, className: 'group cursor-pointer outline-none', onClick: () => onGo(id), onKeyDown: (event) => ['Enter', ' '].includes(event.key) && onGo(id) };
  const corridors = rooms.filter((room) => room.path);
  return (
    <g fill="none" strokeLinecap="butt">
      <Garden colors={colors} shake={shaky('garden')} go={going('garden', 'the garden')} />
      <g strokeLinejoin="miter">
        {corridors.map((room) => <path key={room.id} d={`M${join(room.path)}`} stroke={known(room.id) ? ink : colors.faint} strokeWidth="1.5" />)}
        {corridors.map((room) => <path key={room.id} d={`M${join(room.path)}`} stroke={colors.paper} strokeWidth="1.16" />)}
        {corridors.map((room) => known(room.id) && <path key={room.id} d={`M${join(room.path)}`} stroke={WASHES[room.id] || identityOf(room.id === 'drive' ? null : room.id).door} strokeOpacity="0.5" strokeWidth="0.42" />)}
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
