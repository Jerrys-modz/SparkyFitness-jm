import React from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import type {
  NutrientLevel,
  NutrientLevelEntry,
  NutrientLevelNutrient,
  NutrientLevelRegion,
  NutrientLevels,
} from '@workspace/shared';

interface NutrientLevelChipsProps {
  region: NutrientLevelRegion;
  levels: NutrientLevels;
  /** The person's own thresholds rate these, not the published ones. */
  custom?: boolean;
}

// The UK label is a traffic light; the FDA box is black and white, so the US
// chips stay neutral and only the word carries the level.
const UK_LEVEL_CLASSES: Record<NutrientLevel, { chip: string; text: string }> =
  {
    low: { chip: 'bg-bg-success', text: 'text-white' },
    medium: { chip: 'bg-bg-warning', text: 'text-black' },
    high: { chip: 'bg-bg-danger', text: 'text-white' },
  };

function formatAmount(entry: NutrientLevelEntry): string {
  if (entry.amount === null) return '';
  const digits = entry.unit === 'mg' || entry.amount >= 10 ? 0 : 1;
  return `${Number(entry.amount.toFixed(digits))} ${entry.unit}`;
}

/** The low / medium / high rating per nutrient for the United States or the United Kingdom. */
const NutrientLevelChips: React.FC<NutrientLevelChipsProps> = ({
  region,
  levels,
  custom = false,
}) => {
  const { t } = useTranslation();

  const nutrientLabels: Record<NutrientLevelNutrient, string> = {
    fat: t('foodDetail.levels.fat', { defaultValue: 'Fat' }),
    saturated_fat: t('foodDetail.levels.saturatedFat', {
      defaultValue: 'Sat fat',
    }),
    sugars: t('foodDetail.levels.sugars', { defaultValue: 'Sugars' }),
    added_sugars: t('foodDetail.levels.addedSugars', {
      defaultValue: 'Added sugars',
    }),
    sodium: t('foodDetail.levels.sodium', { defaultValue: 'Sodium' }),
    salt: t('foodDetail.levels.salt', { defaultValue: 'Salt' }),
  };
  const levelLabels: Record<NutrientLevel, string> = {
    low: t('foodDetail.levels.low', { defaultValue: 'Low' }),
    medium: t('foodDetail.levels.medium', { defaultValue: 'Med' }),
    high: t('foodDetail.levels.high', { defaultValue: 'High' }),
  };
  const unknownLabel = t('foodDetail.levels.unknown', {
    defaultValue: 'Not given',
  });

  let caption: string;
  if (region === 'usa') {
    caption = t('foodDetail.levels.captionUsa', {
      defaultValue:
        'Nutrition Info per serving, % Daily Value (FDA proposed rule)',
    });
  } else if (levels.basis === 'per_100ml') {
    caption = t('foodDetail.levels.captionUk100ml', {
      defaultValue: 'UK traffic light, per 100 ml',
    });
  } else {
    caption = t('foodDetail.levels.captionUk100g', {
      defaultValue: 'UK traffic light, per 100 g',
    });
  }

  if (custom) {
    caption = `${caption} ${t('foodDetail.levels.custom', {
      defaultValue: '(your thresholds)',
    })}`;
  }

  return (
    <View testID={`nutrient-levels-${region}`} className="gap-2">
      <Text className="text-xs text-text-secondary">{caption}</Text>
      <View className="flex-row flex-wrap gap-2">
        {levels.entries.map((entry) => {
          const value =
            entry.level === null
              ? ''
              : region === 'usa'
                ? `${entry.daily_value_percent}%`
                : formatAmount(entry);
          const level = entry.level ? levelLabels[entry.level] : unknownLabel;
          const colors =
            entry.level === null
              ? {
                  chip: 'border border-dashed border-border-subtle',
                  text: 'text-text-secondary',
                }
              : region === 'uk'
                ? UK_LEVEL_CLASSES[entry.level]
                : {
                    chip: 'border border-text-primary',
                    text: 'text-text-primary',
                  };
          return (
            <View
              key={entry.nutrient}
              testID={`nutrient-level-${entry.nutrient}`}
              accessibilityLabel={`${nutrientLabels[entry.nutrient]} ${value} ${level}`}
              className={`flex-row items-center gap-1 rounded-full px-3 py-1 ${colors.chip}`}
            >
              <Text className={`text-xs ${colors.text}`}>
                {nutrientLabels[entry.nutrient]}
                {value ? ` ${value}` : ''}
              </Text>
              <Text className={`text-xs font-bold uppercase ${colors.text}`}>
                {level}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
};

export default NutrientLevelChips;
