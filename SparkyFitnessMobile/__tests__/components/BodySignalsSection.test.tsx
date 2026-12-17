import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { BodySignalsResponse } from '@workspace/shared';
import BodySignalsSection from '../../src/components/BodySignalsSection';
import { initializeI18n } from '../../src/localization/i18n';

let mockEnabled = true;
const mockMarkFree = jest.fn();

jest.mock('../../src/hooks/useMobileFeatures', () => ({
  useMobileFeatures: () => ({
    isEnabled: (key: string) => key === 'bodySignals' && mockEnabled,
  }),
}));
jest.mock('../../src/hooks/useTemperatureUnit', () => ({
  useTemperatureUnit: () => 'celsius',
}));
jest.mock('../../src/hooks/useSymptoms', () => ({
  useSymptomActions: () => ({
    markFree: { mutate: mockMarkFree, isPending: false, isSuccess: false },
  }),
}));

const alert = (
  overrides: Partial<BodySignalsResponse> = {}
): BodySignalsResponse => ({
  level: 'unusual',
  night: '2026-11-02',
  signals: [
    {
      vital: 'restingHeartRate',
      source: 'Oura',
      current: 62,
      baseline: 55,
      change: 7,
      changePercent: 12.7,
      nights: 40,
      raised: true,
    },
    {
      vital: 'hrv',
      source: 'Oura',
      current: 40,
      baseline: 60,
      change: -20,
      changePercent: -33.3,
      nights: 40,
      raised: true,
    },
  ],
  learning: [],
  raisedCount: 2,
  nightsInARow: 1,
  explanations: [{ kind: 'alcohol', grams: 28 }],
  ...overrides,
});

beforeAll(async () => {
  await initializeI18n();
});

beforeEach(() => {
  mockEnabled = true;
  mockMarkFree.mockClear();
});

describe('BodySignalsSection', () => {
  it('shows the raised vitals, the explanation and the actions on an alert', () => {
    const onLog = jest.fn();
    render(
      <BodySignalsSection
        data={alert()}
        date="2026-11-02"
        onLogSymptoms={onLog}
      />
    );
    expect(screen.getByText('Different from your usual')).toBeTruthy();
    expect(screen.getByText('Resting heart rate +7 bpm')).toBeTruthy();
    expect(screen.getByText('HRV −33%')).toBeTruthy();
    expect(
      screen.getByText('• You logged 28 g of alcohol the evening before.')
    ).toBeTruthy();

    fireEvent.press(screen.getByTestId('body-signals-log-symptoms'));
    expect(onLog).toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('body-signals-feel-fine'));
    expect(mockMarkFree).toHaveBeenCalledWith('2026-11-02');
  });

  it('offers no actions on an ordinary night', () => {
    render(
      <BodySignalsSection
        data={alert({ level: 'normal', raisedCount: 0, explanations: [] })}
        date="2026-11-02"
        onLogSymptoms={jest.fn()}
      />
    );
    expect(screen.getByText('Like your usual')).toBeTruthy();
    expect(screen.queryByTestId('body-signals-feel-fine')).toBeNull();
    expect(screen.queryByTestId('body-signals-log-symptoms')).toBeNull();
  });

  it('renders nothing while the feature is off', () => {
    mockEnabled = false;
    render(<BodySignalsSection data={alert()} date="2026-11-02" />);
    expect(screen.queryByTestId('body-signals-section')).toBeNull();
  });
});
