import OpenAI from 'openai';
import { zodResponseFormat } from 'openai/helpers/zod';
import { NextResponse } from 'next/server';

import {
  buildInvestmentCoachFallback,
  investmentCoachRequestSchema,
} from '@/lib/ai/investment-coach';
import { aiInvestmentCoachResponseSchema } from '@/lib/ai/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  let input;
  try {
    input = investmentCoachRequestSchema.parse(await request.json());
  } catch {
    return NextResponse.json(
      { error: 'Invalid investment coach request.' },
      { status: 400 },
    );
  }

  const fallback = buildInvestmentCoachFallback(input);

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json({ insight: fallback, source: 'fallback' });
  }

  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const completion = await client.chat.completions.parse({
      model: process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content:
            'You are Compound investment coach. Explain only the numbers provided by the app. Do not invent returns, tickers, balances, or guarantees. Do not give personalized financial advice. Use calm, behavior-first language.',
        },
        {
          role: 'user',
          content: JSON.stringify(input),
        },
      ],
      response_format: zodResponseFormat(
        aiInvestmentCoachResponseSchema,
        'investment_coach',
      ),
    });

    const insight = completion.choices[0]?.message.parsed ?? fallback;
    return NextResponse.json({ insight, source: 'openai' });
  } catch {
    return NextResponse.json({ insight: fallback, source: 'fallback' });
  }
}
