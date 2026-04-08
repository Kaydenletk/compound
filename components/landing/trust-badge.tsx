/**
 * components/landing/trust-badge.tsx
 *
 * Small inline trust signal shown inside the calculator card. Links
 * to the SEC's official compound interest calculator on investor.gov
 * so users can verify that Compound's math is grounded in the same
 * formula the U.S. Securities and Exchange Commission uses.
 *
 * Framing rule (important): Compound does NOT claim to be the SEC
 * calculator or to be verified by the SEC. The honest framing is
 * "same math" — both use the future-value-of-annuity formula
 *   FV = PV(1+r)^t + PMT((1+r)^t - 1)/r
 * Compound just solves for `t` (years to reach FIRE target) instead
 * of `FV` (final balance). The link lets curious users inspect the
 * reference implementation directly.
 *
 * Per Phase E research, the 29-33yo target cohort distrusts finance
 * apps by default — authority references from .gov sources measurably
 * move trust metrics. This badge is the lowest-friction way to earn
 * that trust without over-engineering a "How it works" page.
 */

const SEC_CALCULATOR_URL =
  'https://www.investor.gov/financial-tools-calculators/calculators/compound-interest-calculator';

export function TrustBadge() {
  return (
    <a
      href={SEC_CALCULATOR_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 text-[10px] leading-relaxed text-muted-strong transition-colors hover:text-muted-foreground"
    >
      <ShieldIcon />
      <span>
        Same compound interest math as the{' '}
        <span className="underline-offset-2 group-hover:underline">
          SEC&apos;s official calculator
        </span>
      </span>
      <ExternalLinkIcon />
    </a>
  );
}

function ShieldIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3 w-3 shrink-0"
      aria-hidden="true"
    >
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
    </svg>
  );
}

function ExternalLinkIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-2.5 w-2.5 shrink-0 opacity-60"
      aria-hidden="true"
    >
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}
