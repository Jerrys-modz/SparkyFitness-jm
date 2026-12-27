import { render, screen } from '@testing-library/react';
import type { HealthAgeResponse } from '@workspace/shared';
import HealthAgeCard from '@/pages/Reports/HealthAgeCard';
import { useHealthAge } from '@/hooks/Reports/useHealthAge';

jest.mock('@/hooks/Reports/useHealthAge', () => ({
  useHealthAge: jest.fn(),
}));
jest.mock('@/contexts/PreferencesContext', () => ({
  usePreferences: () => ({
    formatDateInUserTimezone: () => 'Dec 20',
  }),
}));

const response = (
  changes: Partial<HealthAgeResponse> = {}
): HealthAgeResponse => ({
  status: 'ok',
  asOf: '2026-12-20',
  age: 30,
  healthAge: 26.1,
  difference: -3.9,
  sexAveraged: false,
  exerciseFromWorkouts: false,
  missing: [],
  nextStep: null,
  history: [],
  parts: [
    {
      id: 'vo2Max',
      value: 46,
      typical: 37.1,
      years: -2.86,
      reason: null,
      days: 30,
    },
    {
      id: 'ldl',
      value: null,
      typical: 100,
      years: null,
      reason: 'noData',
      days: 0,
    },
  ],
  ...changes,
});

const show = (data: HealthAgeResponse) => {
  jest.mocked(useHealthAge).mockReturnValue({
    data,
    isError: false,
  } as ReturnType<typeof useHealthAge>);
  render(<HealthAgeCard />);
};

describe('HealthAgeCard', () => {
  it('shows the number, every part and that it is not medical', () => {
    show(response());
    expect(screen.getByTestId('health-age-value').textContent).toBe('26.1');
    expect(screen.getByTestId('health-age').textContent).toContain(
      'A comparison with typical people, not a medical result.'
    );
    expect(screen.getByTestId('health-age-part-ldl').textContent).toContain(
      'Not counted: no data'
    );
  });

  it('shows no number while something required is missing', () => {
    show(
      response({
        status: 'missing',
        healthAge: null,
        difference: null,
        missing: ['vo2Max'],
        parts: [],
      })
    );
    expect(screen.queryByTestId('health-age-value')).toBeNull();
    expect(screen.getByTestId('health-age-empty').textContent).toContain(
      'VO₂ max'
    );
  });
});
