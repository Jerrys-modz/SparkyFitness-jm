import React from 'react';
import { fireEvent, renderAsync, screen } from '@testing-library/react-native';
import DashboardCardHost from '../../src/components/dashboard/DashboardCardHost';
import type { DashboardCardKey } from '../../src/constants/dashboardCards';
import { initializeI18n } from '../../src/localization/i18n';
import {
  newDashboardCard,
  type DashboardCardInstance,
} from '../../src/utils/dashboardLayout';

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

const mockRun = jest.fn();
const mockSummary = jest.fn();
const mockReports = jest.fn();
const mockInsights = jest.fn();
jest.mock('../../src/hooks/useQuickActions', () => ({
  runQuickAction: (id: string) => mockRun(id),
}));
jest.mock('../../src/hooks/useMobileFeatures', () => ({
  useMobileFeatures: () => ({
    isEnabled: (feature: string) => feature !== 'fasting',
  }),
}));
jest.mock('../../src/hooks/useAccountToday', () => ({
  useAccountToday: () => '2026-11-02',
}));
jest.mock('../../src/hooks/useRefetchOnFocus', () => ({
  useRefetchOnFocus: jest.fn(),
}));
jest.mock('../../src/hooks/usePersonalRecords', () => ({
  usePersonalRecords: () => ({
    records: [
      {
        id: 'r',
        sportGroup: 'run',
        distanceStandard: '5k',
        label: '5K',
        formattedTime: '24:36',
        achievedAt: '2026-10-20',
      },
    ],
    strength: [
      {
        exerciseName: 'Deadlift',
        weightKg: 140,
        reps: 3,
        achievedAt: '2026-10-30',
      },
    ],
    isLoading: false,
    isError: false,
  }),
}));
jest.mock('../../src/hooks/useSeasonPlan', () => ({
  useSeasonPlan: () => ({
    isError: false,
    plan: {
      season: {
        race_date: '2026-12-27',
        race_distance: '10k',
        level: 'some',
        blocks: [
          {
            id: 'b',
            kind: 'race',
            program_id: null,
            start_date: '2026-10-19',
            end_date: '2026-12-27',
            run_days: [],
            lifting_days: [],
            status: 'started',
            started_program_id: null,
          },
        ],
      },
    },
  }),
}));
jest.mock('../../src/services/runProgramService', () => ({
  useRunProgram: () => ({ program: null }),
}));
jest.mock('../../src/hooks/useShoes', () => ({
  useShoes: () => ({
    shoes: [
      {
        id: 'new',
        name: 'Fresh pair',
        total_distance_km: 50,
        retirement_distance_km: 800,
        is_worn_out: false,
      },
      {
        id: 'old',
        name: 'Old pair',
        total_distance_km: 760,
        retirement_distance_km: 800,
        is_worn_out: false,
      },
    ],
    isLoading: false,
    isError: false,
  }),
}));
jest.mock('../../src/hooks/useInsights', () => ({
  useInsights: () => mockInsights(),
}));
jest.mock('../../src/hooks/useFitnessFatigue', () => ({
  useFitnessFatigue: () => ({
    data: {
      fitnessFatigue: {
        points: [],
        today: { fitness: 40, fatigue: 55, form: -15 },
        status: 'tired',
      },
    },
    isLoading: false,
    isError: false,
  }),
}));
jest.mock('../../src/hooks/useDailySummary', () => ({
  useDailySummary: () => mockSummary(),
}));
jest.mock('../../src/hooks/useCustomReports', () => ({
  useCustomReportList: () => mockReports(),
}));
jest.mock('../../src/components/reports/CustomReportTrendPage', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      report,
      range,
    }: {
      report: { name: string };
      range: string;
    }) => <Text>{`${report.name} ${range}`}</Text>,
  };
});
jest.mock('../../src/hooks/useInjuries', () => {
  const injury = (id: string, area: string, more: object) => ({
    id,
    area,
    side: 'left',
    started_on: '2026-10-01',
    recovered_on: null,
    latest_checkin: null,
    ...more,
  });
  return {
    useInjuries: () => ({
      data: [
        injury('open', 'calf', {
          latest_checkin: { pain: 4, entry_date: '2026-11-01' },
        }),
        injury('healed', 'knee', { recovered_on: '2026-10-20' }),
        injury('later', 'hip', { started_on: '2026-11-05' }),
      ],
      isLoading: false,
      isError: false,
    }),
  };
});

const race = (id: string, race_date: string, is_countdown = false) => ({
  id,
  name: id,
  race_date,
  distance_km: 10,
  goal_seconds: null,
  official_seconds: null,
  is_countdown,
});
const show = (
  key: DashboardCardKey,
  isConnected = true,
  changes: Partial<DashboardCardInstance> = {}
) =>
  renderAsync(
    <DashboardCardHost
      card={{ ...newDashboardCard(key), ...changes }}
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

  it('runs the chosen quick action and leaves out features that are off', async () => {
    await show('quickActions', true, {
      settings: { showTitle: true, actions: ['fasting', 'log-water'] },
    });
    expect(screen.queryByRole('button', { name: 'Fasting' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Log water' }));
    expect(mockRun).toHaveBeenCalledWith('log-water');
  });

  it('lists the newest record first and can show one sport', async () => {
    const view = await show('personalRecords');
    expect(
      screen.getAllByText(/Deadlift|Running/).map((row) => row.props.children)
    ).toEqual(['Deadlift', 'Running · 5 km']);
    await view.unmountAsync();
    await show('personalRecords', true, {
      settings: { showTitle: true, sport: 'cardio' },
    });
    expect(screen.queryByText('Deadlift')).toBeNull();
    expect(screen.getByText('24:36')).toBeOnTheScreen();
  });

  it('shows the week of the current season block', async () => {
    await show('seasonPlan');
    expect(screen.getByText('Week 3 of 10')).toBeOnTheScreen();
  });

  it('puts the most worn shoes first and marks those near their limit', async () => {
    await show('shoeMileage');
    expect(
      screen.getAllByText(/pair$/).map((row) => row.props.children)
    ).toEqual(['Old pair', 'Fresh pair']);
    expect(screen.getByText(/760 \/ 800 km.*Near its limit/)).toBeOnTheScreen();
  });

  it('always says a finding is not a cause, and says when there is none', async () => {
    mockInsights.mockReturnValue({
      isError: false,
      data: {
        tested: 1,
        findings: [
          {
            thing: { kind: 'metric', key: 'caffeine' },
            outcome: 'timeAsleep',
            timing: 1,
            split: 'halves',
            with: { count: 20, mean: 6.5 },
            without: { count: 20, mean: 7 },
            difference: -0.5,
          },
        ],
      },
    });
    const view = await show('whatAffectsMe');
    expect(screen.getByText(/you slept 30 min shorter/)).toBeOnTheScreen();
    expect(screen.getByText(/does not mean one causes/)).toBeOnTheScreen();
    await view.unmountAsync();
    mockInsights.mockReturnValue({
      isError: false,
      data: { tested: 3, findings: [] },
    });
    await show('whatAffectsMe');
    expect(screen.getByText(/Nothing stands out/)).toBeOnTheScreen();
  });

  it('shows form with fitness and fatigue', async () => {
    await show('fitnessFatigue');
    expect(screen.getByText('Tired')).toBeOnTheScreen();
    expect(screen.getByText('Fatigue 55')).toBeOnTheScreen();
  });

  it('shows what is left of the weekly budget, or leads to its setting', async () => {
    mockSummary.mockReturnValue({
      isLoading: false,
      isError: false,
      summary: {
        calorieBalance: { eaten: 1000 },
        weeklyCalorieBudget: {
          weekBudget: 14000,
          eatenSoFar: 6000,
          target: 2100,
          shift: 100,
          daysLeft: 3,
        },
      },
    });
    const view = await show('weeklyBudget');
    expect(screen.getByText('7,000')).toBeOnTheScreen();
    await view.unmountAsync();
    mockSummary.mockReturnValue({
      isLoading: false,
      isError: false,
      summary: { calorieBalance: { eaten: 1000 } },
    });
    await show('weeklyBudget');
    fireEvent.press(
      screen.getByRole('button', { name: 'Weekly Calorie Budget' })
    );
    expect(mockNavigate).toHaveBeenCalledWith('CalorieSettings');
  });

  it('shows the chosen report, the first by default, and says when it is gone', async () => {
    mockReports.mockReturnValue({
      reports: [
        { id: 'a', name: 'Sleep and load' },
        { id: 'b', name: 'Protein' },
      ],
    });
    const first = await show('customReport');
    expect(screen.getByText('Sleep and load 30d')).toBeOnTheScreen();
    await first.unmountAsync();
    const chosen = await show('customReport', true, {
      settings: { reportId: 'b', range: '90d' },
    });
    expect(screen.getByText('Protein 90d')).toBeOnTheScreen();
    await chosen.unmountAsync();
    await show('customReport', true, {
      settings: { reportId: 'deleted', range: '90d' },
    });
    expect(screen.getByText(/This report was deleted/)).toBeOnTheScreen();
  });

  it('lists only injuries open on the day and opens one to log pain', async () => {
    await show('injuryCheckin');
    expect(screen.getByText('Calf (Left)')).toBeOnTheScreen();
    expect(screen.getByText(/Pain 4\/10/)).toBeOnTheScreen();
    expect(screen.queryByText(/Knee|Hip/)).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Log pain' }));
    expect(mockNavigate).toHaveBeenCalledWith('InjuryDetail', { id: 'open' });
  });
});
