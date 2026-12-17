import React from 'react';
import { render, screen } from '@testing-library/react-native';
import BodySignalsHistoryCard from '../../src/components/BodySignalsHistoryCard';
import { initializeI18n } from '../../src/localization/i18n';

let mockEnabled = true;
let mockScores: unknown;
const mockUseDailyScores = jest.fn();

jest.mock('../../src/hooks/useMobileFeatures', () => ({
  useMobileFeatures: () => ({
    isEnabled: (key: string) => key === 'bodySignals' && mockEnabled,
  }),
}));
jest.mock('../../src/hooks/useDailyScores', () => ({
  useDailyScores: (date: string | undefined, enabled: boolean) => {
    mockUseDailyScores(date, enabled);
    return { scores: mockScores, isLoading: false, isError: false };
  },
}));

const accuracy = {
  alerts: 2,
  followed: 1,
  windowNights: 90,
  recent: [
    {
      night: '2026-12-10',
      raised: ['restingHeartRate', 'hrv'],
      followed: true,
    },
    { night: '2026-12-15', raised: ['respiration', 'hrv'], followed: null },
  ],
};

describe('BodySignalsHistoryCard', () => {
  beforeAll(async () => {
    await initializeI18n();
  });

  beforeEach(() => {
    mockEnabled = true;
    mockScores = { bodySignals: { accuracy } };
    mockUseDailyScores.mockClear();
  });

  it('lists past alerts and the accuracy line', () => {
    render(<BodySignalsHistoryCard />);
    expect(screen.getByTestId('body-signals-history')).toBeTruthy();
    expect(screen.getByText('A symptom followed')).toBeTruthy();
    expect(screen.getByText('Still within 3 days')).toBeTruthy();
    expect(screen.getByText(/1 of 2 \(last 90 nights\)/)).toBeTruthy();
  });

  it('reads nothing while the feature is off', () => {
    mockEnabled = false;
    render(<BodySignalsHistoryCard />);
    expect(screen.queryByTestId('body-signals-history')).toBeNull();
    expect(mockUseDailyScores).toHaveBeenCalledWith(undefined, false);
  });

  it('shows nothing without past alerts', () => {
    mockScores = { bodySignals: { accuracy: { ...accuracy, recent: [] } } };
    render(<BodySignalsHistoryCard />);
    expect(screen.queryByTestId('body-signals-history')).toBeNull();
  });
});
