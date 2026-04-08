import { describe, expect, it } from 'vitest';

import {
  buildInvestmentCoachFallback,
  investmentCoachRequestSchema,
} from './investment-coach';

describe('investment coach', () => {
  it('validates the request shape', () => {
    const parsed = investmentCoachRequestSchema.parse({
      amount: 200,
      projectionYears: 10,
      categoryLabel: 'VOO-style ETF',
      annualReturn: 0.07,
      useItFutureValue: 0,
      saveCashFutureValue: 26_500,
      investFutureValue: 34_600,
    });

    expect(parsed.amount).toBe(200);
    expect(parsed.categoryLabel).toBe('VOO-style ETF');
  });

  it('builds a deterministic fallback without inventing new numbers', () => {
    const result = buildInvestmentCoachFallback({
      amount: 200,
      projectionYears: 10,
      categoryLabel: 'VOO-style ETF',
      annualReturn: 0.07,
      useItFutureValue: 0,
      saveCashFutureValue: 26_500,
      investFutureValue: 34_600,
    });

    expect(result.focus).toBe('COMPOUNDING');
    expect(result.narrative).toContain('$200');
    expect(result.narrative).toContain('$34,600');
    expect(result.narrative).toContain('$8,100');
  });
});
