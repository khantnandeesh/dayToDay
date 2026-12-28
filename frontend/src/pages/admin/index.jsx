import { useEffect, useState } from 'react';
import { MoreHorizontal, Search } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { EmptyState, LoadError, LoadingRows, Page } from '@/components/page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/auth';
import { useDialogs } from '@/context/dialogs';
import { useResource } from '@/hooks/use-resource';
import { api, query } from '@/lib/api';
import { ago, bytes, day, eventLabel } from '@/lib/format';

const TABS = { overview: ['Overview', Overview], users: ['Users', Users], sessions: ['Sessions', Sessions], apps: ['Apps', Apps], logs: ['Logs', Logs] };

export default function Admin() {
  const [params, setParams] = useSearchParams();
  const tab = TABS[params.get('tab')] ? params.get('tab') : 'overview';
  return (
    <Page title="Admin">
      <Tabs value={tab} onValueChange={(next) => setParams({ tab: next })} className="gap-6">
        <TabsList className="max-w-full justify-start overflow-x-auto">{Object.entries(TABS).map(([id, [label]]) => <TabsTrigger key={id} value={id}>{label}</TabsTrigger>)}</TabsList>
        {Object.entries(TABS).map(([id, [, Panel]]) => <TabsContent key={id} value={id}><Panel /></TabsContent>)}
      </Tabs>
    </Page>
  );
}

function Overview() {
  const { data, error, reload } = useResource('/admin/overview');
  if (error) return <LoadError error={error} retry={reload} />;
  if (!data) return <LoadingRows />;
  const { counts, system } = data;
  const stats = [['Users', counts.users], ['Signed-in devices', counts.sessions], ['Connected apps', counts.apps], ['Vault items', counts.vaultItems], ['Files', counts.files], ['Storage used', bytes(counts.storage)]];
  const checks = [
    ['Database', system.database, 'Connected', 'Not connected'],
    ['Email', system.email, system.email, 'Not set up. Sign-in codes cannot be sent.'],
    ['File storage', system.storage, 'Connected', 'Not set up. Uploads do not work.'],
    ['Encryption secret', system.secret, 'Set', 'Set JWT_SECRET to allow authenticator apps.'],
  ];
  const setRegistration = async (allowed) => {
    try {
      await api.put('/admin/registration', { allowed });
      reload();
    } catch (problem) {
      toast.error(problem.message);
    }
  };

  return (
    <div className="grid gap-8">
      {/* Shared hairlines instead of separate cards, after blocks.so's stats-01. */}
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3">
        {stats.map(([label, value]) => (
          <div key={label} className="bg-card p-5">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <Item variant="outline">
        <ItemContent><ItemTitle id="registration">Open registration</ItemTitle><ItemDescription>Let anyone create an account.</ItemDescription></ItemContent>
        <ItemActions><Switch aria-labelledby="registration" checked={data.allowRegistration} onCheckedChange={setRegistration} /></ItemActions>
      </Item>
      <section>
        <h2 className="mb-3 font-medium">System</h2>
        <ul className="divide-y rounded-lg border text-sm">
          {checks.map(([label, ok, good, bad]) => (
            <li key={label} className="flex justify-between gap-4 px-4 py-2.5"><span>{label}</span><span className={ok ? 'text-muted-foreground' : 'text-right text-destructive'}>{ok ? good : bad}</span></li>
          ))}
        </ul>
      </section>
      {data.warnings.length > 0 && (
        <section>
          <h2 className="mb-3 font-medium">Latest warnings</h2>
          <ul className="divide-y rounded-lg border text-sm">
            {data.warnings.map((entry) => (
              <li key={entry._id} className="flex justify-between gap-4 px-4 py-2.5">
                <span className="min-w-0 truncate">{eventLabel(entry.event)} <span className="text-muted-foreground">{[entry.user, entry.message].filter(Boolean).join(' · ')}</span></span>
                <time className="shrink-0 text-muted-foreground" dateTime={entry.timestamp}>{ago(entry.timestamp)}</time>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** A searchable, paged table over one admin endpoint. */
function List({ path, columns, search, actions }) {
  const [text, setText] = useState('');
  const [state, setState] = useState({ q: '', page: 1 });
  useEffect(() => {
    const timer = setTimeout(() => setState((current) => (current.q === text.trim() ? current : { q: text.trim(), page: 1 })), 250);
    return () => clearTimeout(timer);
  }, [text]);
  const { data, error, loading, reload } = useResource(`${path}?${query(state)}`);

  return (
    <div className="grid gap-4">
      {search && (
        <InputGroup className="max-w-sm">
          <InputGroupAddon><Search /></InputGroupAddon>
          <InputGroupInput type="search" aria-label={search} placeholder={search} value={text} onChange={(e) => setText(e.target.value)} />
        </InputGroup>
      )}
      {error ? <LoadError error={error} retry={reload} /> : !data ? <LoadingRows /> : !data.rows.length ? <EmptyState title="Nothing to show" /> : (
        <div className={`overflow-hidden rounded-xl border bg-card transition-opacity ${loading ? 'opacity-60' : ''}`}>
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map(([label]) => <TableHead key={label} className="first:pl-4">{label}</TableHead>)}
                {actions && <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map((row) => {
                const items = actions?.(row, reload).filter(Boolean) || [];
                return (
                  <TableRow key={row.id}>
                    {columns.map(([label, render]) => <TableCell key={label} className="max-w-72 truncate first:pl-4">{render(row)}</TableCell>)}
                    {actions && (
                      <TableCell className="text-right">
                        {items.length > 0 && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label="Actions"><MoreHorizontal /></Button></DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {items.map((item, index) => (item === '-' ? <DropdownMenuSeparator key={index} /> : <DropdownMenuItem key={index} variant={item.destructive ? 'destructive' : 'default'} onSelect={item.run}>{item.label}</DropdownMenuItem>))}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      {data?.pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
          <span className="mr-2 tabular-nums">Page {data.page} of {data.pages}</span>
          <Button variant="outline" size="sm" disabled={state.page <= 1} onClick={() => setState({ ...state, page: state.page - 1 })}>Previous</Button>
          <Button variant="outline" size="sm" disabled={state.page >= data.pages} onClick={() => setState({ ...state, page: state.page + 1 })}>Next</Button>
        </div>
      )}
    </div>
  );
}

const act = async (work, message, reload) => {
  try {
    await work();
    toast.success(message);
    reload();
  } catch (error) {
    toast.error(error.message);
  }
};
const quiet = (text) => <span className="text-muted-foreground">{text}</span>;

function Users() {
  const { user: me } = useAuth();
  const { ask } = useDialogs();
  const actions = (user, reload) => {
    if (user.id === me.id) return [];
    const patch = (change, message) => () => act(() => api.patch(`/admin/users/${user.id}`, change), message, reload);
    const sure = (title, description, action, work) => () => ask({ title, description, action, destructive: true, onSubmit: async () => { await work(); reload(); } });
    return [
      { label: 'Send password reset', run: () => act(() => api.post(`/admin/users/${user.id}/reset-password`), 'Reset email sent', reload) },
      user.twoFactor === 'totp' && { label: 'Remove authenticator app', run: sure(`Remove ${user.name}'s authenticator app?`, 'They sign in with codes by email instead.', 'Remove', () => api.patch(`/admin/users/${user.id}`, { resetTwoFactor: true })) },
      user.role === 'admin'
        ? { label: 'Remove admin', run: patch({ role: 'user' }, 'Admin removed') }
        : { label: 'Make admin', run: sure(`Make ${user.name} an admin?`, 'Admins can manage every account.', 'Make admin', () => api.patch(`/admin/users/${user.id}`, { role: 'admin' })) },
      '-',
      user.isActive
        ? { label: 'Disable', run: sure(`Disable ${user.name}?`, 'They are signed out and cannot sign in until you enable them.', 'Disable', () => api.patch(`/admin/users/${user.id}`, { isActive: false })) }
        : { label: 'Enable', run: patch({ isActive: true }, 'Account enabled') },
      { label: 'Delete', destructive: true, run: sure(`Delete ${user.name}?`, 'Their files, vault and account are deleted forever.', 'Delete account', () => api.delete(`/admin/users/${user.id}`)) },
    ];
  };
  return (
    <List
      path="/admin/users"
      search="Search name or email"
      actions={actions}
      columns={[
        ['User', (user) => <><span className="font-medium">{user.name}</span><br />{quiet(user.email)}</>],
        ['Status', (user) => <span className="flex gap-1">{user.role === 'admin' && <Badge variant="secondary">Admin</Badge>}<Badge variant={user.isActive ? 'outline' : 'destructive'}>{user.isActive ? 'Active' : 'Disabled'}</Badge></span>],
        ['Second step', (user) => quiet({ totp: 'App', email: 'Email', off: 'Off' }[user.twoFactor])],
        ['Last sign-in', (user) => quiet(ago(user.lastLogin))],
      ]}
    />
  );
}

function Sessions() {
  return (
    <List
      path="/admin/sessions"
      actions={(session, reload) => (session.current ? [] : [{ label: 'Sign out', destructive: true, run: () => act(() => api.delete(`/admin/sessions/${session.id}`), 'Signed out', reload) }])}
      columns={[
        ['User', (session) => <span className="font-medium">{session.user}</span>],
        ['Device', (session) => quiet(`${session.browser} on ${session.os}`)],
        ['IP', (session) => quiet(session.ip)],
        ['Last active', (session) => (session.current ? 'This device' : quiet(ago(session.lastActive)))],
      ]}
    />
  );
}

function Apps() {
  const { ask } = useDialogs();
  const actions = (app, reload) => [
    app.status === 'active'
      ? { label: 'Block', run: () => ask({ title: `Block ${app.name}?`, description: 'It is disconnected from every account and cannot reconnect.', action: 'Block', destructive: true, onSubmit: async () => { await api.patch(`/admin/apps/${app.id}`, { status: 'revoked' }); reload(); } }) }
      : { label: 'Allow', run: () => act(() => api.patch(`/admin/apps/${app.id}`, { status: 'active' }), 'App allowed', reload) },
    { label: 'Delete', destructive: true, run: () => ask({ title: `Delete ${app.name}?`, description: 'It has to register again to connect.', action: 'Delete', destructive: true, onSubmit: async () => { await api.delete(`/admin/apps/${app.id}`); reload(); } }) },
  ];
  return (
    <List
      path="/admin/apps"
      actions={actions}
      columns={[
        ['App', (app) => <><span className="font-medium">{app.name}</span><br />{quiet(app.redirectUris[0])}</>],
        ['Status', (app) => <Badge variant={app.status === 'active' ? 'outline' : 'destructive'}>{app.status === 'active' ? 'Allowed' : 'Blocked'}</Badge>],
        ['Connections', (app) => quiet(app.connections)],
        ['Added', (app) => quiet(day(app.createdAt))],
      ]}
    />
  );
}

function Logs() {
  return (
    <List
      path="/admin/logs"
      search="Search event, user or IP"
      columns={[
        ['Event', (log) => <span className={log.level === 'INFO' ? 'font-medium' : 'font-medium text-destructive'}>{eventLabel(log.event)}</span>],
        ['User', (log) => quiet(log.user || '')],
        ['Details', (log) => quiet([log.message, log.ip].filter(Boolean).join(' · '))],
        ['When', (log) => quiet(ago(log.timestamp))],
      ]}
    />
  );
}
