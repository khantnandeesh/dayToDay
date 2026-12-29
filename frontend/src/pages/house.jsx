import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ChevronRight, Lock, Plus, X } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/kbd';
import { Sheet } from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { useVault } from '@/context/vault';
import { House } from '@/house/engine';
import { MAX_FILES, MAX_FOLDERS, buildFolder, buildHome, buildVault } from '@/house/places';
import { api } from '@/lib/api';
import { makeCover } from '@/lib/covers';
import { kindFromName } from '@/lib/file-source';
import { Preview } from '@/pages/drive';
import { Details, Editor, Setup, Unlock } from '@/pages/vault';

const PANEL = 'bg-background/85 backdrop-blur hover:bg-accent dark:bg-background/85 dark:hover:bg-accent';
const HOME = { type: 'home' };

/** The same vault and Drive, as a house to walk through. */
export default function HousePage() {
  const { resolvedTheme } = useTheme();
  const vault = useVault();
  const canvas = useRef(null);
  const house = useRef(null);
  const covers = useRef(new Map()); // kept in memory for this visit only
  const [place, setPlace] = useState(HOME);
  const [veiled, setVeiled] = useState(true);
  const [focus, setFocus] = useState(null);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(null); // 'unlock' or 'setup'
  const [openId, setOpenId] = useState(null);
  const [editing, setEditing] = useState(null);
  const [file, setFile] = useState(null);
  const [welcome, setWelcome] = useState(true);
  const night = resolvedTheme === 'dark';
  const item = vault.items.find((entry) => entry.id === openId);
  const dialog = Boolean(asking || item || editing || file);

  const goHome = async (from) => {
    await house.current?.enter(buildHome, from);
    setPlace(HOME);
  };

  const goToFolder = async (id, from) => {
    const data = await api.get(id ? `/drive?folder=${id}` : '/drive');
    const engine = house.current;
    if (!engine) return;
    const names = ['Drive', ...data.path.map((step) => step.name)];
    const room = { name: names.at(-1), parentName: names.at(-2) || 'the hall', folders: data.folders, files: data.files, depth: data.path.length };
    await engine.enter((kit) => buildFolder(kit, room, (entry) => kindFromName(entry.name, entry.mimeType) || 'other'), from);
    setPlace({ type: 'folder', id, path: data.path, hidden: Math.max(0, data.files.length - MAX_FILES) + Math.max(0, data.folders.length - MAX_FOLDERS) });
    dressShelves(engine, covers.current);
  };

  const goToVault = async () => {
    const engine = house.current;
    const door = engine?.place.vault;
    if (door) {
      engine.busy = true;
      door.opened();
      await engine.tween(3, door.swing);
      await engine.walk(engine.place.acts[0].look.clone().setZ(-5.2), engine.place.acts[0].look.clone().setZ(-9), { free: true });
    }
    await engine?.enter((kit) => buildVault(kit, vault.items, vault.types));
    setPlace({ type: 'vault' });
  };

  /** Run a move between places, and give control back if it fails. */
  const travel = async (work) => {
    try {
      await work();
    } catch (error) {
      toast.error(error.message);
      if (house.current) {
        house.current.busy = false;
        setVeiled(false);
        await goHome().catch(() => {});
      }
    }
  };

  const onAct = useEffectEvent(async (run, act) => {
    const engine = house.current;
    setWelcome(false);
    if (run.type === 'item') setOpenId(run.id);
    else if (run.type === 'file') setFile(run.file);
    else if (run.type === 'closet') run.cupboard.wanted = 1;
    else if (run.type === 'none') return undefined;
    else if (run.type === 'vault') {
      if (vault.unlocked) return travel(goToVault);
      try {
        setAsking((await api.get('/vault')).initialized ? 'unlock' : 'setup');
      } catch (error) {
        toast.error(error.message);
      }
    } else {
      await travel(async () => {
        await engine.pass(act);
        if (run.type === 'home') return goHome(run.from);
        if (run.type === 'folder') return goToFolder(run.id);
        if (!place.path.length) return goHome('drive');
        return goToFolder(place.path.at(-2)?.id || null, place.id);
      });
    }
    return undefined;
  });

  useEffect(() => {
    let engine;
    try {
      engine = new House(canvas.current, {
        night,
        still: matchMedia('(prefers-reduced-motion: reduce)').matches,
        onAct: (run, act) => onAct(run, act),
        onFocus: setFocus,
        onVeil: setVeiled,
      });
    } catch (error) {
      console.error(error);
      queueMicrotask(() => setFailed(true));
      return undefined;
    }
    house.current = engine;
    document.fonts.ready.then(() => !engine.gone && engine.enter(buildHome)).then(() => setPlace(HOME));
    return () => {
      house.current = null;
      engine.dispose();
    };
  }, [night]);

  useEffect(() => {
    if (house.current) {
      house.current.paused = dialog;
      house.current.keys.clear();
    }
  }, [dialog]);

  // The right password closes the dialog and opens the door.
  const onLockChange = useEffectEvent((unlocked) => {
    if (unlocked && asking) {
      setAsking(null);
      travel(goToVault);
    }
    // Locked by hand or after ten quiet minutes: nothing stays on the shelves.
    if (!unlocked && place.type === 'vault') {
      setOpenId(null);
      setEditing(null);
      travel(() => goHome('vault'));
    }
  });
  useEffect(() => queueMicrotask(() => onLockChange(vault.unlocked)), [vault.unlocked]);

  // Put changes on the shelves without moving the person.
  const restock = useEffectEvent(() => {
    const engine = house.current;
    if (place.type !== 'vault' || !vault.unlocked || !engine || engine.busy) return;
    const spot = engine.camera.position.clone();
    const [yaw, pitch] = [engine.yaw, engine.pitch];
    travel(async () => {
      await engine.enter((kit) => {
        const made = buildVault(kit, vault.items, vault.types);
        const look = spot.clone().add({ x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) });
        return { ...made, spawns: { start: { point: spot, look } } };
      });
    });
  });
  useEffect(() => restock(), [vault.items]);

  if (failed) {
    return (
      <div className="grid min-h-svh place-content-center gap-4 p-6 text-center">
        <p>3D cannot run in this browser. Turn on hardware acceleration, or try another one.</p>
        <Button asChild className="mx-auto"><Link to="/">Back to the normal site</Link></Button>
      </div>
    );
  }

  const jump = (id) => !house.current?.busy && travel(() => goToFolder(id));
  return (
    <div className="fixed inset-0 overflow-hidden bg-background select-none">
      <canvas ref={canvas} className="block size-full touch-none outline-none" aria-label="A house you can walk through. Everything in it is also on the normal site." />
      <div className={`pointer-events-none absolute inset-0 grid place-items-center bg-background transition-opacity duration-300 motion-reduce:duration-0 ${veiled ? 'opacity-100' : 'opacity-0'}`}>
        {veiled && <Spinner className="size-5" />}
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
          <Button size="sm" variant="outline" className={PANEL} asChild><Link to="/"><X /> Exit 3D</Link></Button>
        </div>
      </div>

      {!veiled && !dialog && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 p-5 text-center">
          {focus && (
            <Button className="pointer-events-auto max-w-full shadow-lg" onClick={() => house.current?.focus && house.current.use(house.current.focus)}>
              <span className="truncate">{focus}</span> <Kbd className="max-md:hidden">E</Kbd>
            </Button>
          )}
          {welcome && <p className="rounded-lg border bg-background/85 px-3 py-2 text-xs text-muted-foreground backdrop-blur">Tap where you want to go. Drag to look around.<span className="max-md:hidden"> Or walk with W A S D.</span></p>}
          {place.hidden > 0 && <p className="rounded-lg border bg-background/85 px-3 py-2 text-xs text-muted-foreground backdrop-blur">{place.hidden} more did not fit in this room. See them all in the normal Drive.</p>}
        </div>
      )}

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

const Step = ({ next, current, onClick, children }) => (
  <>
    {next && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />}
    {current ? <span aria-current="page" className="max-w-40 truncate px-2 py-0.5 font-medium">{children}</span> : <button type="button" onClick={onClick} className="max-w-40 truncate rounded px-2 py-0.5 text-muted-foreground hover:text-foreground">{children}</button>}
  </>
);

/** Make covers for the shelves, two at a time and nearest first. A file that has none keeps its plain look. */
function dressShelves(engine, made) {
  const { place } = engine;
  if (navigator.connection?.saveData) return;
  const waiting = [...place.covers];
  const here = () => !engine.gone && engine.place === place;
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
