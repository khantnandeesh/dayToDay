import { useEffect, useState } from 'react';
import { Bot, KeyRound, SlidersHorizontal } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { CopyButton } from '@/components/copy-button';
import { LoadError, LoadingRows, Page } from '@/components/page';
import { PasswordInput } from '@/components/password-input';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useDialogs } from '@/context/dialogs';
import { openForAi } from '@/context/vault';
import { useResource } from '@/hooks/use-resource';
import { api } from '@/lib/api';
import { ago, eventLabel, time } from '@/lib/format';

/** The one place for everything about AI apps: connect, permissions, vault access and what they did. */
export default function Ai() {
  const { data, error, reload } = useResource('/connect/apps');

  // People approve an app in another tab, then come back here.
  useEffect(() => {
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);

  return (
    <Page title="AI apps" description="Let Claude, ChatGPT, Cursor and others use your Drive and vault." className="max-w-3xl gap-8">
      <Connect />
      {error ? (
        <LoadError error={error} retry={reload} />
      ) : !data ? (
        <LoadingRows />
      ) : (
        <>
          <Group title="Connected">
            <Apps apps={data.apps} permissions={data.permissions} reload={reload} />
          </Group>
          <Group title="Vault">
            <VaultAccess onChange={reload} />
          </Group>
          {data.activity.length > 0 && (
            <Group title="Recent">
              <Activity entries={data.activity} />
            </Group>
          )}
        </>
      )}
    </Page>
  );
}

const Group = ({ title, children }) => (
  <section>
    <h2 className="mb-3 text-sm font-medium">{title}</h2>
    {children}
  </section>
);

function Connect() {
  const url = `${window.location.origin}/mcp`;
  return (
    <div className="rounded-xl border bg-card p-5 shadow-xs">
      <Field>
        <FieldLabel htmlFor="mcp-url">Connect an app</FieldLabel>
        <div className="flex gap-2">
          <Input id="mcp-url" readOnly value={url} className="font-mono text-sm" onFocus={(e) => e.target.select()} />
          <CopyButton value={url} label="Copy address" variant="outline" size="icon" />
        </div>
        <FieldDescription>In the app, add a custom connector or remote MCP server with this address. Then approve it here when it asks.</FieldDescription>
      </Field>
      <CopyButton value={`claude mcp add --transport http daytoday ${url}`} variant="outline" className="mt-4">Copy command for Claude Code</CopyButton>
    </div>
  );
}

function Apps({ apps, permissions, reload }) {
  const { ask } = useDialogs();
  if (!apps.length) return <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No apps yet</p>;

  const toggle = async (app, id, on) => {
    try {
      await api.patch(`/connect/apps/${app.id}`, { scopes: permissions.map((entry) => entry.id).filter((entry) => (entry === id ? on : app.scopes.includes(entry))) });
      await reload();
    } catch (error) {
      toast.error(error.message);
    }
  };
  const disconnect = (app) =>
    ask({
      title: `Disconnect ${app.name}?`,
      description: 'It loses access immediately.',
      action: 'Disconnect',
      destructive: true,
      onSubmit: async () => {
        await api.delete(`/connect/apps/${app.id}`);
        reload();
      },
    });

  return (
    <ItemGroup className="gap-2">
      {apps.map((app) => {
        const allowed = permissions.filter((entry) => app.scopes.includes(entry.id)).length;
        return (
          <Item key={app.id} variant="outline" size="sm" role="listitem">
            <ItemMedia variant="icon"><Bot /></ItemMedia>
            <ItemContent className="min-w-0">
              <ItemTitle className="truncate">{app.name}</ItemTitle>
              <ItemDescription>Used {ago(app.lastUsed).toLowerCase()}</ItemDescription>
            </ItemContent>
            <ItemActions>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline" aria-label={`Permissions for ${app.name}`}><SlidersHorizontal /> {allowed} of {permissions.length}</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-w-80">
                  {permissions.map((entry) => (
                    <DropdownMenuCheckboxItem
                      key={entry.id}
                      checked={app.scopes.includes(entry.id)}
                      disabled={allowed === 1 && app.scopes.includes(entry.id)}
                      onSelect={(event) => event.preventDefault()}
                      onCheckedChange={(on) => toggle(app, entry.id, on)}
                    >
                      {entry.label}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <Button size="sm" variant="ghost" onClick={() => disconnect(app)}>Disconnect</Button>
            </ItemActions>
          </Item>
        );
      })}
    </ItemGroup>
  );
}

const PERMISSIONS = [
  { id: 'read', label: 'Read secrets', description: 'The app sees passwords. They become part of its conversation.' },
  { id: 'write', label: 'Add and change items' },
  { id: 'delete', label: 'Delete items' },
];

function VaultAccess({ onChange }) {
  const { data, error, reload } = useResource('/vault/ai');
  const { data: vault } = useResource('/vault');
  // An app that finds the vault locked sends people to /ai?open.
  const [params, setParams] = useSearchParams();
  const opening = params.has('open') && data?.active === false && vault?.initialized;
  const setOpening = (open) => setParams(open ? { open: '' } : {}, { replace: true });
  const expiresAt = data?.expiresAt;

  useEffect(() => {
    if (!expiresAt) return undefined;
    const timer = setTimeout(reload, Math.max(0, expiresAt - Date.now()) + 500);
    return () => clearTimeout(timer);
  }, [expiresAt, reload]);

  if (error) return <LoadError error={error} retry={reload} />;
  if (!data || !vault) return <LoadingRows rows={1} />;

  const refresh = () => Promise.all([reload(), onChange()]);
  const end = async () => {
    try {
      await api.post('/vault/ai/close');
      await refresh();
    } catch (problem) {
      toast.error(problem.message);
    }
  };
  const allowed = data.active ? ['see titles', ...PERMISSIONS.filter((entry) => data.permissions[entry.id]).map((entry) => entry.label.toLowerCase())] : [];

  return (
    <>
      <Item variant="outline" size="sm">
        <ItemMedia variant="icon"><KeyRound /></ItemMedia>
        <ItemContent>
          <ItemTitle>{data.active ? `Open until ${time(expiresAt)}` : 'Locked'}</ItemTitle>
          <ItemDescription className="line-clamp-none">
            {data.active ? `Apps can ${allowed.join(', ')}.` : vault.initialized ? 'Apps cannot see anything in it.' : 'Set up your vault before opening it to apps.'}
          </ItemDescription>
        </ItemContent>
        <ItemActions>
          {data.active ? (
            <Button size="sm" variant="outline" onClick={end}>Lock now</Button>
          ) : vault.initialized ? (
            <Button size="sm" variant="outline" onClick={() => setOpening(true)}>Open for a while</Button>
          ) : (
            <Button size="sm" variant="outline" asChild><Link to="/vault">Set up</Link></Button>
          )}
        </ItemActions>
      </Item>
      <Dialog open={Boolean(opening)} onOpenChange={setOpening}>
        <OpenVault close={() => setOpening(false)} onOpened={refresh} />
      </Dialog>
    </>
  );
}

function OpenVault({ close, onOpened }) {
  const [password, setPassword] = useState('');
  const [minutes, setMinutes] = useState('60');
  const [permissions, setPermissions] = useState({ read: false, write: false, delete: false });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const open = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (!(await openForAi(password, Number(minutes), permissions))) throw new Error('That is not the master password.');
      toast.success('Vault open. Go back to your app and ask it to continue.');
      setPassword('');
      close();
      await onOpened();
    } catch (problem) {
      setError(problem.message);
    }
    setBusy(false);
  };

  return (
    <DialogContent className="sm:max-w-md">
      <form onSubmit={open} className="grid gap-6">
        <DialogHeader>
          <DialogTitle>Let AI apps use the vault</DialogTitle>
          <DialogDescription>Apps with vault permission can see item titles and make one-time links that only you can open. The server holds your vault key in memory until the time is up.</DialogDescription>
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
                <SelectItem value="480">8 hours</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field data-invalid={Boolean(error)}>
            <FieldLabel htmlFor="ai-password">Master password</FieldLabel>
            <PasswordInput id="ai-password" autoFocus autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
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

const EVENTS = { APP_CONNECTED: 'Connected', APP_DISCONNECTED: 'Disconnected', APP_CHANGED: 'Permissions changed', APP_TOKEN_REUSED: 'Disconnected for safety', AI_VAULT_OPENED: 'Vault opened to apps', AI_VAULT_CLOSED: 'Vault locked to apps' };

function Activity({ entries }) {
  return (
    <ul className="divide-y rounded-lg border text-sm">
      {entries.map((entry) => (
        <li key={entry.id} className="flex justify-between gap-4 px-4 py-2.5">
          <span className="min-w-0 truncate">
            <span className="font-medium">{EVENTS[entry.event] || eventLabel(entry.event)}</span>{' '}
            <span className="text-muted-foreground">{[entry.app, entry.message].filter(Boolean).join(' · ')}</span>
          </span>
          <time dateTime={entry.timestamp} className="shrink-0 text-muted-foreground">{ago(entry.timestamp)}</time>
        </li>
      ))}
    </ul>
  );
}
