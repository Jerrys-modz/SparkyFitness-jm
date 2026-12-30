import * as Speech from 'expo-speech';
import {
  isRecordingCueSpeaking,
  speakRecordingCue,
  stopRecordingCues,
} from '../../src/services/recordingCues';
import {
  __resetSpeechVoicesForTests,
  loadSpeechVoices,
} from '../../src/services/speechVoice';

jest.mock('../../src/services/LogService', () => ({
  addLog: jest.fn(),
}));
jest.mock('../../src/services/sounds', () => ({
  beginCueDucking: jest.fn(() => false),
  endCueDucking: jest.fn(),
  startRecordingCueSession: jest.fn(async () => undefined),
  stopRecordingCueSession: jest.fn(async () => undefined),
}));

const mockSpeak = Speech.speak as jest.MockedFunction<typeof Speech.speak>;

describe('recording cues', () => {
  beforeEach(() => {
    __resetSpeechVoicesForTests();
    mockSpeak.mockClear();
  });

  it('holds the first cue until the voices are read', async () => {
    speakRecordingCue('Kilometer 1');
    expect(mockSpeak).not.toHaveBeenCalled();
    await loadSpeechVoices();
    await Promise.resolve();
    expect(mockSpeak).toHaveBeenCalledTimes(1);
  });

  it('drops a cue still waiting for the voices when the session ends', async () => {
    speakRecordingCue('Kilometer 1');
    stopRecordingCues();
    await loadSpeechVoices();
    await Promise.resolve();
    expect(mockSpeak).not.toHaveBeenCalled();
  });

  it('speaks in the language the cue was written in when one is given', async () => {
    speakRecordingCue('Pausiert.', undefined, 'de-DE');
    await loadSpeechVoices();
    await Promise.resolve();
    expect(mockSpeak).toHaveBeenCalledWith(
      'Pausiert.',
      expect.objectContaining({ language: 'de-DE' })
    );
  });

  it('counts as speaking until its own end, not that of a cue it cut off', async () => {
    await loadSpeechVoices();
    speakRecordingCue('Kilometer 1');
    await Promise.resolve();
    speakRecordingCue('Paused');
    await Promise.resolve();
    expect(mockSpeak).toHaveBeenCalledTimes(2);
    const [first, second] = mockSpeak.mock.calls.map(([, options]) => options);
    expect(isRecordingCueSpeaking()).toBe(true);
    first?.onStopped?.();
    expect(isRecordingCueSpeaking()).toBe(true);
    second?.onDone?.();
    expect(isRecordingCueSpeaking()).toBe(false);
  });
});
