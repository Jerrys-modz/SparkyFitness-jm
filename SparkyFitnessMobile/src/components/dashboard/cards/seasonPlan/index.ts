import { z } from 'zod';
import type { TFunction } from 'i18next';
import {
  runProgramQueryKey,
  seasonPlanQueryKey,
} from '../../../../hooks/queryKeys';
import { loadAdditionEditor } from '../additionResources';
import { additionLabels } from '../additionLabels';
import { defineDashboardCard } from '../defineDashboardCard';

const schema = z.object({ showTitle: z.boolean() }).strict();
export type Settings = z.infer<typeof schema>;

export const title = (t: TFunction) =>
  t('dashboardAdditions.seasonPlan', { defaultValue: 'Season Plan' });

const loadView = async () => {
  const { default: View, Sample }: typeof import('./SeasonPlanCard') =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer UI loading in Metro and Jest.
    require('./SeasonPlanCard');
  return { default: View, Sample };
};

export default defineDashboardCard({
  key: 'seasonPlan',
  title,
  description: (t: TFunction) =>
    t('dashboardAdditions.seasonPlanSubtitle', {
      defaultValue:
        'Your training block, the week you are in and what comes next',
    }),
  category: 'activity',
  preview: 'calendar',
  defaultVisible: false,
  isNew: true,
  defaultSize: { columnSpan: 4, rowSpan: 1 },
  minSize: { columnSpan: 2, rowSpan: 1 },
  maxSize: { columnSpan: 4, rowSpan: 3 },
  heightMode: 'grid',
  refreshKeys: () => [seasonPlanQueryKey, runProgramQueryKey],
  onPress: (navigation) => navigation.navigate('SeasonPlan'),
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
