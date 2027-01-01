import { z } from 'zod';
import type { TFunction } from 'i18next';
import { shoppingListQueryKey } from '../../../../hooks/queryKeys';

import { loadAdditionEditor } from '../additionResources';
import { additionLabels } from '../additionLabels';
import { defineDashboardCard } from '../defineDashboardCard';

const schema = z.object({ showTitle: z.boolean() }).strict();
export type Settings = z.infer<typeof schema>;

export const title = (t: TFunction) =>
  t('dashboardAdditions.shoppingList', { defaultValue: 'Shopping List' });

const loadView = async () => {
  const { default: View, Sample }: typeof import('./ShoppingListCard') =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer UI loading in Metro and Jest.
    require('./ShoppingListCard');
  return { default: View, Sample };
};

export default defineDashboardCard({
  key: 'shoppingList',
  title,
  description: (t: TFunction) =>
    t('dashboardAdditions.shoppingListSubtitle', {
      defaultValue: 'What is left to buy, to tick off as you go',
    }),
  category: 'nutrition',
  preview: 'check-in',
  defaultVisible: false,
  isNew: true,

  defaultSize: { columnSpan: 2, rowSpan: 2 },
  minSize: { columnSpan: 2, rowSpan: 1 },
  maxSize: { columnSpan: 4, rowSpan: 3 },
  heightMode: 'grid',
  offline: true,
  refreshKeys: () => [shoppingListQueryKey],
  onPress: (navigation) => navigation.navigate('ShoppingList'),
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
