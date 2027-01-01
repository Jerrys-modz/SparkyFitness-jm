import crypto from 'node:crypto';
import {
  addDays,
  buildCalendarFile,
  CALENDAR_FEED_FUTURE_DAYS,
  CALENDAR_FEED_PAST_DAYS,
  compareDays,
  programActivity,
  todayInZone,
  weekStartOf,
  type AllDayEvent,
  type CalendarFeed,
  type CalendarFeedInclude,
  type CalendarFeedSettingsResponse,
  type CalendarReader,
  type CreateCalendarFeedBody,
  type CreateCalendarFeedResponse,
  type LoadSportGroup,
  type PlannedItem,
  type PlannedStatus,
  type UpdateCalendarFeedBody,
} from '@workspace/shared';
import {
  deleteFeed,
  findFeedOwner,
  getAssignmentExercises,
  getFeed,
  markFeedRead,
  saveFeedSecret,
  updateFeed,
  type AssignmentExercise,
} from '../models/calendarFeedRepository.js';
import { isAccountBanned } from '../utils/accountBan.js';
import { isPrivateNetworkAddress } from '../utils/corsHelper.js';
import { loadUserTimezone } from '../utils/timezoneLoader.js';
import { frontendUrl, hashToken } from './accountInviteService.js';
import {
  exerciseLine,
  noteText,
  programWorkoutTitle,
  stepLines,
  withMinutes,
} from './calendarFeedText.js';
import { getPlannedWork, type PlannedWork } from './trainingCalendarService.js';

const CACHE_MS = 15 * 60 * 1000;
const MAX_CACHED_FEEDS = 500;
const REFRESH_MINUTES = 60;
/** 32 random bytes as base64url. Anything else is not looked up. */
const SECRET = /^[A-Za-z0-9_-]{43}$/;

// ---------------------------------------------------------------------------
// The events
// ---------------------------------------------------------------------------

const isLift = (sport: LoadSportGroup): boolean =>
  sport === 'strength' || sport === 'other';

const isIncluded = (item: PlannedItem, include: CalendarFeedInclude) =>
  include === 'both' || isLift(item.sport) === (include === 'lifts');

const assignmentIdsOf = (work: PlannedWork, item: PlannedItem): string[] =>
  (work.slots.get(item.id)?.linkKeys ?? [])
    .filter((key) => key.startsWith('plan:'))
    .map((key) => key.slice('plan:'.length));

/**
 * What a planned item is, whatever day it is on: a program and its workout
 * number, or a plan item and, in a weekly plan, the week. `PlannedItem.id`
 * holds the day, so a moved workout would look like a new one.
 */
function identityOf(work: PlannedWork, item: PlannedItem): string {
  if (item.source === 'runProgram') {
    return `run:${work.program?.id}:${item.programId}:${item.workoutNumber}`;
  }
  // Not a saved plan: Garmin's own id for the workout stands in for one.
  if (item.source === 'garminCoach') return item.id;
  const ids = assignmentIdsOf(work, item).map(Number);
  const first = Math.min(...ids);
  const plan = planOf(work, item);
  return plan?.scheduleType === 'sequential'
    ? `plan:${first}`
    : // Always from Monday: the person's own first day is a setting they can change.
      `plan:${first}:${weekStartOf(item.day, 1)}`;
}

const STATUS_ORDER: Record<PlannedStatus, number> = {
  upcoming: 0,
  done: 1,
  partial: 2,
  missed: 3,
};

/**
 * One workout can stand on several days: missed on Monday and due again on
 * Wednesday. The day it is due (else done, else last missed) keeps the
 * workout's identity, so that event is the one that moves; the other days get
 * one of their own.
 */
function eventKeys(
  work: PlannedWork,
  items: readonly PlannedItem[]
): Map<string, string> {
  const keys = new Map<string, string>();
  const used = new Set<string>();
  const ordered = [...items].sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      (a.status === 'upcoming'
        ? compareDays(a.day, b.day)
        : compareDays(b.day, a.day)) ||
      a.id.localeCompare(b.id)
  );
  for (const item of ordered) {
    const identity = identityOf(work, item);
    const key = used.has(identity) ? `${identity}@${item.day}` : identity;
    used.add(identity);
    keys.set(item.id, key);
  }
  return keys;
}

function planOf(work: PlannedWork, item: PlannedItem) {
  const ids = new Set(assignmentIdsOf(work, item));
  return work.plans.find((plan) =>
    plan.assignments.some((a) => ids.has(String(a.id)))
  );
}

function describe(
  work: PlannedWork,
  item: PlannedItem,
  exercises: ReadonlyMap<string, AssignmentExercise[]>
): { title: string; lines: string[]; path: string } {
  if (item.source === 'runProgram' && work.program) {
    const number = item.workoutNumber ?? 1;
    const workout = work.program.workouts[number - 1];
    const activity =
      work.program.activity ?? programActivity(work.program.program_id);
    return {
      title: programWorkoutTitle(work.program, workout, number, activity),
      lines: workout ? stepLines(workout.plan) : [],
      path: '/exercises/training-programs',
    };
  }
  const ids = assignmentIdsOf(work, item);
  const plan = planOf(work, item);
  const parts = plan?.assignments.filter((a) => ids.includes(String(a.id)));
  return {
    // Several unnamed exercises are the plan's day, not its first exercise.
    title:
      (parts && parts.length > 1 && !parts[0]?.sessionName
        ? plan?.name
        : item.label) ?? 'Workout',
    lines: ids.flatMap((id) => (exercises.get(id) ?? []).map(exerciseLine)),
    path: `/?date=${item.day}`,
  };
}

/** The feed's events for work that is already planned. */
export function feedEvents(
  userId: string,
  work: PlannedWork,
  exercises: ReadonlyMap<string, AssignmentExercise[]>,
  feed: Pick<CalendarFeed, 'include' | 'hide_details'>
): AllDayEvent[] {
  const keys = eventKeys(work, work.planned);
  return work.planned
    .filter((item) => isIncluded(item, feed.include))
    .map((item) => {
      // Hashed, so the identity never shows a program's name or an id.
      const uid = `${hashToken(`${userId}|${keys.get(item.id)}`).slice(0, 40)}@sparkyfitness`;
      if (feed.hide_details) return { uid, day: item.day, summary: 'Workout' };
      const { title, lines, path } = describe(work, item, exercises);
      const link = frontendUrl(path);
      const summary = withMinutes(title, item.plannedMinutes);
      return {
        uid,
        day: item.day,
        summary: item.status === 'done' ? `\u2713 ${summary}` : summary,
        description: noteText(lines, link),
        url: link,
      };
    });
}

async function buildFeed(
  userId: string,
  feed: Pick<CalendarFeed, 'include' | 'hide_details'>
): Promise<string> {
  const today = todayInZone(await loadUserTimezone(userId));
  const work = await getPlannedWork(
    userId,
    userId,
    addDays(today, -CALENDAR_FEED_PAST_DAYS),
    addDays(today, CALENDAR_FEED_FUTURE_DAYS),
    today
  );
  const exercises = new Map<string, AssignmentExercise[]>();
  if (!feed.hide_details) {
    const ids = new Set(
      work.planned.flatMap((item) => assignmentIdsOf(work, item))
    );
    for (const row of await getAssignmentExercises(
      userId,
      [...ids].map(Number)
    )) {
      const id = String(row.assignment_id);
      exercises.set(id, [...(exercises.get(id) ?? []), row]);
    }
  }
  return buildCalendarFile({
    name: 'SparkyFitness',
    createdAt: new Date(),
    refreshMinutes: REFRESH_MINUTES,
    events: feedEvents(userId, work, exercises, feed),
  });
}

// ---------------------------------------------------------------------------
// Reading it with the link
// ---------------------------------------------------------------------------

interface CachedFeed {
  choices: string;
  expires: number;
  file: Promise<string>;
}
/** Each person's last file, by user id. Whose link it is is never cached. */
const cache = new Map<string, CachedFeed>();

function cachedFeed(
  userId: string,
  feed: Pick<CalendarFeed, 'include' | 'hide_details'>
): Promise<string> {
  const choices = `${feed.include}:${feed.hide_details}`;
  const found = cache.get(userId);
  if (found && found.choices === choices && found.expires > Date.now()) {
    return found.file;
  }
  cache.delete(userId);
  const oldest = cache.keys().next().value;
  if (cache.size >= MAX_CACHED_FEEDS && oldest !== undefined) {
    cache.delete(oldest);
  }
  const entry: CachedFeed = {
    choices,
    expires: Date.now() + CACHE_MS,
    file: buildFeed(userId, feed),
  };
  cache.set(userId, entry);
  entry.file.catch(() => {
    if (cache.get(userId) === entry) cache.delete(userId);
  });
  return entry.file;
}

/** Which calendar service is asking. Only this word is kept, not the agent. */
export function calendarReaderOf(
  userAgent: string | undefined
): CalendarReader {
  const agent = userAgent ?? '';
  if (/google/i.test(agent)) return 'google';
  if (/outlook|exchange|microsoft|office/i.test(agent)) return 'outlook';
  if (
    /calendaragent|dataaccessd|remindd|\bcalendar\/|\bi(pad)?os\//i.test(agent)
  )
    return 'apple';
  return 'other';
}

/**
 * The calendar file behind a link, or null when the link is wrong, removed or
 * replaced, or its owner's account is turned off. The caller answers all of
 * those alike.
 */
export async function readFeed(
  secret: string,
  userAgent: string | undefined
): Promise<string | null> {
  if (!SECRET.test(secret)) return null;
  const secretHash = hashToken(secret);
  const owner = await findFeedOwner(secretHash);
  if (!owner || isAccountBanned({ ...owner })) return null;
  const file = await cachedFeed(owner.user_id, owner);
  await markFeedRead(secretHash, calendarReaderOf(userAgent));
  return file;
}

// ---------------------------------------------------------------------------
// The owner's settings
// ---------------------------------------------------------------------------

/** Whether the server's address only means something on its own network. */
export function isPrivateServerAddress(address: string): boolean {
  let host: string;
  try {
    host = new URL(address).hostname.toLowerCase();
  } catch {
    return true;
  }
  if (host.startsWith('[')) return isPrivateNetworkAddress(host.slice(1, -1));
  return (
    // A name with no dot is one of a home network or of Docker.
    !host.includes('.') ||
    /\.(localhost|local|lan|home|internal|home\.arpa)$/.test(host) ||
    // Shared carrier addresses, which Tailscale and similar networks use.
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+$/.test(host) ||
    isPrivateNetworkAddress(host)
  );
}

const withAddress = <T extends CalendarFeed | null>(feed: T) => ({
  feed,
  private_address: isPrivateServerAddress(frontendUrl('/')),
});

export async function getFeedSettings(
  userId: string
): Promise<CalendarFeedSettingsResponse> {
  return withAddress(await getFeed(userId));
}

export async function createFeed(
  userId: string,
  body: CreateCalendarFeedBody
): Promise<CreateCalendarFeedResponse> {
  const secret = crypto.randomBytes(32).toString('base64url');
  const feed = await saveFeedSecret(userId, hashToken(secret), body);
  cache.delete(userId);
  return {
    ...withAddress(feed),
    url: frontendUrl(`/api/v2/calendar-feed/${secret}.ics`),
  };
}

/** Null when the person has no link. */
export async function changeFeed(
  userId: string,
  body: UpdateCalendarFeedBody
): Promise<CalendarFeedSettingsResponse | null> {
  const feed = await updateFeed(userId, body);
  cache.delete(userId);
  return feed && withAddress(feed);
}

export async function removeFeed(
  userId: string
): Promise<CalendarFeedSettingsResponse> {
  await deleteFeed(userId);
  cache.delete(userId);
  return withAddress(null);
}
