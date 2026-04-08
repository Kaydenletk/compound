import { afterEach, describe, expect, it, vi } from 'vitest';

import { track } from './track';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('track', () => {
  it('logs analytics events in development', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});

    track('landing_template_applied', {
      templateId: 'change-jobs',
      deltaYears: 2.4,
    });

    expect(debugSpy).toHaveBeenCalledWith(
      '[analytics]',
      'landing_template_applied',
      {
        templateId: 'change-jobs',
        deltaYears: 2.4,
      },
    );
  });

  it('logs scenarios drawer open in development', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});

    track('landing_scenarios_opened');

    expect(debugSpy).toHaveBeenCalledWith(
      '[analytics]',
      'landing_scenarios_opened',
      {},
    );
  });

  it('no-ops in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});

    track('landing_template_clicked', { templateId: 'move-cities' });

    expect(debugSpy).not.toHaveBeenCalled();
  });
});
