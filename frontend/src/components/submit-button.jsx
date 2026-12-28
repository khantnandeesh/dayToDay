import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

export function SubmitButton({ busy, disabled, children, ...props }) {
  return (
    <Button type="submit" disabled={busy || disabled} {...props}>
      {busy && <Spinner />}
      {children}
    </Button>
  );
}
