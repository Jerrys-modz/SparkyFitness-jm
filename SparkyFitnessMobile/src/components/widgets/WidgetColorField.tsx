import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import {
  WIDGET_ACCENTS,
  isWidgetHexColor,
  type WidgetColor,
  type WidgetHexColor,
} from '@workspace/shared';
import { useCSSVariable } from 'uniwind';

import { useWidgetAccentColors } from '../../hooks/useWidgetAccentColors';
import { normalizeHexColor } from '../../utils/shareColor';
import { widgetAccentLabels } from '../../utils/widgetBuilder';
import { WIDGET_COLOR_PALETTE } from '../../utils/widgetColors';
import FormInput from '../FormInput';
import { WidgetChip } from './WidgetFormParts';

const Swatch: React.FC<{
  color: string | undefined;
  label: string;
  selected: boolean;
  size: number;
  onPress: () => void;
}> = ({ color, label, selected, size, onPress }) => {
  // The selected swatch is ringed in Ink Navy so it reads on every theme.
  const [ring] = useCSSVariable(['--color-text-primary']) as [string];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={4}
      className="rounded-full"
      style={({ pressed }) => ({
        width: size,
        height: size,
        backgroundColor: color,
        borderWidth: selected ? 3 : 0,
        borderColor: ring,
        opacity: pressed ? 0.7 : 1,
      })}
    />
  );
};

/** Ready-made colors by shade, and a box for the code of any other. */
const HexColorPicker: React.FC<{
  value: WidgetHexColor | undefined;
  /** What the color is for, read out with the code box. */
  label: string;
  onChange: (color: WidgetHexColor) => void;
}> = ({ value, label, onChange }) => {
  const { t } = useTranslation();
  // What is being typed, until it is a whole color.
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <View className="gap-3">
      <View className="flex-row flex-wrap gap-2">
        {WIDGET_COLOR_PALETTE.map((color, i) => (
          <Swatch
            key={i}
            color={color}
            label={color}
            selected={value?.toLowerCase() === color}
            size={28}
            onPress={() => {
              setTyped(null);
              onChange(color);
            }}
          />
        ))}
      </View>
      <FormInput
        value={typed ?? value ?? ''}
        maxLength={7}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={t('widgets.editor.colorCode', {
          defaultValue: 'Color code, e.g. 3366FF',
        })}
        accessibilityLabel={t('widgets.editor.colorCodeFor', {
          defaultValue: 'Color code: {{name}}',
          name: label,
        })}
        onChangeText={(text) => {
          setTyped(text);
          // Six digits only: the first three of a longer code are not a color yet.
          const hex =
            text.replace('#', '').length === 6 ? normalizeHexColor(text) : null;
          if (isWidgetHexColor(hex)) onChange(hex);
        }}
        onBlur={() => setTyped(null)}
      />
    </View>
  );
};

/** Any color: the widget accents first, then a palette and a color code. */
const WidgetColorField: React.FC<{
  value: WidgetColor | undefined;
  label: string;
  onChange: (color: WidgetColor) => void;
}> = ({ value, label, onChange }) => {
  const { t } = useTranslation();
  const accentColors = useWidgetAccentColors();
  const accentLabels = widgetAccentLabels(t);
  const isCustom = isWidgetHexColor(value);
  const [open, setOpen] = useState(isCustom);
  return (
    <View className="gap-3">
      <View className="flex-row flex-wrap items-center gap-3">
        {WIDGET_ACCENTS.map((accent) => (
          <Swatch
            key={accent}
            color={accentColors[accent]}
            label={accentLabels[accent]}
            selected={value === accent}
            size={36}
            onPress={() => onChange(accent)}
          />
        ))}
        <WidgetChip
          label={t('widgets.editor.moreColors', {
            defaultValue: 'More colors',
          })}
          selected={isCustom}
          onPress={() => setOpen((current) => !current)}
        />
      </View>
      {open ? (
        <HexColorPicker
          value={isCustom ? value : undefined}
          label={label}
          onChange={onChange}
        />
      ) : null}
    </View>
  );
};

export { HexColorPicker };
export default WidgetColorField;
