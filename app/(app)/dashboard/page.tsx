/**
 * app/(app)/dashboard/page.tsx — Compound dashboard (placeholder)
 *
 * Auth-gated by app/(app)/layout.tsx → AuthGate. Unauthenticated visitors
 * never see this page — they get the sign-in prompt instead.
 *
 * Phase C: placeholder that proves auth + route group boot correctly.
 * Phase D: public interactive landing moved to `/` (app/page.tsx); this
 *          dashboard is now reachable at `/dashboard` only after sign-in.
 * Phase H: replaced by the full bento dashboard (7 cells, ratios, curve).
 */

'use client';

import Link from 'next/link';

import { InvestmentModule } from '@/components/dashboard/investment-module';
import { PendingReviewBanner } from '@/components/review/pending-review-banner';
import { useAuth } from '@/lib/hooks/use-auth';
import { Button } from '@/components/ui/button';

export default function DashboardPage() {
  const { user, signOut } = useAuth();

  // AuthGate guarantees user is non-null by the time this renders.
  const displayName = user?.displayName ?? user?.email ?? 'friend';

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col gap-6 px-6 py-12">
        {/* Review banner — renders only when there are pending reviews */}
        <PendingReviewBanner />

        {/* Placeholder hero — replaced by the bento grid in Phase H */}
        <div className="flex flex-col items-center justify-center gap-6 text-center">
          <div className="space-y-2">
            <h1 className="text-4xl font-semibold tracking-tight">compound</h1>
            <p className="text-muted-foreground">Welcome back, {displayName}.</p>
          </div>
          <p className="text-sm text-muted-strong">
            Turn kept cash into a calm monthly investment habit.
          </p>
          <div className="flex justify-center gap-2">
            <Link
              href="/upload"
              className="inline-flex h-8 items-center rounded-lg bg-accent-emerald px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-accent-emerald/90"
            >
              Upload a statement
            </Link>
            <Link
              href="/review"
              className="inline-flex h-8 items-center rounded-lg border border-border px-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-2"
            >
              Review queue
            </Link>
            <Button variant="outline" size="sm" onClick={() => signOut()}>
              Sign out
            </Button>
          </div>
        </div>

        <InvestmentModule />
      </div>
    </main>
  );
}
