import { z } from 'zod';
import type { TFunction } from 'i18next';
import { personalRecordsRootQueryKey } from '../../../../hooks/queryKeys';
import { loadAdditionEditor } from '../additionResources';
import { additionLabels } from '../additionLabels';
import { defineDashboardCard } from '../defineDashboardCard';

const schema = z
  .object({
    showTitle: z.boolean(),
    sport: z.enum(['all', 'strength', 'cardio']),
  })
  .strict();
export type Settings = z.infer<typeof schema>;

export const title = (t: TFunction) =>
  t('dashboardAdditions.personalRecords', { defaultValue: 'Personal Records' });

const loadView = async () => {
  const { default: View, Sample }: typeof import('./PersonalRecordsCard') =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer UI loading in Metro and Jest.
    require('./PersonalRecordsCard');
  return { default: View, Sample };
};

export default defineDashboardCard({
  key: 'personalRecords',
  title,
  description: (t: TFunction) =>
    t('dashboardAdditions.personalRecordsSubtitle', {
      defaultValue: 'Your newest lifting and distance records',
    }),
  category: 'activity',
  preview: 'trophy',
  defaultVisible: false,
  isNew: true,
  defaultSize: { columnSpan: 2, rowSpan: 2 },
  minSize: { columnSpan: 2, rowSpan: 1 },
  maxSize: { columnSpan: 4, rowSpan: 3 },
  heightMode: 'grid',
  refreshKeys: () => [personalRecordsRootQueryKey],
  onPress: (navigation) => navigation.navigate('PersonalRecords'),
  settings: {
    schema,
    defaults: { showTitle: true, sport: 'all' },
    loadEditor: loadAdditionEditor<Settings>([
      { key: 'showTitle', label: additionLabels.showTitle },
      {
        key: 'sport',
        label: additionLabels.sport,
        options: [
          { value: 'all', label: additionLabels.all },
          { value: 'strength', label: additionLabels.strength },
          { value: 'cardio', label: additionLabels.cardio },
        ],
      },
    ]),
  },
  loadView,
  loadSample: async () => ({ default: (await loadView()).Sample }),
});
