import { cn } from '@/lib/utils';

export function Logo({ className }) {
  return (
    <span className={cn('flex items-center gap-2 font-semibold tracking-tight', className)}>
      <img src="/logo-icon.png" alt="" className="size-7 rounded-md" />
      DayToDay
    </span>
  );
}
