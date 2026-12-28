import type { ReactNode } from 'react';
import { CONCIERGE_EMAIL } from '../../lib/conciergeMailto';

export const authLabelClass = 'mb-1.5 block text-[14px] text-slate';
export const authInputClass =
  'h-[52px] w-full rounded-pier border border-ink/15 bg-card px-4 text-base text-ink placeholder:text-slate/80 outline-none transition-[border-color] duration-150 focus:border-sage-deep';
export const authSecondaryClass =
  'text-left text-[14px] text-slate underline-offset-4 transition-colors duration-150 hover:text-ink hover:underline';
export const authOtpClass =
  'h-[52px] w-full min-w-0 max-w-[52px] rounded-pier border border-ink/15 bg-card text-center text-lg tabular-nums text-ink outline-none focus:border-sage-deep';

function Wordmark({ className }: { className: string }) {
  return <img src="/pier-wordmark.svg" alt="Pier" width={600} height={186} className={className} />;
}

export function AuthCard({ children }: { children: ReactNode }) {
  return <div className="w-full max-w-[400px]">{children}</div>;
}

export function AuthLoading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background" role="status" aria-live="polite">
      <Wordmark className="h-7 w-auto" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** Signed-out pages: a photo with one line about Pier, and the form beside it. On phones the photo sits on top. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh gap-4 bg-background p-3 text-ink sm:p-5 md:grid-cols-2">
      <aside className="relative flex min-h-[210px] flex-col justify-between overflow-hidden rounded-pier-xl bg-ink p-6 text-parchment sm:p-9 md:min-h-[260px]">
        <img src="/sign-in.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-ink/50 via-ink/20 to-ink/80" />
        <Wordmark className="relative h-[22px] w-auto self-start invert" />
        <p className="relative max-w-[11ch] text-balance font-display text-[36px] leading-none lg:text-[50px]">
          The global allocator network.
        </p>
      </aside>

      <main className="flex flex-col items-center justify-center px-3 py-9 sm:py-12">
        {children}
        <p className="mt-9 w-full max-w-[400px] text-[14px] text-slate">
          Need help?{' '}
          <a href={`mailto:${CONCIERGE_EMAIL}`} className="text-ink underline decoration-ink/25 underline-offset-4 hover:decoration-ink">
            {CONCIERGE_EMAIL}
          </a>
        </p>
      </main>
    </div>
  );
}
