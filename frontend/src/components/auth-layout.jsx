import { Logo } from '@/components/logo';

// Centred single column, after shadcn's login-03 and blocks.so's login-01.
export function AuthLayout({ title, description, footer, children }) {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-muted/40 p-4 md:p-8">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <Logo className="self-center" />
        <div className="rounded-xl border bg-card p-6 shadow-xs">
          <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
          {description && <div className="mt-1 text-sm text-pretty text-muted-foreground">{description}</div>}
          {children && <div className="mt-6">{children}</div>}
        </div>
        {footer && <div className="text-center text-sm text-muted-foreground [&_a]:text-foreground [&_a]:underline-offset-4 [&_a]:hover:underline">{footer}</div>}
      </div>
    </main>
  );
}
