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
  saveGarminTreadmillPace,
} from '../../src/services/api/garminApi';

let mockLinked = true;
jest.mock('../../src/hooks/useGarminWorkoutPush', () => ({
  useGarminLinked: () => mockLinked,
}));
jest.mock('../../src/services/api/garminApi', () => ({
  fetchGarminTreadmillPace: jest.fn(),
  saveGarminTreadmillPace: jest.fn(),
}));

const mockFetch = jest.mocked(fetchGarminTreadmillPace);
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
