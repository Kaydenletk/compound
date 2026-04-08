/**
 * components/landing/landing-footer.tsx
 *
 * Quiet footer strip below the CTA. Purpose is twofold:
 *
 * 1. Authoritative methodology reference — explicit callout that
 *    Compound's math is the same compound interest formula used by
 *    the SEC's official calculator on investor.gov. This is the
 *    second trust touchpoint (the first is the inline TrustBadge
 *    inside the calculator card itself).
 *
 * 2. Minimal honest disclaimers. Finance tools always need "this
 *    isn't advice" framing, but we keep it to a single sentence so
 *    it reads as honesty, not CYA.
 *
 * Per Phase E research on the 29-33yo cohort: "the math" / "run the
 * numbers" / "no BS" are HITS for this demographic, while legalese
 * disclaimers BOUNCE. This footer uses the HIT voice.
 */

const SEC_CALCULATOR_URL =
  'https://www.investor.gov/financial-tools-calculators/calculators/compound-interest-calculator';

export function LandingFooter() {
  return (
    <footer className="mt-16 border-t border-border pt-8 pb-12">
      <div className="mx-auto max-w-3xl space-y-4 px-4 text-center sm:px-6">
        <p className="text-xs text-muted-foreground leading-relaxed">
          The math behind every slider is the same compound interest formula
          used by the{' '}
          <a
            href={SEC_CALCULATOR_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent-emerald underline-offset-4 transition hover:underline"
          >
            U.S. Securities and Exchange Commission&apos;s official calculator
          </a>
          . Compound just solves it backwards — for the year your money
          reaches the target, not the final balance.
        </p>
        <p className="text-[10px] text-muted-strong leading-relaxed">
          Estimates only. Not investment advice. Your actual returns will
          differ from any projection shown here.
        </p>
      </div>
    </footer>
  );
}
