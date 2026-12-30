import express from 'express';
// @ts-expect-error TS7016 supertest typing
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ecgStrips,
  garminPersonalRecordInfo,
  lifestyleHabits,
  readableGarminName,
  type GarminRecord,
} from '@workspace/shared';

vi.mock('../models/garminRecordRepository.js', () => ({
  countGarminRecords: vi.fn(),
  findGarminActivityId: vi.fn(),
  getGarminEcg: vi.fn(),
  listGarminRecords: vi.fn(),
  listKnownEcgIds: vi.fn().mockResolvedValue([]),
  saveGarminRecords: vi.fn((_user: string, records: unknown[]) =>
    Promise.resolve(records.length)
  ),
}));
vi.mock('../services/healthMetricSampleWriter.js', () => ({
  upsertSamplesByDay: vi.fn().mockResolvedValue(1),
}));
vi.mock('../integrations/garminconnect/garminConnectService.js', () => ({
  default: { fetchGarminActivityFile: vi.fn() },
}));

import garminConnectService from '../integrations/garminconnect/garminConnectService.js';
import {
  findGarminActivityId,
  getGarminEcg,
  listGarminRecords,
  saveGarminRecords,
} from '../models/garminRecordRepository.js';
import garminRecordRoutes from '../routes/v2/garminRecordRoutes.js';
import { processGarminRecords } from '../services/garmin/garminRecordProcessor.js';
import { upsertSamplesByDay } from '../services/healthMetricSampleWriter.js';

const id = '3f1d2f0a-8a52-4c38-9a0e-0d8f3f3f7a11';
let actor = 'owner';
const app = express();
app.use((req, _res, next) => {
  req.userId = 'owner';
  req.authenticatedUserId = actor;
  req.originalUserId = actor;
  next();
});
app.use('/records', garminRecordRoutes);

const record = (overrides: Record<string, unknown>) => ({
  key: '3',
  date: '2026-05-01',
  time: null,
  ...overrides,
});
const personalRecord = record({
  kind: 'personal_record',
  data: { type_id: 3, value: 1200 },
});

beforeEach(() => {
  vi.clearAllMocks();
  actor = 'owner';
});

describe('garmin record routes', () => {
  it('refuses someone acting for the owner', async () => {
    actor = 'delegate';
    for (const path of ['', '/summary', `/ecg/${id}`, `/activity-file/${id}`]) {
      expect((await request(app).get(`/records${path}`)).status).toBe(403);
    }
    expect(listGarminRecords).not.toHaveBeenCalled();
  });

  it.each(['', '?start=2026-05-02&end=2026-05-01', '?start=x&end=y'])(
    'rejects the range "%s"',
    async (range) => {
      expect((await request(app).get(`/records${range}`)).status).toBe(400);
    }
  );

  it('answers 404 for an ECG without a trace', async () => {
    vi.mocked(getGarminEcg).mockResolvedValue(null);
    const res = await request(app).get(`/records/ecg/${id}`);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('ECG_NOT_FOUND');
  });

  it('downloads the original file of a Garmin workout', async () => {
    vi.mocked(findGarminActivityId).mockResolvedValue('987');
    vi.mocked(garminConnectService.fetchGarminActivityFile).mockResolvedValue(
      Buffer.from('PK-zip')
    );
    const res = await request(app).get(`/records/activity-file/${id}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/zip');
    expect(res.headers['content-disposition']).toContain('garmin-987.zip');
  });

  it('never asks Garmin about a workout from elsewhere', async () => {
    vi.mocked(findGarminActivityId).mockResolvedValue(null);
    const res = await request(app).get(`/records/activity-file/${id}`);
    expect(res.status).toBe(404);
    expect(garminConnectService.fetchGarminActivityFile).not.toHaveBeenCalled();
  });
});

describe('processGarminRecords', () => {
  it('keeps the readable records and drops none of the old ones when one is not', async () => {
    await processGarminRecords(
      'owner',
      {
        records: [
          personalRecord,
          record({ kind: 'personal_record', data: {} }),
        ],
        complete: ['personal_record'],
      },
      'UTC'
    );
    expect(saveGarminRecords).toHaveBeenCalledWith(
      'owner',
      [personalRecord],
      []
    );
  });

  it('passes on kinds that were read in full', async () => {
    await processGarminRecords(
      'owner',
      { records: [personalRecord], complete: ['personal_record', 'ecg'] },
      'UTC'
    );
    expect(saveGarminRecords).toHaveBeenCalledWith(
      'owner',
      [personalRecord],
      ['personal_record']
    );
  });

  it('stores an ECG with its trace', async () => {
    const detail = { sample_rate: 128, lead: null, samples_mv: [0.1, 0.2] };
    const ecg = record({ kind: 'ecg', data: { symptoms: [] } });
    await processGarminRecords(
      'owner',
      { records: [{ ...ecg, detail }] },
      'UTC'
    );
    expect(saveGarminRecords).toHaveBeenCalledWith(
      'owner',
      [{ ...ecg, detail }],
      []
    );
  });

  it('files glucose under the day it was measured, in mmol/L', async () => {
    await processGarminRecords(
      'owner',
      {
        records: [],
        glucose: [
          { time: '2026-05-01T23:30:00Z', value: 90.09, unit: 'mg/dL' },
          { time: 'never', value: 5, unit: 'mmol/L' },
        ],
      },
      'Europe/Berlin'
    );
    const [, , metric, source, samples] =
      vi.mocked(upsertSamplesByDay).mock.calls[0]!;
    expect([metric, source]).toEqual(['blood_glucose', 'garmin']);
    expect(samples).toEqual([
      expect.objectContaining({ entry_date: '2026-05-02', mmol_l: 5 }),
    ]);
  });
});

describe('shared record helpers', () => {
  it('names known personal records and keeps the unit of unnamed ones', () => {
    expect(garminPersonalRecordInfo({ type_id: 3, value: 1 })).toEqual({
      id: 'run5k',
      measure: 'seconds',
      fallback: null,
    });
    expect(
      garminPersonalRecordInfo({
        type_id: 28,
        value: 1,
        label_key: 'BENCH_PRESS',
      })
    ).toEqual({ id: null, measure: 'grams', fallback: 'Bench press' });
    expect(garminPersonalRecordInfo({ type_id: 999, value: 1 }).measure).toBe(
      null
    );
  });

  it('reads constants and field names as words', () => {
    expect(readableGarminName('SINUS_NORMAL')).toBe('Sinus normal');
    expect(readableGarminName('runningEconomy')).toBe('Running economy');
  });

  it('counts answers, not missing days', () => {
    const day = (done: boolean, key: string): GarminRecord => ({
      id,
      has_detail: false,
      kind: 'lifestyle',
      key,
      date: '2026-05-01',
      time: null,
      data: { name: 'Alcohol', done },
    });
    expect(lifestyleHabits([day(true, 'a'), day(false, 'b')])).toEqual([
      { name: 'Alcohol', yes: 1, answered: 2 },
    ]);
  });

  it('cuts a 30 second ECG into three strips of the same scale', () => {
    const samples = Array.from({ length: 3840 }, (_, i) => Math.sin(i / 10));
    const { strips, width, height } = ecgStrips({
      sample_rate: 128,
      lead: null,
      samples_mv: samples,
    });
    expect(strips.map((strip) => strip.startSeconds)).toEqual([0, 10, 20]);
    expect(width).toBe(250);
    expect(height % 5).toBe(0);
    expect(strips[0]!.path.startsWith('M0.00 ')).toBe(true);
  });
});
