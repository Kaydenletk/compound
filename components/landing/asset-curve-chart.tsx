/**
 * components/landing/asset-curve-chart.tsx
 *
 * Recharts AreaChart that visualizes net-worth-over-time for the public
 * FIRE calculator. Accepts pre-computed {age, netWorth} points so it can
 * stay stateless — all scenario logic lives upstream in FireCalculator.
 *
 * Visual spec:
 *   - Emerald stroke + gradient fill (Compound brand, same in both
 *     light and dark mode — #10B981 works against both #0A0A0A and
 *     #FAFAF9 backgrounds, so no theme branching needed for the chart
 *     line itself).
 *   - Neutral axis ticks: hardcoded mid-gray that reads OK against
 *     both background modes. Pragmatic decision — fully theme-aware
 *     Recharts requires reading CSS vars via getComputedStyle which
 *     is fragile and adds a mount round-trip. The current shade is
 *     dim enough to not clash in either mode.
 *   - Dashed vertical reference line at the freedom age (if finite),
 *     labeled "FIRE".
 *   - Mount animation via Framer Motion so the whole chart eases in
 *     instead of popping on first paint.
 *
 * Tooltip DOM wrapper uses theme tokens (bg-card/text-foreground/etc)
 * so it adapts to light mode even though the chart body stays neutral.
 *
 * Slider drag re-renders use Recharts' built-in `animationDuration` to
 * keep the line smooth without debouncing the slider itself.
 */

'use client';

import { motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import type { CurvePoint } from '@/lib/calculations/fire';

interface AssetCurveChartProps {
  data: CurvePoint[];
  freedomAge: number;
  height?: number;
}

function formatCompactDollar(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (Math.abs(value) >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(2)}M`;
  }
  if (Math.abs(value) >= 1_000) {
    return `$${Math.round(value / 1_000)}k`;
  }
  return `$${Math.round(value)}`;
}

interface TooltipPayload {
  value: number;
  payload: CurvePoint;
}

function ChartTooltip({
  active,
  payload,
  freedomAge,
}: {
  active?: boolean;
  payload?: TooltipPayload[];
  freedomAge: number;
}) {
  if (!active || !payload || payload.length === 0) return null;

  const point = payload[0].payload;
  const isFireRow =
    Number.isFinite(freedomAge) &&
    Math.abs(point.age - Math.round(freedomAge)) <= 0.5;

  return (
    <div className="rounded-lg border border-border bg-card/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      <div className="font-medium text-foreground">Age {point.age}</div>
      <div className="text-muted-foreground">{formatCompactDollar(point.netWorth)}</div>
      {isFireRow && (
        <div className="mt-1 text-accent-emerald">your freedom point</div>
      )}
    </div>
  );
}

export function AssetCurveChart({
  data,
  freedomAge,
  height = 260,
}: AssetCurveChartProps) {
  const showReferenceLine =
    Number.isFinite(freedomAge) &&
    data.length > 0 &&
    freedomAge >= data[0].age &&
    freedomAge <= data[data.length - 1].age;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.35, duration: 0.5 }}
      className="w-full"
    >
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={data} margin={{ top: 16, right: 16, bottom: 8, left: 0 }}>
          <defs>
            <linearGradient id="fireArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10B981" stopOpacity={0.4} />
              <stop offset="100%" stopColor="#10B981" stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis
            dataKey="age"
            stroke="#525252"
            tickLine={false}
            axisLine={false}
            tick={{ fill: '#525252', fontSize: 11 }}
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
            content={<ChartTooltip freedomAge={freedomAge} />}
            cursor={{ stroke: '#262626', strokeWidth: 1 }}
          />
          {showReferenceLine && (
            <ReferenceLine
              x={Math.round(freedomAge)}
              stroke="#10B981"
              strokeDasharray="4 4"
              label={{
                value: 'FIRE',
                position: 'top',
                fill: '#10B981',
                fontSize: 11,
              }}
            />
          )}
          <Area
            type="monotone"
            dataKey="netWorth"
            stroke="#10B981"
            strokeWidth={2}
            fill="url(#fireArea)"
            animationDuration={300}
          />
        </AreaChart>
      </ResponsiveContainer>
    </motion.div>
  );
}
