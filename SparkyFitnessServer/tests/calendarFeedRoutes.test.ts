import { beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error TS7016 supertest typing
import request from 'supertest';

const mocks = vi.hoisted(() => ({
  readFeed: vi.fn(),
  getFeedSettings: vi.fn(),
  createFeed: vi.fn(),
  changeFeed: vi.fn(),
  removeFeed: vi.fn(),
}));
vi.mock('../services/calendarFeedService.js', () => mocks);
vi.mock('../models/rateLimitWindowRepository.js', async () => {
  const { fakeRateLimitWindowRepository } =
    await import('./helpers/rateLimitWindowFake.js');
  return { default: fakeRateLimitWindowRepository };
});

import { createTestApp } from './helpers/createTestApp.js';
import {
  isCalendarFeedPath,
  redactSecretPath,
} from '../utils/redactSecretPath.js';
import {
  demoRestrictionGuard,
  isDemoMode,
} from '../middleware/demoGuardMiddleware.js';
import { isRequestAllowedForReadOnlyKey } from '../utils/apiKeyScope.js';
import type { Request, Response } from 'express';

const app = createTestApp();
const SECRET = 'S3cretS3cretS3cretS3cretS3cretS3cretS3cret_';
const feed = `/api/v2/calendar-feed/${SECRET}.ics`;

/** Everything written to the console while `work` runs. */
async function logged(work: () => Promise<unknown>): Promise<string> {
  const spies = (['debug', 'info', 'warn', 'error', 'log'] as const).map(
    (level) => vi.spyOn(console, level).mockImplementation(() => {})
  );
  try {
    await work();
    return spies
      .flatMap((spy) => spy.mock.calls)
      .flat()
      .map((part) => (part instanceof Error ? part.stack : String(part)))
      .join('\n');
  } finally {
    spies.forEach((spy) => spy.mockRestore());
  }
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('the feed address', () => {
  it('serves the file with no sign-in and nothing kept by caches', async () => {
    mocks.readFeed.mockResolvedValue('BEGIN:VCALENDAR\r\n');
    const response = await request(app)
      .get(feed)
      .set('User-Agent', 'Google-Calendar-Importer')
      .expect(200);
    expect(response.headers['content-type']).toBe(
      'text/calendar; charset=utf-8'
    );
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.text).toBe('BEGIN:VCALENDAR\r\n');
    expect(mocks.readFeed).toHaveBeenCalledWith(
      SECRET,
      'Google-Calendar-Importer'
    );
  });

  it('answers 404 for a link that is not one', async () => {
    mocks.readFeed.mockResolvedValue(null);
    const response = await request(app).get(feed).expect(404);
    expect(response.body).toEqual({ error: 'Not found' });
  });

  it.each([
    '/api/v2/calendar-feed',
    '/api/v2/calendar-feed/',
    '/api/v2/calendar-feed/abc',
    `${feed}/more`,
    '/api/v2/calendar-feed-settings',
    '/api/v2/calendar-feed-settings/x.ics',
    '/api/v2/account/x.ics',
  ])('keeps %s behind sign-in', async (path) => {
    await request(app).get(path).expect(401);
    expect(mocks.readFeed).not.toHaveBeenCalled();
    expect(mocks.getFeedSettings).not.toHaveBeenCalled();
  });

  it('writes the secret to no log line, failures included', async () => {
    mocks.readFeed
      .mockResolvedValueOnce('x')
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('database down'));
    const text = await logged(async () => {
      await request(app).get(feed).expect(200);
      await request(app).get(`${feed}?a=1`).expect(404);
      await request(app).get(feed).expect(500);
      await request(app).get(`${feed}/more`).expect(401);
      await request(app).get(feed.toUpperCase()).expect(401);
      await request(app).get(feed.replace('-feed', '%2Dfeed'));
      await request(app).get(`/api/v2/calendar-feed/${SECRET}`).expect(401);
    });
    expect(text).toContain('database down');
    expect(text).toContain('[redacted]');
    expect(text.toLowerCase()).not.toContain(SECRET.toLowerCase());
  });
});

describe('redactSecretPath', () => {
  it('leaves other addresses alone', () => {
    for (const path of [
      '/api/v2/calendar-feed-settings',
      '/api/reports/training-calendar?start=2026-10-01',
      '/uploads/a.icsx',
    ]) {
      expect(redactSecretPath(path)).toBe(path);
    }
    expect(isCalendarFeedPath(feed)).toBe(true);
  });
});

describe('who may make a link', () => {
  it('not a read-only API key', () => {
    const path = '/api/v2/calendar-feed-settings';
    expect(isRequestAllowedForReadOnlyKey('GET', path)).toBe(true);
    for (const method of ['POST', 'PATCH', 'DELETE']) {
      expect(isRequestAllowedForReadOnlyKey(method, path)).toBe(false);
    }
  });

  it('not the demo account', () => {
    vi.stubEnv('SPARKY_FITNESS_DEMO_MODE', 'true');
    try {
      expect(isDemoMode()).toBe(true);
      const status = vi.fn(() => ({ json: vi.fn() }));
      const next = vi.fn();
      const ask = (method: string) =>
        demoRestrictionGuard(
          {
            method,
            baseUrl: '',
            path: '/api/v2/calendar-feed-settings',
            originalUrl: '/api/v2/calendar-feed-settings',
            headers: {},
            user: { email: 'demo@sparkyfitness.com' },
          } as unknown as Request,
          { status } as unknown as Response,
          next
        );
      ask('POST');
      expect(status).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
      ask('GET');
      expect(next).toHaveBeenCalledTimes(1);
    } finally {
      vi.stubEnv('SPARKY_FITNESS_DEMO_MODE', 'false');
    }
  });
});
