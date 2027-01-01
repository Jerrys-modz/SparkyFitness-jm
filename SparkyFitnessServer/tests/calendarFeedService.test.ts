import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, dayOfWeek, findProgram } from '@workspace/shared';

const mocks = vi.hoisted(() => ({
  getCalendarEntries: vi.fn(),
  getEntryDays: vi.fn(),
  getPlanTemplatesForCalendar: vi.fn(),
  getActiveWorkoutPlanForDate: vi.fn(),
  getRunProgram: vi.fn(),
  loadUserTimezone: vi.fn(),
  findFeedOwner: vi.fn(),
  markFeedRead: vi.fn(),
  saveFeedSecret: vi.fn(),
  getAssignmentExercises: vi.fn(),
  resolveZonesForUser: vi.fn(),
  getCoachWorkouts: vi.fn(async (): Promise<unknown[]> => []),
}));

vi.mock('../models/reportRepository.js', () => ({
  default: {
    getPlanAssignmentsLoggedOn: vi.fn(async () => []),
    getCalendarEntries: mocks.getCalendarEntries,
    getEntryDays: mocks.getEntryDays,
  },
}));
vi.mock('../models/workoutPlanTemplateRepository.js', () => ({
  default: {
    getPlanTemplatesForCalendar: mocks.getPlanTemplatesForCalendar,
    getActiveWorkoutPlanForDate: mocks.getActiveWorkoutPlanForDate,
  },
}));
vi.mock('../models/preferenceRepository.js', () => ({ default: {} }));
vi.mock('../models/runProgramRepository.js', () => ({
  getRunProgram: mocks.getRunProgram,
}));
vi.mock('../models/calendarFeedRepository.js', () => ({
  findFeedOwner: mocks.findFeedOwner,
  markFeedRead: mocks.markFeedRead,
  saveFeedSecret: mocks.saveFeedSecret,
  getAssignmentExercises: mocks.getAssignmentExercises,
}));
vi.mock('../services/heartRateZoneService.js', () => ({
  default: { resolveZonesForUser: mocks.resolveZonesForUser },
}));
vi.mock('../models/trainingBreakRepository.js', () => ({
  listTrainingBreaks: vi.fn(async () => []),
}));
vi.mock('../models/garminCoachRepository.js', () => ({
  getCoachWorkouts: mocks.getCoachWorkouts,
}));
vi.mock('../services/walkingLoadService.js', () => ({
  getDailyWalkingLoads: vi.fn(),
}));
vi.mock('../services/accountInviteService.js', async () => {
  const { createHash } = await import('node:crypto');
  return {
    hashToken: (token: string) =>
      createHash('sha256').update(token).digest('hex'),
    frontendUrl: (path: string) => `https://fit.example.com${path}`,
  };
});
vi.mock('../utils/timezoneLoader.js', () => ({
  loadUserTimezone: mocks.loadUserTimezone,
}));
vi.mock('../config/logging.js', () => ({ log: vi.fn() }));

import {
  calendarReaderOf,
  createFeed,
  isPrivateServerAddress,
  readFeed,
} from '../services/calendarFeedService.js';
import {
  programWorkoutTitle,
  stepLines,
} from '../services/calendarFeedText.js';

const SECRET = 'a'.repeat(43);
// A Wednesday.
const TODAY = '2026-10-14';

const assignment = (id: number, day: number, extra = {}) => ({
  id,
  day_of_week: day,
  session_index: null,
  session_name: null,
  name: `Preset ${id}`,
  is_preset: true,
  minutes: 45,
  ...extra,
});
const plan = (assignments: object[], extra = {}) => ({
  id: 7,
  plan_name: 'Legs, heavy; push',
  schedule_type: 'weekly',
  start_day: '2026-10-01',
  end_day: null,
  assignments,
  ...extra,
});
const program = (extra = {}) => ({
  id: 'program-row',
  program_id: 'beginner5k',
  name: null,
  activity: null,
  enabled: true,
  next_index: 3,
  run_days: [1, 5],
  start_date: '2026-10-14',
  end_date: null,
  last_done_date: null,
  completion_log: [],
  workouts: findProgram('beginner5k')!.workouts,
  ...extra,
});

interface Event {
  uid: string;
  day: string;
  summary: string;
  description?: string;
}
let user = 0;
/** Reads the feed as a new person each time, so nothing comes from the cache. */
async function events(
  choices: { include?: string; hide_details?: boolean } = {},
  userId = `user-${++user}`
): Promise<Event[]> {
  mocks.findFeedOwner.mockResolvedValue({
    user_id: userId,
    include: 'both',
    hide_details: false,
    banned: false,
    ban_expires: null,
    ...choices,
  });
  const text = (await readFeed(SECRET, undefined))!.replace(/\r\n /g, '');
  return text
    .split('BEGIN:VEVENT\r\n')
    .slice(1)
    .map((block) => {
      const field = (name: string) =>
        block
          .split('\r\n')
          .find((line) => line.split(/[;:]/)[0] === name)
          ?.replace(/^[^:]*:/, '');
      return {
        uid: field('UID')!,
        day: field('DTSTART')!,
        summary: field('SUMMARY')!,
        description: field('DESCRIPTION'),
      };
    });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T12:00:00Z`) });
  mocks.loadUserTimezone.mockResolvedValue('UTC');
  mocks.getCalendarEntries.mockResolvedValue([]);
  mocks.getEntryDays.mockResolvedValue(new Map());
  mocks.getPlanTemplatesForCalendar.mockResolvedValue([]);
  mocks.getActiveWorkoutPlanForDate.mockResolvedValue([]);
  mocks.getRunProgram.mockResolvedValue(null);
  mocks.getAssignmentExercises.mockResolvedValue([]);
});

describe('identity', () => {
  /** The same person, read again after the 15 minutes the file is kept. */
  const laterRead = (userId: string) => {
    vi.setSystemTime(Date.now() + 16 * 60 * 1000);
    return events({}, userId);
  };

  it('keeps a moved plan item and changes its day', async () => {
    mocks.getPlanTemplatesForCalendar.mockResolvedValue([
      plan([assignment(1, 4), assignment(2, 5)]),
    ]);
    const before = await events({}, 'mover');
    mocks.getPlanTemplatesForCalendar.mockResolvedValue([
      plan([assignment(1, 6), assignment(2, 5)]),
    ]);
    const after = await laterRead('mover');
    const thursday = before.find((e) => e.day === '20261015')!;
    const moved = after.find((e) => e.uid === thursday.uid)!;
    expect(moved.day).toBe('20261017');
    const friday = before.find((e) => e.day === '20261016')!;
    expect(after.find((e) => e.uid === friday.uid)!.day).toBe('20261016');
  });

  it('keeps moved run program workouts', async () => {
    mocks.getRunProgram.mockResolvedValue(program());
    const before = await events({}, 'runner');
    mocks.getRunProgram.mockResolvedValue(program({ run_days: [2, 6] }));
    const after = await laterRead('runner');
    expect(before[0]).toMatchObject({ day: '20261016' });
    expect(after[0]).toMatchObject({ day: '20261017', uid: before[0]!.uid });
    expect(after[1]).toMatchObject({ day: '20261020', uid: before[1]!.uid });
  });

  it('gives a workout missed twice and due again three identities, one per day', async () => {
    mocks.getRunProgram.mockResolvedValue(
      program({ start_date: '2026-10-05', next_index: 0 })
    );
    const all = await events();
    expect(new Set(all.map((e) => e.uid)).size).toBe(all.length);
    expect(all.map((e) => e.day)).toEqual(
      expect.arrayContaining(['20261005', '20261009', '20261012', '20261016'])
    );
    // The one still to do is the workout itself, so it is the one that moves.
    mocks.getRunProgram.mockResolvedValue(program({ next_index: 0 }));
    const due = (await events({}, `user-${user}`)).find(
      (e) => e.day === '20261016'
    )!;
    expect(all.find((e) => e.day === '20261016')!.uid).toBe(due.uid);
  });

  it('tells two people, and two weeks of one plan item, apart', async () => {
    mocks.getPlanTemplatesForCalendar.mockResolvedValue([
      plan([assignment(1, 4)]),
    ]);
    const mine = await events();
    const theirs = await events();
    expect(new Set([...mine, ...theirs].map((e) => e.uid)).size).toBe(
      mine.length + theirs.length
    );
  });
});

describe('what an event says', () => {
  it('names a run program workout and lists its steps', async () => {
    mocks.getRunProgram.mockResolvedValue(program());
    const [first] = await events();
    expect(first!.summary).toMatch(/^Beginner 5K: week 2\\, run 1\\, \d+ min$/);
    expect(first!.description).toContain('Warm up 5 min');
    expect(first!.description).toContain(
      'https://fit.example.com/exercises/training-programs'
    );
    expect(JSON.stringify(first)).not.toMatch(/null|undefined|beginner5k/);
  });

  it('never shows an id for a program nobody knows any more', () => {
    const [workout] = findProgram('beginner5k')!.workouts;
    expect(
      programWorkoutTitle(
        { program_id: 'gone', name: null, activity: null },
        workout,
        4,
        'run'
      )
    ).toBe('Run program: workout 4');
    expect(
      programWorkoutTitle(
        { program_id: 'custom:1', name: 'My plan', activity: 'run' },
        { ...workout!, title: 'Hills' },
        4,
        'run'
      )
    ).toBe('My plan: Hills');
  });

  it('folds repeated steps', () => {
    expect(
      stepLines({
        style: 'fastEasy',
        steps: [
          { kind: 'warmup', seconds: 600 },
          { kind: 'work', seconds: 90 },
          { kind: 'recovery', seconds: 120 },
          { kind: 'work', seconds: 90 },
          { kind: 'recovery', seconds: 120 },
          { kind: 'work', seconds: 60, meters: 400 },
          { kind: 'cooldown', seconds: 600 },
        ],
      })
    ).toEqual([
      'Warm up 10 min',
      '2 x Fast 1 min 30 s, Easy 2 min',
      'Fast 400 m',
      'Cool down 10 min',
    ]);
  });

  it('lists the exercises of a session and names it after the plan', async () => {
    mocks.getPlanTemplatesForCalendar.mockResolvedValue([
      plan([
        assignment(1, 4, { is_preset: false, name: 'Squat' }),
        assignment(2, 4, { is_preset: false, name: 'Plank' }),
      ]),
    ]);
    mocks.getAssignmentExercises.mockResolvedValue([
      { assignment_id: 1, name: 'Squat', set_count: 3, reps: 5 },
      { assignment_id: 2, name: 'Plank', set_count: 1, reps: null },
    ]);
    const next = (await events()).find((e) => e.day === '20261015')!;
    expect(next.summary).toBe('Legs\\, heavy\\; push\\, 90 min');
    expect(next.description).toContain('Squat\\, 3 x 5\\nPlank\\, 1 set\\n');
  });

  it('checks off what is done and leaves a missed one as it was', async () => {
    mocks.getPlanTemplatesForCalendar.mockResolvedValue([
      plan([assignment(1, 1), assignment(2, 2)]),
    ]);
    mocks.getCalendarEntries.mockResolvedValue([
      {
        id: '11111111-1111-4111-8111-111111111111',
        day: '2026-10-12',
        exerciseName: 'Squat',
        category: 'Strength',
        notes: null,
        providerName: null,
        detailData: null,
        exerciseSourceId: null,
        durationMinutes: 50,
        distanceKm: null,
        avgHeartRate: null,
        presetEntryId: null,
        presetName: null,
        workoutPlanAssignmentId: 1,
      },
    ]);
    const all = await events();
    const on = (day: string) => all.find((e) => e.day === day)!.summary;
    expect(on('20261012')).toBe('\u2713 Preset 1\\, 45 min');
    expect(on('20261013')).toBe('Preset 2\\, 45 min');
  });

  it('gives no name away with hidden details', async () => {
    mocks.getRunProgram.mockResolvedValue(program());
    mocks.getPlanTemplatesForCalendar.mockResolvedValue([
      plan([assignment(1, 1), assignment(2, 2)]),
    ]);
    const all = await events({ hide_details: true });
    expect(all.length).toBeGreaterThan(10);
    for (const event of all) {
      expect(event.summary).toBe('Workout');
      expect(event.description).toBeUndefined();
      expect(event.uid).toMatch(/^[0-9a-f]{40}@sparkyfitness$/);
    }
    const text = await readFeed(SECRET, undefined);
    expect(text).not.toMatch(/beginner|5k|preset|legs|heavy|\bmin\b|URL/i);
    expect(mocks.getAssignmentExercises).not.toHaveBeenCalled();
  });

  it('shows only runs or only lifts when asked', async () => {
    mocks.getRunProgram.mockResolvedValue(program());
    mocks.getPlanTemplatesForCalendar.mockResolvedValue([
      plan([assignment(1, 1)]),
    ]);
    const runs = await events({ include: 'runs' });
    const lifts = await events({ include: 'lifts' });
    expect(runs.every((e) => e.summary.includes('Beginner 5K'))).toBe(true);
    expect(lifts.every((e) => e.summary.includes('Preset 1'))).toBe(true);
    expect(runs.length * lifts.length).toBeGreaterThan(0);
  });
});

describe('days', () => {
  const daily = plan(
    [0, 1, 2, 3, 4, 5, 6].map((day) => assignment(day + 1, day))
  );

  it.each([
    // Auckland's clocks go forward on 27 September, Los Angeles's back on 1 November.
    ['Pacific/Auckland', '2026-09-26T13:30:00Z', '2026-09-27'],
    ['Pacific/Auckland', '2026-10-14T11:30:00Z', '2026-10-15'],
    ['America/Los_Angeles', '2026-10-15T06:30:00Z', '2026-10-14'],
    ['America/Los_Angeles', '2026-11-01T09:30:00Z', '2026-11-01'],
  ])('uses the local day in %s at %s', async (zone, now, today) => {
    vi.setSystemTime(new Date(now));
    mocks.loadUserTimezone.mockResolvedValue(zone);
    mocks.getPlanTemplatesForCalendar.mockResolvedValue([
      { ...daily, start_day: '2026-01-01' },
    ]);
    const all = await events();
    const expected = Array.from({ length: 14 + 1 + 56 }, (_, i) =>
      addDays(today, i - 14)
    );
    expect(all.map((e) => e.day)).toEqual(
      expected.map((day) => day.replaceAll('-', ''))
    );
    // Each weekday's own item is on that weekday.
    expect(all.map((e) => e.summary)).toEqual(
      expected.map((day) => `Preset ${dayOfWeek(day) + 1}\\, 45 min`)
    );
  });
});

describe('reading the link', () => {
  it('keeps the file for 15 minutes and builds no fitness curve', async () => {
    await events({}, 'cached');
    await events({}, 'cached');
    expect(mocks.getRunProgram).toHaveBeenCalledTimes(1);
    await events({ include: 'runs' }, 'cached');
    expect(mocks.getRunProgram).toHaveBeenCalledTimes(2);
    vi.setSystemTime(Date.now() + 15 * 60 * 1000 + 1);
    await events({ include: 'runs' }, 'cached');
    expect(mocks.getRunProgram).toHaveBeenCalledTimes(3);
    expect(mocks.resolveZonesForUser).not.toHaveBeenCalled();
  });

  it('does not keep a failed read', async () => {
    mocks.getRunProgram.mockRejectedValueOnce(new Error('down'));
    await expect(events({}, 'flaky')).rejects.toThrow('down');
    await expect(events({}, 'flaky')).resolves.toEqual([]);
  });

  it('refuses a wrong secret and a disabled account alike', async () => {
    expect(await readFeed('short', undefined)).toBeNull();
    expect(mocks.findFeedOwner).not.toHaveBeenCalled();
    mocks.findFeedOwner.mockResolvedValue(null);
    expect(await readFeed(SECRET, undefined)).toBeNull();
    mocks.findFeedOwner.mockResolvedValue({
      user_id: 'u',
      include: 'both',
      hide_details: false,
      banned: true,
      ban_expires: null,
    });
    expect(await readFeed(SECRET, undefined)).toBeNull();
    expect(mocks.markFeedRead).not.toHaveBeenCalled();
  });

  it('stores only a hash of the secret in the link', async () => {
    mocks.saveFeedSecret.mockResolvedValue({ include: 'both' });
    const { url } = await createFeed('u', {});
    const secret = /calendar-feed\/([A-Za-z0-9_-]{43})\.ics$/.exec(url)![1]!;
    const [, hash] = mocks.saveFeedSecret.mock.calls[0]!;
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(mocks.saveFeedSecret.mock.calls)).not.toContain(
      secret
    );
  });

  it.each([
    ['Google-Calendar-Importer', 'google'],
    ['macOS/15.1 (24B83) CalendarAgent/997', 'apple'],
    ['iOS/18.1 (22B83) dataaccessd/1.0', 'apple'],
    ['Microsoft.Exchange/15.20 (Calendar Sync)', 'outlook'],
    ['curl/8', 'other'],
    [undefined, 'other'],
  ])('reads %s as %s', (agent, reader) => {
    expect(calendarReaderOf(agent)).toBe(reader);
  });
});

it.each([
  ['http://localhost:8080/', true],
  ['http://sparky:3004/', true],
  ['http://192.168.1.20:3004/', true],
  ['http://100.101.102.103/', true],
  ['http://[fd00::1]/', true],
  ['http://nas.local/', true],
  ['https://fitness.example.com/', false],
  ['http://8.8.8.8/', false],
])('%s is private: %s', (address, expected) => {
  expect(isPrivateServerAddress(address)).toBe(expected);
});

describe('Garmin Coach workouts', () => {
  it('gives each one its own event', async () => {
    mocks.getCoachWorkouts.mockResolvedValueOnce(
      ['Easy run', 'Tempo run'].map((name, index) => ({
        workout_uuid: `coach-${index}`,
        workout_date: addDays(TODAY, index + 1),
        name,
        sport: 'running',
        planned_minutes: 40,
        is_hard: false,
      }))
    );
    mocks.getRunProgram.mockResolvedValue(null);
    mocks.getPlanTemplatesForCalendar.mockResolvedValue([]);
    const first = await events();
    expect(first.map((event) => event.summary)).toEqual([
      expect.stringContaining('Easy run'),
      expect.stringContaining('Tempo run'),
    ]);
    expect(new Set(first.map((event) => event.uid)).size).toBe(2);
    expect(first.some((event) => event.uid.includes('@20'))).toBe(false);
  });
});
