import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import type {
  ExerciseActivityQueryItem,
  RunFormAnalysis,
  RunFormResult,
} from '@workspace/shared';
import RunVideoScreen from '../../src/screens/RunVideoScreen';
import { initializeI18n } from '../../src/localization/i18n';
import { recentRuns } from '../../src/utils/runVideo';

const mockRead = jest.fn();
const mockAnalyze = jest.fn();
const mockDelete = jest.fn();
let mockWatch: Record<string, unknown>;

jest.mock('@workspace/shared', () => ({
  ...jest.requireActual('@workspace/shared'),
  analyzeRunningForm: (...args: unknown[]) => mockAnalyze(...args),
}));
jest.mock('../../modules/pose-tracking', () => ({
  poseTracking: {
    addListener: () => ({ remove: jest.fn() }),
    cancelAnalysis: jest.fn(),
    analyzeRunVideo: (...args: unknown[]) => mockRead(...args),
  },
  toPoseFrame: (frame: { timeMs: number }) => ({
    timeMs: frame.timeMs,
    landmarks: [],
  }),
}));
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(),
  UIImagePickerPreferredAssetRepresentationMode: { Current: 'current' },
}));
const mockPlayer = { currentTime: 0, pause: jest.fn(), play: jest.fn() };
jest.mock('expo-video', () => ({
  useVideoPlayer: () => mockPlayer,
  VideoView: 'VideoView',
}));
jest.mock('../../src/services/repRecordingHolder', () => ({
  deleteVideoCopy: (...args: unknown[]) => mockDelete(...args),
}));
jest.mock('../../src/components/ActiveWorkoutBar', () => ({
  useActiveWorkoutBarPadding: () => 0,
}));
jest.mock('../../src/hooks/useScreenHeader', () => ({
  useScreenHeader: () => null,
}));
jest.mock('../../src/hooks/useBodyHeightCm', () => ({
  useBodyHeightCm: () => 180,
}));
jest.mock('../../src/hooks/usePreferences', () => ({
  usePreferences: () => ({ preferences: undefined }),
}));
jest.mock('../../src/hooks/useRunWatchNumbers', () => ({
  useRunWatchNumbers: () => mockWatch,
}));

const RESULT: RunFormResult = {
  side: 'right',
  strides: 9,
  cadence: 160,
  cadencePlausible: true,
  trunkLean: 6,
  bounce: 0.1,
  bounceCm: 8.8,
  pictureRate: 120,
  landing: { shinAngle: 14, kneeBend: 20, footStrike: 'heel' },
  landings: [
    { timeMs: 500, shinAngle: 13, kneeBend: 20 },
    { timeMs: 1250, shinAngle: 15, kneeBend: 21 },
  ],
  focus: 'shorter_steps',
  targetCadence: 168,
};
const found = (change: Partial<RunFormResult> = {}): RunFormAnalysis => ({
  ok: true,
  result: { ...RESULT, ...change },
});

const choose = async () => {
  const view = render(<RunVideoScreen />);
  fireEvent.press(screen.getByText('Choose a video'));
  await screen.findByText('Choose another video');
  return view;
};

beforeAll(async () => {
  await initializeI18n();
});

beforeEach(() => {
  jest.clearAllMocks();
  mockPlayer.currentTime = 0;
  mockWatch = {
    runs: [],
    runId: null,
    setRunId: jest.fn(),
    watch: null,
    distanceUnit: 'km',
    nothingMeasured: false,
    isError: false,
  };
  (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///cache/run.mov' }],
  });
  mockRead.mockResolvedValue({
    frames: [
      { timeMs: 0, aspectRatio: 1.78 },
      { timeMs: 2000, aspectRatio: 1.78 },
    ],
    durationMs: 2000,
  });
  mockAnalyze.mockReturnValue(found());
});

it('reads up to 120 pictures a second and shows what to try', async () => {
  await choose();
  expect(mockRead).toHaveBeenCalledWith('file:///cache/run.mov', 120, 1500);
  expect(screen.getByText(/about 168 spm/)).toBeTruthy();
  expect(screen.getByText('Heel first')).toBeTruthy();
  // Without a watch its column is left out, not filled with zeros.
  expect(screen.queryByText('Run average')).toBeNull();
  expect(screen.queryByTestId('run-video-contact')).toBeNull();
});

it('puts the watch numbers next to the video', async () => {
  mockWatch.watch = {
    cadence: 182,
    groundContactMs: 305,
    bounceCm: 9.1,
    strideLengthCm: null,
  };
  await choose();
  expect(screen.getByText('Run average')).toBeTruthy();
  expect(screen.getByText('305 ms')).toBeTruthy();
  expect(screen.getByText('9.1 cm')).toBeTruthy();
  expect(screen.getByText(/differs from the run average/)).toBeTruthy();
  expect(screen.queryByTestId('run-video-stride')).toBeNull();
});

it('steps through the landings', async () => {
  await choose();
  fireEvent.press(screen.getByText('Next landing'));
  expect(mockPlayer.currentTime).toBe(0.5);
  fireEvent.press(screen.getByText('Next landing'));
  expect(mockPlayer.currentTime).toBe(1.25);
  expect(screen.getByText('Landing 2 of 2 · shin 15°')).toBeTruthy();
});

it('guesses slow motion and lets the person change it', async () => {
  mockAnalyze.mockImplementation(
    (_frames: unknown, { slowdown = 1 }: { slowdown?: number }) =>
      found({ cadence: 20 * slowdown, cadencePlausible: slowdown === 8 })
  );
  await choose();
  expect(screen.getByText(/This looks like slow motion/)).toBeTruthy();
  expect(screen.getByText('160 spm')).toBeTruthy();
  fireEvent.press(screen.getByText('Normal'));
  expect(screen.getByText(/Nobody runs at this cadence/)).toBeTruthy();
  expect(screen.queryByText('One thing to try')).toBeNull();
});

it('never says all is fine when the landing was not seen', async () => {
  mockAnalyze.mockReturnValue(
    found({ landing: null, landings: [], focus: null, targetCadence: null })
  );
  await choose();
  expect(screen.getByText(/only part of the picture/)).toBeTruthy();
  expect(screen.queryByText(/Nothing stands out/)).toBeNull();
  expect(screen.queryByText('Next landing')).toBeNull();
});

it('says what is wrong with a video it cannot use', async () => {
  mockAnalyze.mockReturnValue({ ok: false, problem: 'not_from_side' });
  await choose();
  expect(screen.getByText(/Film straight from the side/)).toBeTruthy();
});

it('deletes its copy of the video when reading fails and on leaving', async () => {
  mockRead.mockRejectedValueOnce(new Error('broken'));
  const view = render(<RunVideoScreen />);
  fireEvent.press(screen.getByText('Choose a video'));
  await screen.findByText('That video could not be read.');
  expect(mockDelete).toHaveBeenCalledWith('file:///cache/run.mov');
  mockDelete.mockClear();

  fireEvent.press(screen.getByText('Choose a video'));
  await screen.findByText('Choose another video');
  expect(mockDelete).not.toHaveBeenCalledWith('file:///cache/run.mov');
  view.unmount();
  expect(mockDelete).toHaveBeenCalledWith('file:///cache/run.mov');
});

it('offers only runs, newest first', () => {
  const session = (id: string, exerciseName: string, entryDate: string) =>
    ({
      id,
      exerciseName,
      entryDate,
      entryTime: null,
      category: 'cardio',
    }) as ExerciseActivityQueryItem;
  expect(
    recentRuns([
      session('a', 'Running', '2026-12-28'),
      session('b', 'Cycling', '2026-12-31'),
      session('c', 'Treadmill Running', '2026-12-30'),
    ]).map(({ id }) => id)
  ).toEqual(['c', 'a']);
});
