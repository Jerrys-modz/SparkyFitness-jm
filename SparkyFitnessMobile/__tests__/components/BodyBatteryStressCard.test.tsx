import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { BodyBatteryEvent, BodyBatteryStressDay } from '@workspace/shared';

import BodyBatteryStressCard, {
  BodyBatteryStressView,
} from '../../src/components/BodyBatteryStressCard';
import { useBodyBatteryStress } from '../../src/hooks/useBodyBatteryStress';
import { initializeI18n } from '../../src/localization/i18n';

jest.mock('../../src/hooks/useBodyBatteryStress', () => ({
  useBodyBatteryStress: jest.fn(),
}));
jest.mock('../../src/hooks/usePreferences', () => ({
  usePreferences: () => ({ preferences: undefined }),
}));

const day = (
  overrides: Partial<BodyBatteryStressDay> = {}
): BodyBatteryStressDay => ({
  bodyBattery: {
    source: 'garmin',
    latest: { value: 13, atMs: 0 },
    highest: 39,
    lowest: 5,
    charged: 34,
    drained: 26,
  },
  stress: {
    source: 'garmin',
    average: 46,
    highest: 95,
    bandSeconds: { rest: 19_500, low: 3600, medium: 1800, high: 60 },
  },
  points: [{ startMs: 0, bodyBattery: 13, stress: 46 }],
  events: [],
  ...overrides,
});
const event = (values: Partial<BodyBatteryEvent>): BodyBatteryEvent => ({
  id: 'night',
  kind: 'sleep',
  name: null,
  startMs: 0,
  endMs: 60_000,
  seconds: 31_680,
  change: 76,
  endsLater: false,
  ...values,
});
const view = (value: BodyBatteryStressDay) =>
  render(<BodyBatteryStressView day={value} formatClock={() => '21:00'} />);

beforeAll(async () => {
  await initializeI18n('en');
});

describe('BodyBatteryStressCard', () => {
  it('shows both measures, one chart and the time in each stress band', () => {
    view(day());
    expect(screen.getByLabelText('Body Battery: 13, Low')).toBeTruthy();
    expect(screen.getByText('At 21:00')).toBeTruthy();
    expect(screen.getByText('+34 / -26')).toBeTruthy();
    expect(screen.getByLabelText('Stress: 46, Low')).toBeTruthy();
    expect(screen.getByText('Max 95')).toBeTruthy();
    expect(screen.getByText('Rest 5h 25m')).toBeTruthy();
    expect(screen.getAllByTestId('body-battery-stress-chart')).toHaveLength(1);
  });

  it('lists what charged and drained it, without the coming night', () => {
    view(
      day({
        events: [
          event({}),
          event({ id: 'run', kind: 'workout', name: 'Easy run', change: -12 }),
          event({ id: 'nap', kind: 'nap', change: null, seconds: 1920 }),
          event({ id: 'tonight', change: 60, endsLater: true }),
        ],
      })
    );
    expect(screen.getAllByText('Sleep')).toHaveLength(1);
    expect(screen.getByText('+76')).toBeTruthy();
    expect(screen.getByText('Easy run')).toBeTruthy();
    expect(screen.getByText('-12')).toBeTruthy();
    expect(screen.getByText('Nap')).toBeTruthy();
    expect(screen.queryByText('+60')).toBeNull();
  });

  it('draws the shapes and hours once it knows its width', () => {
    view(day({ events: [event({})] }));
    expect(screen.queryByTestId('skia-canvas')).toBeNull();
    fireEvent(screen.getByTestId('body-battery-stress-chart'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 160 } },
    });
    expect(
      screen.getByTestId('skia-canvas', { includeHiddenElements: true })
    ).toBeTruthy();
    expect(screen.getAllByText('21:00')).toHaveLength(3);
  });

  it('says it is the peak, with no chart, when only totals were sent', () => {
    const base = day();
    view(
      day({
        bodyBattery: { ...base.bodyBattery!, latest: null },
        stress: null,
        points: [],
      })
    );
    expect(screen.getByLabelText('Body Battery: 39, Moderate')).toBeTruthy();
    expect(screen.getByText("The day's peak")).toBeTruthy();
    expect(screen.queryByText('Stress')).toBeNull();
    expect(screen.queryByTestId('body-battery-stress-chart')).toBeNull();
  });

  it('draws nothing on a day without either', () => {
    jest
      .mocked(useBodyBatteryStress)
      .mockReturnValue({ day: null, timeZone: 'UTC' });
    render(<BodyBatteryStressCard />);
    expect(screen.queryByTestId('body-battery-stress-card')).toBeNull();
  });
});
