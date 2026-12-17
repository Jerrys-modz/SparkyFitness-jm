import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import type {
  FoodHealthScore,
  FrontOfPackRegion,
  NutrientLevelThresholdOverrides,
} from '@workspace/shared';
import FoodHealthBadges from '@/components/FoodHealthBadges';

jest.mock('react-i18next', () =>
  jest.requireActual('@/tests/mocks/reactI18next')
);

let mockRegion: FrontOfPackRegion = 'none';
let mockNutriScoreEnabled = true;
let mockActingOnBehalf = false;
let mockThresholds: NutrientLevelThresholdOverrides = {};
jest.mock('@/contexts/PreferencesContext', () => ({
  usePreferences: () => ({
    frontOfPackRegion: mockRegion,
    nutrientLevelThresholds: mockThresholds,
  }),
}));
// Mirrors useWebFeatures.isShown: the owner's switch, ignored for a delegate.
jest.mock('@/hooks/Settings/useWebFeatures', () => ({
  useWebFeatures: () => ({
    isShown: (key: string) =>
      key === 'nutriScore' && (mockNutriScoreEnabled || mockActingOnBehalf),
  }),
}));

const healthScore: FoodHealthScore = {
  nutri_score: { grade: 'e', score: 21, source: 'computed' },
  warnings: {
    brazil: ['saturated_fat', 'sodium'],
    chile: ['calories'],
    mexico: [],
  },
};

describe('FoodHealthBadges', () => {
  beforeEach(() => {
    mockNutriScoreEnabled = true;
    mockActingOnBehalf = false;
    mockThresholds = {};
  });

  it("shows the grade to a delegate even while the owner's switch is off", () => {
    mockRegion = 'none';
    mockNutriScoreEnabled = false;
    mockActingOnBehalf = true;
    render(<FoodHealthBadges healthScore={healthScore} />);
    expect(screen.getByTestId('nutri-score-badge')).toBeInTheDocument();
  });

  it('hides the Nutri-Score badge while the feature is off', () => {
    mockRegion = 'none';
    mockNutriScoreEnabled = false;
    const { container } = render(
      <FoodHealthBadges healthScore={healthScore} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('keeps the regional warnings while the Nutri-Score preference is off', () => {
    mockRegion = 'brazil';
    mockNutriScoreEnabled = false;
    render(<FoodHealthBadges healthScore={healthScore} />);
    expect(screen.queryByTestId('nutri-score-badge')).toBeNull();
    expect(screen.getAllByTestId('front-of-pack-warning')).toHaveLength(2);
  });

  it('shows only the Nutri-Score when no region is selected', () => {
    mockRegion = 'none';
    render(<FoodHealthBadges healthScore={healthScore} />);
    expect(screen.getByTestId('nutri-score-badge')).toHaveAccessibleName(
      'Nutri-Score E (calculated from nutrients)'
    );
    expect(screen.queryByTestId('front-of-pack-warning')).toBeNull();
  });

  it("shows the selected region's warnings", () => {
    mockRegion = 'brazil';
    render(<FoodHealthBadges healthScore={healthScore} />);
    expect(
      screen.getAllByTestId('front-of-pack-warning').map((w) => w.textContent)
    ).toEqual(['High in saturated fat', 'High in sodium']);
  });

  it('renders nothing without a grade or a warning for the region', () => {
    mockRegion = 'mexico';
    const { container } = render(
      <FoodHealthBadges healthScore={{ ...healthScore, nutri_score: null }} />
    );
    expect(container).toBeEmptyDOMElement();
  });
  it('shows US ratings with the percent of the Daily Value', () => {
    mockRegion = 'usa';
    mockNutriScoreEnabled = false;
    render(
      <FoodHealthBadges
        healthScore={{
          ...healthScore,
          nutrient_levels: {
            usa: {
              basis: 'serving',
              entries: [
                {
                  nutrient: 'sodium',
                  level: 'high',
                  amount: 600,
                  unit: 'mg',
                  daily_value_percent: 26,
                },
                {
                  nutrient: 'added_sugars',
                  level: null,
                  amount: null,
                  unit: 'g',
                  daily_value_percent: null,
                },
              ],
            },
            uk: null,
          },
        }}
      />
    );
    const chips = screen.getAllByTestId('nutrient-level');
    expect(chips[0]).toHaveAttribute('data-level', 'high');
    expect(chips[0]).toHaveTextContent('26%');
    // Unknown is never shown as Low.
    expect(chips[1]).toHaveAttribute('data-level', 'unknown');
  });

  it('shows nothing for a UK food with no rating basis from an older server', () => {
    mockRegion = 'uk';
    mockNutriScoreEnabled = false;
    const { container } = render(
      <FoodHealthBadges healthScore={healthScore} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("rates again with the person's own thresholds and says so", () => {
    mockRegion = 'usa';
    mockNutriScoreEnabled = false;
    const usaScore = (): FoodHealthScore => ({
      ...healthScore,
      nutrient_levels: {
        usa: {
          basis: 'serving',
          entries: [
            {
              nutrient: 'saturated_fat',
              level: 'medium',
              amount: 3,
              unit: 'g',
              daily_value_percent: 15,
            },
          ],
        },
        uk: null,
      },
    });
    const { rerender } = render(<FoodHealthBadges healthScore={usaScore()} />);
    expect(screen.getByTestId('nutrient-level')).toHaveAttribute(
      'data-level',
      'medium'
    );
    expect(screen.getByRole('group')).not.toHaveAccessibleName(
      /your thresholds/
    );

    mockThresholds = { usa: { high_min_percent: 15 } };
    rerender(<FoodHealthBadges healthScore={usaScore()} />);
    expect(screen.getByTestId('nutrient-level')).toHaveAttribute(
      'data-level',
      'high'
    );
    expect(screen.getByRole('group')).toHaveAccessibleName(/your thresholds/);
  });
});
