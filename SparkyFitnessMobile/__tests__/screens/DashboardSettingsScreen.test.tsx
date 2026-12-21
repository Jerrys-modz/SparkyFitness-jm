import React from 'react';
import {
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import DashboardSettingsScreen from '../../src/screens/DashboardSettingsScreen';
import { initializeI18n } from '../../src/localization/i18n';
import {
  useAppPreferencesStore,
  __resetAppPreferencesStoreForTests,
} from '../../src/stores/appPreferencesStore';
import { DASHBOARD_CARD_KEYS } from '../../src/constants/dashboardCards';
import {
  homeTabOf,
  withoutTabsOnlyCards,
} from '../../src/constants/dashboardTabs';
import { useServerConnection } from '../../src/hooks';

jest.mock('../../src/hooks', () => ({
  useServerConnection: jest.fn(() => ({
    isConnected: false,
    isLoading: false,
  })),
  useCustomNutrients: jest.fn(() => ({
    customNutrients: [],
    isLoading: false,
  })),
  useNutrientDisplayPreferences: jest.fn(() => ({
    preferences: [],
    isLoading: false,
  })),
}));

jest.mock('../../src/hooks/useScreenHeader', () => ({
  useScreenHeader: () => null,
}));

jest.mock('../../src/services/nativeTabBarPreference', () => ({
  useNativeIOSHeadersActive: () => false,
}));

jest.mock('../../src/components/ActiveWorkoutBar', () => ({
  useActiveWorkoutBarPadding: () => 0,
}));

jest.mock('../../src/components/Icon', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) => <View testID={`icon-${name}`} />,
  };
});

let mockCycleOn = false;
let mockMedicationsOn = true;
let mockLabResultsOn = true;
let mockOralCareOn = true;
let mockFastingOn = true;
let mockMindfulnessOn = true;
let mockSymptomsOn = true;
let mockDiscreet = false;
jest.mock('../../src/hooks/useMobileFeatures', () => ({
  useMobileFeatures: () => ({
    isEnabled: (key: string) =>
      key === 'cycle'
        ? mockCycleOn
        : key === 'medications'
          ? mockMedicationsOn
          : key === 'labResults'
            ? mockLabResultsOn
            : key === 'oralCare'
              ? mockOralCareOn
              : key === 'fasting'
                ? mockFastingOn
                : key === 'mindfulness'
                  ? mockMindfulnessOn
                  : key === 'symptoms'
                    ? mockSymptomsOn
                    : true,
  }),
}));
jest.mock('../../src/hooks/useDiscreetMode', () => ({
  useDiscreetMode: () => ({ discreetMode: mockDiscreet }),
}));

const SINGLE_LIST_KEYS = withoutTabsOnlyCards(DASHBOARD_CARD_KEYS);

const insets = { top: 0, bottom: 0, left: 0, right: 0 };
const frame = { x: 0, y: 0, width: 390, height: 844 };

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

const renderScreen = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider initialMetrics={{ frame, insets }}>
        <DashboardSettingsScreen
          {...({ navigation, route: { params: {} } } as never)}
        />
      </SafeAreaProvider>
    </QueryClientProvider>
  );
};

const orderedRowKeys = (): string[] =>
  screen
    .queryAllByTestId(/^dashboard-card-row-/)
    .map((row) => String(row.props.testID).replace('dashboard-card-row-', ''));

describe('DashboardSettingsScreen', () => {
  beforeAll(async () => {
    await initializeI18n('en');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    __resetAppPreferencesStoreForTests();
    jest.mocked(useServerConnection).mockReturnValue({
      isConnected: false,
      isLoading: false,
    } as ReturnType<typeof useServerConnection>);
    mockCycleOn = false;
    mockMedicationsOn = true;
    mockLabResultsOn = true;
    mockOralCareOn = true;
    mockFastingOn = true;
    mockMindfulnessOn = true;
    mockSymptomsOn = true;
    mockDiscreet = false;
  });

  const moveRow = (cardKey: string, actionName: 'increment' | 'decrement') =>
    fireEvent(
      screen.getByTestId(`dashboard-card-drag-handle-${cardKey}`),
      'accessibilityAction',
      { nativeEvent: { actionName } }
    );

  test('renders every dashboard card in the order from the store', () => {
    mockCycleOn = true;
    renderScreen();

    expect(orderedRowKeys()).toEqual(SINGLE_LIST_KEYS);
    expect(screen.queryByTestId('features-off-notice')).toBeNull();
  });

  test('leaves out the cards of features turned off, and says so once', () => {
    mockLabResultsOn = false;
    renderScreen();

    expect(orderedRowKeys()).toEqual(
      SINGLE_LIST_KEYS.filter((key) => key !== 'cycle' && key !== 'labResults')
    );
    expect(screen.getAllByText('Some features are turned off')).toHaveLength(1);
    // Their own choices are kept for when the feature comes back.
    const state = useAppPreferencesStore.getState();
    expect(state.cycleCardVisible).toBe(true);
    expect(state.labResultsCardVisible).toBe(true);
  });

  test('leaves out the Medications card while medications are off, and keeps its choices', () => {
    mockCycleOn = true;
    mockMedicationsOn = false;
    renderScreen();

    expect(orderedRowKeys()).toEqual(
      SINGLE_LIST_KEYS.filter((key) => key !== 'medications')
    );
    expect(screen.getAllByText('Some features are turned off')).toHaveLength(1);
    const state = useAppPreferencesStore.getState();
    expect(state.medicationsCardVisible).toBe(true);
    expect(state.dashboardCardOrder.indexOf('medications')).toBe(
      DASHBOARD_CARD_KEYS.indexOf('medications')
    );
  });

  test('leaves out the Oral care card while oral care is off, and keeps its choices', () => {
    mockCycleOn = true;
    mockOralCareOn = false;
    useAppPreferencesStore.setState({ oralCareCardVisible: true });
    renderScreen();

    expect(orderedRowKeys()).toEqual(
      SINGLE_LIST_KEYS.filter((key) => key !== 'oralCare')
    );
    expect(screen.getAllByText('Some features are turned off')).toHaveLength(1);
    const state = useAppPreferencesStore.getState();
    expect(state.oralCareCardVisible).toBe(true);
    expect(state.dashboardCardOrder.indexOf('oralCare')).toBe(
      DASHBOARD_CARD_KEYS.indexOf('oralCare')
    );
  });

  test('leaves out the Fasting card while fasting is off, and keeps its choices', () => {
    mockCycleOn = true;
    mockFastingOn = false;
    useAppPreferencesStore.setState({ fastingCardVisible: false });
    renderScreen();

    expect(orderedRowKeys()).toEqual(
      SINGLE_LIST_KEYS.filter((key) => key !== 'fasting')
    );
    expect(screen.getAllByText('Some features are turned off')).toHaveLength(1);
    const state = useAppPreferencesStore.getState();
    expect(state.fastingCardVisible).toBe(false);
    expect(state.dashboardCardOrder.indexOf('fasting')).toBe(
      DASHBOARD_CARD_KEYS.indexOf('fasting')
    );
  });

  test('the Fasting card keeps its place while the cards around it move', () => {
    mockCycleOn = true;
    mockFastingOn = false;
    renderScreen();

    // Fasting sits between Blood alcohol and Cycle, and is off.
    moveRow('cycle', 'decrement');

    const order = useAppPreferencesStore.getState().dashboardCardOrder;
    expect(order.indexOf('fasting')).toBe(
      DASHBOARD_CARD_KEYS.indexOf('fasting')
    );
    expect(order.indexOf('cycle')).toBeLessThan(order.indexOf('bloodAlcohol'));
  });

  test('leaves out the Mindfulness card while mindfulness is off, and keeps its choices (#3487)', () => {
    mockCycleOn = true;
    mockMindfulnessOn = false;
    useAppPreferencesStore.setState({ mindfulnessCardVisible: false });
    renderScreen();

    expect(orderedRowKeys()).toEqual(
      SINGLE_LIST_KEYS.filter((key) => key !== 'mindfulness')
    );
    expect(screen.getAllByText('Some features are turned off')).toHaveLength(1);
    const state = useAppPreferencesStore.getState();
    expect(state.mindfulnessCardVisible).toBe(false);
    expect(state.dashboardCardOrder.indexOf('mindfulness')).toBe(
      DASHBOARD_CARD_KEYS.indexOf('mindfulness')
    );
  });

  test('leaves out the Symptoms card while symptoms is off, and keeps its choices (#3487)', () => {
    mockCycleOn = true;
    mockSymptomsOn = false;
    useAppPreferencesStore.setState({ symptomsCardVisible: false });
    renderScreen();

    expect(orderedRowKeys()).toEqual(
      SINGLE_LIST_KEYS.filter((key) => key !== 'symptoms')
    );
    expect(screen.getAllByText('Some features are turned off')).toHaveLength(1);
    const state = useAppPreferencesStore.getState();
    expect(state.symptomsCardVisible).toBe(false);
    expect(state.dashboardCardOrder.indexOf('symptoms')).toBe(
      DASHBOARD_CARD_KEYS.indexOf('symptoms')
    );
  });

  test('the Symptoms card keeps its place while the cards around it move (#3487)', () => {
    mockCycleOn = true;
    mockSymptomsOn = false;
    renderScreen();

    // Symptoms sits between Medications and Mood, and is off.
    moveRow('mood', 'decrement');

    const order = useAppPreferencesStore.getState().dashboardCardOrder;
    expect(order.indexOf('symptoms')).toBe(
      DASHBOARD_CARD_KEYS.indexOf('symptoms')
    );
    expect(order.indexOf('mood')).toBeLessThan(order.indexOf('medications'));
  });

  test('the Medications card keeps its place while the cards around it move', () => {
    mockCycleOn = true;
    mockMedicationsOn = false;
    renderScreen();

    // Medications sits between Cycle and Symptoms, and is off.
    moveRow('symptoms', 'decrement');

    const order = useAppPreferencesStore.getState().dashboardCardOrder;
    expect(order.indexOf('medications')).toBe(
      DASHBOARD_CARD_KEYS.indexOf('medications')
    );
    expect(order.indexOf('symptoms')).toBeLessThan(order.indexOf('cycle'));
  });

  test('opens Features from the line while connected', () => {
    jest.mocked(useServerConnection).mockReturnValue({
      isConnected: true,
      isLoading: false,
    } as ReturnType<typeof useServerConnection>);
    renderScreen();

    fireEvent.press(screen.getByTestId('features-off-manage'));
    expect(navigation.navigate).toHaveBeenCalledWith('FeatureSettings');
  });

  test('offers no way to Features while offline', () => {
    renderScreen();

    expect(screen.getByTestId('features-off-notice')).toBeTruthy();
    expect(screen.queryByTestId('features-off-manage')).toBeNull();
  });

  test('a card left out keeps its place when the cards around it move', () => {
    renderScreen();

    // Cycle sits between Fasting and Medications, and is off.
    moveRow('medications', 'decrement');

    const order = useAppPreferencesStore.getState().dashboardCardOrder;
    expect(order.indexOf('cycle')).toBe(DASHBOARD_CARD_KEYS.indexOf('cycle'));
    expect(order.indexOf('medications')).toBeLessThan(order.indexOf('fasting'));
  });

  test('describes the cycle card normally while cycle is on', () => {
    mockCycleOn = true;
    renderScreen();
    const row = screen.getByTestId('dashboard-card-row-cycle');
    expect(within(row).getByText('Cycle & Pregnancy')).toBeTruthy();
  });

  test('never names cycle in discreet mode', () => {
    mockCycleOn = true;
    mockDiscreet = true;
    renderScreen();
    const row = screen.getByTestId('dashboard-card-row-cycle');
    expect(within(row).getByText('Wellness')).toBeTruthy();
    expect(within(row).queryByText(/cycle/i)).toBeNull();
  });

  test('the Health Trends configure button navigates to HealthTrendsSettings', () => {
    renderScreen();

    const configureBtn = screen.getByTestId(
      'dashboard-card-configure-healthTrends'
    );
    expect(configureBtn).toBeTruthy();

    fireEvent.press(configureBtn);
    expect(navigation.navigate).toHaveBeenCalledWith('HealthTrendsSettings');
  });

  test('toggling a card switch updates its visibility in appPreferencesStore', () => {
    renderScreen();

    const hydrationSwitch = screen.getByTestId(
      'dashboard-card-switch-hydration'
    );
    expect(hydrationSwitch.props.value).toBe(true);

    fireEvent(hydrationSwitch, 'valueChange', false);
    expect(useAppPreferencesStore.getState().hydrationCardVisible).toBe(false);

    fireEvent(hydrationSwitch, 'valueChange', true);
    expect(useAppPreferencesStore.getState().hydrationCardVisible).toBe(true);
  });

  test('reordering cards updates dashboardCardOrder in the store', () => {
    renderScreen();

    moveRow('calorieRing', 'increment');

    const state = useAppPreferencesStore.getState();
    expect(state.dashboardCardOrder[0]).toBe('dailyScores');
    expect(state.dashboardCardOrder[1]).toBe('calorieRing');
  });
});

describe('DashboardSettingsScreen with Dashboard tabs', () => {
  beforeAll(async () => {
    await initializeI18n('en');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    __resetAppPreferencesStoreForTests();
    mockCycleOn = true;
    mockMedicationsOn = true;
    mockLabResultsOn = true;
    mockOralCareOn = true;
    mockFastingOn = true;
    mockMindfulnessOn = true;
    mockSymptomsOn = true;
    mockDiscreet = false;
    useAppPreferencesStore.getState().setDashboardTabsEnabled(true);
  });

  const rowKeys = (tab: string, prefix = 'dashboard-card'): string[] =>
    within(screen.getByTestId(`dashboard-tab-section-${tab}`))
      .queryAllByTestId(new RegExp(`^${prefix}-row-`))
      .map((row) => String(row.props.testID).replace(`${prefix}-row-`, ''));

  const move = (testID: string, actionName: 'increment' | 'decrement') =>
    fireEvent(screen.getByTestId(testID), 'accessibilityAction', {
      nativeEvent: { actionName },
    });

  test('the switch turns the single list into one section per tab and back', () => {
    useAppPreferencesStore.getState().setDashboardTabsEnabled(false);
    renderScreen();
    expect(screen.queryByTestId('dashboard-tab-section-summary')).toBeNull();

    fireEvent(screen.getByTestId('dashboard-tabs-switch'), 'valueChange', true);
    expect(rowKeys('activity')).toEqual([
      ...DASHBOARD_CARD_KEYS.filter((key) => homeTabOf(key) === 'activity'),
    ]);
    expect(rowKeys('activity')).toContain('workouts');

    fireEvent(
      screen.getByTestId('dashboard-tabs-switch'),
      'valueChange',
      false
    );
    expect(orderedRowKeys()).toEqual(SINGLE_LIST_KEYS);
  });

  test('reorders one tab without touching the single list, keeping a hidden card in place', () => {
    mockFastingOn = false;
    useAppPreferencesStore
      .getState()
      .setDashboardTabCardOrder('nutrition', [
        'macros',
        'fasting',
        'hydration',
        'calorieRing',
        'caffeine',
        'bloodAlcohol',
      ]);
    renderScreen();
    expect(rowKeys('nutrition')).not.toContain('fasting');

    move('dashboard-card-drag-handle-hydration', 'decrement');

    const state = useAppPreferencesStore.getState();
    expect(state.dashboardTabCardOrders.nutrition?.slice(0, 3)).toEqual([
      'hydration',
      'fasting',
      'macros',
    ]);
    expect(state.dashboardCardOrder).toEqual([...DASHBOARD_CARD_KEYS]);
    expect(screen.getAllByText('Some features are turned off')).toHaveLength(1);
  });

  test('taking a card off Summary leaves it on its own tab', () => {
    renderScreen();

    fireEvent(
      screen.getByTestId('dashboard-summary-card-switch-macros'),
      'valueChange',
      false
    );

    expect(rowKeys('summary', 'dashboard-summary-card')).toEqual([
      'calorieRing',
      'pinnedMetrics',
      'dailyScores',
      'medications',
      'trainingLoad',
    ]);
    expect(useAppPreferencesStore.getState().macrosCardVisible).toBe(true);
    expect(rowKeys('nutrition')).toContain('macros');

    fireEvent.press(screen.getByTestId('dashboard-summary-add-macros'));
    expect(rowKeys('summary', 'dashboard-summary-card')).toEqual([
      'calorieRing',
      'pinnedMetrics',
      'dailyScores',
      'medications',
      'trainingLoad',
      'macros',
    ]);
  });

  test('a Summary card of a feature turned off keeps its place', () => {
    mockMedicationsOn = false;
    renderScreen();
    expect(rowKeys('summary', 'dashboard-summary-card')).not.toContain(
      'medications'
    );
    expect(
      screen.queryByTestId('dashboard-summary-add-medications')
    ).toBeNull();

    move('dashboard-summary-card-drag-handle-macros', 'decrement');

    expect(useAppPreferencesStore.getState().dashboardSummaryCards).toEqual([
      'calorieRing',
      'pinnedMetrics',
      'macros',
      'medications',
      'dailyScores',
      'trainingLoad',
    ]);
  });

  test('At a Glance is on Summary only, with its own settings', () => {
    renderScreen();
    expect(screen.queryByTestId('dashboard-card-row-pinnedMetrics')).toBeNull();

    fireEvent.press(
      screen.getByTestId('dashboard-summary-card-configure-pinnedMetrics')
    );
    expect(navigation.navigate).toHaveBeenCalledWith('PinnedMetricsSettings');
  });

  test('Activity Rings opens its own settings', () => {
    renderScreen();
    fireEvent.press(
      screen.getByTestId('dashboard-card-configure-activityRings')
    );
    expect(navigation.navigate).toHaveBeenCalledWith('ActivityRingsSettings');
  });

  test('says when a Summary card is turned off on its own tab', () => {
    useAppPreferencesStore.getState().setMacrosCardVisible(false);
    renderScreen();

    expect(
      within(screen.getByTestId('dashboard-summary-card-row-macros')).getByText(
        'Turned off on Nutrition'
      )
    ).toBeTruthy();
  });

  test('never names cycle in discreet mode', () => {
    mockDiscreet = true;
    renderScreen();

    expect(screen.queryByText(/cycle/i)).toBeNull();
    expect(
      screen.getByTestId('dashboard-summary-add-cycle').props.accessibilityLabel
    ).toBe('Add Wellness to Summary');
  });

  test('has one Ask Sparky switch for every tab', () => {
    renderScreen();
    expect(screen.queryByTestId('dashboard-card-row-askSparky')).toBeNull();

    fireEvent(
      screen.getByTestId('dashboard-ask-sparky-switch'),
      'valueChange',
      false
    );
    expect(useAppPreferencesStore.getState().askSparkyVisible).toBe(false);
  });
});
