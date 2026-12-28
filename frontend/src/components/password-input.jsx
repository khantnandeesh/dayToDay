import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { cn } from '@/lib/utils';

// Show/hide toggle after coss ui's password input, built from shadcn's InputGroup.
export function PasswordInput(props) {
  const [visible, setVisible] = useState(false);
  return (
    <InputGroup>
      <InputGroupInput type={visible ? 'text' : 'password'} {...props} />
      <InputGroupAddon align="inline-end">
        <InputGroupButton size="icon-xs" aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff /> : <Eye />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}

/** Rough guide only. Length counts most, because that is what slows down guessing. */
function score(password, min) {
  if (password.length < min) return 0;
  const variety = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z\d]/].filter((set) => set.test(password)).length;
  const unique = new Set(password).size;
  return Math.min(3, 1 + (password.length >= min + 4 && unique > 7) + (password.length >= min + 8 || (variety > 2 && unique > 9)));
}

export function PasswordStrength({ password, min = 10 }) {
  const level = score(password, min);
  const label = [`At least ${min} characters`, 'Fair', 'Good', 'Strong'][level];
  return (
    <div className="flex items-center gap-3" aria-live="polite">
      <div className="flex flex-1 gap-1" aria-hidden>
        {[1, 2, 3].map((step) => (
          <span key={step} className={cn('h-1 flex-1 rounded-full bg-muted transition-colors', level >= step && 'bg-foreground')} />
        ))}
      </div>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}
