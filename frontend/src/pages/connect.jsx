import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AuthLayout } from '@/components/auth-layout';
import { LoadingRows } from '@/components/page';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { useAuth } from '@/context/auth';
import { useResource } from '@/hooks/use-resource';
import { api } from '@/lib/api';

/** Where AI apps send people to approve access. */
export default function Connect() {
  const { user, logout } = useAuth();
  const [params] = useSearchParams();
  const failed = params.has('error');
  const { data, error } = useResource(failed ? null : `/connect/request?${params}`);
  const [off, setOff] = useState([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  if (failed || error) {
    return <AuthLayout title="This app cannot connect" description={error?.message || 'The request from the app was not valid. Remove DayToDay from the app and add it again.'} />;
  }
  if (!data) return <AuthLayout title="Connect an app"><LoadingRows /></AuthLayout>;

  const chosen = data.scopes.map((scope) => scope.id).filter((id) => !off.includes(id));
  const decide = async (scopes) => {
    setBusy(true);
    setProblem('');
    try {
      const { redirect } = await api.post('/connect/decide', { request: Object.fromEntries(params), scopes });
      window.location.assign(redirect);
    } catch (reason) {
      setProblem(reason.message);
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title={`Connect “${data.name}”?`}
      description={<>It returns to <span className="font-medium break-all text-foreground">{data.returnsTo}</span>. Only continue if you started this yourself.</>}
      footer={<>Signed in as {user.email}. <button type="button" className="text-foreground underline-offset-4 hover:underline" onClick={logout}>Switch account</button></>}
    >
      <form className="grid gap-6" onSubmit={(event) => { event.preventDefault(); decide(chosen); }}>
        <fieldset className="grid gap-3">
          <legend className="mb-3 text-sm font-medium">Allow it to</legend>
          {data.scopes.map((scope) => (
            <Field key={scope.id} orientation="horizontal">
              <Checkbox id={scope.id} checked={!off.includes(scope.id)} onCheckedChange={(on) => setOff(on ? off.filter((id) => id !== scope.id) : [...off, scope.id])} />
              <FieldLabel htmlFor={scope.id} className="leading-snug font-normal">{scope.label}</FieldLabel>
            </Field>
          ))}
        </fieldset>
        {problem && <FieldError>{problem}</FieldError>}
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => decide([])}>Cancel</Button>
          <SubmitButton busy={busy} disabled={!chosen.length}>Connect</SubmitButton>
        </div>
      </form>
    </AuthLayout>
  );
}
