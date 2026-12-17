import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import type { BodySignalsResponse } from '@workspace/shared';
import { BodySignalsHistoryCard } from '@/pages/Diary/BodySignalsAccuracy';

jest.mock('react-i18next', () =>
  jest.requireActual('@/tests/mocks/reactI18next')
);

let mockShown = true;
let mockActingOnBehalf = false;
let mockData: { bodySignals?: Partial<BodySignalsResponse> } | undefined;
const mockUseDailyScores = jest.fn();

jest.mock('@/hooks/Settings/useWebFeatures', () => ({
  useWebFeatures: () => ({
    isShown: (key: string) => key === 'bodySignals' && mockShown,
  }),
}));
jest.mock('@/contexts/PreferencesContext', () => ({
  usePreferences: () => ({
    timezone: 'UTC',
    formatDateInUserTimezone: (d: Date) => d.toDateString(),
  }),
}));
jest.mock('@/contexts/ActiveUserContext', () => ({
  useActiveUser: () => ({
    activeUserId: 'u1',
    isActingOnBehalf: mockActingOnBehalf,
  }),
}));
jest.mock('@/hooks/Reports/useReports', () => ({
  useDailyScores: (date: string, userId: string | null) => {
    mockUseDailyScores(date, userId);
    return { data: mockData };
  },
}));

const accuracy = {
  alerts: 2,
  followed: 1,
  windowNights: 90,
  recent: [
    {
      night: '2026-12-10',
      raised: ['restingHeartRate' as const, 'hrv' as const],
      followed: true,
    },
    {
      night: '2026-11-02',
      raised: ['respiration' as const, 'hrv' as const],
      followed: false,
    },
  ],
};

describe('BodySignalsHistoryCard', () => {
  beforeEach(() => {
    mockShown = true;
    mockActingOnBehalf = false;
    mockData = { bodySignals: { accuracy } };
    mockUseDailyScores.mockClear();
  });

  it('lists past alerts with the vitals that moved and what followed', () => {
    render(<BodySignalsHistoryCard />);
    expect(
      screen.getByText('Body signals before symptoms')
    ).toBeInTheDocument();
    expect(screen.getByText('Resting heart rate, HRV')).toBeInTheDocument();
    expect(screen.getByText('A symptom followed')).toBeInTheDocument();
    expect(screen.getByText('No symptom logged')).toBeInTheDocument();
    expect(screen.getByText(/1 of 2 \(last 90 nights\)/)).toBeInTheDocument();
  });

  it('reads nothing while acting for someone else', () => {
    mockActingOnBehalf = true;
    const { container } = render(<BodySignalsHistoryCard />);
    expect(container).toBeEmptyDOMElement();
    expect(mockUseDailyScores).toHaveBeenCalledWith(expect.any(String), null);
  });

  it('shows nothing while the feature is off', () => {
    mockShown = false;
    const { container } = render(<BodySignalsHistoryCard />);
    expect(container).toBeEmptyDOMElement();
  });
});
