import { useState } from 'react';
import { Bot, Laptop, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { CodeInput } from '@/components/code-input';
import { CopyButton } from '@/components/copy-button';
import { EmptyState, LoadError, LoadingRows, Page, Section } from '@/components/page';
import { PasswordInput, PasswordStrength } from '@/components/password-input';
import { SubmitButton } from '@/components/submit-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item';
import { useAuth } from '@/context/auth';
import { useDialogs } from '@/context/dialogs';
import { useResource } from '@/hooks/use-resource';
import { api } from '@/lib/api';
import { ago, eventLabel } from '@/lib/format';

export default function Settings() {
  return (
    <Page title="Settings" className="max-w-4xl">
      <div className="grid gap-8">
        <Section title="Profile"><Profile /></Section>
        <Section title="Password" description="Changing it signs out your other devices. Your vault has its own master password."><Password /></Section>
        <Section title="Two-step sign-in" description="A second check after your password."><TwoStep /></Section>
        <Section title="Devices" description="Where you are signed in."><Devices /></Section>
        <Section title="AI apps" description="Connect Claude, Cursor or any other MCP app to your Drive, vault and Python runner."><Apps /></Section>
        <Section title="Recent activity"><Activity /></Section>
      </div>
    </Page>
  );
}

const report = async (work, message) => {
  try {
    await work();
    if (message) toast.success(message);
    return true;
  } catch (error) {
    toast.error(error.message);
    return false;
  }
};

function Profile() {
  const { user, refresh } = useAuth();
  const [name, setName] = useState(user.name);
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    await report(async () => { await api.patch('/auth/me', { name }); await refresh(); }, 'Saved');
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="max-w-sm">
      <FieldGroup>
        <Field><FieldLabel htmlFor="name">Name</FieldLabel><Input id="name" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field><FieldLabel htmlFor="email">Email</FieldLabel><Input id="email" value={user.email} readOnly disabled /></Field>
        <SubmitButton busy={busy} disabled={name.trim() === user.name} variant="outline" className="w-fit">Save</SubmitButton>
      </FieldGroup>
    </form>
  );
}

function Password() {
  const { user } = useAuth();
  const [form, setForm] = useState({ password: '', next: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/auth/password', form);
      setForm({ password: '', next: '' });
      toast.success('Password changed');
    } catch (problem) {
      setError(problem.message);
    }
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="max-w-sm">
      <input type="text" autoComplete="username" value={user.email} readOnly hidden />
      <FieldGroup>
        <Field><FieldLabel htmlFor="current">Current password</FieldLabel><PasswordInput id="current" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        <Field>
          <FieldLabel htmlFor="next">New password</FieldLabel>
          <PasswordInput id="next" autoComplete="new-password" value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} />
          {form.next && <PasswordStrength password={form.next} />}
        </Field>
        {error && <FieldError>{error}</FieldError>}
        <SubmitButton busy={busy} disabled={!form.password || form.next.length < 10} variant="outline" className="w-fit">Change password</SubmitButton>
      </FieldGroup>
    </form>
  );
}

function TwoStep() {
  const { user, refresh } = useAuth();
  const { ask } = useDialogs();
  const [setup, setSetup] = useState(null);
  const [codes, setCodes] = useState(null);

  const withPassword = (title, description, action, work, destructive) =>
    ask({ title, description, action, destructive, label: 'Your password', password: true, onSubmit: async (password) => { await work(password); await refresh(); } });

  const status = {
    totp: { label: 'Authenticator app', text: `You have ${user.recoveryCodesLeft} recovery codes left.` },
    email: { label: 'Codes by email', text: 'An authenticator app is safer: it keeps working even if someone gets into your email.' },
    off: { label: 'Off', text: 'Anyone with your password can sign in.' },
  }[user.twoFactor];
  if (!status) return <LoadingRows rows={1} />;

  return (
    <>
      <Item variant="outline">
        <ItemContent>
          <ItemTitle>{status.label}</ItemTitle>
          <ItemDescription>{status.text}</ItemDescription>
        </ItemContent>
        <ItemActions className="flex-wrap">
          {user.twoFactor === 'totp' ? (
            <>
              <Button size="sm" variant="outline" onClick={() => withPassword('New recovery codes', 'Your old codes stop working.', 'Create codes', async (password) => setCodes((await api.post('/auth/totp/recovery', { password })).recoveryCodes))}>New recovery codes</Button>
              <Button size="sm" variant="ghost" onClick={() => withPassword('Remove the authenticator app?', 'You go back to codes by email.', 'Remove', (password) => api.post('/auth/totp/disable', { password }), true)}>Remove</Button>
            </>
          ) : (
            <>
              <Button size="sm" onClick={() => withPassword('Set up an authenticator app', 'Confirm it is you first.', 'Continue', async (password) => setSetup(await api.post('/auth/totp/setup', { password })))}>Set up app</Button>
              {user.twoFactor === 'off' ? (
                <Button size="sm" variant="outline" onClick={() => withPassword('Turn on codes by email', undefined, 'Turn on', (password) => api.post('/auth/email-codes', { password, enabled: true }))}>Use email</Button>
              ) : user.role !== 'admin' && (
                <Button size="sm" variant="ghost" onClick={() => withPassword('Turn off two-step sign-in?', 'Your password alone will be enough to sign in.', 'Turn off', (password) => api.post('/auth/email-codes', { password, enabled: false }), true)}>Turn off</Button>
              )}
            </>
          )}
        </ItemActions>
      </Item>
      <Dialog open={Boolean(setup)} onOpenChange={(open) => !open && setSetup(null)}>
        {setup && <TotpSetup setup={setup} onDone={async (next) => { setSetup(null); setCodes(next); await refresh(); }} />}
      </Dialog>
      <Dialog open={Boolean(codes)} onOpenChange={(open) => !open && setCodes(null)}>
        {codes && (
          <DialogContent className="sm:max-w-md" showCloseButton={false} onInteractOutside={(event) => event.preventDefault()}>
            <DialogHeader>
              <DialogTitle>Save your recovery codes</DialogTitle>
              <DialogDescription>Each one signs you in once if you lose your phone. They are shown only now.</DialogDescription>
            </DialogHeader>
            <ul className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-4 text-center font-mono text-sm">{codes.map((code) => <li key={code}>{code}</li>)}</ul>
            <DialogFooter>
              <CopyButton value={codes.join('\n')} variant="outline" size="default">Copy all</CopyButton>
              <Button onClick={() => setCodes(null)}>I saved them</Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}

function TotpSetup({ setup, onDone }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { recoveryCodes } = await api.post('/auth/totp/enable', { code });
      await onDone(recoveryCodes);
    } catch (problem) {
      setError(problem.message);
      setCode('');
      setBusy(false);
    }
  };
  return (
    <DialogContent className="sm:max-w-sm">
      <form onSubmit={submit} className="grid gap-5">
        <DialogHeader>
          <DialogTitle>Scan with your app</DialogTitle>
          <DialogDescription>Use Google Authenticator, 1Password, Authy or similar. Then enter the code it shows.</DialogDescription>
        </DialogHeader>
        <img src={setup.qr} alt="QR code for your authenticator app" className="mx-auto size-48 rounded-lg border bg-white" />
        <div className="flex items-center gap-1 rounded-lg bg-muted py-1 pr-1 pl-3">
          <code className="flex-1 text-xs break-all">{setup.secret.match(/.{1,4}/g).join(' ')}</code>
          <CopyButton value={setup.secret} label="Copy key" />
        </div>
        <Field data-invalid={Boolean(error)}>
          <FieldLabel htmlFor="code" className="sr-only">Code</FieldLabel>
          <CodeInput value={code} onChange={setCode} disabled={busy} invalid={Boolean(error)} />
          {error && <FieldError>{error}</FieldError>}
        </Field>
        <SubmitButton busy={busy} disabled={code.length < 6}>Turn on</SubmitButton>
      </form>
    </DialogContent>
  );
}

function Devices() {
  const { data, error, reload } = useResource('/auth/sessions');
  if (error) return <LoadError error={error} retry={reload} />;
  if (!data) return <LoadingRows rows={2} />;
  const act = async (work, message) => (await report(work, message)) && reload();
  return (
    <div className="grid gap-3">
      <ItemGroup className="gap-2">
        {data.sessions.map((session) => {
          const Icon = session.deviceType === 'mobile' || session.deviceType === 'tablet' ? Smartphone : Laptop;
          return (
            <Item key={session.id} variant="outline" size="sm" role="listitem">
              <ItemMedia variant="icon"><Icon /></ItemMedia>
              <ItemContent>
                <ItemTitle>{session.browser} on {session.os} {session.current && <Badge variant="secondary">This device</Badge>}</ItemTitle>
                <ItemDescription>{session.ip} · {session.current ? 'Active now' : `Active ${ago(session.lastActive).toLowerCase()}`}</ItemDescription>
              </ItemContent>
              {!session.current && <ItemActions><Button size="sm" variant="ghost" onClick={() => act(() => api.delete(`/auth/sessions/${session.id}`), 'Signed out')}>Sign out</Button></ItemActions>}
            </Item>
          );
        })}
      </ItemGroup>
      {data.sessions.length > 1 && <Button variant="outline" size="sm" className="w-fit" onClick={() => act(() => api.post('/auth/sessions/revoke-others'), 'Other devices signed out')}>Sign out all others</Button>}
    </div>
  );
}

function Apps() {
  const { data, error, reload } = useResource('/connect/apps');
  const { ask } = useDialogs();
  if (error) return <LoadError error={error} retry={reload} />;
  if (!data) return <LoadingRows rows={2} />;
  return (
    <div className="grid gap-5">
      <Field>
        <FieldLabel htmlFor="mcp-url">Server address</FieldLabel>
        <div className="flex gap-2">
          <Input id="mcp-url" readOnly value={data.url} className="font-mono text-sm" onFocus={(e) => e.target.select()} />
          <CopyButton value={data.url} label="Copy address" variant="outline" size="icon" />
        </div>
        <p className="text-sm text-muted-foreground">Add it as a custom connector or remote MCP server in the app. You then sign in here and choose what the app may do.</p>
      </Field>
      {data.apps.length ? (
        <ItemGroup className="gap-2">
          {data.apps.map((app) => (
            <Item key={app.id} variant="outline" size="sm" role="listitem">
              <ItemMedia variant="icon"><Bot /></ItemMedia>
              <ItemContent>
                <ItemTitle>{app.name}</ItemTitle>
                <ItemDescription className="line-clamp-none">Used {ago(app.lastUsed).toLowerCase()} · {app.scopes.join(' · ')}</ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button size="sm" variant="ghost" onClick={() => ask({ title: `Disconnect ${app.name}?`, description: 'It loses access immediately.', action: 'Disconnect', destructive: true, onSubmit: async () => { await api.delete(`/connect/apps/${app.id}`); reload(); } })}>Disconnect</Button>
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
      ) : (
        <EmptyState icon={Bot} title="No apps connected" className="py-8 md:py-8" />
      )}
    </div>
  );
}

function Activity() {
  const { data, error, reload } = useResource('/auth/activity');
  if (error) return <LoadError error={error} retry={reload} />;
  if (!data) return <LoadingRows />;
  return (
    <ul className="divide-y rounded-lg border">
      {data.events.map((event) => (
        <li key={event.id} className="flex items-start justify-between gap-4 px-4 py-2.5 text-sm">
          <span className="min-w-0">
            <span className={event.level === 'INFO' ? 'font-medium' : 'font-medium text-destructive'}>{eventLabel(event.event)}</span>
            <span className="block truncate text-muted-foreground">{[event.message, event.device].filter(Boolean).join(' · ')}</span>
          </span>
          <time dateTime={event.timestamp} className="shrink-0 text-muted-foreground">{ago(event.timestamp)}</time>
        </li>
      ))}
    </ul>
  );
}
