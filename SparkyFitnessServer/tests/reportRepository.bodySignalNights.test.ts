import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createMockDbClient,
  type MockDbClient,
} from './helpers/mockDbClient.js';
import {
  getAlcoholGrams,
  getBodySignalNights,
  getSymptomDays,
} from '../models/reportRepository.js';
import { getClient } from '../db/poolManager.js';

vi.mock('../db/poolManager.js', () => ({ getClient: vi.fn() }));
vi.mock('../config/logging', () => ({ log: vi.fn() }));

describe('getBodySignalNights', () => {
  let client: MockDbClient;

  beforeEach(() => {
    client = createMockDbClient();
    vi.mocked(getClient).mockResolvedValue(client as never);
  });

  it('splits each night into its vitals by source, keeping deviations apart', async () => {
    client.query.mockImplementation(async (text: string) => {
      if (text.includes('FROM sleep_entries')) {
        return {
          rows: [
            {
              day: '2026-12-16',
              source: 'Garmin',
              resting_heart_rate: '58',
              hrv: '41.5',
              respiration: null,
              spo2: '95',
            },
          ],
        };
      }
      if (text.includes('health_metric_samples')) {
        return {
          rows: [
            {
              day: '2026-12-16',
              source_provider: 'healthkit',
              samples: [{ celsius: 34.6, site: 'wrist' }],
            },
          ],
        };
      }
      if (text.includes('custom_measurements')) {
        return { rows: [{ day: '2026-12-16', value: '-0.2' }] };
      }
      return { rows: [] };
    });

    const nights = await getBodySignalNights('u1', '2026-10-10', '2026-12-16');
    expect(nights.restingHeartRate).toEqual([
      { day: '2026-12-16', source: 'Garmin', value: 58 },
    ]);
    expect(nights.hrv).toEqual([
      { day: '2026-12-16', source: 'Garmin', value: 41.5 },
    ]);
    expect(nights.respiration).toEqual([]);
    expect(nights.spo2).toEqual([
      { day: '2026-12-16', source: 'Garmin', value: 95 },
    ]);
    expect(nights.skinTemperature).toEqual(
      expect.arrayContaining([
        { day: '2026-12-16', source: 'healthkit:wrist', value: 34.6 },
        { day: '2026-12-16', source: 'Oura:deviation', value: -0.2 },
      ])
    );
    expect(client.release).toHaveBeenCalled();
  });
});

describe('getAlcoholGrams', () => {
  it('adds up the day, and reads no rows as none', async () => {
    const client = createMockDbClient([{ grams: null }]);
    vi.mocked(getClient).mockResolvedValue(client as never);
    expect(await getAlcoholGrams('u1', '2026-12-15')).toBe(0);
    expect(client.query.mock.calls[0]![1]).toEqual(['u1', '2026-12-15']);
    expect(client.release).toHaveBeenCalled();
  });
});

describe('getSymptomDays', () => {
  it('reads the days with a symptom, leaving cycle hub symptoms out', async () => {
    const client = createMockDbClient();
    vi.mocked(getClient).mockResolvedValue(client as never);
    client.query.mockResolvedValue({ rows: [{ day: '2026-12-15' }] });
    const days = await getSymptomDays('u1', '2026-09-18', '2026-12-19');
    expect(days).toEqual(['2026-12-15']);
    const [text, params] = client.query.mock.calls[0] as [string, unknown[]];
    expect(text).toContain("source IS DISTINCT FROM 'cycle'");
    expect(params).toEqual(['u1', '2026-09-18', '2026-12-19']);
    expect(client.release).toHaveBeenCalled();
  });
});
