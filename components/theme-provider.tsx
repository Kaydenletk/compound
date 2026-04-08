/**
 * components/theme-provider.tsx
 *
 * Wraps next-themes ThemeProvider with Compound's defaults. Mounted
 * inside app/layout.tsx's <body> so every route has access to theme
 * state and the toggle can flip it.
 *
 * Defaults:
 *   - `attribute="class"` — next-themes adds/removes the `dark` class
 *     on <html>, which matches our globals.css `.dark` token set.
 *   - `defaultTheme="system"` — respect OS preference on first visit.
 *   - `enableSystem` — allow "follow OS" as an explicit choice.
 *   - `disableTransitionOnChange` — prevents flash of wrong colors
 *     during the theme swap.
 */

'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';
import type { ReactNode } from 'react';

interface ThemeProviderProps {
  children: ReactNode;
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
