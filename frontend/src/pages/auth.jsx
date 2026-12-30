import { useState } from 'react';
import { ScanQrCode } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { AuthLayout } from '@/components/auth-layout';
import { CodeInput } from '@/components/code-input';
import { ScreenLogin } from '@/components/screen-login';
import { PasswordInput, PasswordStrength } from '@/components/password-input';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/auth';
import { useResource } from '@/hooks/use-resource';
import { api } from '@/lib/api';
import { isTv } from '@/lib/screen';

/** Runs a form action and keeps its busy and error state. */
function useSubmit(action) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const submit = async (event) => {
    event?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (problem) {
      setError(problem);
    }
    setBusy(false);
  };
  return { busy, error, submit, clear: () => setError(null) };
}

export function Login() {
  const { state } = useLocation();
  const { refresh } = useAuth();
  const { data: config } = useResource('/auth/config');
  const [form, setForm] = useState({ email: '', password: '', remember: false });
  const [challenge, setChallenge] = useState(null);
  const [byPhone, setByPhone] = useState(isTv);

  const { busy, error, submit } = useSubmit(async () => {
    const result = await api.post('/auth/login', form);
    if (result.challenge) setChallenge(result);
    else await refresh();
  });

  if (challenge) return <Verify {...challenge} email={form.email} onBack={() => setChallenge(null)} />;

  if (byPhone) return <ScreenLogin onBack={() => setByPhone(false)} />;

  return (
    <AuthLayout
      title="Sign in"
      description={state?.from?.startsWith('/connect') ? 'Sign in to connect an app to your account.' : undefined}
      footer={config?.allowRegistration && <>New here? <Link to="/register" state={state}>Create an account</Link></>}
    >
      <form onSubmit={submit}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input id="email" type="email" autoComplete="username" required autoFocus value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field>
            <div className="flex items-center justify-between">
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Link to="/forgot-password" className="text-sm text-muted-foreground underline-offset-4 hover:underline">Forgot it?</Link>
            </div>
            <PasswordInput id="password" autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          <Field orientation="horizontal">
            <Checkbox id="remember" checked={form.remember} onCheckedChange={(remember) => setForm({ ...form, remember: Boolean(remember) })} />
            <FieldLabel htmlFor="remember" className="font-normal">Stay signed in for 30 days</FieldLabel>
          </Field>
          {error && (
            <FieldError>
              {error.message} {error.data?.reset && <Link to="/forgot-password" className="underline underline-offset-4">Reset password</Link>}
            </FieldError>
          )}
          <div className="grid gap-2">
            <SubmitButton busy={busy}>Sign in</SubmitButton>
            {/* For screens that are awkward to type on. A phone would have to scan itself. */}
            <Button type="button" variant="ghost" className="max-md:hidden" onClick={() => setByPhone(true)}><ScanQrCode /> Sign in with your phone</Button>
          </div>
        </FieldGroup>
      </form>
    </AuthLayout>
  );
}

export function Register() {
  const { state } = useLocation();
  const { data: config } = useResource('/auth/config');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [challenge, setChallenge] = useState(null);
  const { busy, error, submit } = useSubmit(async () => setChallenge(await api.post('/auth/register', form)));

  if (challenge) return <Verify {...challenge} email={form.email} onBack={() => setChallenge(null)} />;

  const footer = <>Have an account? <Link to="/login" state={state}>Sign in</Link></>;
  if (config && !config.allowRegistration) {
    return <AuthLayout title="Registration is closed" description="New accounts are turned off right now." footer={footer} />;
  }

  return (
    <AuthLayout title="Create an account" description="We will email you a code to confirm it is you." footer={footer}>
      <form onSubmit={submit}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="name">Name</FieldLabel>
            <Input id="name" autoComplete="name" required autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input id="email" type="email" autoComplete="username" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <PasswordInput id="password" autoComplete="new-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            <PasswordStrength password={form.password} />
          </Field>
          {error && <FieldError>{error.message}</FieldError>}
          <SubmitButton busy={busy}>Create account</SubmitButton>
        </FieldGroup>
      </form>
    </AuthLayout>
  );
}

function Verify({ challenge, method, emailed: sent, email, onBack }) {
  const { refresh } = useAuth();
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(false);
  const [emailed, setEmailed] = useState(sent);
  const totp = method === 'totp';

  const verify = async (value) => {
    try {
      await api.post('/auth/verify', { challenge, code: value });
    } catch (problem) {
      setCode('');
      throw problem;
    }
    await refresh();
  };
  const { busy, error, submit, clear } = useSubmit(() => verify(code));

  const resend = async () => {
    try {
      const result = await api.post('/auth/resend', { challenge });
      setEmailed(result.emailed);
      clear();
      if (result.emailed) toast.success('New code sent');
    } catch (problem) {
      toast.error(problem.message);
    }
  };

  return (
    <AuthLayout
      title={recovery ? 'Use a recovery code' : totp || !emailed ? 'Enter your code' : 'Check your email'}
      description={
        recovery ? 'Each recovery code works once.' : totp ? 'Open your authenticator app and enter the 6-digit code.' : !emailed ? 'Your password is right, but the server could not send email. The code is in the server’s log instead. On Heroku: More, then View logs.' : <>We sent a 6-digit code to <span className="font-medium text-foreground">{email}</span>.</>
      }
      footer={<button type="button" className="hover:text-foreground" onClick={onBack}>Back to sign in</button>}
    >
      <form onSubmit={submit}>
        <FieldGroup>
          <Field data-invalid={Boolean(error)}>
            <FieldLabel htmlFor="code" className="sr-only">Code</FieldLabel>
            {recovery ? (
              <Input id="code" autoFocus autoComplete="off" spellCheck={false} placeholder="xxxxx-xxxxx" className="font-mono" value={code} onChange={(e) => setCode(e.target.value)} />
            ) : (
              <CodeInput value={code} onChange={setCode} disabled={busy} invalid={Boolean(error)} />
            )}
            {error && <FieldError>{error.message}</FieldError>}
          </Field>
          {error?.data?.expired ? (
            <Button type="button" onClick={onBack}>Start again</Button>
          ) : (
            <SubmitButton busy={busy} disabled={code.length < 6}>Continue</SubmitButton>
          )}
          {totp ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => { setRecovery(!recovery); setCode(''); clear(); }}>
              {recovery ? 'Use the authenticator app' : 'Use a recovery code'}
            </Button>
          ) : (
            <Button type="button" variant="ghost" size="sm" onClick={resend}>Send a new code</Button>
          )}
        </FieldGroup>
      </form>
    </AuthLayout>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const { busy, error, submit } = useSubmit(async () => {
    await api.post('/auth/forgot', { email });
    setSent(true);
  });
  const footer = <Link to="/login">Back to sign in</Link>;

  if (sent) {
    return <AuthLayout title="Check your email" description={`If ${email} has an account, a reset link is on its way. It expires in 30 minutes.`} footer={footer} />;
  }
  return (
    <AuthLayout title="Reset your password" description="We will email you a link to choose a new one." footer={footer}>
      <form onSubmit={submit}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input id="email" type="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          {error && <FieldError>{error.message}</FieldError>}
          <SubmitButton busy={busy}>Send link</SubmitButton>
        </FieldGroup>
      </form>
    </AuthLayout>
  );
}

export function ResetPassword() {
  const navigate = useNavigate();
  const { hash } = useLocation();
  // The token travels after the #, which browsers never send to a server, and is then dropped from the address.
  const [token] = useState(() => hash.slice(1));
  const { refresh } = useAuth();
  const [password, setPassword] = useState('');
  const { busy, error, submit } = useSubmit(async () => {
    await api.post('/auth/reset', { token, password });
    await refresh();
    toast.success('Password changed. Sign in with the new one.');
    navigate('/login', { replace: true });
  });

  if (!token) return <AuthLayout title="This link is incomplete" description="Open the link from the email again, or ask for a new one." footer={<Link to="/forgot-password">Get a new link</Link>} />;

  return (
    <AuthLayout title="Choose a new password" description="This signs you out on every device and disconnects AI apps. It does not change your vault's master password.">
      <form onSubmit={submit}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="password">New password</FieldLabel>
            <PasswordInput id="password" autoComplete="new-password" required autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
            <PasswordStrength password={password} />
          </Field>
          {error && <FieldError>{error.message} {error.status === 410 && <Link to="/forgot-password" className="underline underline-offset-4">Get a new link</Link>}</FieldError>}
          <SubmitButton busy={busy} disabled={password.length < 10}>Save password</SubmitButton>
        </FieldGroup>
      </form>
    </AuthLayout>
  );
}
