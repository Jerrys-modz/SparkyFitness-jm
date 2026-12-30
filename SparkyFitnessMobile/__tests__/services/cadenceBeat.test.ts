import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import type { CadenceBeatSettings } from '../../src/utils/cadenceBeat';
import {
  getCadenceBeatResult,
  initCadenceBeat,
  resetCadenceBeatForTests,
} from '../../src/services/cadenceBeat';
import type { RecordingSession } from '../../src/services/gpsRecordingService';
import { getStepsBetween } from '../../src/services/stepCounter';
import { __resetSoundsForTests } from '../../src/services/sounds';
import { useAppPreferencesStore } from '../../src/stores/appPreferencesStore';

let mockSession: RecordingSession | null = null;
let mockSpeaking = false;
const mockRecordingListeners = new Set<() => void>();
const mockCueListeners = new Set<() => void>();

jest.mock('../../src/services/gpsRecordingService', () => ({
  getGpsRecordingSnapshot: () => ({ session: mockSession, points: [] }),
  subscribeGpsRecording: (listener: () => void) => {
    mockRecordingListeners.add(listener);
    return () => mockRecordingListeners.delete(listener);
  },
}));
jest.mock('../../src/services/recordingCues', () => ({
  isRecordingCueSpeaking: () => mockSpeaking,
  onRecordingCueSpeaking: (listener: () => void) => {
    mockCueListeners.add(listener);
    return () => mockCueListeners.delete(listener);
  },
}));
jest.mock('../../src/services/stepCounter', () => ({
  getStepsBetween: jest.fn(),
}));

const START = 1_800_000_000_000;
const beat: CadenceBeatSettings = {
  target: 172,
  mode: 'whole',
  sound: 'click',
  everyOther: false,
  volume: 'high',
};
const recording = (over: Partial<RecordingSession> = {}): RecordingSession => ({
  id: 'rec-1',
  activity: 'run',
  status: 'recording',
  startedAt: START,
  finishedAt: null,
  pausedAt: null,
  pausedMs: 0,
  seg: 0,
  savedEntryId: null,
  cadenceBeat: beat,
  ...over,
});

const settle = () => jest.advanceTimersByTimeAsync(0);
async function publish(session: RecordingSession | null): Promise<void> {
  mockSession = session;
  mockRecordingListeners.forEach((listener) => listener());
  await settle();
}
async function speaking(value: boolean): Promise<void> {
  mockSpeaking = value;
  mockCueListeners.forEach((listener) => listener());
  await settle();
}
const players = createAudioPlayer as jest.Mock;
const player = () =>
  players.mock.results[players.mock.results.length - 1].value;

describe('cadence beat', () => {
  beforeEach(async () => {
    jest.useFakeTimers({ now: START });
    await AsyncStorage.clear();
    players.mockClear();
    (setAudioModeAsync as jest.Mock).mockClear();
    __resetSoundsForTests();
    mockSession = null;
    mockSpeaking = false;
    initCadenceBeat();
    await settle();
  });

  afterEach(async () => {
    await resetCadenceBeatForTests();
    jest.useRealTimers();
  });

  it('makes no sound for a recording without a beat', async () => {
    await publish(recording({ cadenceBeat: undefined }));
    expect(players).not.toHaveBeenCalled();
    expect(setAudioModeAsync).not.toHaveBeenCalled();
  });

  it('repeats one prepared loop, in the background and over music', async () => {
    await publish(recording());
    await jest.advanceTimersByTimeAsync(10 * 60_000);
    expect(players).toHaveBeenCalledTimes(1);
    expect(player().loop).toBe(true);
    expect(player().volume).toBe(1);
    expect(player().play).toHaveBeenCalledTimes(1);
    expect(setAudioModeAsync).toHaveBeenCalledTimes(1);
    expect(setAudioModeAsync).toHaveBeenCalledWith({
      playsInSilentMode: true,
      interruptionMode: 'mixWithOthers',
      shouldPlayInBackground: true,
    });
  });

  it('never lowers the music, even with lowering for cues on', async () => {
    useAppPreferencesStore.getState().setDuckMusicDuringCues(true);
    await publish(recording());
    await jest.advanceTimersByTimeAsync(60_000);
    expect(setAudioModeAsync).not.toHaveBeenCalledWith(
      expect.objectContaining({ interruptionMode: 'duckOthers' })
    );
    useAppPreferencesStore.getState().setDuckMusicDuringCues(false);
  });

  it('keeps quiet while the phone speaks, without stopping the loop', async () => {
    await publish(recording());
    await speaking(true);
    expect(player().volume).toBe(0);
    expect(player().pause).not.toHaveBeenCalled();
    await speaking(false);
    expect(player().volume).toBe(1);
  });

  it('goes quiet after a minute and comes back four minutes later', async () => {
    await publish(recording({ cadenceBeat: { ...beat, mode: 'oneInFive' } }));
    expect(player().volume).toBe(1);
    await jest.advanceTimersByTimeAsync(61_000);
    expect(player().volume).toBe(0);
    await jest.advanceTimersByTimeAsync(4 * 60_000);
    expect(player().volume).toBe(1);
  });

  it('stops on a pause and carries on after it', async () => {
    await publish(recording());
    await publish(recording({ status: 'paused', pausedAt: START }));
    expect(player().pause).toHaveBeenCalledTimes(1);
    expect(player().volume).toBe(0);
    await publish(recording());
    expect(player().play).toHaveBeenCalledTimes(2);
    expect(player().volume).toBe(1);
  });

  it('is silent on a walk step', async () => {
    const plan = {
      style: 'runWalk' as const,
      steps: [
        { kind: 'work' as const, seconds: 60 },
        { kind: 'recovery' as const, seconds: 60 },
      ],
    };
    const at = (index: number) =>
      recording({
        intervals: {
          plan,
          cued: index,
          cursor: { index, startSeconds: 0, startMeters: 0 },
        },
      });
    await publish(at(0));
    expect(player().volume).toBe(1);
    await publish(at(1));
    expect(player().volume).toBe(0);
  });

  it('lets the player and the background audio go at Finish', async () => {
    await publish(recording());
    const used = player();
    await publish(recording({ status: 'finished', finishedAt: START + 1000 }));
    expect(used.remove).toHaveBeenCalled();
    expect(setAudioModeAsync).toHaveBeenLastCalledWith({
      playsInSilentMode: false,
      interruptionMode: 'mixWithOthers',
    });
  });

  it('does not try a player that cannot be made every second', async () => {
    players.mockImplementationOnce(() => {
      throw new Error('no audio');
    });
    await publish(recording());
    await jest.advanceTimersByTimeAsync(10_000);
    expect(players).toHaveBeenCalledTimes(1);
  });

  it('reports the averages with and without the beat, after a relaunch too', async () => {
    (getStepsBetween as jest.Mock).mockImplementation(
      async (from: number, to: number) =>
        ((to - from) / 60_000) * (from === START ? 172 : 164)
    );
    const oneInFive = { ...beat, mode: 'oneInFive' as const };
    await publish(recording({ cadenceBeat: oneInFive }));
    await jest.advanceTimersByTimeAsync(4 * 60_000);
    const finished = recording({
      cadenceBeat: oneInFive,
      status: 'finished',
      finishedAt: START + 4 * 60_000,
    });
    await publish(finished);
    await resetCadenceBeatForTests();
    await expect(getCadenceBeatResult(finished)).resolves.toEqual({
      target: 172,
      onAverage: 172,
      offAverage: 164,
    });
  });

  it('has nothing to report for a run without a beat', async () => {
    const plain = recording({ cadenceBeat: undefined });
    await publish(plain);
    await expect(getCadenceBeatResult(plain)).resolves.toBeNull();
  });
});
