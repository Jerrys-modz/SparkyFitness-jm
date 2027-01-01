import { z } from 'zod';
import type { TFunction } from 'i18next';
import { insightsQueryKeyRoot } from '../../../../hooks/queryKeys';
import { loadAdditionEditor } from '../additionResources';
import { additionLabels } from '../additionLabels';
import { defineDashboardCard } from '../defineDashboardCard';

const schema = z.object({ showTitle: z.boolean() }).strict();
export type Settings = z.infer<typeof schema>;

export const title = (t: TFunction) =>
  t('dashboardAdditions.whatAffectsMe', { defaultValue: 'What Affects Me' });

const loadView = async () => {
  const { default: View, Sample }: typeof import('./WhatAffectsMeCard') =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer UI loading in Metro and Jest.
    require('./WhatAffectsMeCard');
  return { default: View, Sample };
};

export default defineDashboardCard({
  key: 'whatAffectsMe',
  title,
  description: (t: TFunction) =>
    t('dashboardAdditions.whatAffectsMeSubtitle', {
      defaultValue: 'A finding from your own last 90 days',
    }),
  category: 'wellness',
  preview: 'sparkles',
  defaultVisible: false,
  isNew: true,
  defaultSize: { columnSpan: 4, rowSpan: 1 },
  minSize: { columnSpan: 2, rowSpan: 1 },
  maxSize: { columnSpan: 4, rowSpan: 3 },
  heightMode: 'grid',
  refreshKeys: () => [insightsQueryKeyRoot],
  onPress: (navigation) => navigation.navigate('CompareReport'),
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
