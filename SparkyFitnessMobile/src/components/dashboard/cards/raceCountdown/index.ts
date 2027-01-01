import { z } from 'zod';
import type { TFunction } from 'i18next';
import { racesQueryKey } from '../../../../hooks/queryKeys';

import { loadAdditionEditor } from '../additionResources';
import { additionLabels } from '../additionLabels';
import { defineDashboardCard } from '../defineDashboardCard';

const schema = z.object({ showTitle: z.boolean() }).strict();
export type Settings = z.infer<typeof schema>;

export const title = (t: TFunction) =>
  t('dashboardAdditions.raceCountdown', { defaultValue: 'Race Countdown' });

const loadView = async () => {
  const { default: View, Sample }: typeof import('./RaceCountdownCard') =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer UI loading in Metro and Jest.
    require('./RaceCountdownCard');
  return { default: View, Sample };
};

export default defineDashboardCard({
  key: 'raceCountdown',
  title,
  description: (t: TFunction) =>
    t('dashboardAdditions.raceCountdownSubtitle', {
      defaultValue: 'Days to your next race, with its distance and goal time',
    }),
  category: 'activity',
  preview: 'trophy',
  defaultVisible: false,
  isNew: true,

  defaultSize: { columnSpan: 2, rowSpan: 1 },
  minSize: { columnSpan: 2, rowSpan: 1 },
  maxSize: { columnSpan: 4, rowSpan: 3 },
  heightMode: 'grid',

  refreshKeys: () => [racesQueryKey],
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
