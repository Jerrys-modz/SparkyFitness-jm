import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type {
  CalendarFeed,
  CalendarFeedSettingsResponse,
} from '@workspace/shared';
import { Accordion } from '@/components/ui/accordion';
import { CalendarLinkSettings } from '@/pages/Settings/CalendarLinkSettings';

jest.mock('react-i18next', () =>
  jest.requireActual('@/tests/mocks/reactI18next')
);
const apiCall = jest.fn();
jest.mock('@/api/api', () => ({
  apiCall: (...args: unknown[]) => apiCall(...args),
}));

const PATH = '/v2/calendar-feed-settings';
const URL = 'https://fit.example.com/api/v2/calendar-feed/test-link.ics';
const feed: CalendarFeed = {
  include: 'both',
  hide_details: false,
  created_at: '2026-12-01T08:00:00Z',
  last_read_at: null,
  last_read_by: null,
};

let client: QueryClient;
const show = (settings: CalendarFeedSettingsResponse) => {
  apiCall.mockImplementation(
    (_path: string, options?: { method: string; body?: object }) => {
      switch (options?.method) {
        case 'POST':
          return Promise.resolve({ ...settings, feed, url: URL });
        case 'PATCH':
          return Promise.resolve({
            ...settings,
            feed: { ...feed, ...options.body },
          });
        case 'DELETE':
          return Promise.resolve({ ...settings, feed: null });
        default:
          return Promise.resolve(settings);
      }
    }
  );
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Accordion type="multiple" defaultValue={['calendar-link']}>
        <CalendarLinkSettings />
      </Accordion>
    </QueryClientProvider>
  );
};

beforeEach(() => apiCall.mockReset());

it('is off until a link is made, then offers the link once', async () => {
  show({ feed: null, private_address: false });
  fireEvent.click(await screen.findByRole('button', { name: 'Create link' }));

  expect(await screen.findByLabelText('Your link')).toHaveValue(URL);
  expect(
    screen.getByRole('link', { name: 'Add to Apple Calendar' })
  ).toHaveAttribute(
    'href',
    'webcal://fit.example.com/api/v2/calendar-feed/test-link.ics'
  );
  expect(screen.getByRole('link', { name: 'Add to Google' })).toHaveAttribute(
    'href',
    expect.stringMatching(/^https:\/\/calendar\.google\.com\//)
  );
  // The link is a password: it never reaches the shared query cache.
  expect(
    JSON.stringify(client.getQueryCache().getAll()[0]?.state.data)
  ).not.toContain('test-link');
});

it('says before a link is made that a home server never works with Google', async () => {
  show({ feed: null, private_address: true });
  expect(
    await screen.findByText(/Google and Outlook on the web can never read/)
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Create link' }));
  await screen.findByLabelText('Your link');
  expect(screen.queryByRole('link', { name: 'Add to Google' })).toBeNull();
});

it('shows who read the link last and hides details', async () => {
  show({
    feed: {
      ...feed,
      last_read_at: new Date(Date.now() - 3 * 3600_000).toISOString(),
      last_read_by: 'google',
    },
    private_address: false,
  });
  expect(await screen.findByText(/Google, 3 hr/)).toBeInTheDocument();
  expect(screen.queryByLabelText('Your link')).toBeNull();
  fireEvent.click(screen.getByRole('switch', { name: 'Hide details' }));
  await waitFor(() =>
    expect(apiCall).toHaveBeenCalledWith(PATH, {
      method: 'PATCH',
      body: { hide_details: true },
    })
  );
});

it('asks before removing the link', async () => {
  show({ feed, private_address: false });
  fireEvent.click(await screen.findByRole('button', { name: 'Remove link' }));
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent('stops working at once');
  expect(apiCall).toHaveBeenCalledTimes(1);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Remove link' }));
  expect(
    await screen.findByRole('button', { name: 'Create link' })
  ).toBeInTheDocument();
  expect(apiCall).toHaveBeenCalledWith(PATH, { method: 'DELETE' });
});
