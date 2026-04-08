/**
 * lib/calculations/baseline.ts
 *
 * Pure functions that turn a list of classified transactions into a
 * BaselineStats summary. This is the bridge between Phase C's raw
 * transaction pipeline and Phase D/E's FIRE calculator: takes what
 * the user actually does with their money, outputs the inputs the
 * calculator expects (annualSpend, monthlyContribution, etc).
 *
 * No React, no Firestore — just (TransactionDoc[]) => BaselineStats.
 *
 * ## Signing convention (load-bearing!)
 *
 * TransactionDoc.amount is STORED SIGNED by the Phase C parsers:
 *   - Deposits (INCOME) are positive (+$2,400)
 *   - Card debits, payments (EXPENSE, LIABILITY) are negative (-$42.11)
 *   - ASSET bucket depends on direction — investment BUYS are negative
 *     (-$500 to Vanguard), DIVIDENDS are positive (+$12.33)
 *
 * Baseline math must respect this. "Total spent" is `Math.abs(sum of
 * negative-bucket amounts)`, not just `sum`. "Total income" is the
 * sum of INCOME bucket (already positive). "Net asset contribution"
 * is the sum of ASSET bucket with its original sign preserved —
 * negative values mean the user put money INTO investments.
 *
 * ## needsReview filter
 *
 * Phase C parks unknown merchants with `needsReview: true` until the
 * user categorizes them via the HITL queue. These transactions have
 * a placeholder bucket (EXPENSE) that is NOT reliable. Including them
 * in aggregation would pollute the baseline. Every function in this
 * module filters `needsReview === true` before computing anything.
 */

import type { TransactionDoc } from '@/lib/types/transaction';
import { Bucket } from '@/lib/types/transaction';

/** Default aggregation window in days. */
export const DEFAULT_BASELINE_WINDOW_DAYS = 60;

/**
 * Minimum transaction count in the window for the baseline to be
 * considered reliable. Below this threshold, UI should show an
 * "upload more" prompt instead of numbers.
 */
export const MIN_TRANSACTIONS_FOR_BASELINE = 10;

export interface BaselineStats {
  /** How many confirmed transactions fed into the computation. */
  transactionCount: number;
  /** Start of the aggregation window. */
  periodStart: Date;
  /** End of the aggregation window (usually `now`). */
  periodEnd: Date;
  /** Days spanned by the window. */
  windowDays: number;
  /** Sum of INCOME bucket over the window, in positive dollars. */
  totalIncome: number;
  /** Sum of |EXPENSE + LIABILITY| over the window, positive dollars. */
  totalSpend: number;
  /**
   * Net ASSET contribution (signed). Negative means user put money
   * into investments; positive means they extracted (e.g. dividends).
   */
  netAssetFlow: number;
  /** (income - spend) normalized to monthly dollars. */
  monthlyNetSavings: number;
  /** (income - spend) / income, clamped to [0, 1]. */
  savingsRate: number;
  /** Annualized spend: totalSpend × (365 / windowDays). Drives 25× FIRE target. */
  annualSpendEstimate: number;
  /** Annualized income: totalIncome × (365 / windowDays). */
  annualIncomeEstimate: number;
  /** True when transactionCount < MIN_TRANSACTIONS_FOR_BASELINE. */
  insufficientData: boolean;
}

interface ComputeBaselineOptions {
  /** Aggregation window in days. Defaults to DEFAULT_BASELINE_WINDOW_DAYS. */
  windowDays?: number;
  /** Reference "now" for testing. Defaults to `new Date()`. */
  now?: Date;
}

/**
 * Filter transactions to the aggregation window and confirmed status.
 * Extracted so every function in this module uses the same boundary.
 */
function filterForBaseline(
  transactions: TransactionDoc[],
  windowDays: number,
  now: Date,
): { filtered: TransactionDoc[]; periodStart: Date; periodEnd: Date } {
  const periodEnd = now;
  const periodStart = new Date(
    periodEnd.getTime() - windowDays * 24 * 60 * 60 * 1000,
  );

  const filtered = transactions.filter((t) => {
    if (t.needsReview) return false;
    const d = t.date instanceof Date ? t.date : new Date(t.date as unknown as string);
    return d >= periodStart && d <= periodEnd;
  });

  return { filtered, periodStart, periodEnd };
}

/**
 * Compute baseline stats from a list of classified transactions.
 *
 * Rules:
 *   - Only transactions inside `[now - windowDays, now]` are counted.
 *   - `needsReview: true` transactions are excluded (unreliable bucket).
 *   - Income = sum of INCOME bucket (amounts already positive).
 *   - Spend = |sum of EXPENSE + LIABILITY amounts| (amounts stored negative).
 *   - Annualization = period total × 365 / windowDays.
 *   - `savingsRate` is clamped to [0, 1]. Negative (spend > income) → 0.
 *   - `insufficientData: true` when filtered count < MIN threshold.
 *     Callers should show an "upload more" prompt instead of these numbers.
 */
export function computeBaseline(
  transactions: TransactionDoc[],
  options: ComputeBaselineOptions = {},
): BaselineStats {
  const windowDays = options.windowDays ?? DEFAULT_BASELINE_WINDOW_DAYS;
  const now = options.now ?? new Date();

  const { filtered, periodStart, periodEnd } = filterForBaseline(
    transactions,
    windowDays,
    now,
  );

  let totalIncome = 0;
  let totalSpend = 0;
  let netAssetFlow = 0;

  for (const t of filtered) {
    if (t.bucket === Bucket.INCOME) {
      totalIncome += t.amount;
    } else if (t.bucket === Bucket.EXPENSE || t.bucket === Bucket.LIABILITY) {
      // Amounts stored negative; take absolute value for "total spent".
      totalSpend += Math.abs(t.amount);
    } else if (t.bucket === Bucket.ASSET) {
      netAssetFlow += t.amount;
    }
  }

  const annualSpendEstimate = (totalSpend * 365) / Math.max(windowDays, 1);
  const annualIncomeEstimate = (totalIncome * 365) / Math.max(windowDays, 1);

  const rawNet = totalIncome - totalSpend;
  // Monthly-ize: period net × (30 / windowDays) ≈ monthly equivalent.
  const monthlyNetSavings = (rawNet * 30) / Math.max(windowDays, 1);

  let savingsRate = totalIncome > 0 ? rawNet / totalIncome : 0;
  if (savingsRate < 0) savingsRate = 0;
  if (savingsRate > 1) savingsRate = 1;

  return {
    transactionCount: filtered.length,
    periodStart,
    periodEnd,
    windowDays,
    totalIncome,
    totalSpend,
    netAssetFlow,
    monthlyNetSavings,
    savingsRate,
    annualSpendEstimate,
    annualIncomeEstimate,
    insufficientData: filtered.length < MIN_TRANSACTIONS_FOR_BASELINE,
  };
}

// ─── Category breakdown (for the "top spending" card) ───────────────────

export interface CategoryBreakdown {
  category: string;
  amount: number;
  count: number;
}

/**
 * Group confirmed transactions of a given bucket by category and return
 * them sorted descending by absolute amount. Used by the "top spending"
 * breakdown card.
 *
 * Transactions without a `category` field are grouped under
 * `'(uncategorized)'` so the UI can still show something.
 */
export function groupByCategory(
  transactions: TransactionDoc[],
  bucket: Bucket,
  options: ComputeBaselineOptions = {},
): CategoryBreakdown[] {
  const windowDays = options.windowDays ?? DEFAULT_BASELINE_WINDOW_DAYS;
  const now = options.now ?? new Date();

  const { filtered } = filterForBaseline(transactions, windowDays, now);

  const groups = new Map<string, { amount: number; count: number }>();

  for (const t of filtered) {
    if (t.bucket !== bucket) continue;
    const category = t.category ?? '(uncategorized)';
    const existing = groups.get(category) ?? { amount: 0, count: 0 };
    existing.amount += Math.abs(t.amount);
    existing.count += 1;
    groups.set(category, existing);
  }

  return Array.from(groups.entries())
    .map(([category, { amount, count }]) => ({ category, amount, count }))
    .sort((a, b) => b.amount - a.amount);
}

// ─── Income pattern detection (for the "income pattern" card) ──────────

export interface IncomePattern {
  /** How many INCOME transactions in the window. */
  depositCount: number;
  /** Average dollar amount per deposit. */
  averageDeposit: number;
  /** Sum of all INCOME in the window. */
  totalIncome: number;
  /** Inferred cadence based on average days between deposits. */
  cadence: 'weekly' | 'biweekly' | 'monthly' | 'irregular';
}

/**
 * Detect the user's income cadence from the spacing between deposits.
 *
 * Heuristic:
 *   - 0-1 deposits → 'irregular' (not enough data)
 *   - avg gap < 10 days → 'weekly'
 *   - avg gap 10-18 days → 'biweekly' (every 2 weeks = 14)
 *   - avg gap 18-40 days → 'monthly' (once a month = 30)
 *   - avg gap > 40 days OR high variance → 'irregular'
 *
 * The variance check catches gig workers who have large deposits at
 * wildly inconsistent intervals — the average might land in a "monthly"
 * bucket but the actual experience is irregular.
 */
export function detectIncomePattern(
  transactions: TransactionDoc[],
  options: ComputeBaselineOptions = {},
): IncomePattern {
  const windowDays = options.windowDays ?? DEFAULT_BASELINE_WINDOW_DAYS;
  const now = options.now ?? new Date();

  const { filtered } = filterForBaseline(transactions, windowDays, now);

  const deposits = filtered
    .filter((t) => t.bucket === Bucket.INCOME)
    .map((t) => ({
      amount: t.amount,
      date: t.date instanceof Date ? t.date : new Date(t.date as unknown as string),
    }))
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  const depositCount = deposits.length;
  const totalIncome = deposits.reduce((sum, d) => sum + d.amount, 0);
  const averageDeposit = depositCount > 0 ? totalIncome / depositCount : 0;

  if (depositCount < 2) {
    return {
      depositCount,
      averageDeposit,
      totalIncome,
      cadence: 'irregular',
    };
  }

  // Compute gaps in days between consecutive deposits.
  const gaps: number[] = [];
  for (let i = 1; i < deposits.length; i++) {
    const gapMs = deposits[i].date.getTime() - deposits[i - 1].date.getTime();
    gaps.push(gapMs / (24 * 60 * 60 * 1000));
  }

  const avgGap = gaps.reduce((s, g) => s + g, 0) / gaps.length;
  const variance =
    gaps.reduce((s, g) => s + (g - avgGap) ** 2, 0) / gaps.length;
  const stddev = Math.sqrt(variance);

  let cadence: IncomePattern['cadence'];
  // High variance → irregular regardless of the average. Threshold: stddev
  // greater than half the average means gaps are all over the map.
  if (stddev > avgGap * 0.5) {
    cadence = 'irregular';
  } else if (avgGap < 10) {
    cadence = 'weekly';
  } else if (avgGap <= 18) {
    cadence = 'biweekly';
  } else if (avgGap <= 40) {
    cadence = 'monthly';
  } else {
    cadence = 'irregular';
  }

  return {
    depositCount,
    averageDeposit,
    totalIncome,
    cadence,
  };
}

// ─── Daily trend (for the "60-day trend" sparkline card) ───────────────

export interface DailyNetPoint {
  date: Date;
  netRunning: number;
}

/**
 * Cumulative running net-savings curve over the window. Each point is
 * the day-of-window index and the running sum of (income - spend) up
 * to that day. Used by the trend card's sparkline.
 *
 * If there are gaps in transaction dates (days with no activity), the
 * running total is flat through them — we don't interpolate or zero-fill
 * beyond what the data tells us.
 */
export function computeDailyTrend(
  transactions: TransactionDoc[],
  options: ComputeBaselineOptions = {},
): DailyNetPoint[] {
  const windowDays = options.windowDays ?? DEFAULT_BASELINE_WINDOW_DAYS;
  const now = options.now ?? new Date();

  const { filtered, periodStart } = filterForBaseline(
    transactions,
    windowDays,
    now,
  );

  // Sort chronologically
  const sorted = [...filtered].sort((a, b) => {
    const da = a.date instanceof Date ? a.date : new Date(a.date as unknown as string);
    const db = b.date instanceof Date ? b.date : new Date(b.date as unknown as string);
    return da.getTime() - db.getTime();
  });

  const points: DailyNetPoint[] = [];
  let running = 0;

  for (const t of sorted) {
    if (t.bucket === Bucket.INCOME) {
      running += t.amount;
    } else if (t.bucket === Bucket.EXPENSE || t.bucket === Bucket.LIABILITY) {
      running -= Math.abs(t.amount);
    }
    // ASSET flow intentionally excluded — this curve shows cash savings
    // trend, not investment portfolio.
    const d =
      t.date instanceof Date ? t.date : new Date(t.date as unknown as string);
    points.push({ date: d, netRunning: running });
  }

  // If no transactions, return a single zero point at period start so
  // the sparkline has something to render.
  if (points.length === 0) {
    return [{ date: periodStart, netRunning: 0 }];
  }

  return points;
}
