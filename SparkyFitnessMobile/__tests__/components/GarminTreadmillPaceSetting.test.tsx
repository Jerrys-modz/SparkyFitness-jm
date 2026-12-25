import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';

import GarminTreadmillPaceSetting from '../../src/components/GarminTreadmillPaceSetting';
import {
  fetchGarminTreadmillPace,
  fetchPastTreadmillRuns,
  fixPastTreadmillRuns,
  saveGarminTreadmillPace,
} from '../../src/services/api/garminApi';

let mockLinked = true;
jest.mock('../../src/hooks/useGarminWorkoutPush', () => ({
  useGarminLinked: () => mockLinked,
}));
jest.mock('../../src/services/api/garminApi', () => ({
  fetchGarminTreadmillPace: jest.fn(),
  fetchPastTreadmillRuns: jest.fn(),
  fixPastTreadmillRuns: jest.fn(),
  saveGarminTreadmillPace: jest.fn(),
}));

const mockFetch = jest.mocked(fetchGarminTreadmillPace);
const mockPast = jest.mocked(fetchPastTreadmillRuns);
const mockFix = jest.mocked(fixPastTreadmillRuns);
const mockSave = jest.mocked(saveGarminTreadmillPace);

let client: QueryClient;
const renderSetting = () =>
  render(
    <QueryClientProvider client={client}>
      <GarminTreadmillPaceSetting unit="km" unitLabel="km" />
    </QueryClientProvider>
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockLinked = true;
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  mockFetch.mockResolvedValue({ secPerKm: 360 });
  mockPast.mockResolvedValue({ runs: [] });
  mockFix.mockResolvedValue({ fixed: 1 });
  mockSave.mockImplementation(async (secPerKm) => ({ secPerKm }));
});
afterEach(() => client.clear());

it('stays out of the way without Garmin', () => {
  mockLinked = false;
  renderSetting();
  expect(screen.queryByTestId('garmin-treadmill-pace')).toBeNull();
  expect(mockFetch).not.toHaveBeenCalled();
});

it('shows the saved pace and saves a new one', async () => {
  renderSetting();
  const field = await screen.findByLabelText('Belt pace');
  expect(field.props.value).toBe('6:00');
  fireEvent.changeText(field, '5:30');
  fireEvent.press(screen.getByText('Save'));
  await waitFor(() => expect(mockSave.mock.calls[0]?.[0]).toBe(330));
  await waitFor(() =>
    expect(screen.getByLabelText('Belt pace').props.value).toBe('5:30')
  );
});

it('refuses text that is not a pace', async () => {
  renderSetting();
  fireEvent.changeText(await screen.findByLabelText('Belt pace'), '5:80');
  expect(screen.getByText(/Enter a pace as minutes/)).toBeTruthy();
  fireEvent.press(screen.getByText('Save'));
  expect(mockSave).not.toHaveBeenCalled();
});

it('offers no fix when no past run would change', async () => {
  renderSetting();
  await screen.findByLabelText('Belt pace');
  await waitFor(() => expect(mockPast).toHaveBeenCalled());
  expect(screen.queryByText(/Fix past treadmill runs/)).toBeNull();
});

it('shows past runs before and after, and fixes only the chosen ones', async () => {
  mockPast.mockResolvedValue({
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
  });
  renderSetting();
  fireEvent.press(await screen.findByText('Fix past treadmill runs (2)'));
  expect(screen.getByText('5:30 → 6:00 /km · 4.00 km')).toBeTruthy();
  expect(screen.getByText('– → 6:00 /km · 5.00 → 4.50 km')).toBeTruthy();
  expect(mockFix).not.toHaveBeenCalled();

  fireEvent(screen.getByLabelText(/Saturday run/), 'valueChange', false);
  fireEvent.press(screen.getByText('Fix 1 run(s)'));
  await waitFor(() =>
    expect(mockFix.mock.calls[0]?.[0]).toEqual({
      entryIds: ['a'],
      secPerKm: 360,
    })
  );
  await waitFor(() =>
    expect(screen.queryByTestId('past-treadmill-runs')).toBeNull()
  );
});
