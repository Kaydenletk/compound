/**
 * components/theme-toggle.tsx
 *
 * Icon button that cycles through theme modes (light → dark → system →
 * light). Mounted in the landing header next to the auth CTA.
 *
 * Hydration quirk: next-themes doesn't know the resolved theme until
 * after client mount, so rendering the "current" icon during SSR would
 * mismatch. We render a placeholder pill until the component has mounted
 * once. This is the standard next-themes pattern.
 */

'use client';

import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';

type Theme = 'light' | 'dark' | 'system';

const LABELS: Record<Theme, string> = {
  light: 'Light mode — click for dark',
  dark: 'Dark mode — click for system',
  system: 'System mode — click for light',
};

export function ThemeToggle() {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  // next-themes hydration pattern: the SSR render + first client render
  // both output a placeholder (because next-themes doesn't know the
  // resolved theme until after mount), then flip to the real icon on
  // the next tick. The `setMounted` call inside an effect is the
  // canonical way to do this — there's no lazy-init alternative because
  // SSR and client must agree on the initial render.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  // Cycle: light → dark → system → light
  function cycle() {
    const current = (theme ?? 'system') as Theme;
    const next: Theme =
      current === 'light' ? 'dark' : current === 'dark' ? 'system' : 'light';
    setTheme(next);
  }

  // Pre-mount placeholder. Uses theme-neutral tokens so it renders
  // identically in light and dark SSR output — no hydration mismatch.
  if (!mounted) {
    return (
      <div
        aria-hidden="true"
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card"
      />
    );
  }

  const current = (theme ?? 'system') as Theme;
  const isDark = resolvedTheme === 'dark';

  return (
    <button
      type="button"
      onClick={cycle}
      aria-label={LABELS[current]}
      title={LABELS[current]}
      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground"
    >
      {/* Render the icon for the CURRENT mode. "system" shows the
          resolved theme icon plus a tiny dot indicator. */}
      {current === 'system' ? (
        <SystemIcon isDark={isDark} />
      ) : isDark ? (
        <MoonIcon />
      ) : (
        <SunIcon />
      )}
    </button>
  );
}

function SunIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

function SystemIcon({ isDark }: { isDark: boolean }) {
  // Monitor outline with a small indicator dot so the user can
  // distinguish "system mode currently resolved to dark" from plain
  // dark.
  return (
    <div className="relative">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4"
        aria-hidden="true"
      >
        <rect width="20" height="14" x="2" y="3" rx="2" />
        <line x1="8" x2="16" y1="21" y2="21" />
        <line x1="12" x2="12" y1="17" y2="21" />
      </svg>
      <span
        aria-hidden="true"
        className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full"
        style={{
          backgroundColor: isDark
            ? 'var(--muted-foreground)'
            : 'var(--accent-emerald)',
        }}
      />
    </div>
  );
}
