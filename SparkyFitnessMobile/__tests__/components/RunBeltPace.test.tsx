import React from 'react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import RunBeltPace from '../../src/components/RunBeltPace';
import {
  fetchRunTreadmillPace,
  saveRunTreadmillPace,
} from '../../src/services/api/garminApi';

jest.mock('../../src/services/api/garminApi', () => ({
  fetchRunTreadmillPace: jest.fn(),
  saveRunTreadmillPace: jest.fn(),
}));

const mockFetch = jest.mocked(fetchRunTreadmillPace);
const mockSave = jest.mocked(saveRunTreadmillPace);

let queryClient: QueryClient;
const show = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <RunBeltPace entryId="a" unit="km" />
    </QueryClientProvider>
  );

beforeEach(() => {
  jest.clearAllMocks();
  queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity } },
  });
  mockFetch.mockResolvedValue({ available: true, secPerKm: 360 });
});
afterEach(() => queryClient.clear());

it('shows nothing for an activity that cannot have a belt pace', async () => {
  mockFetch.mockResolvedValue({ available: false, secPerKm: null });
  show();
  await waitFor(() => expect(mockFetch).toHaveBeenCalled());
  expect(screen.queryByTestId('run-belt-pace')).toBeNull();
});

it('saves another pace for this run', async () => {
  mockSave.mockResolvedValue({ available: true, secPerKm: 450 });
  show();
  fireEvent.changeText(
    await screen.findByLabelText('Belt pace of this run'),
    '7:30'
  );
  fireEvent.press(screen.getByText('Save'));
  await waitFor(() => expect(mockSave).toHaveBeenCalledWith('a', 450));
});

it('says so when the pace does not fit the run', async () => {
  mockSave.mockRejectedValue(new Error('422'));
  show();
  fireEvent.changeText(
    await screen.findByLabelText('Belt pace of this run'),
    '3:00'
  );
  fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText(/Could not use this pace/)).toBeTruthy();
});
