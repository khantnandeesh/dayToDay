/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';

const DialogsContext = createContext(null);
export const useDialogs = () => useContext(DialogsContext);

/**
 * One dialog for every "are you sure" and "type a value", in place of the browser's confirm and prompt.
 *   ask({ title, description, action, destructive, label, value, password, onSubmit })
 * onSubmit may throw: the message is shown and the dialog stays open.
 */
export function DialogsProvider({ children }) {
  const [options, setOptions] = useState(null);
  const [open, setOpen] = useState(false);

  const ask = useCallback((next) => {
    setOptions({ ...next, id: crypto.randomUUID() });
    setOpen(true);
  }, []);
  const value = useMemo(() => ({ ask }), [ask]);

  return (
    <DialogsContext value={value}>
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
        {options && <AskContent key={options.id} {...options} close={() => setOpen(false)} />}
      </Dialog>
    </DialogsContext>
  );
}

function AskContent({ title, description, action = 'Continue', destructive, label, value: initial = '', password, onSubmit, close }) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const hasInput = Boolean(label);
  const InputComponent = password ? PasswordInput : Input;

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSubmit(password ? value : value.trim());
      close();
    } catch (problem) {
      setError(problem.message);
      setBusy(false);
    }
  };

  return (
    <DialogContent className="sm:max-w-md" showCloseButton={false}>
      <form onSubmit={submit} className="grid gap-5">
        <DialogHeader>
          <DialogTitle className="leading-snug break-words">{title}</DialogTitle>
          <DialogDescription className={description ? undefined : 'sr-only'}>{description || title}</DialogDescription>
        </DialogHeader>
        {hasInput && (
          <Field data-invalid={Boolean(error)}>
            <FieldLabel htmlFor="ask">{label}</FieldLabel>
            <InputComponent
              id="ask"
              autoFocus
              value={value}
              autoComplete={password ? 'current-password' : 'off'}
              aria-invalid={Boolean(error)}
              onChange={(event) => setValue(event.target.value)}
              onFocus={(event) => !password && event.target.select()}
            />
            {error && <FieldError>{error}</FieldError>}
          </Field>
        )}
        {!hasInput && error && <FieldError>{error}</FieldError>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" variant={destructive ? 'destructive' : 'default'} disabled={busy || (hasInput && !value.trim())} autoFocus={!hasInput}>
            {busy && <Spinner />}
            {action}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
