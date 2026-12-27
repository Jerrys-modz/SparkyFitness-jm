import React from 'react';
import { Alert, Linking, Platform } from 'react-native';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type {
  CalendarFeed,
  CalendarFeedSettingsResponse,
} from '@workspace/shared';
import CalendarLinkSettingsScreen from '../../src/screens/CalendarLinkSettingsScreen';
import { ApiError } from '../../src/services/api/errors';
import {
  createCalendarFeed,
  fetchCalendarFeed,
  removeCalendarFeed,
  updateCalendarFeed,
} from '../../src/services/api/calendarFeedApi';

jest.mock('../../src/services/api/calendarFeedApi');
jest.mock('../../src/hooks/useScreenHeader', () => ({
  useScreenHeader: () => null,
}));
jest.mock('../../src/hooks/useRefetchOnFocus', () => ({
  useRefetchOnFocus: jest.fn(),
}));
jest.mock('../../src/hooks/useServerConnection', () => ({
  useServerConnection: () => ({ isConnected: true }),
}));
jest.mock('../../src/services/nativeTabBarPreference', () => ({
  useNativeIOSHeadersActive: () => false,
}));
jest.mock('../../src/components/ActiveWorkoutBar', () => ({
  useActiveWorkoutBarPadding: () => 0,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../src/components/BottomSheetPicker', () => ({
  __esModule: true,
  default: () => null,
}));

const URL = 'https://fit.example.com/api/v2/calendar-feed/test-link.ics';
const feed: CalendarFeed = {
  include: 'both',
  hide_details: false,
  created_at: '2026-12-01T08:00:00Z',
  last_read_at: null,
  last_read_by: null,
};
const mockFetch = jest.mocked(fetchCalendarFeed);
const originalOS = Platform.OS;
let client: QueryClient;

const show = (settings: CalendarFeedSettingsResponse) => {
  mockFetch.mockResolvedValue(settings);
  jest
    .mocked(createCalendarFeed)
    .mockResolvedValue({ ...settings, feed, url: URL });
  jest
    .mocked(updateCalendarFeed)
    .mockResolvedValue({ ...settings, feed: { ...feed, hide_details: true } });
  jest
    .mocked(removeCalendarFeed)
    .mockResolvedValue({ ...settings, feed: null });
  renderScreen();
};

const renderScreen = () =>
  render(
    <QueryClientProvider client={client}>
      <CalendarLinkSettingsScreen
        navigation={{} as never}
        route={{ key: 'k', name: 'CalendarLinkSettings' } as never}
      />
    </QueryClientProvider>
  );

beforeEach(() => {
  jest.clearAllMocks();
  Platform.OS = 'ios';
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => {
  client.clear();
  Platform.OS = originalOS;
  jest.restoreAllMocks();
});

it("opens the phone's own calendar prompt for a new link", async () => {
  show({ feed: null, private_address: false });
  fireEvent.press(await screen.findByText('Create link'));
  fireEvent.press(await screen.findByText('Add to Apple Calendar'));
  expect(Linking.openURL).toHaveBeenCalledWith(
    'webcal://fit.example.com/api/v2/calendar-feed/test-link.ics'
  );
  // The link is a password: it never reaches the query cache.
  expect(JSON.stringify(client.getQueryData(['calendarFeed']))).not.toContain(
    'test-link'
  );
});

it('offers Google only when the server has a public address', async () => {
  Platform.OS = 'android';
  show({ feed: null, private_address: true });
  expect(
    await screen.findByText(/Google and Outlook on the web can never read/)
  ).toBeTruthy();
  fireEvent.press(screen.getByText('Create link'));
  await screen.findByText(URL);
  expect(screen.queryByText('Add to Google')).toBeNull();
  expect(screen.queryByText('Add to Apple Calendar')).toBeNull();
});

it('hides details and asks before removing the link', async () => {
  show({ feed, private_address: false });
  fireEvent(await screen.findByLabelText('Hide details'), 'valueChange', true);
  await waitFor(() =>
    expect(jest.mocked(updateCalendarFeed).mock.calls[0]?.[0]).toEqual({
      hide_details: true,
    })
  );
  fireEvent.press(await screen.findByText('Remove link'));
  expect(removeCalendarFeed).not.toHaveBeenCalled();
  const buttons = jest.mocked(Alert.alert).mock.calls[0]?.[2];
  await act(async () => buttons?.[1]?.onPress?.());
  expect(await screen.findByText('Create link')).toBeTruthy();
});

it('asks for an update on a server without calendar links', async () => {
  mockFetch.mockRejectedValue(new ApiError('Not found', 404));
  renderScreen();
  expect(
    await screen.findByText('Update your server to use a calendar link.')
  ).toBeTruthy();
});
