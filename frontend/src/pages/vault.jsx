import { useEffect, useMemo, useState } from 'react';
import { Bot, ExternalLink, Eye, EyeOff, KeyRound, Lock, Plus, RefreshCw, Search, Star, Trash2, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { CopyButton } from '@/components/copy-button';
import { EmptyState, LoadError, LoadingRows, Page } from '@/components/page';
import { PasswordInput, PasswordStrength } from '@/components/password-input';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@/components/ui/item';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useDialogs } from '@/context/dialogs';
import { openForAi, useVault } from '@/context/vault';
import { useResource } from '@/hooks/use-resource';
import { api } from '@/lib/api';
import { ago, time } from '@/lib/format';
import { generatePassword } from '@/lib/vault-crypto';
import { isSecret, typeOf } from '@/lib/vault-types';

export default function Vault() {
  const vault = useVault();
  const { data, error, loading, reload } = useResource('/vault');
  // /vault?ai=1 is the link the MCP server hands out when an app finds the vault locked.
  const [params, setParams] = useSearchParams();
  const aiOpen = params.has('ai');
  const setAiOpen = (open) => setParams(open ? { ai: '1' } : {}, { replace: true });
  const ready = vault.unlocked || data?.initialized;

  let body;
  if (vault.unlocked) body = <Items />;
  else if (loading && !data) body = <LoadingRows />;
  else if (error) body = <LoadError error={error} retry={reload} />;
  else body = data.initialized ? <Unlock /> : <Setup onDone={reload} />;

  return (
    <Page
      title="Vault"
      description="Encrypted in your browser. Only you can open it."
      actions={
        <>
          {ready && <Button variant="outline" onClick={() => setAiOpen(true)}><Bot /> AI access</Button>}
          {vault.unlocked && <Button variant="outline" onClick={vault.lock}><Lock /> Lock</Button>}
        </>
      }
    >
      {body}
      <Dialog open={Boolean(aiOpen && ready)} onOpenChange={setAiOpen}>
        <AiAccess close={() => setAiOpen(false)} />
      </Dialog>
    </Page>
  );
}

function Unlock() {
  const { unlock } = useVault();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (await unlock(password)) return;
      setError('That is not the master password.');
    } catch (problem) {
      setError(problem.message);
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="mx-auto w-full max-w-sm rounded-xl border bg-card p-6 shadow-xs">
      <FieldGroup>
        <Field data-invalid={Boolean(error)}>
          <FieldLabel htmlFor="master">Master password</FieldLabel>
          <PasswordInput id="master" autoFocus autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <FieldError>{error}</FieldError>}
        </Field>
        <SubmitButton busy={busy} disabled={!password}>Unlock</SubmitButton>
      </FieldGroup>
    </form>
  );
}

function Setup({ onDone }) {
  const { create } = useVault();
  const [form, setForm] = useState({ password: '', again: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (form.password !== form.again) return setError('The two passwords do not match.');
    setBusy(true);
    try {
      await create(form.password);
      return await onDone();
    } catch (problem) {
      setError(problem.message);
      return setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mx-auto w-full max-w-md rounded-xl border bg-card p-6 shadow-xs">
      <h2 className="font-semibold">Choose a master password</h2>
      <p className="mt-1 mb-6 text-sm text-muted-foreground">
        It encrypts everything in the vault and never leaves this browser. Nobody can reset it, so if you forget it, the vault is lost. A few random words work well.
      </p>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="master">Master password</FieldLabel>
          <PasswordInput id="master" autoComplete="off" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <PasswordStrength password={form.password} min={12} />
        </Field>
        <Field>
          <FieldLabel htmlFor="again">Repeat it</FieldLabel>
          <PasswordInput id="again" autoComplete="off" value={form.again} onChange={(e) => setForm({ ...form, again: e.target.value })} />
        </Field>
        {error && <FieldError>{error}</FieldError>}
        <SubmitButton busy={busy} disabled={form.password.length < 12}>Create vault</SubmitButton>
      </FieldGroup>
    </form>
  );
}

// --- List ---

const subtitle = (item, types) => {
  const field = item.fields?.find((entry) => entry.value && !isSecret(entry) && !['url', 'textarea'].includes(entry.type));
  return field?.value || typeOf(types, item.type).label;
};

function Items() {
  const { items, types } = useVault();
  const [search, setSearch] = useState('');
  const [type, setType] = useState('all');
  const [openId, setOpenId] = useState(null);
  const [editing, setEditing] = useState(null);

  const shown = useMemo(() => {
    const text = search.trim().toLowerCase();
    return items
      .filter((item) => type === 'all' || item.type === type)
      .filter((item) => !text || [item.title, subtitle(item, types), ...(item.tags || [])].join(' ').toLowerCase().includes(text))
      .sort((a, b) => b.isFavorite - a.isFavorite || String(a.title).localeCompare(String(b.title)));
  }, [items, types, search, type]);
  const open = items.find((item) => item.id === openId);

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <InputGroup className="min-w-48 flex-1">
          <InputGroupAddon><Search /></InputGroupAddon>
          <InputGroupInput type="search" aria-label="Search the vault" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </InputGroup>
        <Select value={type} onValueChange={setType}>
          <SelectTrigger className="w-40" aria-label="Type"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            {Object.entries(types).map(([id, entry]) => <SelectItem key={id} value={id}>{entry.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button onClick={() => setEditing({})}><Plus /> Add</Button>
      </div>

      {!items.length ? (
        <EmptyState icon={KeyRound} title="Nothing here yet" description="Save a login, card, Wi-Fi password or private note." />
      ) : !shown.length ? (
        <EmptyState icon={Search} title="No matches" />
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-xs">
          {shown.map((item) => {
            const { icon: Icon } = typeOf(types, item.type);
            const password = item.fields?.find((field) => isSecret(field) && field.value);
            return (
              <li key={item.id} className="relative transition-colors hover:bg-accent/50">
                <Item size="sm" className="flex-nowrap">
                  <ItemMedia variant="icon"><Icon /></ItemMedia>
                  <ItemContent className="min-w-0">
                    <ItemTitle className="w-full">
                      <button type="button" className="truncate text-left outline-none after:absolute after:inset-0 focus-visible:underline" onClick={() => setOpenId(item.id)}>{item.title}</button>
                      {item.isFavorite && <Star className="size-3 shrink-0 fill-current" aria-label="Favorite" />}
                    </ItemTitle>
                    <ItemDescription className="line-clamp-1">{subtitle(item, types)}</ItemDescription>
                  </ItemContent>
                  {password && <ItemActions className="relative z-10"><CopyButton value={password.value} label={`Copy ${password.label}`} /></ItemActions>}
                </Item>
              </li>
            );
          })}
        </ul>
      )}

      <Sheet open={Boolean(open)} onOpenChange={(next) => !next && setOpenId(null)}>
        {open && <Details key={open.id} item={open} close={() => setOpenId(null)} edit={() => { setOpenId(null); setEditing(open); }} />}
      </Sheet>
      <Dialog open={Boolean(editing)} onOpenChange={(next) => !next && setEditing(null)}>
        {editing && <Editor key={editing.id || 'new'} item={editing} close={() => setEditing(null)} />}
      </Dialog>
    </>
  );
}

const safeUrl = (value) => {
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
};

function Details({ item, close, edit }) {
  const { types, save, remove } = useVault();
  const { ask } = useDialogs();

  const toggleFavorite = async () => {
    try {
      await save({ ...item, isFavorite: !item.isFavorite });
    } catch (error) {
      toast.error(error.message);
    }
  };
  const confirmDelete = () =>
    ask({
      title: `Delete “${item.title}”?`,
      description: 'This cannot be undone.',
      action: 'Delete',
      destructive: true,
      onSubmit: async () => {
        await remove(item.id);
        close();
      },
    });

  return (
    <SheetContent className="w-full sm:max-w-md">
      <SheetHeader>
        <SheetTitle className="pr-8 break-words">{item.title}</SheetTitle>
        <SheetDescription>{typeOf(types, item.type).label} · Changed {ago(item.updatedAt).toLowerCase()}</SheetDescription>
      </SheetHeader>
      <div className="grid flex-1 auto-rows-min gap-5 overflow-y-auto px-4">
        {item.fields?.filter((field) => field.value).map((field, index) => <Value key={index} field={field} />)}
        {item.notes && <Value field={{ label: 'Notes', type: 'textarea', value: item.notes }} />}
        {item.tags?.length > 0 && <Value field={{ label: 'Tags', value: item.tags.join(', ') }} />}
        {item.broken && <p className="text-sm text-muted-foreground">This item was saved with a different master password.</p>}
      </div>
      <SheetFooter className="flex-row">
        <Button className="flex-1" onClick={edit} disabled={item.broken}>Edit</Button>
        <Button variant="outline" size="icon" aria-pressed={item.isFavorite} aria-label="Favorite" onClick={toggleFavorite} disabled={item.broken}>
          <Star className={item.isFavorite ? 'fill-current' : undefined} />
        </Button>
        <Button variant="outline" size="icon" aria-label="Delete" onClick={confirmDelete}><Trash2 /></Button>
      </SheetFooter>
    </SheetContent>
  );
}

function Value({ field }) {
  const secret = isSecret(field);
  const [visible, setVisible] = useState(!secret);
  const url = field.type === 'url' && safeUrl(field.value);
  return (
    <div className="grid grid-cols-[1fr_auto] items-start gap-2">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{field.label}</p>
        <p className={`mt-0.5 text-sm break-words whitespace-pre-wrap ${secret ? 'font-mono' : ''}`}>{visible ? field.value : '••••••••••••'}</p>
      </div>
      <div className="flex">
        {secret && (
          <Button variant="ghost" size="icon-sm" aria-label={visible ? 'Hide' : 'Show'} onClick={() => setVisible(!visible)}>{visible ? <EyeOff /> : <Eye />}</Button>
        )}
        {url && (
          <Button variant="ghost" size="icon-sm" asChild><a href={url} target="_blank" rel="noopener noreferrer" aria-label="Open website"><ExternalLink /></a></Button>
        )}
        <CopyButton value={field.value} label={`Copy ${field.label}`} />
      </div>
    </div>
  );
}

// --- Editor ---

const copyFields = (fields = []) => fields.map((field) => ({ id: crypto.randomUUID(), label: field.label, type: field.type || 'text', value: field.value || '' }));

function Editor({ item, close }) {
  const { types, save, saveTemplate } = useVault();
  const { ask } = useDialogs();
  const isNew = !item.id;
  const [form, setForm] = useState(() => ({
    title: item.title || '',
    type: item.type || 'website',
    fields: copyFields(isNew ? types.website.fields : item.fields),
    notes: item.notes || '',
    tags: (item.tags || []).join(', '),
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const setField = (id, change) => setForm({ ...form, fields: form.fields.map((field) => (field.id === id ? { ...field, ...change } : field)) });
  const changeType = (type) => {
    const filled = form.fields.some((field) => field.value && field.value !== types[form.type]?.fields.find((entry) => entry.label === field.label)?.value);
    setForm({ ...form, type, ...(!filled && { fields: copyFields(types[type]?.fields) }) });
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await save({
        ...item,
        ...form,
        title: form.title.trim(),
        fields: form.fields.filter((field) => field.label.trim()).map(({ label, type, value }) => ({ label: label.trim(), type, value })),
        tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
      });
      close();
    } catch (problem) {
      setError(problem.message);
      setBusy(false);
    }
  };

  return (
    <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg" onInteractOutside={(event) => event.preventDefault()}>
      <form onSubmit={submit} className="grid gap-6" autoComplete="off">
        <DialogHeader>
          <DialogTitle>{isNew ? 'Add to vault' : 'Edit item'}</DialogTitle>
          <DialogDescription className="sr-only">Everything except the type is encrypted before it is saved.</DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
            <Field>
              <FieldLabel htmlFor="title">Title</FieldLabel>
              <Input id="title" required autoFocus maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </Field>
            <Field>
              <FieldLabel htmlFor="type">Type</FieldLabel>
              <Select value={form.type} onValueChange={changeType}>
                <SelectTrigger id="type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(types).map(([id, entry]) => <SelectItem key={id} value={id}>{entry.label}</SelectItem>)}
                  {!types[form.type] && <SelectItem value={form.type}>Other</SelectItem>}
                </SelectContent>
              </Select>
            </Field>
          </div>

          {form.fields.map((field) => (
            <Field key={field.id}>
              <div className="flex items-center gap-1">
                <input
                  aria-label="Field name"
                  value={field.label}
                  onChange={(e) => setField(field.id, { label: e.target.value })}
                  className="min-w-0 flex-1 rounded-sm bg-transparent text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                />
                {isSecret(field) && field.type !== 'textarea' && (
                  <Button type="button" variant="ghost" size="xs" onClick={() => setField(field.id, { value: generatePassword() })}><RefreshCw /> Generate</Button>
                )}
                <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove ${field.label}`} onClick={() => setForm({ ...form, fields: form.fields.filter((entry) => entry.id !== field.id) })}><X /></Button>
              </div>
              {field.type === 'textarea' ? (
                <Textarea aria-label={field.label} value={field.value} rows={4} onChange={(e) => setField(field.id, { value: e.target.value })} />
              ) : isSecret(field) ? (
                <PasswordInput aria-label={field.label} autoComplete="off" className="font-mono" value={field.value} onChange={(e) => setField(field.id, { value: e.target.value })} />
              ) : (
                <Input aria-label={field.label} type={['email', 'date'].includes(field.type) ? field.type : 'text'} value={field.value} onChange={(e) => setField(field.id, { value: e.target.value })} />
              )}
            </Field>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setForm({ ...form, fields: [...form.fields, ...copyFields([{ label: 'New field' }])] })}><Plus /> Text field</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setForm({ ...form, fields: [...form.fields, ...copyFields([{ label: 'New secret', type: 'password' }])] })}><Plus /> Secret field</Button>
            {form.fields.length > 0 && (
              <Button
                type="button" variant="ghost" size="sm"
                onClick={() => ask({ title: 'Save these fields as a type', description: 'Field names are saved, not their values. The names are not encrypted.', label: 'Name', action: 'Save', onSubmit: (label) => saveTemplate(label, form.fields) })}
              >
                Save as type
              </Button>
            )}
          </div>
          <Field>
            <FieldLabel htmlFor="notes">Notes</FieldLabel>
            <Textarea id="notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="tags">Tags</FieldLabel>
            <Input id="tags" placeholder="work, shared" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
          </Field>
          {error && <FieldError>{error}</FieldError>}
        </FieldGroup>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={close}>Cancel</Button>
          <SubmitButton busy={busy}>Save</SubmitButton>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

// --- AI access ---

const PERMISSIONS = [
  { id: 'read', label: 'Read secrets', description: 'The app sees passwords. They become part of its conversation.' },
  { id: 'write', label: 'Add and change items' },
  { id: 'delete', label: 'Delete items' },
];

function AiAccess({ close }) {
  const { data, reload } = useResource('/vault/ai');
  const [password, setPassword] = useState('');
  const [minutes, setMinutes] = useState('15');
  const [permissions, setPermissions] = useState({ read: false, write: false, delete: false });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const expiresAt = data?.expiresAt;

  useEffect(() => {
    if (!expiresAt) return undefined;
    const timer = setTimeout(reload, Math.max(0, expiresAt - Date.now()) + 500);
    return () => clearTimeout(timer);
  }, [expiresAt, reload]);

  const open = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (!(await openForAi(password, Number(minutes), permissions))) throw new Error('That is not the master password.');
      toast.success(`Open to your AI apps for ${minutes} minutes`);
      setPassword('');
      close();
      await reload();
    } catch (problem) {
      setError(problem.message);
    }
    setBusy(false);
  };
  const end = async () => {
    try {
      await api.post('/vault/ai/close');
      await reload();
    } catch (problem) {
      setError(problem.message);
    }
  };

  if (data?.active) {
    const allowed = PERMISSIONS.filter((entry) => data.permissions[entry.id]).map((entry) => entry.label.toLowerCase());
    return (
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>AI apps can use the vault</DialogTitle>
          <DialogDescription>Until {time(data.expiresAt)}. They can see titles{allowed.length ? `, ${allowed.join(', ')}` : ''}, and make one-time links for you.</DialogDescription>
        </DialogHeader>
        {error && <FieldError>{error}</FieldError>}
        <DialogFooter><Button variant="destructive" onClick={end}>End access now</Button></DialogFooter>
      </DialogContent>
    );
  }

  return (
    <DialogContent className="sm:max-w-md">
      <form onSubmit={open} className="grid gap-6">
        <DialogHeader>
          <DialogTitle>Let AI apps use the vault</DialogTitle>
          <DialogDescription>Applies to connected apps you gave vault permission. They can see item titles and make one-time links that only you can open. The server holds your vault key in memory until the time is up.</DialogDescription>
        </DialogHeader>
        <FieldGroup>
          {PERMISSIONS.map((entry) => (
            <Field key={entry.id} orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor={`ai-${entry.id}`}>{entry.label}</FieldLabel>
                {entry.description && <FieldDescription>{entry.description}</FieldDescription>}
              </FieldContent>
              <Switch id={`ai-${entry.id}`} checked={permissions[entry.id]} onCheckedChange={(on) => setPermissions({ ...permissions, [entry.id]: on })} />
            </Field>
          ))}
          <Field orientation="horizontal">
            <FieldLabel htmlFor="minutes" className="flex-1">For how long</FieldLabel>
            <Select value={minutes} onValueChange={setMinutes}>
              <SelectTrigger id="minutes" className="w-32"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="15">15 minutes</SelectItem>
                <SelectItem value="60">1 hour</SelectItem>
                <SelectItem value="120">2 hours</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field data-invalid={Boolean(error)}>
            <FieldLabel htmlFor="ai-password">Master password</FieldLabel>
            <PasswordInput id="ai-password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
            {error && <FieldError>{error}</FieldError>}
          </Field>
        </FieldGroup>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={close}>Cancel</Button>
          <SubmitButton busy={busy} disabled={!password}>Open vault</SubmitButton>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
