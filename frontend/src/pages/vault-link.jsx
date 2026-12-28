import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { AuthLayout } from '@/components/auth-layout';
import { CodeInput } from '@/components/code-input';
import { CopyButton } from '@/components/copy-button';
import { LoadingRows } from '@/components/page';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { useResource } from '@/hooks/use-resource';
import { api } from '@/lib/api';
import { ago } from '@/lib/format';

/** Reveals one vault item, once, after a code sent to the owner's email. */
export default function VaultLink() {
  const path = `/vault/links/${encodeURIComponent(useParams().token)}`;
  const { data, error } = useResource(path);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [item, setItem] = useState(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (work) => {
    setBusy(true);
    setProblem('');
    try {
      await work();
    } catch (reason) {
      setProblem(reason.message);
      setCode('');
    }
    setBusy(false);
  };
  const send = () => run(async () => { await api.post(`${path}/send`); setSent(true); });
  const verify = (event) => {
    event.preventDefault();
    run(async () => setItem((await api.post(`${path}/verify`, { code })).item));
  };

  if (item) {
    const fields = [...item.fields, { label: 'Notes', value: item.notes }].filter((field) => field.value);
    return (
      <AuthLayout title={item.title} description="Shown once. Copy what you need before closing this page.">
        <dl className="grid gap-4">
          {fields.map((field, index) => (
            <div key={index} className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">{field.label}</dt>
                <dd className="font-mono text-sm break-words whitespace-pre-wrap">{field.value}</dd>
              </div>
              <CopyButton value={field.value} label={`Copy ${field.label}`} />
            </div>
          ))}
        </dl>
      </AuthLayout>
    );
  }
  if (error) return <AuthLayout title="This link does not work" description={error.message} />;
  if (!data) return <AuthLayout title="Opening link"><LoadingRows rows={1} /></AuthLayout>;

  if (!sent) {
    return (
      <AuthLayout title={`Reveal “${data.title}”`} description={`We will send a code to ${data.sentTo}. The link works once and expires ${ago(data.expiresAt)}.`}>
        {problem && <FieldError className="mb-4">{problem}</FieldError>}
        <Button className="w-full" onClick={send} disabled={busy}>Send code</Button>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title="Check your email" description={`Enter the code we sent to ${data.sentTo}.`}>
      <form onSubmit={verify} className="grid gap-4">
        <Field data-invalid={Boolean(problem)}>
          <FieldLabel htmlFor="code" className="sr-only">Code</FieldLabel>
          <CodeInput value={code} onChange={setCode} disabled={busy} invalid={Boolean(problem)} />
          {problem && <FieldError>{problem}</FieldError>}
        </Field>
        <SubmitButton busy={busy} disabled={code.length < 6}>Reveal</SubmitButton>
        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={send}>Send a new code</Button>
      </form>
    </AuthLayout>
  );
}
