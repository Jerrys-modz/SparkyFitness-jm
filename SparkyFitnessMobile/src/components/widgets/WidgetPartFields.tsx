import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import {
  CUSTOM_REPORT_CHART_TYPES,
  WIDGET_CHART_RANGES,
  WIDGET_LABEL_MAX_LENGTH,
  WIDGET_METRICS,
  customReportSourceOf,
  isWidgetAccent,
  isWidgetMetric,
  widgetReportMetric,
  type CustomReportDataSource,
  type CustomReportResponse,
  type CustomReportSourceKey,
  type WidgetChartOptions,
  type WidgetLayoutMetric,
  type WidgetMetricKey,
  type WidgetStyle,
} from '@workspace/shared';

import { customReportChartLabels } from '../../constants/customReportMetrics';
import { useWidgetAccentColors } from '../../hooks/useWidgetAccentColors';
import {
  canShowDraftMetric,
  setDraftMetricAccent,
  setDraftMetricLabel,
  toggleDraftMetric,
  widgetAccentLabels,
  widgetMetricLabels,
  widgetMetricName,
} from '../../utils/widgetBuilder';
import { widgetColorValue } from '../../utils/widgetColors';
import BottomSheetPicker, { type PickerSection } from '../BottomSheetPicker';
import FormInput from '../FormInput';
import SettingsRow, { SettingsRowGroup } from '../SettingsRow';
import Switch from '../ui/Switch';
import WidgetColorField from './WidgetColorField';
import { WidgetChip, WidgetHelp, WidgetSectionTitle } from './WidgetFormParts';

/** What a whole widget and one part of a mixed widget have in common. */
export interface EditableWidgetPart {
  style: WidgetStyle;
  metrics: WidgetLayoutMetric[];
  chart: WidgetChartOptions;
}

/** "My numbers" in the chart source picker. */
const OWN_NUMBERS = 'numbers';

/** How a chart is drawn: from which numbers, how far back and in what form. */
const ChartFields: React.FC<{
  chart: WidgetChartOptions;
  reports: readonly CustomReportResponse[];
  onChange: (changes: Partial<WidgetChartOptions>) => void;
}> = ({ chart, reports, onChange }) => {
  const { t } = useTranslation();
  const chartLabels = customReportChartLabels(t);
  const reportOptions = [
    {
      value: OWN_NUMBERS,
      label: t('widgets.editor.chartOwnNumbers', {
        defaultValue: 'Numbers I pick',
      }),
    },
    ...reports.map((r) => ({ value: r.id, label: r.name })),
  ];
  const goalTitle = t('widgets.editor.chartGoal', {
    defaultValue: 'Goal line',
  });
  const trendTitle = t('widgets.editor.chartTrend', {
    defaultValue: 'Trend line',
  });
  return (
    <>
      <WidgetSectionTitle>
        {t('widgets.editor.chartSource', { defaultValue: 'Chart' })}
      </WidgetSectionTitle>
      <WidgetHelp>
        {t('widgets.editor.chartSourceHelp', {
          defaultValue:
            'Draw the numbers you pick here, or a custom chart you saved in Reports with its own lines, formulas and colors.',
        })}
      </WidgetHelp>
      <BottomSheetPicker
        value={chart.reportId ?? OWN_NUMBERS}
        options={reportOptions}
        onSelect={(id) =>
          onChange({ reportId: id === OWN_NUMBERS ? undefined : id })
        }
        placeholder={t('widgets.editor.chartMissing', {
          defaultValue: 'This chart is no longer available',
        })}
        title={t('widgets.editor.chartSource', { defaultValue: 'Chart' })}
      />

      <WidgetSectionTitle>
        {t('widgets.editor.chartRange', { defaultValue: 'Time shown' })}
      </WidgetSectionTitle>
      <View className="flex-row flex-wrap gap-2">
        {WIDGET_CHART_RANGES.map((days) => (
          <WidgetChip
            key={days}
            label={t('widgets.editor.chartDays', {
              defaultValue: '{{count}} days',
              count: days,
            })}
            selected={chart.days === days}
            onPress={() => onChange({ days })}
          />
        ))}
      </View>

      {!chart.reportId ? (
        <>
          <WidgetSectionTitle>
            {t('widgets.editor.chartType', { defaultValue: 'Drawn as' })}
          </WidgetSectionTitle>
          <View className="flex-row flex-wrap gap-2">
            {CUSTOM_REPORT_CHART_TYPES.map((type) => (
              <WidgetChip
                key={type}
                label={chartLabels[type]}
                selected={chart.type === type}
                onPress={() => onChange({ type })}
              />
            ))}
          </View>
        </>
      ) : null}

      <View className="mt-3">
        <SettingsRowGroup>
          {!chart.reportId ? (
            <SettingsRow
              title={trendTitle}
              rightAccessory={
                <Switch
                  accessibilityLabel={trendTitle}
                  value={chart.trend}
                  onValueChange={(trend) => onChange({ trend })}
                />
              }
            />
          ) : null}
          <SettingsRow
            title={goalTitle}
            subtitle={t('widgets.editor.chartGoalHelp', {
              defaultValue:
                "For calories, macros, water, steps, exercise minutes and weight. Uses today's goal.",
            })}
            rightAccessory={
              <Switch
                accessibilityLabel={goalTitle}
                value={chart.goal}
                onValueChange={(goal) => onChange({ goal })}
              />
            }
          />
        </SettingsRowGroup>
      </View>
    </>
  );
};

/** One number's own name and color. */
const NumberRow: React.FC<{
  item: WidgetLayoutMetric;
  onChange: (change: (part: EditableWidgetPart) => EditableWidgetPart) => void;
}> = ({ item, onChange }) => {
  const { t } = useTranslation();
  const accentColors = useWidgetAccentColors();
  const accentLabels = widgetAccentLabels(t);
  const [open, setOpen] = useState(false);
  const name = widgetMetricName(item, widgetMetricLabels(t));
  const automatic = t('widgets.editor.colorAuto', {
    defaultValue: 'Automatic',
  });
  const colorLabel = t('widgets.editor.colorFor', {
    defaultValue: 'Color for {{metric}}',
    metric: name,
  });
  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-3">
        <View className="flex-1">
          <FormInput
            value={item.label ?? ''}
            maxLength={WIDGET_LABEL_MAX_LENGTH}
            placeholder={name}
            accessibilityLabel={t('widgets.editor.labelFor', {
              defaultValue: 'Name for {{metric}}',
              metric: name,
            })}
            onChangeText={(label) =>
              onChange((part) => setDraftMetricLabel(part, item.metric, label))
            }
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={colorLabel}
          accessibilityState={{ expanded: open }}
          accessibilityValue={{
            text: !item.accent
              ? automatic
              : isWidgetAccent(item.accent)
                ? accentLabels[item.accent]
                : item.accent,
          }}
          onPress={() => setOpen((current) => !current)}
          hitSlop={8}
          className="rounded-full border-2 border-border-strong"
          style={({ pressed }) => ({
            width: 32,
            height: 32,
            backgroundColor: item.accent
              ? widgetColorValue(item.accent, accentColors)
              : undefined,
            opacity: pressed ? 0.7 : 1,
          })}
        />
      </View>
      {open ? (
        <View className="gap-3 pb-2" testID={`number-color-${item.metric}`}>
          <View className="flex-row">
            <WidgetChip
              label={automatic}
              selected={!item.accent}
              onPress={() =>
                onChange((part) =>
                  setDraftMetricAccent(part, item.metric, undefined)
                )
              }
            />
          </View>
          <WidgetColorField
            value={item.accent}
            label={colorLabel}
            onChange={(accent) =>
              onChange((part) =>
                setDraftMetricAccent(part, item.metric, accent)
              )
            }
          />
        </View>
      ) : null}
    </View>
  );
};

/** Which numbers are shown, and their names and colors. */
const NumberFields: React.FC<{
  part: EditableWidgetPart;
  max: number;
  /** Custom report numbers that can be added. */
  reportSections: PickerSection<CustomReportSourceKey>[];
  labelOf: (source: CustomReportDataSource) => string | null | undefined;
  onChange: (change: (part: EditableWidgetPart) => EditableWidgetPart) => void;
}> = ({ part, max, reportSections, labelOf, onChange }) => {
  const { t } = useTranslation();
  const metricLabels = widgetMetricLabels(t);
  const isFull = part.metrics.length >= max;
  const customNumbers = part.metrics.filter((m) => !isWidgetMetric(m.metric));
  const toggle = (metric: WidgetMetricKey, name?: string) =>
    onChange((current) => toggleDraftMetric(current, metric, max, name));
  const addCustomNumber = (key: CustomReportSourceKey) => {
    const metric = widgetReportMetric(key);
    // The picker adds; a number already on the widget is left alone.
    if (part.metrics.some((m) => m.metric === metric)) return;
    toggle(metric, labelOf(customReportSourceOf(key)) ?? '');
  };
  const moreNumbers = t('widgets.editor.moreNumbers', {
    defaultValue: 'More numbers',
  });
  return (
    <>
      <WidgetSectionTitle>
        {t('widgets.editor.numbers', { defaultValue: 'Numbers' })}
      </WidgetSectionTitle>
      <WidgetHelp>
        {t('widgets.editor.numbersHelp', {
          defaultValue:
            'Pick up to {{max}} for this size. {{selected}} chosen.',
          max,
          selected: part.metrics.length,
        })}
      </WidgetHelp>
      <View className="flex-row flex-wrap gap-2">
        {WIDGET_METRICS.map((metric) => {
          const selected = part.metrics.some((m) => m.metric === metric);
          return (
            <WidgetChip
              key={metric}
              label={metricLabels[metric]}
              selected={selected}
              disabled={
                !selected && (isFull || !canShowDraftMetric(part, metric))
              }
              onPress={() => toggle(metric)}
            />
          );
        })}
        {customNumbers.map((m) => (
          <WidgetChip
            key={m.metric}
            label={widgetMetricName(m, metricLabels)}
            selected
            onPress={() => toggle(m.metric)}
          />
        ))}
        {!isFull ? (
          <BottomSheetPicker
            value={'' as CustomReportSourceKey}
            sections={reportSections}
            onSelect={addCustomNumber}
            searchable
            title={moreNumbers}
            renderTrigger={({ onPress }) => (
              <WidgetChip
                label={`+ ${moreNumbers}`}
                selected={false}
                onPress={onPress}
              />
            )}
          />
        ) : null}
      </View>

      <WidgetSectionTitle>
        {t('widgets.editor.labels', {
          defaultValue: 'Number names and colors',
        })}
      </WidgetSectionTitle>
      <WidgetHelp>
        {t('widgets.editor.labelsHelp', {
          defaultValue:
            'Optional. Rename a number to fit your widget, for example "Protein" to "P", or tap the dot to give it its own color.',
        })}
      </WidgetHelp>
      <View className="gap-2">
        {part.metrics.map((m) => (
          <NumberRow key={m.metric} item={m} onChange={onChange} />
        ))}
      </View>
    </>
  );
};

/** Everything a style draws: its chart options and its numbers. */
const WidgetPartFields: React.FC<{
  part: EditableWidgetPart;
  max: number;
  reports: readonly CustomReportResponse[];
  reportSections: PickerSection<CustomReportSourceKey>[];
  labelOf: (source: CustomReportDataSource) => string | null | undefined;
  onChange: (change: (part: EditableWidgetPart) => EditableWidgetPart) => void;
}> = ({ part, max, reports, reportSections, labelOf, onChange }) => {
  const isChart = part.style === 'chart';
  return (
    <>
      {isChart ? (
        <ChartFields
          chart={part.chart}
          reports={reports}
          onChange={(changes) =>
            onChange((current) => ({
              ...current,
              chart: { ...current.chart, ...changes },
            }))
          }
        />
      ) : null}
      {!isChart || !part.chart.reportId ? (
        <NumberFields
          part={part}
          max={max}
          reportSections={reportSections}
          labelOf={labelOf}
          onChange={onChange}
        />
      ) : null}
    </>
  );
};

export default WidgetPartFields;
