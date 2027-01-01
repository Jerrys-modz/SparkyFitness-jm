import { z } from 'zod';
import type { TFunction } from 'i18next';
import { dailySummaryRootQueryKey } from '../../../../hooks/queryKeys';
import { loadAdditionEditor } from '../additionResources';
import { additionLabels } from '../additionLabels';
import { defineDashboardCard } from '../defineDashboardCard';

const schema = z.object({ showTitle: z.boolean() }).strict();
export type Settings = z.infer<typeof schema>;

export const title = (t: TFunction) =>
  t('dashboardAdditions.weeklyBudget', {
    defaultValue: 'Weekly Calorie Budget',
  });

const loadView = async () => {
  const { default: View, Sample }: typeof import('./WeeklyBudgetCard') =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer UI loading in Metro and Jest.
    require('./WeeklyBudgetCard');
  return { default: View, Sample };
};

export default defineDashboardCard({
  key: 'weeklyBudget',
  title,
  description: (t: TFunction) =>
    t('dashboardAdditions.weeklyBudgetSubtitle', {
      defaultValue:
        'What is left for the week and the target it gives this day',
    }),
  category: 'nutrition',
  preview: 'progress',
  defaultVisible: false,
  isNew: true,
  offline: true,
  defaultSize: { columnSpan: 2, rowSpan: 2 },
  minSize: { columnSpan: 2, rowSpan: 1 },
  maxSize: { columnSpan: 4, rowSpan: 2 },
  heightMode: 'grid',
  refreshKeys: () => [dailySummaryRootQueryKey],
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
