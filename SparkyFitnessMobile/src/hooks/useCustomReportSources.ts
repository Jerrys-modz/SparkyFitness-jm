import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  customReportSourceKey,
  isCustomReportCategory,
  withoutHiddenCategories,
  type CustomReportDataSource,
  type CustomReportMetricKey,
  type CustomReportSeries,
  type CustomReportSourceKey,
} from '@workspace/shared';

import type { PickerSection } from '../components/BottomSheetPicker';
import {
  customMetricLabel,
  customMetricSections,
} from '../constants/customReportMetrics';
import type { CustomCategory } from '../types/customMeasurements';
import { useCustomCategories } from './useCustomMeasurements';
import { useMobileFeatures } from './useMobileFeatures';

/** The longest name a series, or a widget number, can carry. */
export const CUSTOM_REPORT_LABEL_MAX = 60;

const metricsOf = (
  series: readonly CustomReportSeries[]
): CustomReportMetricKey[] =>
  series.flatMap((s) => (s.source.kind === 'metric' ? [s.source.metric] : []));

const categoryLabel = (category: CustomCategory): string =>
  (category.display_name || category.name).slice(0, CUSTOM_REPORT_LABEL_MAX);

const categoryKey = (id: string): CustomReportSourceKey =>
  customReportSourceKey({ kind: 'category', categoryId: id });

/**
 * What a series can plot: the metrics, then the person's own numeric measurements. `used`
 * is an existing series, whose choice stays listed when its feature is off or its category
 * was deleted.
 */
export function useCustomReportSources(used?: CustomReportSeries) {
  const { t } = useTranslation();
  const { isEnabled, hiddenCustomCategories } = useMobileFeatures();
  const { data } = useCustomCategories();
  const categories = useMemo(
    () => (data ?? []).filter(isCustomReportCategory),
    [data]
  );

  const sections = useMemo<PickerSection<CustomReportSourceKey>[]>(() => {
    const own = withoutHiddenCategories(categories, hiddenCustomCategories).map(
      (category) => ({
        label: categoryLabel(category),
        value: categoryKey(category.id),
      })
    );
    if (used?.source.kind === 'category') {
      const { categoryId } = used.source;
      const value = categoryKey(categoryId);
      if (!own.some((option) => option.value === value)) {
        const category = categories.find((c) => c.id === categoryId);
        own.push({
          label: category ? categoryLabel(category) : used.label,
          value,
        });
      }
    }
    return [
      ...customMetricSections(t, isEnabled, used ? metricsOf([used]) : []),
      ...(own.length > 0
        ? [
            {
              title: t('customReports.edit.ownMeasurements', {
                defaultValue: 'Your measurements',
              }),
              options: own,
            },
          ]
        : []),
    ];
  }, [t, isEnabled, hiddenCustomCategories, categories, used]);

  const labelOf = (source: CustomReportDataSource): string | null => {
    if (source.kind === 'metric') return customMetricLabel(source.metric, t);
    const category = categories.find((c) => c.id === source.categoryId);
    return category ? categoryLabel(category) : null;
  };
  return { sections, labelOf, categories };
}
