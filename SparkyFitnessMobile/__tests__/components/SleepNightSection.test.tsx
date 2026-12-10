import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { SleepNightResponse } from '@workspace/shared';

import SleepNightSection from '../../src/components/SleepNightSection';
import { CHART_TOUCH_LONG_PRESS_DELAY_MS } from '../../src/components/ChartTouchOverlay';
import { useFitnessFatigue } from '../../src/hooks/useFitnessFatigue';
import { useSleepNight } from '../../src/hooks/useSleepNight';
import { initializeI18n } from '../../src/localization/i18n';
import { wordDeviceCode } from '../../src/utils/sleepNight';

/** The Skia plot is a stub that still hands the render prop a real layout. */
jest.mock('victory-native', () => {
  const ReactModule = require('react');
  const { View } = require('react-native');
  return {
    CartesianChart: ({
      children,
      data,
    }: {
      children: (arg: unknown) => React.ReactNode;
      data: { x: number; value: number }[];
    }) => {
      const points = data.map((point, index) => ({
        x: 10 + index * 20,
        y: 0,
        xValue: point.x,
        yValue: point.value,
      }));
      return ReactModule.createElement(
        View,
        null,
        children({
          points: { value: points },
          chartBounds: {
            left: 0,
            right: 20 * data.length,
            top: 0,
            bottom: 100,
          },
        })
      );
    },
    Line: () => null,
    Scatter: () => null,
  };
});
jest.mock('@shopify/react-native-skia', () => ({
  matchFont: jest.fn(() => null),
}));
jest.mock('uniwind', () => ({
  useCSSVariable: (keys: string | string[]) =>
    Array.isArray(keys) ? keys.map(() => '#111827') : '#111827',
}));
jest.mock('../../src/hooks/useSleepNight', () => ({
  useSleepNight: jest.fn(),
}));
jest.mock('../../src/hooks/useFitnessFatigue', () => ({
  useFitnessFatigue: jest.fn(),
}));
jest.mock('../../src/hooks/usePreferences', () => ({
  usePreferences: () => ({ preferences: { time_format: 'HH:mm' } }),
}));

const night = (
  overrides: Partial<SleepNightResponse> = {}
): SleepNightResponse => ({
  entry_id: 'sleep-1',
  source: 'garmin',
  bedtime: '2026-12-09T03:00:00.000Z',
  wake_time: '2026-12-09T11:00:00.000Z',
  details: {
    score_breakdown: {
      overall: { value: 93, qualifier: 'EXCELLENT' },
      deepPercentage: {
        value: 22,
        qualifier: 'GOOD',
        optimal_start: 16,
        optimal_end: 33,
      },
      stress: { qualifier: 'FAIR' },
    },
    score_feedback: 'POSITIVE_LONG_AND_DEEP',
    sleep_need: {
      baseline: 480,
      actual: 500,
      trainingFeedback: 'INCREASED',
    },
    nap_seconds: 1200,
    breathing_disruption_severity: 'LOW',
    skin_temp_deviation_c: 0.5,
  },
  series: {
    heart_rate: [
      { t: '2026-12-09T04:00:00.000Z', v: 55 },
      { t: '2026-12-09T05:00:00.000Z', v: 50 },
    ],
    hrv: [
      { t: '2026-12-09T04:00:00.000Z', v: 40 },
      { t: '2026-12-09T05:00:00.000Z', v: 48 },
    ],
    stress: [],
    body_battery: [],
    respiration: [],
    spo2: [],
    movement: [],
    restless: [],
    breathing_disruption: [],
  },
  ...overrides,
});

const renderSection = (
  props: Partial<React.ComponentProps<typeof SleepNightSection>> = {}
) =>
  render(
    <SleepNightSection
      entryId="sleep-1"
      entryDate="2026-12-09"
      zone={{ kind: 'offset', minutes: 0 }}
      isMainSleep
      showSkinTemperature
      temperatureUnit="fahrenheit"
      {...props}
    />
  );

describe('SleepNightSection', () => {
  beforeAll(async () => {
    await initializeI18n('en');
  });

  beforeEach(() => {
    jest.mocked(useSleepNight).mockReturnValue({
      night: night(),
      isLoading: false,
      isError: false,
    });
    jest.mocked(useFitnessFatigue).mockReturnValue({
      data: {
        fitnessFatigue: {
          points: [
            {
              day: '2026-12-08',
              load: 87,
              fitness: 40,
              fatigue: 50,
              form: -10,
            },
          ],
          today: null,
          status: 'neutral',
        },
      } as never,
      isLoading: false,
      isError: false,
    });
  });

  it('words the score breakdown, sleep need and the rest of the night', () => {
    renderSection();
    expect(screen.getByTestId('sleep-night-feedback')).toHaveTextContent(
      'Long and deep'
    );
    expect(
      screen.getByTestId('sleep-night-part-deepPercentage')
    ).toHaveTextContent('Deep sleep22% (usual 16–33%) · Good');
    expect(screen.getByTestId('sleep-night-part-stress')).toHaveTextContent(
      'StressFair'
    );
    expect(screen.queryByTestId('sleep-night-part-overall')).toBeNull();
    expect(screen.getByTestId('sleep-night-need')).toHaveTextContent(
      /\(usual /
    );
    expect(screen.getByText('Increased')).toBeTruthy();
    expect(screen.getByTestId('sleep-night-breathing')).toHaveTextContent(
      /Low$/
    );
    expect(screen.getByTestId('sleep-night-skin-temp')).toHaveTextContent(
      /\+0\.9 °F$/
    );
    expect(screen.getByTestId('sleep-night-training-load')).toHaveTextContent(
      /87$/
    );
  });

  it('leaves skin temperature to the biometrics card when it has one', () => {
    renderSection({ showSkinTemperature: false });
    expect(screen.queryByTestId('sleep-night-skin-temp')).toBeNull();
  });

  it('shows nothing for a night without details or series', () => {
    const empty = night({ details: null });
    empty.series.heart_rate = [];
    empty.series.hrv = [];
    jest.mocked(useSleepNight).mockReturnValue({
      night: empty,
      isLoading: false,
      isError: false,
    });
    renderSection();
    expect(screen.queryByTestId('sleep-night-details')).toBeNull();
    expect(screen.queryByTestId('sleep-night-charts')).toBeNull();
  });

  it('draws only series with readings, and holding one reads the others at that time', () => {
    jest.useFakeTimers();
    try {
      renderSection();
      expect(screen.getByTestId('sleep-night-chart-heart_rate')).toBeTruthy();
      expect(screen.queryByTestId('sleep-night-chart-stress')).toBeNull();

      fireEvent(
        screen.getByTestId('sleep-night-chart-heart_rate-touch'),
        'touchStart',
        {
          nativeEvent: {
            touches: [{ locationX: 30, locationY: 50 }],
            locationX: 30,
            locationY: 50,
          },
        }
      );
      act(() => {
        jest.advanceTimersByTime(CHART_TOUCH_LONG_PRESS_DELAY_MS);
      });

      expect(
        screen.getByTestId('sleep-night-chart-heart_rate-caption')
      ).toHaveTextContent('50 bpm · 05:00');
      expect(
        screen.getByTestId('sleep-night-chart-hrv-caption')
      ).toHaveTextContent('48 ms · 05:00');
      expect(screen.getByTestId('sleep-night-chart-hrv-marker')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('wordDeviceCode', () => {
  it('drops the tone prefix and words the code', () => {
    expect(wordDeviceCode('NEGATIVE_SHORT_AND_POOR_QUALITY')).toBe(
      'Short and poor quality'
    );
    expect(wordDeviceCode('NO_CHANGE')).toBe('No change');
    expect(wordDeviceCode(undefined)).toBeNull();
    expect(wordDeviceCode('  ')).toBeNull();
  });
});
