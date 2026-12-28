import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import {
  DEFAULT_WIDGET_CHART_OPTIONS,
  DEFAULT_WIDGET_SECTIONS,
  WIDGET_MIN_SECTIONS,
  WIDGET_SECTION_STYLES,
  widgetMaxSections,
  widgetSectionMaxMetrics,
  type CustomReportDataSource,
  type CustomReportResponse,
  type CustomReportSourceKey,
  type WidgetSectionStyle,
} from '@workspace/shared';
import { useCSSVariable } from 'uniwind';

import {
  moveDraftSectionUp,
  reconcileWidgetDraft,
  updateDraftSection,
  widgetStyleLabels,
  type WidgetDraft,
} from '../../utils/widgetBuilder';
import type { PickerSection } from '../BottomSheetPicker';
import Icon, { type IconName } from '../Icon';
import { WidgetChip, WidgetHelp, WidgetSectionTitle } from './WidgetFormParts';
import WidgetPartFields from './WidgetPartFields';

const IconButton: React.FC<{
  icon: IconName;
  label: string;
  disabled: boolean;
  onPress: () => void;
}> = ({ icon, label, disabled, onPress }) => {
  const [color] = useCSSVariable(['--color-text-secondary']) as [string];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => ({ opacity: disabled ? 0.3 : pressed ? 0.6 : 1 })}
    >
      <Icon name={icon} size={20} color={color} />
    </Pressable>
  );
};

/** The parts of a mixed widget, each with a style and numbers of its own. */
const WidgetSectionsField: React.FC<{
  draft: WidgetDraft;
  reports: readonly CustomReportResponse[];
  reportSections: PickerSection<CustomReportSourceKey>[];
  labelOf: (source: CustomReportDataSource) => string | null | undefined;
  onChange: (change: (draft: WidgetDraft) => WidgetDraft) => void;
}> = ({ draft, reports, reportSections, labelOf, onChange }) => {
  const { t } = useTranslation();
  const styleLabels = widgetStyleLabels(t);
  const { sections, family } = draft;
  const addPart = () =>
    onChange((current) =>
      reconcileWidgetDraft({
        ...current,
        sections: [
          ...current.sections,
          DEFAULT_WIDGET_SECTIONS[current.sections.length] ??
            DEFAULT_WIDGET_SECTIONS[0],
        ],
      })
    );
  return (
    <>
      <WidgetSectionTitle>
        {t('widgets.editor.parts', { defaultValue: 'Parts' })}
      </WidgetSectionTitle>
      <WidgetHelp>
        {t('widgets.editor.partsHelp', {
          defaultValue:
            'A medium widget shows 2 parts side by side. A large one stacks up to 3.',
        })}
      </WidgetHelp>
      <View className="gap-3">
        {sections.map((section, index) => {
          const number = index + 1;
          return (
            <View
              key={index}
              testID={`widget-part-${number}`}
              className="rounded-xl border border-border-subtle bg-surface p-3"
            >
              <View className="flex-row items-center gap-4 mb-2">
                <Text className="flex-1 text-base font-semibold text-text-primary">
                  {t('widgets.editor.partTitle', {
                    defaultValue: 'Part {{number}}',
                    number,
                  })}
                </Text>
                <IconButton
                  icon="chevron-up"
                  label={t('widgets.editor.partMoveUp', {
                    defaultValue: 'Move part {{number}} up',
                    number,
                  })}
                  disabled={index === 0}
                  onPress={() =>
                    onChange((current) => moveDraftSectionUp(current, index))
                  }
                />
                <IconButton
                  icon="trash"
                  label={t('widgets.editor.partRemove', {
                    defaultValue: 'Remove part {{number}}',
                    number,
                  })}
                  disabled={sections.length <= WIDGET_MIN_SECTIONS}
                  onPress={() =>
                    onChange((current) =>
                      reconcileWidgetDraft({
                        ...current,
                        sections: current.sections.filter(
                          (_, i) => i !== index
                        ),
                      })
                    )
                  }
                />
              </View>
              <View className="flex-row flex-wrap gap-2">
                {WIDGET_SECTION_STYLES.map((style) => (
                  <WidgetChip
                    key={style}
                    label={styleLabels[style]}
                    selected={section.style === style}
                    onPress={() =>
                      onChange((current) =>
                        updateDraftSection(current, index, (s) => ({
                          ...s,
                          style,
                        }))
                      )
                    }
                  />
                ))}
              </View>
              <WidgetPartFields
                part={{
                  ...section,
                  chart: section.chart ?? DEFAULT_WIDGET_CHART_OPTIONS,
                }}
                max={widgetSectionMaxMetrics(family, section.style)}
                reports={reports}
                reportSections={reportSections}
                labelOf={labelOf}
                onChange={(change) =>
                  onChange((current) =>
                    updateDraftSection(current, index, (s) => {
                      const next = change({
                        ...s,
                        chart: s.chart ?? DEFAULT_WIDGET_CHART_OPTIONS,
                      });
                      return {
                        style: next.style as WidgetSectionStyle,
                        metrics: next.metrics,
                        chart: next.chart,
                      };
                    })
                  )
                }
              />
            </View>
          );
        })}
      </View>
      {sections.length < widgetMaxSections(family) ? (
        <View className="flex-row mt-3">
          <WidgetChip
            label={`+ ${t('widgets.editor.partAdd', {
              defaultValue: 'Add a part',
            })}`}
            selected={false}
            onPress={addPart}
          />
        </View>
      ) : null}
    </>
  );
};

export default WidgetSectionsField;
