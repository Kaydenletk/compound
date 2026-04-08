/**
 * components/landing/landing-header.tsx
 *
 * Top bar for the public landing page. Renders "compound" wordmark on
 * the left and an auth-aware CTA on the right:
 *
 *   - loading      → skeleton pill (prevents CTA flashing)
 *   - signed out   → "Continue with Google" → /sign-in
 *   - signed in    → "Welcome, {name} · Go to your dashboard" → /dashboard
 *
 * No auto-redirect: even signed-in users can replay the calculator here.
 * This is a deliberate UX choice — the landing page is the "game" and we
 * don't want to take it away once someone has signed up.
 */

'use client';

import Link from 'next/link';

import { ThemeToggle } from '@/components/theme-toggle';
import { useAuth } from '@/lib/hooks/use-auth';

export function LandingHeader() {
  const { user, loading } = useAuth();

  return (
    <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-5 sm:px-6 lg:px-8">
      <Link
        href="/"
        className="text-lg font-semibold tracking-tight text-foreground transition-opacity hover:opacity-80"
      >
        compound
      </Link>

      <div className="flex items-center gap-3 text-sm">
        <ThemeToggle />

        {loading && (
          <div className="h-8 w-40 animate-pulse rounded-lg bg-surface-2" />
        )}

        {!loading && !user && (
          <Link
            href="/sign-in"
            className="inline-flex h-8 items-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-2"
          >
            Continue with Google →
          </Link>
        )}

        {!loading && user && (
          <>
            <span className="hidden text-xs text-muted-foreground sm:inline">
              Welcome, {user.displayName?.split(' ')[0] ?? 'friend'}
            </span>
            <Link
              href="/dashboard"
              className="inline-flex h-8 items-center rounded-lg bg-accent-emerald px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-accent-emerald/90"
            >
              Go to your dashboard →
            </Link>
          </>
        )}
      </div>
    </header>
  );
}
