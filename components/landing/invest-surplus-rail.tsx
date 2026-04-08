'use client';

import { motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { track } from '@/lib/analytics/track';
import type { AiInvestmentCoachResponse } from '@/lib/ai/schemas';
import {
  INVESTMENT_CATEGORIES,
  buildInvestmentPathSeries,
  buildScenarioId,
  canShowNextPayday,
  createInvestmentPlan,
  declineInvestNow,
  defaultInvestmentAmount,
  getInvestmentCategory,
  stateAfterPlanCreated,
  suggestInvestmentCategory,
  type InvestmentCategoryId,
  type InvestmentPath,
  type InvestmentPathId,
  type InvestmentPlanDraft,
  type InvestmentStartMode,
  type PrecommitmentState,
} from '@/lib/investments/planning';
import type { Scenario } from '@/lib/scenarios/types';

interface InvestSurplusRailProps {
  scenario: Scenario;
  yearsToFreedom: number;
}

type ChartDatum = { year: number } & Record<InvestmentPathId, number>;

const PATH_COLORS: Record<InvestmentPathId, string> = {
  'use-it': '#A3A3A3',
  'cash-buffer': '#737373',
  'broad-index': '#10B981',
  'growth-mix': '#059669',
  'single-stock': '#047857',
};

function formatDollars(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

function formatCompactDollar(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (Math.abs(value) >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(1)}M`;
  }
  if (Math.abs(value) >= 1_000) {
    return `$${Math.round(value / 1_000)}k`;
  }
  return `$${Math.round(value)}`;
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

function makeChartData(paths: InvestmentPath[]): ChartDatum[] {
  const firstPath = paths[0];
  if (!firstPath) return [];

  return firstPath.points.map((point, index) => {
    const datum = { year: point.year } as ChartDatum;
    paths.forEach((path) => {
      datum[path.id] = path.points[index]?.value ?? 0;
    });
    return datum;
  });
}

interface TooltipPayload {
  dataKey: InvestmentPathId;
  value: number;
}

function InvestmentPathTooltip({
  active,
  payload,
  paths,
}: {
  active?: boolean;
  payload?: TooltipPayload[];
  paths: InvestmentPath[];
}) {
  if (!active || !payload || payload.length === 0) return null;

  const sorted = [...payload]
    .filter((item) => Number.isFinite(item.value))
    .sort((a, b) => b.value - a.value);

  return (
    <div className="rounded-lg border border-border bg-card/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      {sorted.map((item) => {
        const path = paths.find((candidate) => candidate.id === item.dataKey);
        if (!path) return null;
        return (
          <div key={path.id} className="flex min-w-36 items-center justify-between gap-4">
            <span className="text-muted-foreground">{path.label}</span>
            <span className="font-medium tabular-nums text-foreground">
              {formatCompactDollar(item.value)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function InvestSurplusRail({
  scenario,
  yearsToFreedom,
}: InvestSurplusRailProps) {
  const [state, setState] = useState<PrecommitmentState>('initial');
  const [plan, setPlan] = useState<InvestmentPlanDraft | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] =
    useState<InvestmentCategoryId>(() =>
      suggestInvestmentCategory(scenario).id,
    );
  const [aiInsight, setAiInsight] =
    useState<AiInvestmentCoachResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const sessionIdRef = useRef<string | null>(null);

  const amount = defaultInvestmentAmount(scenario.monthlyContribution);
  const scenarioId = useMemo(() => buildScenarioId(scenario), [scenario]);
  const selectedCategory = getInvestmentCategory(selectedCategoryId);
  const projectionYears = Number.isFinite(yearsToFreedom)
    ? Math.min(Math.max(Math.round(yearsToFreedom), 5), 30)
    : 10;
  const paths = useMemo(
    () => buildInvestmentPathSeries(amount, projectionYears),
    [amount, projectionYears],
  );
  const chartData = useMemo(() => makeChartData(paths), [paths]);
  const selectedPath =
    paths.find((path) => path.id === selectedCategory.id) ?? paths[2];
  const useItPath = paths.find((path) => path.id === 'use-it');
  const cashPath = paths.find((path) => path.id === 'cash-buffer');
  const showNextPayday = canShowNextPayday(state);
  const created = state === 'created_now' || state === 'created_next_payday';

  useEffect(() => {
    setAiInsight(null);
    setPlan(null);
    setState('initial');
  }, [amount, projectionYears, selectedCategoryId]);

  function attribution() {
    if (sessionIdRef.current == null) {
      sessionIdRef.current = makeSessionId();
    }
    return {
      sessionId: sessionIdRef.current,
      scenarioId,
      entryPoint: 'landing',
      riskView: 'monthly',
    } as const;
  }

  function createPlan(startMode: InvestmentStartMode) {
    const draft = createInvestmentPlan(amount, startMode);
    setPlan(draft);
    setState(stateAfterPlanCreated(startMode));

    if (startMode === 'now') {
      track('investment_quick_start_clicked', {
        ...attribution(),
        amount,
        startMode,
        categoryId: selectedCategory.id,
        annualReturn: selectedCategory.annualReturn,
      });
    } else {
      track('investment_precommit_accepted', {
        ...attribution(),
        amount,
        startMode,
        categoryId: selectedCategory.id,
        annualReturn: selectedCategory.annualReturn,
      });
    }

    track('investment_plan_created', {
      ...attribution(),
      amount,
      startMode,
      nextRunAt: draft.nextRunAt.toISOString(),
      categoryId: selectedCategory.id,
      annualReturn: selectedCategory.annualReturn,
    });
  }

  function offerNextPayday() {
    setState((current) => declineInvestNow(current));
    track('investment_precommit_offered', {
      ...attribution(),
      amount,
      startMode: 'next_payday',
      categoryId: selectedCategory.id,
      annualReturn: selectedCategory.annualReturn,
    });
  }

  async function explainWithAi() {
    setAiLoading(true);
    try {
      const response = await fetch('/api/ai/investment-coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount,
          projectionYears,
          categoryLabel: selectedCategory.label,
          annualReturn: selectedCategory.annualReturn,
          useItFutureValue: useItPath?.finalValue ?? 0,
          saveCashFutureValue: cashPath?.finalValue ?? 0,
          investFutureValue: selectedPath?.finalValue ?? 0,
        }),
      });

      if (!response.ok) return;
      const json = (await response.json()) as {
        insight?: AiInvestmentCoachResponse;
      };
      if (json.insight) setAiInsight(json.insight);
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.5, duration: 0.5 }}
      className="rounded-lg border border-border bg-card p-5 shadow-lg shadow-black/10"
      aria-label="Invest the surplus"
    >
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-xs uppercase tracking-wide text-muted-foreground">
            Next decision
          </div>
          <h2 className="mt-1 text-lg font-semibold tracking-tight text-foreground">
            Choose where your {formatDollars(amount)}/month surplus goes.
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Compare spending it, keeping it in cash, a VOO-style ETF, and a
            single-stock upside illustration.
          </p>
        </div>
        {plan != null && (
          <div className="text-xs text-accent-emerald">
            Next: {formatDate(plan.nextRunAt)}
          </div>
        )}
      </div>

      <div className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-[0.72fr_1fr]">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
          {INVESTMENT_CATEGORIES.map((category) => {
            const path = paths.find((candidate) => candidate.id === category.id);
            const isSelected = category.id === selectedCategory.id;
            return (
              <button
                key={category.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  setSelectedCategoryId(category.id);
                  setAiInsight(null);
                }}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  isSelected
                    ? 'border-accent-emerald bg-accent-emerald/10 text-foreground'
                    : 'border-border bg-background text-muted-foreground hover:bg-surface-2 hover:text-foreground'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold">{category.label}</div>
                    <div className="mt-1 text-xs">{category.instrumentLabel}</div>
                  </div>
                  <div className="text-right text-xs font-medium tabular-nums">
                    {Math.round(category.annualReturn * 100)}%
                    <div className="font-normal text-muted-foreground">est.</div>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-3 text-[11px]">
                  <span>{category.riskLabel}</span>
                  <span className="font-medium tabular-nums text-foreground">
                    {formatDollars(path?.finalValue ?? 0)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="rounded-lg border border-border bg-background p-4">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <div className="text-xs uppercase tracking-wide text-muted-foreground">
                {projectionYears}-year paths
              </div>
              <div className="mt-1 text-sm font-medium text-foreground">
                {selectedCategory.instrumentLabel}
              </div>
            </div>
            <div className="text-right text-xs text-muted-foreground">
              Selected path
              <div className="font-medium tabular-nums text-accent-emerald">
                {formatDollars(selectedPath?.finalValue ?? 0)}
              </div>
            </div>
          </div>

          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={chartData} margin={{ top: 12, right: 18, bottom: 8, left: 0 }}>
              <CartesianGrid stroke="#262626" strokeDasharray="3 3" opacity={0.22} />
              <XAxis
                dataKey="year"
                stroke="#525252"
                tickLine={false}
                axisLine={false}
                tick={{ fill: '#525252', fontSize: 11 }}
                tickFormatter={(value) => `Y${value}`}
              />
              <YAxis
                stroke="#525252"
                tickLine={false}
                axisLine={false}
                tick={{ fill: '#525252', fontSize: 11 }}
                tickFormatter={formatCompactDollar}
                width={56}
              />
              <Tooltip
                content={<InvestmentPathTooltip paths={paths} />}
                cursor={{ stroke: '#262626', strokeWidth: 1 }}
              />
              {paths.map((path) => (
                <Line
                  key={path.id}
                  type="monotone"
                  dataKey={path.id}
                  name={path.label}
                  stroke={PATH_COLORS[path.id]}
                  strokeWidth={path.id === selectedCategory.id ? 3 : 1.5}
                  strokeOpacity={
                    path.id === selectedCategory.id || path.id === 'use-it'
                      ? 1
                      : 0.35
                  }
                  dot={false}
                  activeDot={{ r: path.id === selectedCategory.id ? 5 : 3 }}
                  animationDuration={300}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>

          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-[11px] text-muted-foreground">
            {paths.map((path) => (
              <div key={path.id} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: PATH_COLORS[path.id] }}
                />
                <span>{path.label}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11px] text-muted-foreground">
            Estimates only. VOO-style and single-stock paths are educational
            lenses; actual returns can be higher, lower, or negative.
          </p>
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-accent-emerald/25 bg-accent-emerald/5 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="text-xs uppercase tracking-wide text-muted-foreground">
              AI graph read
            </div>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              This path uses your {formatDollars(amount)}/month surplus and
              assumes a {Math.round(selectedCategory.annualReturn * 100)}%
              annual return for {selectedCategory.label}.
            </p>
          </div>
          <button
            type="button"
            onClick={explainWithAi}
            disabled={aiLoading}
            className="inline-flex h-8 items-center rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-card disabled:opacity-50"
          >
            {aiLoading ? 'Reading graph...' : 'Explain graph'}
          </button>
        </div>
        {aiInsight != null && (
          <div className="mt-3 rounded-lg border border-accent-emerald/30 bg-background p-3">
            <div className="text-sm font-medium text-foreground">
              {aiInsight.headline}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {aiInsight.narrative}
            </p>
            <div className="mt-2 text-xs font-medium text-accent-emerald">
              {aiInsight.action}
            </div>
          </div>
        )}
      </div>

      <div className="mt-4 rounded-lg border border-border bg-background p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="text-xs uppercase tracking-wide text-muted-foreground">
              Make it a default
            </div>
            <div className="mt-1 text-lg font-semibold tabular-nums text-foreground">
              {formatDollars(amount)}/month
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {selectedCategory.shortDescription}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={created}
              onClick={() => createPlan('now')}
              className="inline-flex h-9 items-center rounded-lg bg-accent-emerald px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-accent-emerald/90 disabled:opacity-50"
            >
              {selectedCategory.ctaLabel}
            </button>
            {!created && state === 'initial' && (
              <button
                type="button"
                onClick={offerNextPayday}
                className="inline-flex h-9 items-center rounded-lg border border-border bg-background px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground"
              >
                Not now
              </button>
            )}
            {showNextPayday && (
              <button
                type="button"
                onClick={() => createPlan('next_payday')}
                className="inline-flex h-9 items-center rounded-lg border border-accent-emerald bg-background px-3 text-xs font-medium text-accent-emerald transition-colors hover:bg-accent-emerald/10"
              >
                Start next payday
              </button>
            )}
          </div>
        </div>
        {state === 'created_now' && (
          <div className="mt-3 text-xs font-medium text-accent-emerald">
            Plan set for today.
          </div>
        )}
        {state === 'created_next_payday' && (
          <div className="mt-3 text-xs font-medium text-accent-emerald">
            Payday plan set.
          </div>
        )}
      </div>
    </motion.section>
  );
}
