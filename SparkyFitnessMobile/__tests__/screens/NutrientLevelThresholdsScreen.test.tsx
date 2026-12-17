import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import NutrientLevelThresholdsScreen from '../../src/screens/NutrientLevelThresholdsScreen';
import { initializeI18n } from '../../src/localization/i18n';
import { updatePreferences } from '../../src/services/api/preferencesApi';

beforeAll(() => initializeI18n());

jest.mock('../../src/components/ActiveWorkoutBar', () => ({
  useActiveWorkoutBarPadding: () => 0,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../src/services/api/preferencesApi', () => ({
  updatePreferences: jest.fn().mockResolvedValue({}),
}));

let mockPreferences: Record<string, unknown> = {};
jest.mock('../../src/hooks/usePreferences', () => ({
  usePreferences: () => ({ preferences: mockPreferences }),
}));

const mockNavigation = { goBack: jest.fn(), setOptions: jest.fn() } as any;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const renderScreen = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NutrientLevelThresholdsScreen
        navigation={mockNavigation}
        route={{ params: undefined } as any}
      />
    </QueryClientProvider>
  );

describe('NutrientLevelThresholdsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPreferences = { front_of_pack_region: 'usa' };
  });

  it('asks for a US or UK label first when another one is chosen', () => {
    mockPreferences = { front_of_pack_region: 'brazil' };
    const { getByTestId, queryByTestId } = renderScreen();
    expect(getByTestId('nutrient-thresholds-none')).toBeTruthy();
    expect(queryByTestId('threshold-usa-high_min_percent')).toBeNull();
  });

  it('saves only the changed US threshold', async () => {
    const { getByTestId } = renderScreen();
    const high = getByTestId('threshold-usa-high_min_percent');
    expect(high.props.value).toBe('20');
    fireEvent.changeText(high, '15');
    fireEvent(high, 'blur');
    await Promise.resolve();
    expect(updatePreferences).toHaveBeenCalledWith({
      nutrient_level_thresholds: { usa: { high_min_percent: 15 } },
    });
  });

  it('does not send a Low at or above its High', () => {
    const { getByTestId } = renderScreen();
    const low = getByTestId('threshold-usa-low_max_percent');
    fireEvent.changeText(low, '25');
    fireEvent(low, 'blur');
    expect(updatePreferences).not.toHaveBeenCalled();
  });

  it('edits a UK drink limit and resets the region', async () => {
    mockPreferences = {
      front_of_pack_region: 'uk',
      nutrient_level_thresholds: {
        uk: { drink: { sugars: { high_above: 9 } } },
      },
    };
    const { getByTestId } = renderScreen();
    expect(
      getByTestId('threshold-uk-drink-sugars-high_above').props.value
    ).toBe('9');
    fireEvent.press(getByTestId('nutrient-thresholds-reset'));
    await Promise.resolve();
    expect(updatePreferences).toHaveBeenCalledWith({
      nutrient_level_thresholds: {},
    });
  });
});
