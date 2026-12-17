import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import type { BodySignalsResponse } from '@workspace/shared';
import { BodySignalsPanel } from '@/pages/Diary/BodySignalsPanel';

jest.mock('react-i18next', () =>
  jest.requireActual('@/tests/mocks/reactI18next')
);

let mockShown = true;
let mockTemperatureUnit = 'celsius';
const mockMarkFine = jest.fn();

jest.mock('@/hooks/Settings/useWebFeatures', () => ({
  useWebFeatures: () => ({
    isShown: (key: string) => key === 'bodySignals' && mockShown,
  }),
}));
jest.mock('@/contexts/PreferencesContext', () => ({
  usePreferences: () => ({ temperatureUnit: mockTemperatureUnit }),
}));
jest.mock('@/hooks/useSymptoms', () => ({
  useMarkSymptomFreeMutation: () => ({
    mutate: mockMarkFine,
    isPending: false,
    isSuccess: false,
  }),
}));

const unusual: BodySignalsResponse = {
  level: 'unusual',
  night: '2026-12-16',
  signals: [
    {
      vital: 'restingHeartRate',
      source: 'garmin',
      current: 62,
      baseline: 55,
      change: 7,
      changePercent: 12.7,
      nights: 30,
      raised: true,
    },
    {
      vital: 'hrv',
      source: 'garmin',
      current: 44,
      baseline: 60,
      change: -16,
      changePercent: -26.7,
      nights: 30,
      raised: true,
    },
    {
      vital: 'skinTemperature',
      source: 'Oura:deviation',
      current: 0.4,
      baseline: 0,
      change: 0.4,
      changePercent: null,
      nights: 30,
      raised: false,
    },
  ],
  learning: [],
  raisedCount: 2,
  nightsInARow: 1,
  explanations: [{ kind: 'alcohol', grams: 28 }],
};

const renderPanel = (data: BodySignalsResponse) =>
  render(
    <MemoryRouter>
      <BodySignalsPanel data={data} date="2026-12-16" />
    </MemoryRouter>
  );

describe('BodySignalsPanel', () => {
  beforeEach(() => {
    mockShown = true;
    mockTemperatureUnit = 'celsius';
    mockMarkFine.mockClear();
  });

  it('shows nothing while the feature is off', () => {
    mockShown = false;
    const { container } = renderPanel(unusual);
    expect(container).toBeEmptyDOMElement();
  });

  it('names what moved, what was logged, and never diagnoses', () => {
    renderPanel(unusual);
    expect(screen.getByText('Different from your usual')).toBeInTheDocument();
    expect(screen.getByText('Resting heart rate +7 bpm')).toBeInTheDocument();
    expect(screen.getByText('HRV −27%')).toBeInTheDocument();
    expect(screen.getByText('Skin temperature +0.4 °C')).toBeInTheDocument();
    expect(
      screen.getByText('You logged 28 g of alcohol the evening before.')
    ).toBeInTheDocument();
    expect(screen.getByText(/not a diagnosis/)).toBeInTheDocument();
  });

  it('shows a temperature change in Fahrenheit for a Fahrenheit account', () => {
    mockTemperatureUnit = 'fahrenheit';
    renderPanel(unusual);
    expect(screen.getByText('Skin temperature +0.7 °F')).toBeInTheDocument();
  });

  it('links to the symptom log and marks the day symptom-free', () => {
    renderPanel(unusual);
    expect(
      screen.getByRole('link', { name: /Log how you feel/ })
    ).toHaveAttribute('href', '/checkin?tab=symptoms');
    fireEvent.click(screen.getByRole('button', { name: /I feel fine/ }));
    expect(mockMarkFine).toHaveBeenCalledWith('2026-12-16');
  });

  it('offers no actions on an ordinary night', () => {
    renderPanel({
      ...unusual,
      level: 'normal',
      raisedCount: 0,
      explanations: [],
      signals: unusual.signals.map((s) => ({ ...s, raised: false })),
    });
    expect(screen.getByText('Like your usual')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says how often past alerts were followed by symptoms', () => {
    renderPanel({
      ...unusual,
      accuracy: { alerts: 4, followed: 3, windowNights: 90, recent: [] },
    });
    expect(
      screen.getByText(
        'Past alerts followed by a symptom you logged within 3 days: 3 of 4 (last 90 nights).'
      )
    ).toBeInTheDocument();
  });
});
