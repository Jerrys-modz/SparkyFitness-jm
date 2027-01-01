import React from 'react';
import { fireEvent, renderAsync, screen } from '@testing-library/react-native';
import DashboardCardHost from '../../src/components/dashboard/DashboardCardHost';
import type { DashboardCardKey } from '../../src/constants/dashboardCards';
import { initializeI18n } from '../../src/localization/i18n';
import { newDashboardCard } from '../../src/utils/dashboardLayout';

const mockNavigate = jest.fn();
const mockTick = jest.fn();
const mockRaces = jest.fn();
const mockPlanner = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));
jest.mock('../../src/hooks/usePreferences', () => ({
  usePreferences: () => ({ preferences: undefined }),
}));
jest.mock('../../src/hooks/useRaces', () => ({
  useRaces: () => mockRaces(),
}));
jest.mock('../../src/hooks/useMealPlanner', () => ({
  useMealPlanner: () => mockPlanner(),
}));
jest.mock('../../src/hooks/useShoppingList', () => ({
  useShoppingList: () => ({
    items: [
      { id: 'a', name: 'Milk', quantity: 2, unit: 'l', checked: false },
      { id: 'b', name: 'Bread', quantity: null, unit: null, checked: true },
    ],
    isLoading: false,
    isError: false,
  }),
  useShoppingListMutations: () => ({ update: { mutate: mockTick } }),
}));

const race = (id: string, race_date: string, is_countdown = false) => ({
  id,
  name: id,
  race_date,
  distance_km: 10,
  goal_seconds: null,
  official_seconds: null,
  is_countdown,
});
const show = (key: DashboardCardKey, isConnected = true) =>
  renderAsync(
    <DashboardCardHost
      card={newDashboardCard(key)}
      date="2026-11-02"
      isConnected={isConnected}
      navigation={{ navigate: mockNavigate } as never}
    />
  );

describe('live Dashboard cards', () => {
  beforeAll(async () => {
    await initializeI18n('en');
  });
  beforeEach(() => jest.clearAllMocks());

  it('counts down to the chosen race, not simply the next one', async () => {
    mockRaces.mockReturnValue({
      data: {
        today: '2026-11-02',
        races: [
          race('Later', '2026-11-22', true),
          race('Sooner', '2026-11-08'),
          race('Past', '2026-10-01'),
        ],
      },
    });
    await show('raceCountdown');
    expect(screen.getByText('20 days to go')).toBeOnTheScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Race Countdown' }));
    expect(mockNavigate).toHaveBeenCalledWith('RaceDetail', {
      raceId: 'Later',
    });
  });

  it('offers to add a race when none is ahead', async () => {
    mockRaces.mockReturnValue({ data: { today: '2026-11-02', races: [] } });
    await show('raceCountdown');
    fireEvent.press(screen.getByRole('button', { name: 'Add race' }));
    expect(mockNavigate).toHaveBeenCalledWith('RaceDetail', {});
  });

  it('ticks an open shopping line, and is read-only offline', async () => {
    const view = await show('shoppingList');
    expect(screen.queryByText('Bread')).toBeNull();
    fireEvent.press(screen.getByRole('checkbox', { name: 'Milk, 2 l' }));
    expect(mockTick).toHaveBeenCalledWith({ id: 'a', body: { checked: true } });
    await view.unmountAsync();

    mockTick.mockClear();
    await show('shoppingList', false);
    fireEvent.press(screen.getByRole('checkbox', { name: 'Milk, 2 l' }));
    expect(mockTick).not.toHaveBeenCalled();
  });

  it('never shows another day’s planned meals while a day loads', async () => {
    mockPlanner.mockReturnValue({
      entries: [
        {
          id: '1',
          plan_date: '2026-11-01',
          kind: 'meal',
          name: 'Yesterday stew',
          nutrition: null,
          logged: false,
        },
      ],
      isLoading: false,
      isError: false,
      isPlaceholderData: true,
    });
    await show('plannedMeals');
    expect(screen.queryByText('Yesterday stew')).toBeNull();
    expect(screen.getByText('Loading…')).toBeOnTheScreen();
  });
});
