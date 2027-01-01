import { z } from 'zod';
import type { TFunction } from 'i18next';
import { shoesQueryKey } from '../../../../hooks/queryKeys';
import { loadAdditionEditor } from '../additionResources';
import { additionLabels } from '../additionLabels';
import { defineDashboardCard } from '../defineDashboardCard';

const schema = z.object({ showTitle: z.boolean() }).strict();
export type Settings = z.infer<typeof schema>;

export const title = (t: TFunction) =>
  t('dashboardAdditions.shoeMileage', { defaultValue: 'Shoe Mileage' });

const loadView = async () => {
  const { default: View, Sample }: typeof import('./ShoeMileageCard') =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer UI loading in Metro and Jest.
    require('./ShoeMileageCard');
  return { default: View, Sample };
};

export default defineDashboardCard({
  key: 'shoeMileage',
  title,
  description: (t: TFunction) =>
    t('dashboardAdditions.shoeMileageSubtitle', {
      defaultValue: 'Distance on each pair against its limit',
    }),
  category: 'activity',
  preview: 'exercise-running',
  defaultVisible: false,
  isNew: true,
  defaultSize: { columnSpan: 2, rowSpan: 2 },
  minSize: { columnSpan: 2, rowSpan: 1 },
  maxSize: { columnSpan: 4, rowSpan: 3 },
  heightMode: 'grid',
  refreshKeys: () => [shoesQueryKey],
  onPress: (navigation) => navigation.navigate('Shoes'),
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
