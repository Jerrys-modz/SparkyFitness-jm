import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { readStepCounterSinceBoot } from '../../modules/step-counter';
import {
  averageCadence,
  buildCadenceBeatWav,
  CADENCE_BEAT_VOLUME,
  cadenceBeatPhase,
  cadenceBeatWindows,
  type CadenceBeatMark,
  type CadenceBeatPhase,
  type CadenceBeatResult,
  type CadenceBeatSettings,
} from '../utils/cadenceBeat';
import {
  getGpsRecordingSnapshot,
  subscribeGpsRecording,
  type RecordingSession,
} from './gpsRecordingService';
import { addLog } from './LogService';
import {
  isRecordingCueSpeaking,
  onRecordingCueSpeaking,
} from './recordingCues';
import { startCadenceBeatSession, stopCadenceBeatSession } from './sounds';
import { getStepsBetween } from './stepCounter';

/**
 * Plays the cadence beat of a phone recording and notes when it was on, so the
 * summary can compare.
 *
 * The tempo never depends on JavaScript, which is not steady and slows down
 * with the screen locked: the native player repeats a prepared loop. Timers
 * and location fixes only decide when the beat is heard. Between beats, during
 * a walk step and while the phone speaks the loop runs on at zero volume
 * rather than stopping, which also keeps iOS from suspending the app, so the
 * next change is on time. It mixes with music and never touches the ducking
 * counter in `sounds.ts`.
 */

const STORAGE_KEY = '@SparkyFitness/gpsRecording/cadenceBeat';
const TICK_MS = 1000;

/** What a run did with the beat, kept across a relaunch. */
interface BeatLog {
  sessionId: string;
  target: number;
  marks: CadenceBeatMark[];
}

let log: BeatLog | null = null;
let player: AudioPlayer | null = null;
/** The settings the player was made for. */
let playerKey: string | null = null;
let playerFile: File | null = null;
/** Settings whose player could not be made: not tried again every second. */
let failedKey: string | null = null;
let volume = 0;
let playing = false;
let timer: ReturnType<typeof setInterval> | null = null;
let unsubscribe: (() => void) | null = null;
// Everything that reads or changes the log or the player runs in turn.
let queue: Promise<unknown> = Promise.resolve();

const enqueue = <T>(work: () => Promise<T>): Promise<T> => {
  const next = queue.then(work, work);
  queue = next.catch(() => undefined);
  return next;
};

const warn = (what: string, error: unknown) =>
  addLog(
    `[Cadence Beat] ${what}: ${error instanceof Error ? error.message : String(error)}`,
    'WARNING'
  );

async function loadLog(session: RecordingSession): Promise<void> {
  if (log?.sessionId === session.id) return;
  log = null;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const stored = raw ? (JSON.parse(raw) as BeatLog) : null;
    if (stored?.sessionId === session.id) log = stored;
  } catch (error) {
    warn('Could not read the beat log', error);
  }
}

/** Notes a change of phase, dated to when a pause began rather than noticed. */
async function mark(
  session: RecordingSession,
  phase: CadenceBeatPhase,
  now: number
): Promise<void> {
  if (!log) return;
  const last = log.marks[log.marks.length - 1];
  if ((last?.phase ?? 'none') === phase) return;
  const at = Math.max(
    last?.t ?? 0,
    session.status === 'paused'
      ? (session.pausedAt ?? now)
      : session.status === 'finished'
        ? (session.finishedAt ?? now)
        : now
  );
  const steps =
    Platform.OS === 'android' ? await readStepCounterSinceBoot() : null;
  log = { ...log, marks: [...log.marks, { t: at, phase, steps }] };
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(log));
  } catch (error) {
    warn('Could not save the beat log', error);
  }
}

function releasePlayer(): void {
  try {
    player?.pause();
    player?.remove();
    if (playerFile?.exists) playerFile.delete();
  } catch (error) {
    warn('Could not stop the beat', error);
  }
  player = null;
  playerKey = null;
  playerFile = null;
  playing = false;
  volume = 0;
}

async function stopSound(): Promise<void> {
  if (timer != null) {
    clearInterval(timer);
    timer = null;
  }
  failedKey = null;
  if (!player) return;
  releasePlayer();
  await stopCadenceBeatSession();
}

async function preparePlayer(beat: CadenceBeatSettings): Promise<void> {
  const key = `${beat.target}-${beat.sound}-${beat.everyOther ? 'half' : 'full'}`;
  if (playerKey === key || failedKey === key) return;
  releasePlayer();
  failedKey = key;
  await startCadenceBeatSession();
  const file = new File(Paths.cache, `cadence-beat-${key}.wav`);
  if (file.exists) file.delete();
  file.create();
  file.write(buildCadenceBeatWav(beat.target, beat.sound, beat.everyOther));
  const created = createAudioPlayer(file.uri, { updateInterval: 60_000 });
  created.loop = true;
  created.volume = 0;
  player = created;
  playerFile = file;
  playerKey = key;
  failedKey = null;
}

/** Sets the loop running or held, and heard or silent, only when that changed. */
function applySound(run: boolean, nextVolume: number): void {
  if (!player) return;
  if (volume !== nextVolume) {
    player.volume = nextVolume;
    volume = nextVolume;
  }
  if (playing === run) return;
  if (run) player.play();
  else player.pause();
  playing = run;
}

function sync(): Promise<void> {
  return enqueue(async () => {
    const { session } = getGpsRecordingSnapshot();
    if (!session) {
      await stopSound();
      // Only a run seen here: before the recording is read back after a
      // relaunch there is no session yet, and its log is still needed.
      if (log) {
        log = null;
        await AsyncStorage.removeItem(STORAGE_KEY);
      }
      return;
    }
    const beat = session.cadenceBeat;
    if (!beat && !log) return;
    const now = Date.now();
    if (!beat || session.status === 'finished') {
      await stopSound();
      await loadLog(session);
      await mark(session, 'none', now);
      return;
    }

    await loadLog(session);
    log ??= { sessionId: session.id, target: beat.target, marks: [] };
    const recording = session.status === 'recording';
    const phase = cadenceBeatPhase({
      mode: beat.mode,
      recording,
      plan: session.intervals?.plan ?? null,
      stepIndex: session.intervals?.cursor?.index ?? 0,
      marks: log.marks,
      now,
    });
    try {
      if (recording) await preparePlayer(beat);
      applySound(
        recording,
        phase === 'on' && !isRecordingCueSpeaking()
          ? CADENCE_BEAT_VOLUME[beat.volume]
          : 0
      );
    } catch (error) {
      warn('Could not play the beat', error);
    }
    if (recording && timer == null) {
      timer = setInterval(() => void sync(), TICK_MS);
    } else if (!recording && timer != null) {
      clearInterval(timer);
      timer = null;
    }
    await mark(session, phase, now);
  }).catch((error: unknown) => warn('Could not update the beat', error));
}

/** Follows the phone recording. Call once when the app starts. */
export function initCadenceBeat(): void {
  if (unsubscribe) return;
  const stopRecordingUpdates = subscribeGpsRecording(() => void sync());
  const stopCueUpdates = onRecordingCueSpeaking(() => void sync());
  unsubscribe = () => {
    stopRecordingUpdates();
    stopCueUpdates();
  };
  void sync();
}

/**
 * The target and the average cadence with and without the beat, for a finished
 * recording, or null when it had none. Read it before the recording is cleared.
 */
export async function getCadenceBeatResult(
  session: RecordingSession
): Promise<CadenceBeatResult | null> {
  await sync();
  return enqueue(async () => {
    await loadLog(session);
    if (!log) return null;
    const { marks, target } = log;
    const average = async (phase: CadenceBeatPhase) =>
      averageCadence(
        await Promise.all(
          cadenceBeatWindows(marks, phase).map(async (window) => ({
            start: window.start,
            end: window.end,
            steps:
              Platform.OS === 'android'
                ? window.startSteps != null && window.endSteps != null
                  ? window.endSteps - window.startSteps
                  : null
                : await getStepsBetween(window.start, window.end, {
                    askForPermission: false,
                  }),
          }))
        )
      );
    return {
      target,
      onAverage: await average('on'),
      offAverage: await average('off'),
    };
  });
}

/** Test seam: drops the player, the timer and the log held in memory. */
export async function resetCadenceBeatForTests(): Promise<void> {
  unsubscribe?.();
  unsubscribe = null;
  await queue;
  await stopSound();
  log = null;
}
