import { z } from 'zod';
import type { TFunction } from 'i18next';
import { mealPlannerQueryKeyRoot } from '../../../../hooks/queryKeys';

import { loadAdditionEditor } from '../additionResources';
import { additionLabels } from '../additionLabels';
import { defineDashboardCard } from '../defineDashboardCard';

const schema = z.object({ showTitle: z.boolean() }).strict();
export type Settings = z.infer<typeof schema>;

export const title = (t: TFunction) =>
  t('dashboardAdditions.plannedMeals', { defaultValue: 'Planned Meals' });

const loadView = async () => {
  const { default: View, Sample }: typeof import('./PlannedMealsCard') =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer UI loading in Metro and Jest.
    require('./PlannedMealsCard');
  return { default: View, Sample };
};

export default defineDashboardCard({
  key: 'plannedMeals',
  title,
  description: (t: TFunction) =>
    t('dashboardAdditions.plannedMealsSubtitle', {
      defaultValue: 'What you planned to eat this day and what is logged',
    }),
  category: 'nutrition',
  preview: 'food',
  defaultVisible: false,
  isNew: true,

  defaultSize: { columnSpan: 4, rowSpan: 2 },
  minSize: { columnSpan: 2, rowSpan: 1 },
  maxSize: { columnSpan: 4, rowSpan: 3 },
  heightMode: 'grid',

  refreshKeys: () => [mealPlannerQueryKeyRoot],
  onPress: (navigation) => navigation.navigate('MealPlans'),
  settings: {
    schema,
    defaults: { showTitle: true },
    loadEditor: loadAdditionEditor<Settings>([
      { key: 'showTitle', label: additionLabels.showTitle },
    ]),
  },
  loadView,
  loadSample: async () => ({ default: (await loadView()).Sample }),
});
