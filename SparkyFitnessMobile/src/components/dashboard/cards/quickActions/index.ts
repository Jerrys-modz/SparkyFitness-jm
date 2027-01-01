import { z } from 'zod';
import type { TFunction } from 'i18next';
import { APP_ICON_SHORTCUT_IDS } from '../../../../constants/appIconShortcuts';
import { defineDashboardCard } from '../defineDashboardCard';

export const MAX_ACTIONS = 8;

const schema = z
  .object({
    showTitle: z.boolean(),
    actions: z.array(z.enum(APP_ICON_SHORTCUT_IDS)).min(1).max(MAX_ACTIONS),
  })
  .strict();
export type Settings = z.infer<typeof schema>;

export const title = (t: TFunction) =>
  t('dashboardAdditions.quickActions', { defaultValue: 'Quick Actions' });

const loadView = async () => {
  const { default: View, Sample }: typeof import('./QuickActionsCard') =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer UI loading in Metro and Jest.
    require('./QuickActionsCard');
  return { default: View, Sample };
};

export default defineDashboardCard({
  key: 'quickActions',
  title,
  description: (t: TFunction) =>
    t('dashboardAdditions.quickActionsSubtitle', {
      defaultValue: 'Buttons you choose, such as Log water or Start workout',
    }),
  category: 'general',
  preview: 'add',
  defaultVisible: false,
  isNew: true,
  offline: true,
  defaultSize: { columnSpan: 4, rowSpan: 1 },
  minSize: { columnSpan: 2, rowSpan: 1 },
  maxSize: { columnSpan: 4, rowSpan: 3 },
  heightMode: 'grid',
  settings: {
    schema,
    defaults: {
      showTitle: true,
      actions: ['scan-food', 'log-water', 'start-workout', 'measurements'],
    },
    loadEditor: async () => {
      const editor: typeof import('./QuickActionsEditor') =
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer UI loading in Metro and Jest.
        require('./QuickActionsEditor');
      return { default: editor.default };
    },
  },
  loadView,
  loadSample: async () => ({ default: (await loadView()).Sample }),
});
