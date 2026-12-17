import { render, screen } from '@testing-library/react-native';
import NutrientLevelChips from '../../src/components/NutrientLevelChips';
import { initializeI18n } from '../../src/localization/i18n';

beforeAll(() => initializeI18n());

test('shows the US rating with the percent of the Daily Value', () => {
  render(
    <NutrientLevelChips
      region="usa"
      levels={{
        basis: 'serving',
        entries: [
          {
            nutrient: 'saturated_fat',
            level: 'high',
            amount: 4,
            unit: 'g',
            daily_value_percent: 20,
          },
          {
            nutrient: 'sodium',
            level: 'low',
            amount: 100,
            unit: 'mg',
            daily_value_percent: 4,
          },
          {
            nutrient: 'added_sugars',
            level: null,
            amount: null,
            unit: 'g',
            daily_value_percent: null,
          },
        ],
      }}
    />
  );

  expect(screen.getByText(/FDA proposed rule/)).toBeTruthy();
  expect(screen.getByLabelText('Sat fat 20% High')).toBeTruthy();
  expect(screen.getByLabelText('Sodium 4% Low')).toBeTruthy();
  // An unknown amount is never shown as Low.
  expect(screen.getByLabelText('Added sugars  Not given')).toBeTruthy();
});

test('shows the UK traffic light per 100 ml for a drink', () => {
  render(
    <NutrientLevelChips
      region="uk"
      levels={{
        basis: 'per_100ml',
        entries: [
          {
            nutrient: 'sugars',
            level: 'medium',
            amount: 4.5,
            unit: 'g',
            daily_value_percent: null,
          },
        ],
      }}
    />
  );

  expect(screen.getByText('UK traffic light, per 100 ml')).toBeTruthy();
  expect(screen.getByLabelText('Sugars 4.5 g Med')).toBeTruthy();
});

test("says when the person's own thresholds rated the chips", () => {
  const levels = {
    basis: 'serving' as const,
    entries: [
      {
        nutrient: 'sodium' as const,
        level: 'high' as const,
        amount: 600,
        unit: 'mg' as const,
        daily_value_percent: 26,
      },
    ],
  };
  const { rerender } = render(
    <NutrientLevelChips region="usa" levels={levels} />
  );
  expect(screen.queryByText(/your thresholds/)).toBeNull();
  rerender(<NutrientLevelChips region="usa" levels={levels} custom />);
  expect(screen.getByText(/your thresholds/)).toBeTruthy();
});
