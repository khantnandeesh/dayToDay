import { useEffect, useState } from 'react';
import { Check, Tv, X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { AuthLayout } from '@/components/auth-layout';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldLabel } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/context/auth';
import { api } from '@/lib/api';

/** Where the QR code on a TV leads: let that screen in, or turn it away. */
export default function LinkScreen() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const code = params.get('code') || '';
  const [found, setFound] = useState(null);
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [end, setEnd] = useState(null); // { good, title, text }

  useEffect(() => {
    let left = false;
    api.post('/auth/screen/look', { code })
      .then((data) => !left && setFound(data))
      .catch((error) => !left && setEnd({ title: 'This code does not work', text: error.status === 410 ? error.message : 'Scan the code on your TV again.' }));
    return () => { left = true; };
  }, [code]);

  const answer = async (number) => {
    setBusy(true);
    try {
      await api.post('/auth/screen/answer', { code, number, remember });
      setEnd(number === null ? { title: 'Not let in', text: 'That screen stays signed out.' } : { good: true, title: 'Your screen is signed in', text: 'Look up: it is opening there now. You can sign it out any time under Settings, Devices.' });
    } catch (error) {
      setEnd({ title: 'Not let in', text: error.message });
    }
    setBusy(false);
  };

  if (end) {
    return (
      <AuthLayout title={end.title} description={end.text}>
        <span className={`mx-auto mb-6 grid size-14 place-items-center rounded-full ${end.good ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>{end.good ? <Check className="size-6" /> : <X className="size-6" />}</span>
        <Button asChild variant="outline" className="w-full"><Link to="/">Go to my home page</Link></Button>
      </AuthLayout>
    );
  }
  if (!found) return <div className="grid min-h-svh place-items-center"><Spinner className="size-5" /></div>;

  const { screen, choices, elsewhere } = found;
  const name = screen.deviceName && screen.deviceName !== screen.os ? `${screen.deviceName}, ${screen.browser}` : `${screen.browser} on ${screen.os}`;
  return (
    <AuthLayout title="Sign in this screen?" description={`It will be signed in as ${user.email}.`}>
      <div className="grid gap-5">
        <p className="flex items-center gap-3 rounded-lg border p-3 text-sm"><Tv className="size-5 shrink-0 text-muted-foreground" /> <span className="min-w-0 truncate">{name}</span></p>
        {elsewhere && <Alert><AlertDescription>This screen seems to be on a different network from your phone. Only go on if you are standing in front of it.</AlertDescription></Alert>}
        <div className="grid gap-3">
          <p className="text-sm font-medium">Tap the number you see on the screen</p>
          <div className="grid grid-cols-3 gap-2">
            {choices.map((number) => <Button key={number} variant="outline" disabled={busy} onClick={() => answer(number)} className="h-16 font-mono text-2xl tabular-nums">{number}</Button>)}
          </div>
        </div>
        <Field orientation="horizontal">
          <Checkbox id="keep" checked={remember} onCheckedChange={(value) => setRemember(Boolean(value))} />
          <FieldLabel htmlFor="keep" className="font-normal">Keep it signed in for 30 days</FieldLabel>
        </Field>
        <Button variant="ghost" disabled={busy} onClick={() => answer(null)}>This is not my screen</Button>
      </div>
    </AuthLayout>
  );
}
