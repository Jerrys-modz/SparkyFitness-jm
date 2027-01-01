import { z } from 'zod';
import type { TFunction } from 'i18next';
import { injuriesQueryKey } from '../../../../hooks/queryKeys';
import { loadAdditionEditor } from '../additionResources';
import { additionLabels } from '../additionLabels';
import { defineDashboardCard } from '../defineDashboardCard';

const schema = z.object({ showTitle: z.boolean() }).strict();
export type Settings = z.infer<typeof schema>;

export const title = (t: TFunction) =>
  t('dashboardAdditions.injuryCheckin', { defaultValue: 'Injury Check-In' });

const loadView = async () => {
  const { default: View, Sample }: typeof import('./InjuryCheckinCard') =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer UI loading in Metro and Jest.
    require('./InjuryCheckinCard');
  return { default: View, Sample };
};

export default defineDashboardCard({
  key: 'injuryCheckin',
  title,
  description: (t: TFunction) =>
    t('dashboardAdditions.injuryCheckinSubtitle', {
      defaultValue:
        'Open injuries, the last pain rating and a button to log one',
    }),
  category: 'wellness',
  preview: 'symptoms',
  defaultVisible: false,
  isNew: true,
  feature: 'injuries',
  defaultSize: { columnSpan: 4, rowSpan: 1 },
  minSize: { columnSpan: 2, rowSpan: 1 },
  maxSize: { columnSpan: 4, rowSpan: 3 },
  heightMode: 'grid',
  refreshKeys: () => [injuriesQueryKey],
  onPress: (navigation) => navigation.navigate('Injuries'),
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
