import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';

export function CodeInput({ value, onChange, onComplete, disabled, invalid, id = 'code' }) {
  return (
    <InputOTP
      id={id}
      maxLength={6}
      value={value}
      onChange={onChange}
      onComplete={onComplete}
      disabled={disabled}
      autoFocus
      autoComplete="one-time-code"
      inputMode="numeric"
      pattern="^[0-9]+$"
      pasteTransformer={(text) => text.replace(/\D/g, '')}
      containerClassName="w-full"
      aria-invalid={invalid}
    >
      <InputOTPGroup className="grid w-full grid-cols-6">
        {[0, 1, 2, 3, 4, 5].map((index) => (
          <InputOTPSlot key={index} index={index} aria-invalid={invalid} className="h-12 w-full text-lg" />
        ))}
      </InputOTPGroup>
    </InputOTP>
  );
}
