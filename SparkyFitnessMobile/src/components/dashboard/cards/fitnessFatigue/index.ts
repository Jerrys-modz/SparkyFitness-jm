import { z } from 'zod';
import type { TFunction } from 'i18next';
import { fitnessFatigueRootQueryKey } from '../../../../hooks/queryKeys';
import { loadAdditionEditor } from '../additionResources';
import { additionLabels } from '../additionLabels';
import { defineDashboardCard } from '../defineDashboardCard';

const schema = z
  .object({ showTitle: z.boolean(), days: z.enum(['30', '90']) })
  .strict();
export type Settings = z.infer<typeof schema>;

export const title = (t: TFunction) =>
  t('dashboardAdditions.fitnessFatigue', {
    defaultValue: 'Fitness and Fatigue',
  });

const loadView = async () => {
  const { default: View, Sample }: typeof import('./FitnessFatigueCard') =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer UI loading in Metro and Jest.
    require('./FitnessFatigueCard');
  return { default: View, Sample };
};

export default defineDashboardCard({
  key: 'fitnessFatigue',
  title,
  description: (t: TFunction) =>
    t('dashboardAdditions.fitnessFatigueSubtitle', {
      defaultValue: 'What you have built, recent strain and how fresh you are',
    }),
  category: 'activity',
  preview: 'heart-rate',
  defaultVisible: false,
  isNew: true,
  defaultSize: { columnSpan: 2, rowSpan: 2 },
  minSize: { columnSpan: 2, rowSpan: 1 },
  maxSize: { columnSpan: 4, rowSpan: 3 },
  heightMode: 'grid',
  refreshKeys: () => [fitnessFatigueRootQueryKey],
  onPress: (navigation) => navigation.navigate('ExerciseStatistics'),
  settings: {
    schema,
    defaults: { showTitle: true, days: '30' },
    loadEditor: loadAdditionEditor<Settings>([
      { key: 'showTitle', label: additionLabels.showTitle },
      {
        key: 'days',
        label: additionLabels.days,
        options: [{ value: '30' }, { value: '90' }],
      },
    ]),
  },
  loadView,
  loadSample: async () => ({ default: (await loadView()).Sample }),
});
