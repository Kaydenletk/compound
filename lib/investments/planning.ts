import { Bucket, type InvestmentDoc, type TransactionDoc } from '@/lib/types/transaction';

export type ContributionCadence = 'monthly';
export type InvestmentStartMode = 'now' | 'next_payday';
export type InvestmentPlanStatus = 'active' | 'paused';
export type RiskView = 'monthly' | 'daily';
export type InvestmentEntryPoint = 'landing' | 'dashboard';
export type InvestmentCategoryId =
  | 'cash-buffer'
  | 'broad-index'
  | 'growth-mix'
  | 'single-stock';
export type InvestmentPathId = 'use-it' | InvestmentCategoryId;

export interface InvestmentCategory {
  id: InvestmentCategoryId;
  label: string;
  annualReturn: number;
  description: string;
  instrumentLabel: string;
  riskLabel: string;
  shortDescription: string;
  ctaLabel: string;
}

export interface FutureComparison {
  label: 'Use it' | 'Save cash' | 'Invest';
  futureValue: number;
  annualReturn: number;
}

export interface InvestmentPathPoint {
  year: number;
  value: number;
}

export interface InvestmentPath {
  id: InvestmentPathId;
  label: string;
  annualReturn: number;
  finalValue: number;
  instrumentLabel: string;
  riskLabel: string;
  shortDescription: string;
  points: InvestmentPathPoint[];
}

export interface InvestmentPlanDraft {
  amount: number;
  cadence: ContributionCadence;
  startMode: InvestmentStartMode;
  nextRunAt: Date;
  status: InvestmentPlanStatus;
}

export type PrecommitmentState =
  | 'initial'
  | 'next_payday_offered'
  | 'created_now'
  | 'created_next_payday';

export interface InvestmentAttribution {
  sessionId: string;
  scenarioId: string;
  entryPoint: InvestmentEntryPoint;
  riskView: RiskView;
}

export interface InvestmentSnapshot {
  totalValue: number;
  totalCost: number;
  unrealizedPL: number;
  allocation: Array<{ ticker: string; value: number; percent: number }>;
  linkedAssetTransactionCount: number;
  totalAssetContributed: number;
  lastAssetContribution?: {
    amount: number;
    date: Date;
    merchant: string;
  };
}

export interface GoalBucketSummary {
  name: 'Emergency buffer' | 'Freedom fund' | 'Long-term growth';
  value: number;
  label: string;
}

const FALLBACK_INVEST_AMOUNT = 50;

export const INVESTMENT_CATEGORIES: readonly InvestmentCategory[] = [
  {
    id: 'cash-buffer',
    label: 'Cash buffer',
    annualReturn: 0.02,
    description: 'HYSA / cash-like buffer',
    instrumentLabel: 'HYSA / cash-like buffer',
    riskLabel: 'Lower risk',
    shortDescription: 'Keeps the habit liquid while it earns a small estimate.',
    ctaLabel: 'Build cash buffer first',
  },
  {
    id: 'broad-index',
    label: 'VOO-style ETF',
    annualReturn: 0.1,
    description: 'S&P 500 index ETF lens',
    instrumentLabel: 'VOO-style S&P 500 ETF',
    riskLabel: 'Market risk',
    shortDescription: 'Uses a long-run S&P 500-style historical lens.',
    ctaLabel: 'Start with index ETF',
  },
  {
    id: 'growth-mix',
    label: 'Growth portfolio',
    annualReturn: 0.11,
    description: 'Higher-volatility stock mix',
    instrumentLabel: 'Higher-volatility stock mix',
    riskLabel: 'Higher volatility',
    shortDescription: 'Uses a higher-return estimate with a bumpier ride.',
    ctaLabel: 'Start with growth mix',
  },
  {
    id: 'single-stock',
    label: 'Single stock pick',
    annualReturn: 0.14,
    description: 'Concentrated upside illustration',
    instrumentLabel: 'One company stock',
    riskLabel: 'Highest uncertainty',
    shortDescription: 'Shows upside potential, but one company can also lag badly.',
    ctaLabel: 'Compare single-stock risk',
  },
] as const;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function roundTo25(value: number): number {
  return Math.round(value / 25) * 25;
}

export function defaultInvestmentAmount(monthlyContribution: number): number {
  if (!Number.isFinite(monthlyContribution) || monthlyContribution <= 0) {
    return FALLBACK_INVEST_AMOUNT;
  }
  return clamp(roundTo25(monthlyContribution * 0.2), 25, 500);
}

export function suggestInvestmentCategory(input: {
  currentNetWorth: number;
  monthlyContribution: number;
  returnRate: number;
}): InvestmentCategory {
  if (input.currentNetWorth < 10_000 || input.monthlyContribution < 100) {
    return INVESTMENT_CATEGORIES[0];
  }
  if (input.returnRate >= 0.11) {
    return INVESTMENT_CATEGORIES[3];
  }
  if (input.returnRate >= 0.085) {
    return INVESTMENT_CATEGORIES[2];
  }
  return INVESTMENT_CATEGORIES[1];
}

export function getInvestmentCategory(id: InvestmentCategoryId): InvestmentCategory {
  return INVESTMENT_CATEGORIES.find((category) => category.id === id) ?? INVESTMENT_CATEGORIES[1];
}

export function projectMonthlyContribution(
  monthlyAmount: number,
  annualReturn: number,
  years: number,
): number {
  if (monthlyAmount <= 0 || years <= 0) return 0;
  const months = Math.round(years * 12);
  const monthlyReturn = annualReturn / 12;

  if (monthlyReturn === 0) {
    return monthlyAmount * months;
  }

  return (
    monthlyAmount *
    (((1 + monthlyReturn) ** months - 1) / monthlyReturn)
  );
}

export function buildFutureComparison(input: {
  monthlyAmount: number;
  selectedAnnualReturn: number;
  years: number;
}): FutureComparison[] {
  return [
    {
      label: 'Use it',
      futureValue: 0,
      annualReturn: 0,
    },
    {
      label: 'Save cash',
      futureValue: projectMonthlyContribution(input.monthlyAmount, 0.02, input.years),
      annualReturn: 0.02,
    },
    {
      label: 'Invest',
      futureValue: projectMonthlyContribution(
        input.monthlyAmount,
        input.selectedAnnualReturn,
        input.years,
      ),
      annualReturn: input.selectedAnnualReturn,
    },
  ];
}

export function buildInvestmentPathSeries(
  monthlyAmount: number,
  years: number,
  categories: readonly InvestmentCategory[] = INVESTMENT_CATEGORIES,
): InvestmentPath[] {
  const horizonYears = Math.max(1, Math.round(years));
  const yearsRange = Array.from({ length: horizonYears + 1 }, (_, year) => year);
  const useItPoints = yearsRange.map((year) => ({ year, value: 0 }));

  return [
    {
      id: 'use-it',
      label: 'Use it now',
      annualReturn: 0,
      finalValue: 0,
      instrumentLabel: 'Today spending',
      riskLabel: 'No future balance',
      shortDescription: 'The money is useful now, but this habit has no future balance.',
      points: useItPoints,
    },
    ...categories.map((category) => {
      const points = yearsRange.map((year) => ({
        year,
        value: projectMonthlyContribution(
          monthlyAmount,
          category.annualReturn,
          year,
        ),
      }));
      return {
        id: category.id,
        label: category.label,
        annualReturn: category.annualReturn,
        finalValue: points[points.length - 1]?.value ?? 0,
        instrumentLabel: category.instrumentLabel,
        riskLabel: category.riskLabel,
        shortDescription: category.shortDescription,
        points,
      };
    }),
  ];
}

export function canShowNextPayday(state: PrecommitmentState): boolean {
  return state === 'next_payday_offered';
}

export function declineInvestNow(
  state: PrecommitmentState,
): PrecommitmentState {
  if (state !== 'initial') return state;
  return 'next_payday_offered';
}

export function createInvestmentPlan(
  amount: number,
  startMode: InvestmentStartMode,
  now = new Date(),
): InvestmentPlanDraft {
  return {
    amount,
    cadence: 'monthly',
    startMode,
    nextRunAt: getNextRunAt(startMode, now),
    status: 'active',
  };
}

export function stateAfterPlanCreated(
  startMode: InvestmentStartMode,
): PrecommitmentState {
  return startMode === 'now' ? 'created_now' : 'created_next_payday';
}

export function getNextRunAt(
  startMode: InvestmentStartMode,
  now = new Date(),
): Date {
  if (startMode === 'now') return new Date(now);
  return nextFridayAtNine(now);
}

function nextFridayAtNine(now: Date): Date {
  const next = new Date(now);
  const day = next.getDay();
  const daysUntilFriday = (5 - day + 7) % 7 || 7;
  next.setDate(next.getDate() + daysUntilFriday);
  next.setHours(9, 0, 0, 0);
  return next;
}

export function buildScenarioId(input: {
  currentAge: number;
  currentNetWorth: number;
  monthlyContribution: number;
  returnRate: number;
  annualSpend?: number;
}): string {
  return [
    input.currentAge,
    Math.round(input.currentNetWorth),
    Math.round(input.monthlyContribution),
    Math.round(input.returnRate * 1000),
    input.annualSpend == null ? 'default' : Math.round(input.annualSpend),
  ].join(':');
}

export function buildInvestmentSnapshot(
  transactions: TransactionDoc[],
  holdings: InvestmentDoc[] = [],
): InvestmentSnapshot {
  const confirmedAssets = transactions
    .filter((t) => t.bucket === Bucket.ASSET && !t.needsReview)
    .sort((a, b) => b.date.getTime() - a.date.getTime());

  const totalAssetContributed = confirmedAssets.reduce((sum, t) => {
    if (t.amount >= 0) return sum;
    return sum + Math.abs(t.amount);
  }, 0);

  const totalValue = holdings.reduce(
    (sum, h) => sum + h.shares * h.currentPrice,
    0,
  );
  const totalCost = holdings.reduce((sum, h) => sum + h.shares * h.avgCost, 0);

  const allocation =
    totalValue > 0
      ? holdings
          .map((h) => {
            const value = h.shares * h.currentPrice;
            return {
              ticker: h.ticker,
              value,
              percent: value / totalValue,
            };
          })
          .sort((a, b) => b.value - a.value)
      : [];

  const lastBuy = confirmedAssets.find((t) => t.amount < 0);

  return {
    totalValue,
    totalCost,
    unrealizedPL: totalValue - totalCost,
    allocation,
    linkedAssetTransactionCount: confirmedAssets.length,
    totalAssetContributed,
    lastAssetContribution: lastBuy
      ? {
          amount: Math.abs(lastBuy.amount),
          date: lastBuy.date,
          merchant: lastBuy.merchantClean ?? lastBuy.merchant,
        }
      : undefined,
  };
}

export function buildGoalBuckets(
  snapshot: InvestmentSnapshot,
): GoalBucketSummary[] {
  return [
    {
      name: 'Emergency buffer',
      value: snapshot.totalAssetContributed,
      label: '3-month shock absorber',
    },
    {
      name: 'Freedom fund',
      value: snapshot.totalAssetContributed,
      label: 'optional-work runway',
    },
    {
      name: 'Long-term growth',
      value: snapshot.totalValue,
      label: 'compounding base',
    },
  ];
}
