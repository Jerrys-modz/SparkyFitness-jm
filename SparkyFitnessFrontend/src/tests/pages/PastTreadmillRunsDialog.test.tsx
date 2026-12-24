import { fireEvent, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { renderWithClient } from '@/tests/test-utils';
import { PastTreadmillRunsDialog } from '@/pages/Settings/PastTreadmillRunsDialog';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback: string, options?: { count?: number }) =>
      fallback.replace('{{count}}', String(options?.count)),
  }),
}));
jest.mock('@/contexts/PreferencesContext', () => ({
  usePreferences: () => ({
    formatDate: (day: string) => day,
    convertDistance: (value: number) => value,
  }),
}));

const mockRuns = jest.fn();
const mockFix = jest.fn();
jest.mock('@/hooks/Settings/useGarminTreadmillPace', () => ({
  usePastTreadmillRuns: () => mockRuns(),
  useFixPastTreadmillRunsMutation: () => ({
    mutate: mockFix,
    isPending: false,
  }),
}));

const show = () =>
  renderWithClient(<PastTreadmillRunsDialog secPerKm={360} unit="km" />);

beforeEach(() => {
  jest.clearAllMocks();
  mockRuns.mockReturnValue({
    data: {
      runs: [
        {
          entryId: 'a',
          day: '2026-01-05',
          name: 'Monday run',
          paceBefore: 330,
          paceAfter: 360,
          distanceKmBefore: 4,
          distanceKmAfter: 4,
        },
        {
          entryId: 'b',
          day: '2026-01-03',
          name: 'Saturday run',
          paceBefore: null,
          paceAfter: 360,
          distanceKmBefore: 5,
          distanceKmAfter: 4.5,
        },
      ],
    },
  });
});

it('shows nothing when no past run would change', () => {
  mockRuns.mockReturnValue({ data: { runs: [] } });
  const { container } = show();
  expect(container).toBeEmptyDOMElement();
});

it('shows each run before and after, and fixes only the ticked ones', () => {
  show();
  fireEvent.click(
    screen.getByRole('button', { name: 'Fix past treadmill runs (2)' })
  );
  expect(screen.getByText(/5:30 → 6:00 \/km · 4.00 km/)).toBeInTheDocument();
  expect(
    screen.getByText(/– → 6:00 \/km · 5.00 → 4.50 km/)
  ).toBeInTheDocument();
  expect(mockFix).not.toHaveBeenCalled();

  fireEvent.click(screen.getByLabelText(/Saturday run/));
  fireEvent.click(screen.getByRole('button', { name: 'Fix 1 run(s)' }));
  expect(mockFix.mock.calls[0][0]).toEqual({ entryIds: ['a'], secPerKm: 360 });
});
