import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ChevronRight, Lock, Plus, Volume2, VolumeX, X } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet } from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { useVault } from '@/context/vault';
import { House, nameOf } from '@/house/engine';
import { identityOf } from '@/house/identity';
import { loadLibrary } from '@/house/library';
import { breather } from '@/house/merge';
import { Memory } from '@/house/memory';
import { FullMap, MiniMap } from '@/house/minimap';
import { wayTo } from '@/house/passage';
import { MAX_FILES, drawPlan, locate, locateIn, vaultOf } from '@/house/plan';
import { buildFolder, buildHome, buildVault, cupboardsOf } from '@/house/places';
import { Sound } from '@/house/sound';
import { api } from '@/lib/api';
import { makeCover } from '@/lib/covers';
import { isTv, visit } from '@/lib/screen';
import { kindFromName } from '@/lib/file-source';
import { Preview } from '@/pages/drive';
import { Details, Editor, Setup, Unlock } from '@/pages/vault';

const PANEL = 'bg-background/85 backdrop-blur hover:bg-accent dark:bg-background/85 dark:hover:bg-accent';
const SOUND = 'house-sound';
const FRESH = 20_000; // how long a folder that was looked at counts as current
const HOME = { type: 'home' };
const NOTED = 3000; // milliseconds between notes of where someone stands
const roomOf = (place) => (place.type === 'home' ? 'hall' : place.type === 'vault' ? 'vault' : place.id || 'drive');

/** The same vault and Drive, as a house to walk through. */
export default function HousePage() {
  const { resolvedTheme } = useTheme();
  const vault = useVault();
  const canvas = useRef(null);
  const house = useRef(null);
  const covers = useRef(new Map()); // kept in memory for this visit only
  const [place, setPlace] = useState(HOME);
  const [veiled, setVeiled] = useState(true);
  const folders = useRef(new Map());
  const [focus, setFocus] = useState(null);
  const [loud, setLoud] = useState(() => localStorage.getItem(SOUND) !== 'off');
  const [sound] = useState(() => new Sound(loud));
  const [waiting, setWaiting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(null); // 'unlock' or 'setup'
  const [openId, setOpenId] = useState(null);
  const [editing, setEditing] = useState(null);
  const [file, setFile] = useState(null);
  const [welcome, setWelcome] = useState(true);
  const memory = useRef(null);
  const [marks, setMarks] = useState({ open: [], seen: [] });
  const [plan, setPlan] = useState(null); // where every room and passage is: the house is built from it, and the map drawn
  const current = useRef(null); // the same, for whatever runs between two renders
  const list = useRef([]); // the rooms it was made for
  const [map, setMap] = useState(null); // where you were when the large map was opened
  const small = useRef(null);
  const trip = useRef(null); // the room at the inner end of the passage you are in, and whether you are on your way out of it
  const night = resolvedTheme === 'dark';
  const item = vault.items.find((entry) => entry.id === openId);
  const dialog = Boolean(asking || item || editing || file || map);

  /** What is in a folder. Asked for as soon as its door is in view, so it is there when the door opens. */
  const folder = (id) => {
    const known = folders.current.get(id);
    if (known && Date.now() - known.at < FRESH) return known.data;
    const data = api.get(id ? `/drive?folder=${id}` : '/drive');
    folders.current.set(id, { at: Date.now(), data });
    data.catch(() => folders.current.delete(id));
    return data;
  };

  /** Lay out the house for these rooms. What stands already stays where it is. */
  const layOut = async (rooms) => {
    const { state } = memory.current;
    const drawn = await drawPlan(rooms, current.current?.plots || state.plots, breather());
    list.current = rooms;
    if (vault.unlocked) fitVault(drawn);
    current.current = drawn;
    setPlan(drawn);
    if (JSON.stringify(drawn.plots) !== JSON.stringify(state.plots)) memory.current.put({ plots: drawn.plots });
  };

  /** The vault is as long as what is kept in it needs. */
  const fitVault = (drawn) => Object.assign(drawn.rooms.get('vault'), vaultOf(cupboardsOf(vault.items, vault.types).length));

  /** A folder may have changed since the house was laid out. Its room is only built once the plan knows. */
  const learn = async (id, data) => {
    const key = id || 'drive';
    const own = () => list.current.find((entry) => entry.id === key);
    const inside = new Set(data.folders.map((entry) => entry.id));
    const known = list.current.filter((entry) => entry.parent === key);
    if (own()?.files === data.files.length && known.length === inside.size && known.every((entry) => inside.has(entry.id))) return;
    let rooms = await api.get('/house').then((fresh) => fresh.rooms, () => null);
    if (!rooms) {
      // Without the server's list, what is known from walking around has to do
      const around = data.path.map((step, index) => ({ id: step.id, name: step.name, parent: data.path[index - 1]?.id || 'drive', files: 0 }));
      const news = [...around, ...data.folders.map((entry) => ({ id: entry.id, name: entry.name, parent: key, files: 0 }))];
      rooms = [...list.current.filter((entry) => entry.parent !== key || inside.has(entry.id))];
      for (const entry of news) if (!rooms.some((old) => old.id === entry.id)) rooms.push(entry);
    }
    await layOut(rooms.map((entry) => (entry.id === key ? { ...entry, files: data.files.length } : entry)));
  };

  /** Go somewhere: on foot through a door, or straight there from the bar at the top. */
  const move = async (engine, build, next, { act, from, spot }) => {
    const arrive = (at) => {
      memory.current.mark('seen', roomOf(at));
      setPlace(at);
    };
    if (!act) {
      if (await engine.enter(build, from, { spot })) arrive(next);
      return;
    }
    const back = act.from === 'start';
    const inner = roomOf(back ? place : next);
    trip.current = inner;
    const open = (kit) => {
      if (inner !== 'vault') memory.current.mark('open', inner); // a door you went through stays open
      return build(kit);
    };
    const ends = back ? [next, place] : [place, next];
    await engine.pass(act, open, { from, ...wayTo(current.current, inner), end: back ? 1 : 0, onArrive: (end) => arrive(ends[end]), onOpen: () => setWaiting(false) });
  };

  const goHome = async (options = {}) => house.current && move(house.current, (kit) => buildHome(kit, memory.current, current.current), HOME, options);

  const goToFolder = async (id, options = {}) => {
    const engine = house.current;
    const data = await folder(id);
    if (!engine || engine.gone) return;
    await learn(id, data);
    if (engine.gone) return;
    const room = { id, name: data.path.at(-1)?.name || 'Drive', folders: data.folders, files: data.files };
    const laid = current.current.rooms.get(id || 'drive');
    if (!laid) throw new Error('There is no room for this folder in the house. Open it in the normal Drive.');
    const build = (kit) => {
      const made = buildFolder(kit, memory.current, current.current, room, (entry) => kindFromName(entry.name, entry.mimeType) || 'other');
      dressShelves(engine, made, covers.current);
      return made;
    };
    await move(engine, build, { type: 'folder', id, path: data.path, hidden: Math.max(0, data.files.length - MAX_FILES) + Math.max(0, data.folders.length - laid.doors.length) }, options);
  };

  const goToVault = async () => {
    const engine = house.current;
    if (!engine) return;
    const act = engine.place.acts.find((entry) => entry.run.type === 'vault');
    engine.place.vault?.opened();
    fitVault(current.current);
    setPlan({ ...current.current });
    await move(engine, (kit) => buildVault(kit, vault.items, vault.types), { type: 'vault' }, { act });
  };

  /** Run a move between places. If it cannot start, the door stays shut and the person stays where they are. */
  const travel = async (work) => {
    const engine = house.current;
    if (!engine) return;
    engine.busy = true;
    const slow = setTimeout(() => engine.passage || setWaiting(true), 400);
    try {
      await work();
    } catch (error) {
      toast.error(error.message);
      engine.busy = false;
      setVeiled(false);
    } finally {
      clearTimeout(slow);
      setWaiting(false);
    }
  };

  const parentOf = () => place.path?.at(-2)?.id || null;

  /** Where you are on the map, on every frame. The map is moved directly: React has no part in it. */
  const mapSpot = (engine) => {
    const where = engine.where();
    const room = plan?.rooms.get(where.passage ? trip.current : roomOf(place));
    return room ? (where.passage ? locateIn : locate)(room, where) : null;
  };
  const noted = useRef(0);
  const onMove = useEffectEvent((engine) => {
    const spot = plan && mapSpot(engine);
    if (spot) small.current?.move(spot);
    const now = performance.now();
    if (now - noted.current < NOTED || engine.busy || engine.passage) return;
    noted.current = now;
    // The vault is never where you wake up: its door is.
    // From a seat, it is the floor in front of it.
    const { x, z, yaw } = place.type === 'vault' ? { x: 0, z: -2, yaw: Math.PI } : { ...engine.where(), ...(engine.seat && { x: engine.seat.front.x, z: engine.seat.front.z }) };
    const spotNow = { room: place.type === 'vault' ? 'hall' : roomOf(place), x: Number(x.toFixed(2)), z: Number(z.toFixed(2)), yaw: Number(yaw.toFixed(2)) };
    if (JSON.stringify(spotNow) !== JSON.stringify(memory.current.state.spot)) memory.current.put({ spot: spotNow });
  });

  const onFocus = useEffectEvent((act) => {
    setFocus(act ? { label: nameOf(act), also: act.also?.()?.label } : null);
    // Loading ahead may fail quietly: opening the door asks again.
    if (act?.run.type === 'folder') {
      folder(act.run.id).catch(() => {});
      house.current?.kit.library.fetchFor(identityOf(act.run.id));
    }
    if (act?.run.type === 'back' && place.path?.length) folder(parentOf()).catch(() => {});
  });

  const onAct = useEffectEvent(async (run, act) => {
    setWelcome(false);
    if (run.type === 'item') setOpenId(run.id);
    else if (run.type === 'file') setFile(run.file);
    else if (run.type === 'closet') run.cupboard.wanted = 1;
    else if (run.type === 'none') return undefined;
    else if (run.type === 'do') run.act(house.current);
    else if (run.type === 'vault') {
      if (vault.unlocked) return travel(goToVault);
      try {
        setAsking((await api.get('/vault')).initialized ? 'unlock' : 'setup');
      } catch (error) {
        toast.error(error.message);
      }
    } else if (run.type === 'home') return travel(() => goHome({ act, from: run.from }));
    else if (run.type === 'folder') return travel(() => goToFolder(run.id, { act }));
    else if (place.path.length) return travel(() => goToFolder(parentOf(), { act, from: place.id }));
    else return travel(() => goHome({ act, from: 'drive' }));
    return undefined;
  });

  useEffect(() => {
    const hush = () => sound.setOn(!document.hidden && localStorage.getItem(SOUND) !== 'off');
    hush();
    document.addEventListener('visibilitychange', hush);
    return () => {
      document.removeEventListener('visibilitychange', hush);
      sound.setOn(false);
    };
  }, [sound]);

  /** Begin where you left off. A folder that is gone by now leads to the garden, like a first visit. */
  const wake = useEffectEvent(async (engine, spot) => {
    if (spot && spot.room !== 'hall') {
      try {
        engine.busy = true;
        await goToFolder(spot.room === 'drive' ? null : spot.room, { spot });
        return;
      } catch {
        engine.busy = false;
      }
    }
    await goHome(spot?.room === 'hall' ? { spot } : {});
  });

  const planHouse = useEffectEvent((rooms) => layOut(rooms));

  useEffect(() => { visit.entered = true; }, []);

  // Nothing is lost when the page is closed or put away
  useEffect(() => {
    const keep = () => document.hidden && memory.current?.save({ keepalive: true });
    document.addEventListener('visibilitychange', keep);
    window.addEventListener('pagehide', keep);
    return () => {
      document.removeEventListener('visibilitychange', keep);
      window.removeEventListener('pagehide', keep);
    };
  }, []);

  useEffect(() => {
    let engine;
    let left = false;
    const open = async () => {
      const [library, known] = await Promise.all([
        loadLibrary(night, setProgress),
        api.get('/house').catch(() => null), // without it the house still works, it just forgets
        document.fonts.ready,
      ]);
      if (left) return;
      memory.current ||= new Memory(known?.state, ({ open, seen }) => setMarks({ open, seen }));
      const { state } = memory.current;
      setMarks({ open: state.open, seen: state.seen });
      await planHouse(known?.rooms || [{ id: 'drive', name: 'Drive', parent: 'hall', files: 0 }]);
      if (left) return;
      engine = new House(canvas.current, {
        library,
        night,
        still: matchMedia('(prefers-reduced-motion: reduce)').matches,
        plain: isTv,
        sound,
        onAct: (run, act) => onAct(run, act),
        onFocus: (act) => onFocus(act),
        onVeil: setVeiled,
        onMove: (moving) => onMove(moving),
      });
      house.current = engine;
      await wake(engine, state.spot);
    };
    open().catch((error) => {
      console.error(error);
      if (!left) setFailed(true);
    });
    return () => {
      left = true;
      memory.current?.save({ keepalive: true });
      house.current = null;
      engine?.dispose();
    };
  }, [night, sound]);

  useEffect(() => {
    if (house.current) {
      house.current.paused = dialog;
      house.current.keys.clear();
    }
  }, [dialog]);

  // The right password closes the dialog and opens the door.
  const onLockChange = useEffectEvent(() => {
    const { unlocked } = vault;
    if (unlocked && asking) {
      setAsking(null);
      travel(goToVault);
    }
    // Locked by hand or after ten quiet minutes: nothing stays on the shelves.
    if (!unlocked && place.type === 'vault') {
      setOpenId(null);
      setEditing(null);
      travel(() => goHome({ from: 'vault' }));
    }
  });
  useEffect(() => queueMicrotask(() => onLockChange()), [vault.unlocked, place.type]);

  // Put changes on the shelves without moving the person.
  const restock = useEffectEvent(() => {
    const engine = house.current;
    if (place.type !== 'vault' || !vault.unlocked || !engine || engine.busy || engine.passage) return;
    const spot = engine.eye.clone();
    const before = current.current.rooms.get('vault').long;
    fitVault(current.current);
    setPlan({ ...current.current });
    spot.z += (current.current.rooms.get('vault').long - before) / 2; // as far from the door as before
    const [yaw, pitch] = [engine.yaw, engine.pitch];
    travel(async () => {
      await engine.enter((kit) => {
        const made = buildVault(kit, vault.items, vault.types);
        const look = spot.clone().add({ x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) });
        return { ...made, spawns: { start: { point: spot, look } } };
      }, 'start', { veiled: false });
    });
  });
  useEffect(() => restock(), [vault.items]);

  const toggleSound = () => {
    localStorage.setItem(SOUND, loud ? 'off' : 'on');
    sound.setOn(!loud);
    setLoud(!loud);
  };

  if (failed) {
    return (
      <div className="grid min-h-svh place-content-center gap-4 p-6 text-center">
        <p>3D cannot run in this browser. Turn on hardware acceleration, or try another one.</p>
        <Button asChild className="mx-auto"><Link to="/">Back to the normal site</Link></Button>
      </div>
    );
  }

  const jump = (id) => !house.current?.busy && travel(() => goToFolder(id));
  const openMap = () => {
    const spot = plan && house.current && !house.current.busy && mapSpot(house.current);
    if (spot) setMap(spot);
  };
  const goTo = (id) => {
    setMap(null);
    const engine = house.current;
    if (!engine || engine.busy) return;
    const home = { garden: 'start', hall: 'hall', vault: 'vault' }[id]; // the vault is only as far as its door
    if (home && place.type === 'home') engine.appear(home);
    else if (home) travel(() => goHome({ from: home }));
    else if (id !== roomOf(place)) jump(id === 'drive' ? null : id);
  };
  const onKey = (event) => event.code === 'KeyM' && !event.ctrlKey && !event.metaKey && !event.target.closest?.('input, textarea') && (map ? setMap(null) : !dialog && openMap());
  return (
    <div className="fixed inset-0 overflow-hidden bg-background select-none">
      <Keys onKey={onKey} />
      <canvas ref={canvas} className="block size-full touch-none outline-none" aria-label="A house you can walk through. Everything in it is also on the normal site." />
      <div className={`pointer-events-none absolute inset-0 grid place-items-center bg-background transition-opacity duration-300 motion-reduce:duration-0 ${veiled ? 'opacity-100' : 'opacity-0'}`}>
        {veiled && (progress < 1 ? <span className="text-sm text-muted-foreground tabular-nums">Opening the house… {Math.round(progress * 100)}%</span> : <Spinner className="size-5" />)}
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 *:pointer-events-auto">
        <nav aria-label="Where you are" className="flex min-w-0 flex-wrap items-center rounded-lg border bg-background/85 px-1 py-1 text-sm shadow-xs backdrop-blur">
          <Step onClick={() => !house.current?.busy && travel(() => goHome())} current={place.type === 'home'}>House</Step>
          {place.type === 'vault' && <Step next current>Vault</Step>}
          {place.type === 'folder' && <Step next onClick={() => jump(null)} current={!place.path.length}>Drive</Step>}
          {place.type === 'folder' && place.path.map((step, index) => <Step key={step.id} next onClick={() => jump(step.id)} current={index === place.path.length - 1}>{step.name}</Step>)}
        </nav>
        <div className="flex shrink-0 gap-2">
          {place.type === 'vault' && (
            <>
              <Button size="sm" variant="outline" className={PANEL} onClick={() => setEditing({})}><Plus /><span className="max-sm:sr-only">Add</span></Button>
              <Button size="sm" variant="outline" className={PANEL} onClick={vault.lock}><Lock /><span className="max-sm:sr-only">Lock</span></Button>
            </>
          )}
          <Button size="icon-sm" variant="outline" className={PANEL} aria-label="Sound" aria-pressed={loud} onClick={toggleSound}>{loud ? <Volume2 /> : <VolumeX />}</Button>
          <Button size="sm" variant="outline" className={PANEL} asChild><Link to="/"><X /> Exit 3D</Link></Button>
        </div>
      </div>

      {plan && !veiled && <MiniMap ref={small} plan={plan} seen={marks.seen} open={marks.open} night={night} onOpen={openMap} />}

      {!veiled && !dialog && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 p-5 text-center">
          {waiting && !focus && <p className="flex items-center gap-2 rounded-lg border bg-background/85 px-3 py-2 text-xs backdrop-blur"><Spinner /> Opening…</p>}
          {focus && (
            <div className="pointer-events-auto flex max-w-full flex-wrap justify-center gap-2">
              <Button className="max-w-full shadow-lg" onClick={() => house.current?.focus && house.current.use(house.current.focus)}>
                <span className="truncate">{focus.label}</span>
              </Button>
              {focus.also && <Button variant="outline" className={`shadow-lg ${PANEL}`} onClick={() => house.current?.useAlso(house.current.focus)}>{focus.also}</Button>}
            </div>
          )}
          {welcome && <p className="rounded-lg sm:mx-48 border bg-background/85 px-3 py-2 text-xs text-muted-foreground backdrop-blur">{isTv ? 'The arrows on your remote walk and turn, and OK opens things. Walk into doors to open them.' : <>Press and hold to walk, drag to look, walk into doors to open them. Scroll or pinch to zoom out.<span className="max-md:hidden"> W A S D works too.</span></>}</p>}
          {place.hidden > 0 && <p className="rounded-lg border bg-background/85 px-3 py-2 text-xs text-muted-foreground backdrop-blur">{place.hidden} more did not fit in this room. See them all in the normal Drive.</p>}
        </div>
      )}

      <Dialog open={Boolean(map)} onOpenChange={(open) => !open && setMap(null)}>
        <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-[min(94vw,1200px)]">
          <DialogHeader className="border-b px-5 py-3.5 text-left">
            <DialogTitle>Your house</DialogTitle>
            <DialogDescription>Pick a room to go there. Dashed rooms are ones you have not been in yet.</DialogDescription>
          </DialogHeader>
          {map && <FullMap plan={plan} seen={marks.seen} open={marks.open} night={night} here={map} onGo={goTo} />}
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(asking && !vault.unlocked)} onOpenChange={(open) => !open && setAsking(null)}>
        <DialogContent className="sm:max-w-md [&_[data-slot=card]]:border-0 [&_[data-slot=card]]:py-0 [&_[data-slot=card]]:shadow-none [&_[data-slot=card-content]]:px-0">
          <DialogHeader>
            <DialogTitle>{asking === 'setup' ? 'Set up your vault' : 'Open the vault'}</DialogTitle>
            <DialogDescription>{asking === 'setup' ? 'The door gets its first password.' : 'The door opens with your master password.'}</DialogDescription>
          </DialogHeader>
          {asking === 'setup' ? <Setup onDone={() => {}} /> : <Unlock />}
        </DialogContent>
      </Dialog>
      <Sheet open={Boolean(item)} onOpenChange={(open) => !open && setOpenId(null)}>
        {item && <Details key={item.id} item={item} close={() => setOpenId(null)} edit={() => { setOpenId(null); setEditing(item); }} />}
      </Sheet>
      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        {editing && <Editor key={editing.id || 'new'} item={editing} close={() => setEditing(null)} />}
      </Dialog>
      <Dialog open={Boolean(file)} onOpenChange={(open) => !open && setFile(null)}>
        {file && <Preview key={file.id} file={file} />}
      </Dialog>
    </div>
  );
}

/** Listens for keys with whatever the page knows at that moment. */
function Keys({ onKey }) {
  const press = useEffectEvent(onKey);
  useEffect(() => {
    const listen = (event) => press(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
  return null;
}

const Step = ({ next, current, onClick, children }) => (
  <>
    {next && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />}
    {current ? <span aria-current="page" className="max-w-40 truncate px-2 py-0.5 font-medium">{children}</span> : <button type="button" onClick={onClick} className="max-w-40 truncate rounded px-2 py-0.5 text-muted-foreground hover:text-foreground">{children}</button>}
  </>
);

/** Make covers for the shelves, two at a time and nearest first. A file that has none keeps its plain look. */
function dressShelves(engine, place, made) {
  if (navigator.connection?.saveData) return;
  const waiting = [...place.covers];
  const here = () => !engine.gone && !place.gone;
  const work = async () => {
    while (waiting.length && here()) {
      const entry = waiting.shift();
      const { file } = entry;
      try {
        if (!made.has(file.id)) {
          const { url } = await api.get(`/drive/files/${file.id}/url`);
          if (!here()) return;
          made.set(file.id, await makeCover(file, url));
        }
        if (made.get(file.id) && here()) engine.showCover(entry, made.get(file.id));
      } catch {
        made.set(file.id, null);
      }
    }
  };
  work();
  work();
}
