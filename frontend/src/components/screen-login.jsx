import { useEffect, useEffectEvent, useState } from 'react';
import { AuthLayout } from '@/components/auth-layout';
import { QrCode } from '@/components/qr-code';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/context/auth';
import { api } from '@/lib/api';
import { isTv } from '@/lib/screen';

const ASK = 2500; // milliseconds between looks for an answer
const ROUNDS = 12; // codes shown before a screen nobody is using goes quiet

/** Sign in this screen with a phone that is signed in already. */
export function ScreenLogin({ onBack, footer }) {
  const { refresh } = useAuth();
  const [code, setCode] = useState(null);
  const [number, setNumber] = useState(null);
  const [note, setNote] = useState('');
  const [round, setRound] = useState(1);
  const [idle, setIdle] = useState(false);

  const renew = useEffectEvent((message = '') => {
    setNumber(null);
    setNote(message);
    if (round % ROUNDS === 0) {
      setCode(null);
      setIdle(true);
    } else setRound(round + 1);
  });
  const enter = useEffectEvent(() => refresh());

  useEffect(() => {
    if (idle) return undefined;
    let timer;
    let left = false;
    const start = async () => {
      let made;
      try {
        made = await api.post('/auth/screen');
      } catch (error) {
        if (left) return;
        setCode(null);
        setNote(error.message);
        timer = setTimeout(start, 10_000);
        return;
      }
      if (left) return;
      setCode(made.code);
      const ask = async () => {
        const { state, number: shown } = await api.post('/auth/screen/wait', { secret: made.secret }).catch(() => ({ state: 'waiting' }));
        if (left) return;
        if (state === 'in') enter();
        else if (state === 'expired') renew();
        else if (state === 'refused') renew('That sign-in was turned down. Here is a new code.');
        else {
          setNumber(state === 'scanned' ? shown : null);
          if (state === 'scanned') setNote('');
          timer = setTimeout(ask, ASK);
        }
      };
      timer = setTimeout(ask, ASK);
    };
    start();
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [round, idle]);

  return (
    <AuthLayout
      title={number ? 'Look at your phone' : 'Sign in with your phone'}
      description={number ? 'Tap this number there to come in.' : 'Point your phone’s camera at the code, or open this site on it and choose “Scan QR code”.'}
      footer={footer}
    >
      <div className="grid gap-5" aria-live="polite">
        {number ? (
          <p className="grid aspect-square w-full place-items-center rounded-lg border bg-muted/40 font-mono text-8xl font-semibold tabular-nums">{number}</p>
        ) : code ? (
          <QrCode text={`${window.location.origin}/link?code=${code}`} label="QR code to sign in this screen" className="w-full rounded-lg border" />
        ) : (
          <div className="grid aspect-square w-full place-items-center rounded-lg border">
            {idle ? <Button autoFocus onClick={() => { setIdle(false); setRound(round + 1); }}>Show a new code</Button> : <Spinner className="size-5" />}
          </div>
        )}
        {note && <p className="text-center text-sm text-muted-foreground">{note}</p>}
        <Button variant="outline" onClick={onBack} autoFocus={isTv && !idle}>Use a password instead</Button>
      </div>
    </AuthLayout>
  );
}
