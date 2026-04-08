import { z } from 'zod';

import {
  aiInvestmentCoachResponseSchema,
  type AiInvestmentCoachResponse,
} from '@/lib/ai/schemas';

export const investmentCoachRequestSchema = z.object({
  amount: z.number().min(0).max(100_000),
  projectionYears: z.number().min(1).max(60),
  categoryLabel: z.string().min(1).max(80),
  annualReturn: z.number().min(0).max(0.5),
  useItFutureValue: z.number().min(0),
  saveCashFutureValue: z.number().min(0),
  investFutureValue: z.number().min(0),
});

export type InvestmentCoachRequest = z.infer<
  typeof investmentCoachRequestSchema
>;

export function buildInvestmentCoachFallback(
  input: InvestmentCoachRequest,
): AiInvestmentCoachResponse {
  const lift = Math.max(0, input.investFutureValue - input.saveCashFutureValue);
  return aiInvestmentCoachResponseSchema.parse({
    headline: 'The habit is the prediction',
    narrative: `${formatDollars(input.amount)}/month for ${input.projectionYears} years becomes ${formatDollars(input.investFutureValue)} in this ${input.categoryLabel} estimate, about ${formatDollars(lift)} more than holding the same habit in cash.`,
    action: 'Keep the monthly habit small enough to survive a bad month.',
    focus: 'COMPOUNDING',
  });
}

function formatDollars(value: number): string {
  const sign = value < 0 ? '-' : '';
  return `${sign}$${Math.round(Math.abs(value)).toLocaleString('en-US')}`;
}
