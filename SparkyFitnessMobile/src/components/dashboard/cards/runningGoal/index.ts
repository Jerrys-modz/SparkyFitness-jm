import { z } from 'zod';
import type { TFunction } from 'i18next';
import { runGoalsQueryKey } from '../../../../hooks/queryKeys';

import { loadAdditionEditor } from '../additionResources';
import { additionLabels } from '../additionLabels';
import { defineDashboardCard } from '../defineDashboardCard';

const schema = z.object({ showTitle: z.boolean() }).strict();
export type Settings = z.infer<typeof schema>;

export const title = (t: TFunction) =>
  t('dashboardAdditions.runningGoal', { defaultValue: 'Running Goal' });

const loadView = async () => {
  const { default: View, Sample }: typeof import('./RunningGoalCard') =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer UI loading in Metro and Jest.
    require('./RunningGoalCard');
  return { default: View, Sample };
};

export default defineDashboardCard({
  key: 'runningGoal',
  title,
  description: (t: TFunction) =>
    t('dashboardAdditions.runningGoalSubtitle', {
      defaultValue: 'Distance run this week against your weekly goal',
    }),
  category: 'activity',
  preview: 'exercise-running',
  defaultVisible: false,
  isNew: true,

  defaultSize: { columnSpan: 2, rowSpan: 1 },
  minSize: { columnSpan: 2, rowSpan: 1 },
  maxSize: { columnSpan: 4, rowSpan: 3 },
  heightMode: 'grid',

  refreshKeys: () => [runGoalsQueryKey],
  onPress: (navigation) => navigation.navigate('RunPrograms'),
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
