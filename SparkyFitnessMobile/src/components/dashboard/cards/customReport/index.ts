import { z } from 'zod';
import type { TFunction } from 'i18next';
import {
  customReportDataQueryKeyRoot,
  customReportsQueryKey,
} from '../../../../hooks/queryKeys';
import { defineDashboardCard } from '../defineDashboardCard';

const schema = z
  .object({
    reportId: z.string().max(64).nullable(),
    range: z.enum(['7d', '30d', '90d']),
  })
  .strict();
export type Settings = z.infer<typeof schema>;

export const title = (t: TFunction) =>
  t('dashboardAdditions.customReport', { defaultValue: 'Custom Report' });

const loadView = async () => {
  const { default: View }: typeof import('./CustomReportCard') =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer UI loading in Metro and Jest.
    require('./CustomReportCard');
  return { default: View };
};

export default defineDashboardCard({
  key: 'customReport',
  title,
  description: (t: TFunction) =>
    t('dashboardAdditions.customReportSubtitle', {
      defaultValue: 'One of your saved reports as a chart',
    }),
  category: 'general',
  preview: 'bars',
  defaultVisible: false,
  isNew: true,
  refreshKeys: () => [customReportsQueryKey, customReportDataQueryKeyRoot],
  settings: {
    schema,
    defaults: { reportId: null, range: '30d' },
    loadEditor: async () => {
      const editor: typeof import('./CustomReportEditor') =
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer UI loading in Metro and Jest.
        require('./CustomReportEditor');
      return { default: editor.default };
    },
  },
  loadView,
});
