import {
  resolveDashboardTab,
  resolveHomeTabCards,
  resolveSummaryCards,
  withoutTabsOnlyCards,
} from '../../src/constants/dashboardTabs';
import { DASHBOARD_CARD_KEYS } from '../../src/constants/dashboardCards';

describe('dashboard tabs', () => {
  it('gives every card but Ask Sparky and At a Glance exactly one home tab', () => {
    const homes = (['nutrition', 'activity', 'wellness'] as const).flatMap(
      (tab) => resolveHomeTabCards(tab, undefined, DASHBOARD_CARD_KEYS)
    );

    expect([...homes].sort()).toEqual(
      DASHBOARD_CARD_KEYS.filter(
        (key) => key !== 'askSparky' && key !== 'pinnedMetrics'
      ).sort()
    );
  });

  it('keeps the cards made for the tabs out of the single list', () => {
    const single = withoutTabsOnlyCards(DASHBOARD_CARD_KEYS);

    for (const key of [
      'pinnedMetrics',
      'meals',
      'activityRings',
      'workouts',
      'steps',
      'heartRate',
      'sleep',
      'readiness',
    ] as const) {
      expect(DASHBOARD_CARD_KEYS).toContain(key);
      expect(single).not.toContain(key);
    }
    expect(single).toHaveLength(DASHBOARD_CARD_KEYS.length - 8);
  });

  it('falls back to Summary for a tab it does not know', () => {
    expect(resolveDashboardTab('wellness')).toBe('wellness');
    expect(resolveDashboardTab('recovery')).toBe('summary');
    expect(resolveDashboardTab(undefined)).toBe('summary');
  });

  it('starts Summary with its default cards and keeps an emptied list empty', () => {
    expect(resolveSummaryCards(null)).toEqual([
      'calorieRing',
      'pinnedMetrics',
      'dailyScores',
      'medications',
      'macros',
      'trainingLoad',
    ]);
    expect(resolveSummaryCards([])).toEqual([]);
  });

  it('drops unknown, repeated and Ask Sparky entries from a saved Summary', () => {
    expect(
      resolveSummaryCards(['mood', 'gone', 'askSparky', 'mood', 'hydration'])
    ).toEqual(['mood', 'hydration']);
  });

  it('orders a tab by its own list, then by the single list', () => {
    const shared = ['hydration', 'exercise', 'macros', 'calorieRing'] as const;

    expect(resolveHomeTabCards('nutrition', undefined, shared)).toEqual([
      'hydration',
      'macros',
      'calorieRing',
    ]);
    // A card of another tab in the saved order is ignored.
    expect(
      resolveHomeTabCards('nutrition', ['calorieRing', 'exercise'], shared)
    ).toEqual(['calorieRing', 'hydration', 'macros']);
  });
});
