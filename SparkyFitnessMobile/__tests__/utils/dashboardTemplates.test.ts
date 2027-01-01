import { dashboardCardDefinition } from '../../src/constants/dashboardCards';
import {
  DASHBOARD_TEMPLATES,
  dashboardTemplateCards,
} from '../../src/constants/dashboardTemplates';
import {
  canPlace,
  defaultDashboardLayout,
  reconcileDashboardLayout,
} from '../../src/utils/dashboardLayout';
import {
  parseDashboardBackup,
  serializeDashboardBackup,
} from '../../src/utils/dashboardBackup';

describe('Dashboard templates', () => {
  it.each(DASHBOARD_TEMPLATES.map((template) => [template.id, template]))(
    '%s places every card with valid sizes and settings',
    async (_id, template) => {
      const cards = dashboardTemplateCards(template, () => true, []);
      expect(cards.map(({ cardKey }) => cardKey)).toEqual(
        template.cards.map(({ key }) => key)
      );
      for (const card of cards) {
        expect(canPlace(card, cards)).toBe(true);
        if (card.settings !== undefined)
          expect(
            dashboardCardDefinition(card.cardKey).parseSettings?.(card.settings)
          ).toEqual(card.settings);
      }

      // The page survives a restart and an exported backup unchanged.
      const layout = {
        ...defaultDashboardLayout(),
        isCustomized: true,
        pages: [{ id: 'page', name: template.id, icon: template.icon, cards }],
      };
      expect(reconcileDashboardLayout(layout).pages).toEqual(layout.pages);
      const { json } = await serializeDashboardBackup(
        layout,
        'Home',
        jest.fn()
      );
      expect(parseDashboardBackup(json).pages[0].cards).toHaveLength(
        cards.length
      );
    }
  );

  it('leaves out cards of features that are off and closes the gaps', () => {
    const health = DASHBOARD_TEMPLATES.find(({ id }) => id === 'health')!;
    const cards = dashboardTemplateCards(
      health,
      (feature) => feature !== 'bloodPressure',
      []
    );
    expect(cards.map(({ cardKey }) => cardKey)).not.toContain('bloodPressure');
    expect(cards[0]).toMatchObject({ cardKey: 'medications', row: 0 });
  });

  it('offers a page about one feature only while that feature is on', () => {
    const fasting = DASHBOARD_TEMPLATES.find(({ id }) => id === 'fastingPage')!;
    expect(
      dashboardTemplateCards(fasting, (feature) => feature !== 'fasting', [])
    ).toEqual([]);
  });
});
