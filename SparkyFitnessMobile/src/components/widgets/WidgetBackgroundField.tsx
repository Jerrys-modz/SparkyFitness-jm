import React from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, View } from 'react-native';
import type { WidgetBackground } from '@workspace/shared';

import { DEFAULT_WIDGET_BACKGROUNDS } from '../../utils/widgetColors';
import { HexColorPicker } from './WidgetColorField';
import { WidgetChip, WidgetHelp, WidgetSectionTitle } from './WidgetFormParts';

/** What the widget is drawn on: the system's own, black, or picked colors. */
const WidgetBackgroundField: React.FC<{
  value: WidgetBackground | undefined;
  onChange: (background: WidgetBackground | undefined) => void;
}> = ({ value, onChange }) => {
  const { t } = useTranslation();
  const kinds: { kind: WidgetBackground['kind']; label: string }[] = [
    {
      kind: 'dark',
      label: t('widgets.editor.backgroundDark', { defaultValue: 'Black' }),
    },
    {
      kind: 'solid',
      label: t('widgets.editor.backgroundSolid', { defaultValue: 'One color' }),
    },
    {
      kind: 'gradient',
      label: t('widgets.editor.backgroundGradient', {
        defaultValue: 'Gradient',
      }),
    },
  ];
  const first = t('widgets.editor.backgroundFirst', {
    defaultValue: 'First color',
  });
  const second = t('widgets.editor.backgroundSecond', {
    defaultValue: 'Second color',
  });
  const hasColor = value !== undefined && value.kind !== 'dark';
  return (
    <View testID="widget-background">
      <WidgetSectionTitle>
        {t('widgets.editor.background', { defaultValue: 'Background' })}
      </WidgetSectionTitle>
      <WidgetHelp>
        {Platform.OS === 'ios'
          ? t('widgets.editor.backgroundHelp', {
              defaultValue:
                'Text turns light or dark to stay readable. Tinted and clear Home Screens and StandBy use their own background.',
            })
          : t('widgets.editor.backgroundHelpAndroid', {
              defaultValue: 'Text turns light or dark to stay readable.',
            })}
      </WidgetHelp>
      <View className="flex-row flex-wrap gap-2">
        <WidgetChip
          label={t('widgets.editor.backgroundAuto', {
            defaultValue: 'Standard',
          })}
          selected={!value}
          onPress={() => onChange(undefined)}
        />
        {kinds.map(({ kind, label }) => (
          <WidgetChip
            key={kind}
            label={label}
            selected={value?.kind === kind}
            onPress={() => {
              if (value?.kind === kind) return;
              const next = DEFAULT_WIDGET_BACKGROUNDS[kind];
              // A color already picked carries over between the two kinds.
              onChange(
                hasColor && next.kind !== 'dark'
                  ? { ...next, color: value.color }
                  : next
              );
            }}
          />
        ))}
      </View>
      {hasColor ? (
        <>
          {value.kind === 'gradient' ? (
            <WidgetSectionTitle>{first}</WidgetSectionTitle>
          ) : (
            <View className="h-3" />
          )}
          <HexColorPicker
            value={value.color}
            label={first}
            onChange={(color) => onChange({ ...value, color })}
          />
        </>
      ) : null}
      {value?.kind === 'gradient' ? (
        <>
          <WidgetSectionTitle>{second}</WidgetSectionTitle>
          <HexColorPicker
            value={value.color2}
            label={second}
            onChange={(color2) => onChange({ ...value, color2 })}
          />
        </>
      ) : null}
    </View>
  );
};

export default WidgetBackgroundField;
