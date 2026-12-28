import { useEffect, useState } from 'react';
import { ArrowRight, Bot, HardDrive, KeyRound, Plus, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Page } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/auth';
import { useResource } from '@/hooks/use-resource';
import { bytes, day } from '@/lib/format';

export default function Home() {
  const { user } = useAuth();
  const { data: vault } = useResource('/vault');
  const { data: drive } = useResource('/drive');
  const { data: ai } = useResource('/connect/apps');

  const cards = [
    { to: '/vault', icon: KeyRound, label: 'Vault', detail: vault && (vault.initialized ? `${vault.items.length} ${vault.items.length === 1 ? 'item' : 'items'}` : 'Not set up yet') },
    { to: '/drive', icon: HardDrive, label: 'Drive', detail: drive && `${bytes(drive.usage)} of ${bytes(drive.quota)} used` },
    { to: '/ai', icon: Bot, label: 'AI apps', detail: ai && (ai.apps.length ? `${ai.apps.length} connected` : 'None connected') },
  ];

  return (
    <Page title={`Hello, ${user.name.split(' ')[0]}`}>
      <div className="grid gap-3 sm:grid-cols-3">
        {cards.map(({ to, icon: Icon, label, detail }) => (
          <Link key={to} to={to} className="group flex flex-col gap-6 rounded-xl border bg-card p-5 shadow-xs outline-none transition-colors hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <span className="flex items-center justify-between text-muted-foreground">
              <Icon className="size-5" />
              <ArrowRight className="size-4 opacity-0 transition-opacity group-hover:opacity-100" />
            </span>
            <span>
              <span className="block font-medium">{label}</span>
              <span className="block min-h-5 text-sm text-muted-foreground">{detail}</span>
            </span>
          </Link>
        ))}
      </div>
      <Notes />
    </Page>
  );
}

const KEY = 'daytoday_notes';

function Notes() {
  const [notes, setNotes] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(notes)), [notes]);

  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-medium">Notes</h2>
          <p className="text-sm text-muted-foreground">Kept in this browser only. Put anything private in the vault.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setNotes([{ id: Date.now(), text: '' }, ...notes])}>
          <Plus /> Note
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {notes.map((note) => (
          <div key={note.id} className="group relative">
            <Textarea
              aria-label="Note"
              autoFocus={!note.text}
              value={note.text}
              placeholder="Write something…"
              className="min-h-32 resize-none pb-9"
              onChange={(event) => setNotes(notes.map((entry) => (entry.id === note.id ? { ...entry, text: event.target.value } : entry)))}
            />
            <div className="absolute inset-x-3 bottom-1.5 flex items-center justify-between text-xs text-muted-foreground">
              {day(note.id)}
              <Button variant="ghost" size="icon-xs" aria-label="Delete note" onClick={() => setNotes(notes.filter((entry) => entry.id !== note.id))}>
                <Trash2 />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
