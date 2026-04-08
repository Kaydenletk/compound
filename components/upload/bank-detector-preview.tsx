/**
 * components/upload/bank-detector-preview.tsx
 *
 * After a PDF has been parsed successfully, we show this card with:
 *   - Detected bank + parser name
 *   - Statement period (formatted human-readable)
 *   - Row count + per-section breakdown
 *   - Pipeline summary: "N auto-categorized · M need review"
 *   - Checksum warnings, if any (non-blocking, user can still commit)
 *   - Expandable list of the first few parsed transactions
 *   - Cancel / Import buttons
 *
 * The parent page handles the actual commit; this component emits
 * onCancel / onCommit and doesn't touch Firestore directly.
 */

'use client';

import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { PipelineOutput } from '@/lib/classification/pipeline';
import type { ParsedStatement } from '@/lib/parsers/types';

// Match JSON representation of ParsedStatement (dates come back as strings
// over the wire). We hydrate dates at the page level before passing in here.
interface BankDetectorPreviewProps {
  statement: ParsedStatement;
  parserName: string;
  pipeline: PipelineOutput;
  submitting: boolean;
  onCancel: () => void;
  onCommit: () => void;
}

const DATE_FORMAT: Intl.DateTimeFormatOptions = {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
};

function formatDate(d: Date): string {
  return d.toLocaleDateString('en-US', DATE_FORMAT);
}

function formatCurrency(n: number): string {
  return n.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    signDisplay: 'auto',
  });
}

export function BankDetectorPreview({
  statement,
  parserName,
  pipeline,
  submitting,
  onCancel,
  onCommit,
}: BankDetectorPreviewProps) {
  const [expanded, setExpanded] = useState(false);

  const sectionCounts = {
    deposits: statement.transactions.filter((t) => t.section === 'deposits').length,
    cardSubtractions: statement.transactions.filter(
      (t) => t.section === 'card_subtractions',
    ).length,
    otherSubtractions: statement.transactions.filter(
      (t) => t.section === 'other_subtractions',
    ).length,
  };

  const hasChecksumDrift =
    statement.checksumDelta.deposits > 0.01 ||
    statement.checksumDelta.cardSubtractions > 0.01 ||
    statement.checksumDelta.otherSubtractions > 0.01;

  return (
    <Card className="bg-surface-2 text-foreground ring-1 ring-border">
      <CardHeader className="px-5">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="text-base font-semibold">
            Statement preview
          </CardTitle>
          <Badge variant="outline" className="border-accent-emerald/30 bg-accent-emerald/10 text-accent-emerald">
            {parserName}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-5 px-5 text-sm">
        {/* Metadata grid */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-muted-foreground">
          <div>
            <div className="text-xs uppercase tracking-wide text-muted-strong">
              Period
            </div>
            <div className="text-foreground">
              {formatDate(statement.periodStart)} – {formatDate(statement.periodEnd)}
            </div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wide text-muted-strong">
              Account
            </div>
            <div className="font-mono text-foreground">
              {statement.accountNumberMasked}
            </div>
          </div>
        </div>

        {/* Row counts */}
        <div className="grid grid-cols-3 gap-3 rounded-lg bg-background p-4 ring-1 ring-border">
          <Stat label="Deposits" value={sectionCounts.deposits} />
          <Stat label="Card debits" value={sectionCounts.cardSubtractions} />
          <Stat label="Other" value={sectionCounts.otherSubtractions} />
        </div>

        {/* Pipeline summary */}
        <div className="flex items-center justify-between rounded-lg border border-border bg-background px-4 py-3">
          <div>
            <div className="text-xs uppercase tracking-wide text-muted-strong">
              After classification
            </div>
            <div className="text-sm text-foreground">
              <span className="font-semibold text-accent-emerald">
                {pipeline.autoCount} auto-categorized
              </span>
              {' · '}
              <span
                className={
                  pipeline.reviewCount > 0
                    ? 'font-semibold text-warning-amber'
                    : 'text-muted-foreground'
                }
              >
                {pipeline.reviewCount} need review
              </span>
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs uppercase tracking-wide text-muted-strong">
              Total
            </div>
            <div className="font-mono text-foreground">
              {statement.transactions.length} rows
            </div>
          </div>
        </div>

        {/* Checksum warnings */}
        {(hasChecksumDrift || statement.warnings.length > 0) && (
          <div className="rounded-lg border border-warning-amber/30 bg-warning-amber/5 px-4 py-3">
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-warning-amber">
              Warnings
            </div>
            {hasChecksumDrift && (
              <div className="text-xs text-muted-foreground">
                Parsed totals differ from statement totals by more than a cent.
                Some rows may be missing.
              </div>
            )}
            {statement.warnings.map((w, i) => (
              <div key={i} className="text-xs text-muted-foreground">
                · {w}
              </div>
            ))}
          </div>
        )}

        {/* First 5 rows (expandable) */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-xs text-muted-strong hover:text-muted-foreground"
          >
            {expanded ? '▾ Hide sample rows' : '▸ Show sample rows'}
          </button>
          {expanded && (
            <div className="space-y-1 rounded-lg bg-background p-3 font-mono text-xs ring-1 ring-border">
              {statement.transactions.slice(0, 5).map((t, i) => (
                <div key={i} className="flex items-baseline justify-between gap-3">
                  <div className="truncate text-muted-foreground">
                    <span className="text-muted-strong">
                      {t.date.toLocaleDateString('en-US', {
                        month: '2-digit',
                        day: '2-digit',
                      })}
                    </span>{' '}
                    {t.merchantRaw.length > 60
                      ? t.merchantRaw.slice(0, 60) + '…'
                      : t.merchantRaw}
                  </div>
                  <div
                    className={
                      t.amount >= 0 ? 'text-accent-emerald' : 'text-destructive'
                    }
                  >
                    {formatCurrency(t.amount)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>

      <div className="flex justify-end gap-2 border-t border-border px-5 pt-3">
        <Button
          variant="ghost"
          onClick={onCancel}
          disabled={submitting}
        >
          Cancel
        </Button>
        <Button onClick={onCommit} disabled={submitting}>
          {submitting ? 'Importing…' : 'Import'}
        </Button>
      </div>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-muted-strong">
        {label}
      </div>
      <div className="font-mono text-xl text-foreground">{value}</div>
    </div>
  );
}
