import { z } from 'zod';
import type { TFunction } from 'i18next';
import { bloodPressureRootQueryKey } from '../../../../hooks/queryKeys';

import { loadAdditionEditor } from '../additionResources';
import { additionLabels } from '../additionLabels';
import { defineDashboardCard } from '../defineDashboardCard';

const schema = z
  .object({
    showTitle: z.boolean(),
    headline: z.enum(['latest', 'average']),
    days: z.enum(['7', '30', '90']),
  })
  .strict();
export type Settings = z.infer<typeof schema>;

export const title = (t: TFunction) =>
  t('dashboardAdditions.bloodPressure', { defaultValue: 'Blood Pressure' });

const loadView = async () => {
  const { default: View, Sample }: typeof import('./BloodPressureCard') =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer UI loading in Metro and Jest.
    require('./BloodPressureCard');
  return { default: View, Sample };
};

export default defineDashboardCard({
  key: 'bloodPressure',
  title,
  description: (t: TFunction) =>
    t('dashboardAdditions.bloodPressureSubtitle', {
      defaultValue: 'Your latest reading or average, with a trend',
    }),
  category: 'wellness',
  preview: 'heart-rate',
  defaultVisible: false,
  isNew: true,
  feature: 'bloodPressure',
  defaultSize: { columnSpan: 2, rowSpan: 2 },
  minSize: { columnSpan: 2, rowSpan: 1 },
  maxSize: { columnSpan: 4, rowSpan: 3 },
  heightMode: 'grid',

  refreshKeys: () => [bloodPressureRootQueryKey],
  onPress: (navigation) => navigation.navigate('BloodPressure'),
  settings: {
    schema,
    defaults: { showTitle: true, headline: 'latest', days: '30' },
    loadEditor: loadAdditionEditor<Settings>([
      { key: 'showTitle', label: additionLabels.showTitle },
      {
        key: 'headline',
        label: additionLabels.headline,
        options: [
          { value: 'latest', label: additionLabels.latest },
          { value: 'average', label: additionLabels.average },
        ],
      },
      {
        key: 'days',
        label: additionLabels.days,
        options: [{ value: '7' }, { value: '30' }, { value: '90' }],
      },
    ]),
  },
  loadView,
  loadSample: async () => ({ default: (await loadView()).Sample }),
});
