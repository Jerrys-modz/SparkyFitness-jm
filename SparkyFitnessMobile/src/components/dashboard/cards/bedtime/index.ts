import { z } from 'zod';
import type { TFunction } from 'i18next';
import { bedtimeQueryKey } from '../../../../hooks/queryKeys';

import { loadAdditionEditor } from '../additionResources';
import { additionLabels } from '../additionLabels';
import { defineDashboardCard } from '../defineDashboardCard';

const schema = z.object({ showTitle: z.boolean() }).strict();
export type Settings = z.infer<typeof schema>;

export const title = (t: TFunction) =>
  t('dashboardAdditions.bedtimeCard', { defaultValue: 'Bedtime Tonight' });

const loadView = async () => {
  const { default: View, Sample }: typeof import('./BedtimeDashboardCard') =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer UI loading in Metro and Jest.
    require('./BedtimeDashboardCard');
  return { default: View, Sample };
};

export default defineDashboardCard({
  key: 'bedtime',
  title,
  description: (t: TFunction) =>
    t('dashboardAdditions.bedtimeCardSubtitle', {
      defaultValue: 'When to go to bed tonight for the sleep you need',
    }),
  category: 'wellness',
  preview: 'sleep-bedtime',
  defaultVisible: false,
  isNew: true,

  defaultSize: { columnSpan: 2, rowSpan: 1 },
  minSize: { columnSpan: 2, rowSpan: 1 },
  maxSize: { columnSpan: 4, rowSpan: 3 },
  heightMode: 'grid',

  refreshKeys: () => [bedtimeQueryKey],
  onPress: (navigation) => navigation.navigate('SleepAnalytics'),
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
