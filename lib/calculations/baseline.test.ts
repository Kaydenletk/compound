/**
 * lib/calculations/baseline.test.ts
 *
 * Coverage targets:
 *   1. computeBaseline with empty input → zeros + insufficientData
 *   2. computeBaseline with canonical 60-day scenario → sane numbers
 *   3. Window filter excludes transactions outside the window
 *   4. needsReview: true transactions are filtered out
 *   5. savingsRate clamped to 0 when spend > income
 *   6. savingsRate clamped to 0 when income = 0
 *   7. annualization math: 60-day total × 365/60 ≈ annual
 *   8. groupByCategory returns descending sort
 *   9. groupByCategory handles missing category field
 *  10. detectIncomePattern: biweekly detection from 4 evenly-spaced deposits
 *  11. detectIncomePattern: irregular when high variance
 *  12. detectIncomePattern: < 2 deposits → irregular
 *  13. computeDailyTrend: empty → single zero point
 *  14. computeDailyTrend: running sum matches hand calculation
 *  15. insufficientData boundary test (exactly MIN - 1 vs MIN)
 */

import { describe, it, expect } from 'vitest';

import {
  MIN_TRANSACTIONS_FOR_BASELINE,
  computeBaseline,
  computeDailyTrend,
  detectIncomePattern,
  groupByCategory,
} from './baseline';
import { Bucket, ClassifiedBy, type TransactionDoc } from '@/lib/types/transaction';

// ─── Test helpers ──────────────────────────────────────────────────────

/**
 * Build a fake TransactionDoc for tests. Matches the signed-amount
 * convention used by the real parsers: deposits positive, debits negative.
 */
function makeTx(opts: {
  amount: number;
  bucket: Bucket;
  date: Date;
  category?: string;
  needsReview?: boolean;
  merchant?: string;
}): TransactionDoc {
  return {
    amount: opts.amount,
    merchant: opts.merchant ?? 'Test Merchant',
    category: opts.category,
    bucket: opts.bucket,
    classifiedBy: ClassifiedBy.RULE,
    confidence: 0.95,
    userOverridden: false,
    date: opts.date,
    createdAt: opts.date,
    needsReview: opts.needsReview ?? false,
  };
}

// Fixed "now" for deterministic window tests.
const NOW = new Date('2026-04-08T12:00:00Z');

function daysAgo(days: number): Date {
  return new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
}

// ─── computeBaseline ───────────────────────────────────────────────────

describe('computeBaseline — empty input', () => {
  it('returns zeros and insufficientData: true', () => {
    const result = computeBaseline([], { now: NOW });
    expect(result.transactionCount).toBe(0);
    expect(result.totalIncome).toBe(0);
    expect(result.totalSpend).toBe(0);
    expect(result.savingsRate).toBe(0);
    expect(result.insufficientData).toBe(true);
  });
});

describe('computeBaseline — canonical 60-day scenario', () => {
  // 2 biweekly paychecks of $2,400 each = $4,800 income
  // 20 small expenses of ~$50 each = $1,000 spend
  // Window is exactly 60 days
  const income: TransactionDoc[] = [
    makeTx({ amount: 2400, bucket: Bucket.INCOME, date: daysAgo(14) }),
    makeTx({ amount: 2400, bucket: Bucket.INCOME, date: daysAgo(28) }),
  ];
  const spend: TransactionDoc[] = Array.from({ length: 20 }, (_, i) =>
    makeTx({
      amount: -50,
      bucket: Bucket.EXPENSE,
      date: daysAgo(i + 1),
      category: 'food',
    }),
  );
  const all = [...income, ...spend];

  it('correctly sums income from INCOME bucket', () => {
    const result = computeBaseline(all, { now: NOW });
    expect(result.totalIncome).toBe(4800);
  });

  it('correctly sums spend as Math.abs of negative amounts', () => {
    const result = computeBaseline(all, { now: NOW });
    expect(result.totalSpend).toBe(1000);
  });

  it('produces positive monthlyNetSavings for income > spend', () => {
    const result = computeBaseline(all, { now: NOW });
    // (4800 - 1000) × 30 / 60 = 1900
    expect(result.monthlyNetSavings).toBeCloseTo(1900, 0);
  });

  it('annualizes spend via 365/60 multiplier', () => {
    const result = computeBaseline(all, { now: NOW });
    // 1000 × 365 / 60 ≈ 6083
    expect(result.annualSpendEstimate).toBeCloseTo(6083.33, 1);
  });

  it('computes savingsRate as (income - spend) / income', () => {
    const result = computeBaseline(all, { now: NOW });
    // (4800 - 1000) / 4800 ≈ 0.7917
    expect(result.savingsRate).toBeCloseTo(0.7917, 3);
  });

  it('has transactionCount = 22 (sufficient data)', () => {
    const result = computeBaseline(all, { now: NOW });
    expect(result.transactionCount).toBe(22);
    expect(result.insufficientData).toBe(false);
  });
});

describe('computeBaseline — window filtering', () => {
  it('excludes transactions outside the 60-day window', () => {
    const all: TransactionDoc[] = [
      makeTx({ amount: 1000, bucket: Bucket.INCOME, date: daysAgo(30) }),
      makeTx({ amount: 999, bucket: Bucket.INCOME, date: daysAgo(90) }), // outside
      makeTx({ amount: 888, bucket: Bucket.INCOME, date: daysAgo(365) }), // outside
    ];
    const result = computeBaseline(all, { now: NOW });
    // Only the 30-day-ago income counts
    expect(result.totalIncome).toBe(1000);
    expect(result.transactionCount).toBe(1);
  });

  it('respects a custom windowDays option', () => {
    const all: TransactionDoc[] = [
      makeTx({ amount: 1000, bucket: Bucket.INCOME, date: daysAgo(15) }),
      makeTx({ amount: 500, bucket: Bucket.INCOME, date: daysAgo(45) }),
    ];
    const result = computeBaseline(all, { now: NOW, windowDays: 30 });
    expect(result.totalIncome).toBe(1000); // only 15-day-ago counts
  });
});

describe('computeBaseline — needsReview filter', () => {
  it('excludes transactions marked needsReview: true', () => {
    const all: TransactionDoc[] = [
      makeTx({
        amount: 2000,
        bucket: Bucket.INCOME,
        date: daysAgo(10),
      }),
      makeTx({
        amount: -100,
        bucket: Bucket.EXPENSE,
        date: daysAgo(11),
        needsReview: true, // should be excluded
      }),
    ];
    const result = computeBaseline(all, { now: NOW });
    expect(result.totalIncome).toBe(2000);
    expect(result.totalSpend).toBe(0); // excluded
  });
});

describe('computeBaseline — savingsRate clamping', () => {
  it('clamps to 0 when spend exceeds income', () => {
    const all: TransactionDoc[] = [
      makeTx({ amount: 1000, bucket: Bucket.INCOME, date: daysAgo(10) }),
      makeTx({ amount: -2000, bucket: Bucket.EXPENSE, date: daysAgo(11) }),
    ];
    const result = computeBaseline(all, { now: NOW });
    expect(result.savingsRate).toBe(0);
  });

  it('returns 0 when income is 0', () => {
    const all: TransactionDoc[] = [
      makeTx({ amount: -500, bucket: Bucket.EXPENSE, date: daysAgo(10) }),
    ];
    const result = computeBaseline(all, { now: NOW });
    expect(result.savingsRate).toBe(0);
  });
});

describe('computeBaseline — insufficientData boundary', () => {
  it('is insufficientData when count < MIN_TRANSACTIONS_FOR_BASELINE', () => {
    const all: TransactionDoc[] = Array.from(
      { length: MIN_TRANSACTIONS_FOR_BASELINE - 1 },
      (_, i) =>
        makeTx({ amount: 100, bucket: Bucket.INCOME, date: daysAgo(i + 1) }),
    );
    const result = computeBaseline(all, { now: NOW });
    expect(result.insufficientData).toBe(true);
  });

  it('is NOT insufficientData when count === MIN_TRANSACTIONS_FOR_BASELINE', () => {
    const all: TransactionDoc[] = Array.from(
      { length: MIN_TRANSACTIONS_FOR_BASELINE },
      (_, i) =>
        makeTx({ amount: 100, bucket: Bucket.INCOME, date: daysAgo(i + 1) }),
    );
    const result = computeBaseline(all, { now: NOW });
    expect(result.insufficientData).toBe(false);
  });
});

// ─── groupByCategory ───────────────────────────────────────────────────

describe('groupByCategory', () => {
  it('returns descending sort by amount', () => {
    const all: TransactionDoc[] = [
      makeTx({
        amount: -50,
        bucket: Bucket.EXPENSE,
        date: daysAgo(5),
        category: 'coffee',
      }),
      makeTx({
        amount: -420,
        bucket: Bucket.EXPENSE,
        date: daysAgo(6),
        category: 'rent',
      }),
      makeTx({
        amount: -120,
        bucket: Bucket.EXPENSE,
        date: daysAgo(7),
        category: 'food',
      }),
    ];
    const result = groupByCategory(all, Bucket.EXPENSE, { now: NOW });
    expect(result[0].category).toBe('rent');
    expect(result[0].amount).toBe(420);
    expect(result[1].category).toBe('food');
    expect(result[2].category).toBe('coffee');
  });

  it('groups transactions with missing category as (uncategorized)', () => {
    const all: TransactionDoc[] = [
      makeTx({ amount: -100, bucket: Bucket.EXPENSE, date: daysAgo(5) }),
      makeTx({ amount: -200, bucket: Bucket.EXPENSE, date: daysAgo(6) }),
    ];
    const result = groupByCategory(all, Bucket.EXPENSE, { now: NOW });
    expect(result[0].category).toBe('(uncategorized)');
    expect(result[0].amount).toBe(300);
    expect(result[0].count).toBe(2);
  });

  it('only returns rows from the specified bucket', () => {
    const all: TransactionDoc[] = [
      makeTx({
        amount: -100,
        bucket: Bucket.EXPENSE,
        date: daysAgo(5),
        category: 'food',
      }),
      makeTx({
        amount: 2000,
        bucket: Bucket.INCOME,
        date: daysAgo(6),
        category: 'paycheck',
      }),
    ];
    const result = groupByCategory(all, Bucket.EXPENSE, { now: NOW });
    expect(result).toHaveLength(1);
    expect(result[0].category).toBe('food');
  });
});

// ─── detectIncomePattern ───────────────────────────────────────────────

describe('detectIncomePattern', () => {
  it('returns irregular for 0 deposits', () => {
    const result = detectIncomePattern([], { now: NOW });
    expect(result.cadence).toBe('irregular');
    expect(result.depositCount).toBe(0);
  });

  it('returns irregular for a single deposit', () => {
    const all: TransactionDoc[] = [
      makeTx({ amount: 2400, bucket: Bucket.INCOME, date: daysAgo(10) }),
    ];
    const result = detectIncomePattern(all, { now: NOW });
    expect(result.cadence).toBe('irregular');
  });

  it('detects biweekly from 4 evenly-spaced deposits', () => {
    const all: TransactionDoc[] = [
      makeTx({ amount: 2400, bucket: Bucket.INCOME, date: daysAgo(56) }),
      makeTx({ amount: 2400, bucket: Bucket.INCOME, date: daysAgo(42) }),
      makeTx({ amount: 2400, bucket: Bucket.INCOME, date: daysAgo(28) }),
      makeTx({ amount: 2400, bucket: Bucket.INCOME, date: daysAgo(14) }),
    ];
    const result = detectIncomePattern(all, { now: NOW });
    expect(result.cadence).toBe('biweekly');
    expect(result.depositCount).toBe(4);
    expect(result.averageDeposit).toBe(2400);
  });

  it('detects monthly from deposits 30 days apart', () => {
    const all: TransactionDoc[] = [
      makeTx({ amount: 5000, bucket: Bucket.INCOME, date: daysAgo(60) }),
      makeTx({ amount: 5000, bucket: Bucket.INCOME, date: daysAgo(30) }),
      makeTx({ amount: 5000, bucket: Bucket.INCOME, date: daysAgo(1) }), // ~29 days gap
    ];
    const result = detectIncomePattern(all, { now: NOW });
    expect(result.cadence).toBe('monthly');
  });

  it('returns irregular when gaps have high variance', () => {
    const all: TransactionDoc[] = [
      makeTx({ amount: 500, bucket: Bucket.INCOME, date: daysAgo(50) }),
      makeTx({ amount: 3000, bucket: Bucket.INCOME, date: daysAgo(48) }), // 2-day gap
      makeTx({ amount: 800, bucket: Bucket.INCOME, date: daysAgo(20) }), // 28-day gap
      makeTx({ amount: 1200, bucket: Bucket.INCOME, date: daysAgo(3) }), // 17-day gap
    ];
    const result = detectIncomePattern(all, { now: NOW });
    expect(result.cadence).toBe('irregular');
  });
});

// ─── computeDailyTrend ─────────────────────────────────────────────────

describe('computeDailyTrend', () => {
  it('returns single zero point when no transactions', () => {
    const result = computeDailyTrend([], { now: NOW });
    expect(result).toHaveLength(1);
    expect(result[0].netRunning).toBe(0);
  });

  it('running sum reflects income − spend in order', () => {
    const all: TransactionDoc[] = [
      makeTx({ amount: 1000, bucket: Bucket.INCOME, date: daysAgo(30) }),
      makeTx({ amount: -200, bucket: Bucket.EXPENSE, date: daysAgo(25) }),
      makeTx({ amount: -300, bucket: Bucket.EXPENSE, date: daysAgo(20) }),
      makeTx({ amount: 500, bucket: Bucket.INCOME, date: daysAgo(10) }),
    ];
    const result = computeDailyTrend(all, { now: NOW });
    expect(result).toHaveLength(4);
    expect(result[0].netRunning).toBe(1000);
    expect(result[1].netRunning).toBe(800);
    expect(result[2].netRunning).toBe(500);
    expect(result[3].netRunning).toBe(1000);
  });

  it('ignores ASSET bucket flow', () => {
    const all: TransactionDoc[] = [
      makeTx({ amount: 1000, bucket: Bucket.INCOME, date: daysAgo(20) }),
      makeTx({ amount: -500, bucket: Bucket.ASSET, date: daysAgo(10) }), // investment buy
    ];
    const result = computeDailyTrend(all, { now: NOW });
    // Only income counts; ASSET is excluded from the cash-savings trend
    expect(result[result.length - 1].netRunning).toBe(1000);
  });
});
