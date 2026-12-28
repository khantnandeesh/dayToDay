import { useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

export function CopyButton({ value, label = 'Copy', children, ...props }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      toast.error('Your browser did not allow copying.');
      return;
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Button type="button" variant="ghost" size={children ? 'sm' : 'icon-sm'} aria-label={children ? undefined : label} onClick={copy} {...props}>
      {copied ? <Check /> : <Copy />}
      {children}
    </Button>
  );
}
