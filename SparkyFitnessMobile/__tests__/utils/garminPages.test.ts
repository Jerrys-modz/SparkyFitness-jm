import { GARMIN_PAGE_KEYS } from '../../src/constants/garminPages';
import { buildGarminPages } from '../../src/utils/garminPages';

describe('buildGarminPages', () => {
  it('keeps the saved order and lists every page', () => {
    const pages = buildGarminPages(['water', 'goals'], [], []);
    expect(pages.order.slice(0, 2)).toEqual(['water', 'goals']);
    expect(pages.order).toHaveLength(GARMIN_PAGE_KEYS.length);
    expect(pages.hidden).toEqual([]);
  });

  it('hides the pages of features that are off, without losing the choice', () => {
    expect(buildGarminPages([], ['sleep'], ['medications']).hidden).toEqual([
      'sleep',
      'meds',
    ]);
  });

  it('never hides every page: Goals stays', () => {
    const pages = buildGarminPages([], [...GARMIN_PAGE_KEYS], []);
    expect(pages.hidden).not.toContain('goals');
    expect(pages.hidden).toHaveLength(GARMIN_PAGE_KEYS.length - 1);
  });
});
