'use client';

import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { track } from '@/lib/analytics/track';
import { useAllTransactions } from '@/lib/hooks/use-all-transactions';
import {
  buildGoalBuckets,
  buildInvestmentSnapshot,
  createInvestmentPlan,
  defaultInvestmentAmount,
  getNextRunAt,
  type InvestmentEntryPoint,
  type RiskView,
} from '@/lib/investments/planning';
import type { InvestmentDoc } from '@/lib/types/transaction';

function formatDollars(value: number): string {
  const sign = value < 0 ? '-' : '';
  return `${sign}$${Math.round(Math.abs(value)).toLocaleString('en-US')}`;
}

function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function formatDate(value: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
  }).format(value);
}

function makeSessionId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `session-${Date.now()}-${Math.round(Math.random() * 1_000_000)}`;
}

export function InvestmentModule() {
  const { transactions, loading } = useAllTransactions();
  const [holdings, setHoldings] = useState<InvestmentDoc[]>([]);
  const [ticker, setTicker] = useState('VOO');
  const [shares, setShares] = useState('1');
  const [avgCost, setAvgCost] = useState('450');
  const [currentPrice, setCurrentPrice] = useState('500');
  const [planCreated, setPlanCreated] = useState(false);
  const [sessionId] = useState(makeSessionId);

  const snapshot = useMemo(
    () => buildInvestmentSnapshot(transactions, holdings),
    [transactions, holdings],
  );
  const goalBuckets = useMemo(() => buildGoalBuckets(snapshot), [snapshot]);

  const suggestedAmount = defaultInvestmentAmount(
    snapshot.lastAssetContribution?.amount ?? 250,
  );
  const nextRunAt = getNextRunAt('next_payday');
  const isDrawdown = snapshot.unrealizedPL < 0;

  const attribution = {
    sessionId,
    scenarioId: 'dashboard-investment',
    entryPoint: 'dashboard' as InvestmentEntryPoint,
    riskView: 'monthly' as RiskView,
  };

  function addHolding(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedShares = Number(shares);
    const parsedAvgCost = Number(avgCost);
    const parsedCurrentPrice = Number(currentPrice);

    if (
      ticker.trim().length === 0 ||
      parsedShares <= 0 ||
      parsedAvgCost < 0 ||
      parsedCurrentPrice < 0
    ) {
      return;
    }

    setHoldings((current) => [
      ...current,
      {
        ticker: ticker.trim().toUpperCase(),
        shares: parsedShares,
        avgCost: parsedAvgCost,
        currentPrice: parsedCurrentPrice,
        lastUpdated: new Date(),
      },
    ]);
  }

  function createDashboardPlan() {
    createInvestmentPlan(suggestedAmount, 'next_payday');
    setPlanCreated(true);
    track('investment_plan_created', {
      ...attribution,
      amount: suggestedAmount,
      startMode: 'next_payday',
      nextRunAt: nextRunAt.toISOString(),
    });
  }

  function keepPlanAfterDrawdown() {
    track('investment_plan_kept_after_drawdown', {
      ...attribution,
      unrealizedPL: Math.round(snapshot.unrealizedPL),
    });
  }

  return (
    <section className="rounded-lg border border-border bg-card p-5 shadow-lg shadow-black/10">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="text-xs uppercase tracking-wide text-muted-foreground">
            Investment engine
          </div>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight">
            Keep the plan monthly.
          </h2>
        </div>
        <div className="rounded-lg border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
          Next payday: {formatDate(nextRunAt)}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-3">
        <div className="rounded-lg border border-border bg-background p-4">
          <div className="text-xs uppercase tracking-wide text-muted-foreground">
            Portfolio snapshot
          </div>
          <div className="mt-2 text-3xl font-semibold tabular-nums">
            {formatDollars(snapshot.totalValue)}
          </div>
          <p
            className={`mt-2 text-sm ${
              snapshot.unrealizedPL >= 0
                ? 'text-accent-emerald'
                : 'text-warning-amber'
            }`}
          >
            {snapshot.totalValue === 0
              ? 'Add a holding to see value and P/L.'
              : `${formatDollars(snapshot.unrealizedPL)} unrealized P/L`}
          </p>
        </div>

        <div className="rounded-lg border border-border bg-background p-4">
          <div className="text-xs uppercase tracking-wide text-muted-foreground">
            Auto-contribution
          </div>
          <div className="mt-2 text-3xl font-semibold tabular-nums">
            {formatDollars(suggestedAmount)}
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Monthly draft for next payday.
          </p>
          <Button
            className="mt-4"
            size="sm"
            onClick={createDashboardPlan}
            disabled={planCreated}
          >
            {planCreated ? 'Plan set' : 'Set payday plan'}
          </Button>
        </div>

        <div className="rounded-lg border border-border bg-background p-4">
          <div className="text-xs uppercase tracking-wide text-muted-foreground">
            Linked asset transactions
          </div>
          <div className="mt-2 text-3xl font-semibold tabular-nums">
            {loading ? '...' : snapshot.linkedAssetTransactionCount}
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {snapshot.lastAssetContribution
              ? `${formatDollars(snapshot.lastAssetContribution.amount)} to ${snapshot.lastAssetContribution.merchant}`
              : 'Upload a statement to link asset buys.'}
          </p>
        </div>
      </div>

      {isDrawdown && (
        <div className="mt-4 rounded-lg border border-warning-amber/30 bg-warning-amber/10 p-4">
          <div className="text-sm font-medium text-foreground">
            Short-term drawdown. Long-term plan unchanged.
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Review monthly, not daily. Keep this month, reduce next month, or
            pause one cycle.
          </p>
          <Button
            className="mt-3"
            variant="outline"
            size="sm"
            onClick={keepPlanAfterDrawdown}
          >
            Keep this month
          </Button>
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
        {goalBuckets.map((bucket) => (
          <div
            key={bucket.name}
            className="rounded-lg border border-border bg-surface-2 p-4"
          >
            <div className="text-xs uppercase tracking-wide text-muted-foreground">
              {bucket.name}
            </div>
            <div className="mt-2 text-xl font-semibold tabular-nums">
              {formatDollars(bucket.value)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{bucket.label}</p>
          </div>
        ))}
      </div>

      <form
        onSubmit={addHolding}
        className="mt-5 grid grid-cols-2 gap-2 rounded-lg border border-border bg-background p-4 md:grid-cols-5"
      >
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Ticker
          <input
            value={ticker}
            onChange={(event) => setTicker(event.target.value)}
            className="h-8 rounded-lg border border-border bg-card px-2 text-sm text-foreground outline-none focus:border-accent-emerald"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Shares
          <input
            type="number"
            min="0"
            step="0.0001"
            value={shares}
            onChange={(event) => setShares(event.target.value)}
            className="h-8 rounded-lg border border-border bg-card px-2 text-sm text-foreground outline-none focus:border-accent-emerald"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Avg cost
          <input
            type="number"
            min="0"
            step="0.01"
            value={avgCost}
            onChange={(event) => setAvgCost(event.target.value)}
            className="h-8 rounded-lg border border-border bg-card px-2 text-sm text-foreground outline-none focus:border-accent-emerald"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Price
          <input
            type="number"
            min="0"
            step="0.01"
            value={currentPrice}
            onChange={(event) => setCurrentPrice(event.target.value)}
            className="h-8 rounded-lg border border-border bg-card px-2 text-sm text-foreground outline-none focus:border-accent-emerald"
          />
        </label>
        <div className="col-span-2 flex items-end md:col-span-1">
          <Button type="submit" size="sm" className="w-full">
            Add holding
          </Button>
        </div>
      </form>

      {snapshot.allocation.length > 0 && (
        <div className="mt-4 flex flex-col gap-2">
          {snapshot.allocation.map((row) => (
            <div
              key={row.ticker}
              className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-sm"
            >
              <span className="font-medium">{row.ticker}</span>
              <span className="text-muted-foreground">
                {formatDollars(row.value)} / {formatPercent(row.percent)}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
