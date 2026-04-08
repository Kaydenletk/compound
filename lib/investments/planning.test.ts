import { describe, expect, it } from 'vitest';

import {
  buildGoalBuckets,
  buildInvestmentSnapshot,
  buildInvestmentPathSeries,
  canShowNextPayday,
  createInvestmentPlan,
  declineInvestNow,
  defaultInvestmentAmount,
  getInvestmentCategory,
  getNextRunAt,
  projectMonthlyContribution,
  stateAfterPlanCreated,
  suggestInvestmentCategory,
} from './planning';
import {
  Bucket,
  ClassifiedBy,
  type InvestmentDoc,
  type TransactionDoc,
} from '@/lib/types/transaction';

function makeTx(overrides: Partial<TransactionDoc>): TransactionDoc {
  return {
    amount: -100,
    merchant: 'Vanguard',
    bucket: Bucket.ASSET,
    classifiedBy: ClassifiedBy.RULE,
    confidence: 1,
    userOverridden: false,
    date: new Date('2026-04-01T12:00:00Z'),
    createdAt: new Date('2026-04-01T12:00:00Z'),
    ...overrides,
  };
}

describe('defaultInvestmentAmount', () => {
  it('rounds 20% of monthly contribution to the nearest $25', () => {
    expect(defaultInvestmentAmount(950)).toBe(200);
    expect(defaultInvestmentAmount(1_125)).toBe(225);
  });

  it('clamps default contribution to $25..$500', () => {
    expect(defaultInvestmentAmount(50)).toBe(25);
    expect(defaultInvestmentAmount(10_000)).toBe(500);
  });

  it('falls back to $50 without usable contribution data', () => {
    expect(defaultInvestmentAmount(0)).toBe(50);
    expect(defaultInvestmentAmount(Number.NaN)).toBe(50);
  });
});

describe('investment category suggestions and projections', () => {
  it('suggests emergency buffer when baseline is fragile', () => {
    const category = suggestInvestmentCategory({
      currentNetWorth: 2_000,
      monthlyContribution: 75,
      returnRate: 0.07,
    });
    expect(category.id).toBe('cash-buffer');
  });

  it('suggests broad index for the default long-term case', () => {
    const category = suggestInvestmentCategory({
      currentNetWorth: 50_000,
      monthlyContribution: 1_500,
      returnRate: 0.07,
    });
    expect(category.id).toBe('broad-index');
  });

  it('suggests growth mix when user already models a higher return', () => {
    const category = suggestInvestmentCategory({
      currentNetWorth: 50_000,
      monthlyContribution: 1_500,
      returnRate: 0.09,
    });
    expect(category.id).toBe('growth-mix');
  });

  it('projects monthly contributions with compound growth', () => {
    const cash = projectMonthlyContribution(100, 0, 10);
    const invested = projectMonthlyContribution(100, 0.07, 10);
    expect(cash).toBe(12_000);
    expect(invested).toBeGreaterThan(cash);
  });

  it('builds graph paths for each surplus choice', () => {
    const paths = buildInvestmentPathSeries(100, 10);
    const useIt = paths.find((path) => path.id === 'use-it');
    const cash = paths.find((path) => path.id === 'cash-buffer');
    const index = paths.find((path) => path.id === 'broad-index');
    const growth = paths.find((path) => path.id === 'growth-mix');
    const singleStock = paths.find((path) => path.id === 'single-stock');

    expect(useIt?.finalValue).toBe(0);
    expect(useIt?.points.every((point) => point.value === 0)).toBe(true);
    expect(cash?.finalValue).toBeGreaterThan(0);
    expect(index?.finalValue).toBeGreaterThan(cash?.finalValue ?? 0);
    expect(growth?.finalValue).toBeGreaterThan(index?.finalValue ?? 0);
    expect(singleStock?.finalValue).toBeGreaterThan(growth?.finalValue ?? 0);
    expect(index?.finalValue).toBe(index?.points.at(-1)?.value);
  });

  it('explains where each investment category points the money', () => {
    expect(getInvestmentCategory('cash-buffer').instrumentLabel).toContain(
      'HYSA',
    );
    expect(getInvestmentCategory('broad-index').instrumentLabel).toContain(
      'VOO-style',
    );
    expect(getInvestmentCategory('single-stock').instrumentLabel).toContain(
      'One company',
    );
  });
});

describe('sequential precommitment', () => {
  it('does not show next-payday option before user declines now', () => {
    expect(canShowNextPayday('initial')).toBe(false);
  });

  it('shows next-payday option after user declines now', () => {
    const state = declineInvestNow('initial');
    expect(state).toBe('next_payday_offered');
    expect(canShowNextPayday(state)).toBe(true);
  });

  it('records created states by selected start mode', () => {
    expect(stateAfterPlanCreated('now')).toBe('created_now');
    expect(stateAfterPlanCreated('next_payday')).toBe('created_next_payday');
  });
});

describe('contribution schedule generation', () => {
  it('uses now when startMode is now', () => {
    const now = new Date('2026-04-08T14:30:00Z');
    expect(getNextRunAt('now', now).toISOString()).toBe(now.toISOString());
  });

  it('uses the next Friday at 9am for next_payday', () => {
    const now = new Date('2026-04-08T14:30:00Z'); // Wednesday
    expect(getNextRunAt('next_payday', now).toISOString()).toBe(
      '2026-04-10T13:00:00.000Z',
    );
  });

  it('schedules the following Friday if today is Friday', () => {
    const now = new Date('2026-04-10T14:30:00Z');
    expect(getNextRunAt('next_payday', now).toISOString()).toBe(
      '2026-04-17T13:00:00.000Z',
    );
  });

  it('builds a draft plan with monthly cadence', () => {
    const now = new Date('2026-04-08T14:30:00Z');
    const plan = createInvestmentPlan(200, 'now', now);
    expect(plan.amount).toBe(200);
    expect(plan.cadence).toBe('monthly');
    expect(plan.status).toBe('active');
    expect(plan.nextRunAt.toISOString()).toBe(now.toISOString());
  });
});

describe('buildInvestmentSnapshot', () => {
  it('links confirmed ASSET buys into total contributed', () => {
    const transactions = [
      makeTx({ amount: -500, merchant: 'Vanguard' }),
      makeTx({ amount: -250, merchant: 'Fidelity' }),
      makeTx({ amount: -999, bucket: Bucket.EXPENSE }),
      makeTx({ amount: -100, needsReview: true }),
    ];

    const snapshot = buildInvestmentSnapshot(transactions);
    expect(snapshot.totalAssetContributed).toBe(750);
    expect(snapshot.linkedAssetTransactionCount).toBe(2);
    expect(snapshot.lastAssetContribution?.merchant).toBe('Vanguard');
  });

  it('computes portfolio totals and allocation from manual holdings', () => {
    const holdings: InvestmentDoc[] = [
      {
        ticker: 'VOO',
        shares: 2,
        avgCost: 450,
        currentPrice: 500,
        lastUpdated: new Date('2026-04-08T12:00:00Z'),
      },
      {
        ticker: 'QQQ',
        shares: 1,
        avgCost: 400,
        currentPrice: 500,
        lastUpdated: new Date('2026-04-08T12:00:00Z'),
      },
    ];

    const snapshot = buildInvestmentSnapshot([], holdings);
    expect(snapshot.totalValue).toBe(1_500);
    expect(snapshot.totalCost).toBe(1_300);
    expect(snapshot.unrealizedPL).toBe(200);
    expect(snapshot.allocation[0]).toMatchObject({
      ticker: 'VOO',
      value: 1_000,
    });
    expect(snapshot.allocation[0].percent).toBeCloseTo(2 / 3);
  });

  it('builds goal buckets without changing portfolio totals', () => {
    const snapshot = buildInvestmentSnapshot(
      [makeTx({ amount: -750, merchant: 'Vanguard' })],
      [
        {
          ticker: 'VOO',
          shares: 2,
          avgCost: 450,
          currentPrice: 500,
          lastUpdated: new Date('2026-04-08T12:00:00Z'),
        },
      ],
    );

    const before = { ...snapshot };
    const buckets = buildGoalBuckets(snapshot);

    expect(buckets.map((b) => b.name)).toEqual([
      'Emergency buffer',
      'Freedom fund',
      'Long-term growth',
    ]);
    expect(snapshot.totalValue).toBe(before.totalValue);
    expect(snapshot.totalAssetContributed).toBe(before.totalAssetContributed);
  });
});
