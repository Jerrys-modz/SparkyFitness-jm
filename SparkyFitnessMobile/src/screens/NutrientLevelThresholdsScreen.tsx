import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, ScrollView, TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCSSVariable } from 'uniwind';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Toast from 'react-native-toast-message';
import {
  NUTRIENT_LEVEL_DEFAULTS,
  UK_LEVEL_NUTRIENTS,
  UK_LEVEL_TABLES,
  isNutrientLevelRegion,
  nutrientLevelThresholdIssues,
  nutrientLevelThresholdsAreCustom,
  resolveNutrientLevelThresholds,
  withUkThreshold,
  withUsaThreshold,
  type NutrientLevelRegion,
  type NutrientLevelThresholdOverrides,
  type UkLevelNutrient,
  type UkThresholdKey,
  type UsaThresholdKey,
} from '@workspace/shared';

import Button from '../components/ui/Button';
import { useActiveWorkoutBarPadding } from '../components/ActiveWorkoutBar';
import { useNativeIOSHeadersActive } from '../services/nativeTabBarPreference';
import { useScreenHeader } from '../hooks/useScreenHeader';
import { usePreferences } from '../hooks/usePreferences';
import { preferencesQueryKey } from '../hooks/queryKeys';
import { updatePreferences } from '../services/api/preferencesApi';
import { parseDecimalInput } from '../utils/numericInput';
import { formatLocalizedNumber } from '../localization';
import type { RootStackScreenProps } from '../types/navigation';

type NutrientLevelThresholdsScreenProps =
  RootStackScreenProps<'NutrientLevelThresholds'>;

const UK_KEYS: readonly UkThresholdKey[] = [
  'low_max',
  'high_above',
  'portion_high_above',
];

interface ThresholdFieldProps {
  value: number;
  max: number;
  accessibilityLabel: string;
  testID: string;
  customized: boolean;
  onCommit: (value: number) => void;
}

/**
 * One cut-off. Keeps what is typed as text and writes a number back on blur,
 * so clearing the box to retype it does not snap to a value on each keystroke.
 */
const ThresholdField: React.FC<ThresholdFieldProps> = ({
  value,
  max,
  accessibilityLabel,
  testID,
  customized,
  onCommit,
}) => {
  const [draft, setDraft] = useState<string | null>(null);
  const [textPrimary, accent] = useCSSVariable([
    '--color-text-primary',
    '--color-accent-primary',
  ]) as [string, string];
  return (
    <TextInput
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      value={
        draft ?? formatLocalizedNumber(value, { maximumFractionDigits: 2 })
      }
      onChangeText={(text) =>
        setDraft(text.replace(/[^0-9.,]/g, '').slice(0, 6))
      }
      onBlur={() => {
        if (draft !== null) {
          const parsed = parseDecimalInput(draft);
          if (Number.isFinite(parsed) && parsed >= 0 && parsed <= max) {
            onCommit(parsed);
          }
        }
        setDraft(null);
      }}
      keyboardType="decimal-pad"
      selectTextOnFocus
      className="font-semibold text-center bg-raised rounded-lg"
      style={{
        width: 64,
        height: 40,
        paddingVertical: 0,
        fontSize: 16,
        lineHeight: 16,
        color: textPrimary,
        borderWidth: customized ? 1 : 0,
        borderColor: accent,
      }}
    />
  );
};

const NutrientLevelThresholdsScreen: React.FC<
  NutrientLevelThresholdsScreenProps
> = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const activeWorkoutBarPadding = useActiveWorkoutBarPadding('stack');
  const usesNativeHeader = useNativeIOSHeadersActive();
  const client = useQueryClient();
  const { preferences } = usePreferences();
  const region = preferences?.front_of_pack_region ?? 'none';
  const overrides: NutrientLevelThresholdOverrides =
    preferences?.nutrient_level_thresholds ?? {};
  const resolved = resolveNutrientLevelThresholds(overrides);
  const issues = nutrientLevelThresholdIssues(resolved);

  const header = useScreenHeader({
    title: t('nutrientThresholds.title', { defaultValue: 'Your thresholds' }),
    left: { kind: 'back' },
  });

  const mutation = useMutation({
    scope: { id: 'nutrient-level-thresholds' },
    mutationFn: (next: NutrientLevelThresholdOverrides) =>
      updatePreferences({ nutrient_level_thresholds: next }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: preferencesQueryKey });
    },
    onError: () =>
      Toast.show({
        type: 'error',
        text1: t('nutrientThresholds.saveFailed', {
          defaultValue: 'Could not save your thresholds.',
        }),
      }),
  });

  /** An order that cannot hold is not sent: the server would refuse it. */
  const save = (next: NutrientLevelThresholdOverrides) => {
    const nextIssues = nutrientLevelThresholdIssues(
      resolveNutrientLevelThresholds(next)
    );
    if (nextIssues.length > 0) {
      Toast.show({
        type: 'error',
        text1: t('nutrientThresholds.order', {
          defaultValue: 'Each Low must be below its High.',
        }),
      });
      return;
    }
    mutation.mutate(next);
  };

  const activeRegion: NutrientLevelRegion | null = isNutrientLevelRegion(region)
    ? region
    : null;
  const custom =
    activeRegion !== null &&
    nutrientLevelThresholdsAreCustom(activeRegion, resolved);

  const nutrientLabels: Record<UkLevelNutrient, string> = {
    fat: t('foodDetail.levels.fat', { defaultValue: 'Fat' }),
    saturated_fat: t('foodDetail.levels.saturatedFat', {
      defaultValue: 'Sat fat',
    }),
    sugars: t('foodDetail.levels.sugars', { defaultValue: 'Sugars' }),
    salt: t('foodDetail.levels.salt', { defaultValue: 'Salt' }),
  };
  const ukKeyLabels: Record<UkThresholdKey, string> = {
    low_max: t('nutrientThresholds.lowMax', { defaultValue: 'Low up to' }),
    high_above: t('nutrientThresholds.highAbove', {
      defaultValue: 'High above',
    }),
    portion_high_above: t('nutrientThresholds.portionHighAbove', {
      defaultValue: 'High per portion',
    }),
  };
  const usaKeyLabels: Record<UsaThresholdKey, string> = {
    low_max_percent: t('nutrientThresholds.usaLow', {
      defaultValue: 'Low up to (% DV)',
    }),
    high_min_percent: t('nutrientThresholds.usaHigh', {
      defaultValue: 'High from (% DV)',
    }),
  };

  return (
    <View className="flex-1 bg-background">
      {header}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: 16,
          paddingBottom: insets.bottom + 80 + activeWorkoutBarPadding,
        }}
        contentInsetAdjustmentBehavior={
          usesNativeHeader ? 'automatic' : 'never'
        }
      >
        {activeRegion === null ? (
          <Text
            testID="nutrient-thresholds-none"
            className="text-text-secondary text-sm"
          >
            {t('nutrientThresholds.pickRegion', {
              defaultValue:
                'Choose the United States or United Kingdom label in App Settings to set your own thresholds.',
            })}
          </Text>
        ) : (
          <>
            <Text className="text-text-secondary text-sm mb-4">
              {activeRegion === 'usa'
                ? t('nutrientThresholds.helpUsa', {
                    defaultValue:
                      'Rates saturated fat, sodium and added sugars by % Daily Value per serving. The FDA proposal is Low at 5% or less and High at 20% or more.',
                  })
                : t('nutrientThresholds.helpUk', {
                    defaultValue:
                      'Grams per 100 g (food) or 100 ml (drink). Low is at or below, High is above. A portion over 100 g (150 ml for a drink) is also High above its per-portion limit. The published values are the UK guidance.',
                  })}
            </Text>

            {activeRegion === 'usa' ? (
              <View className="gap-3">
                {(['low_max_percent', 'high_min_percent'] as const).map(
                  (key) => (
                    <View
                      key={key}
                      className="flex-row items-center justify-between"
                    >
                      <Text className="text-text-primary text-base">
                        {usaKeyLabels[key]}
                      </Text>
                      <ThresholdField
                        testID={`threshold-usa-${key}`}
                        accessibilityLabel={usaKeyLabels[key]}
                        value={resolved.usa[key]}
                        max={100}
                        customized={
                          resolved.usa[key] !== NUTRIENT_LEVEL_DEFAULTS.usa[key]
                        }
                        onCommit={(value) =>
                          save(
                            withUsaThreshold(overrides, key, Math.round(value))
                          )
                        }
                      />
                    </View>
                  )
                )}
              </View>
            ) : (
              UK_LEVEL_TABLES.map((table) => (
                <View key={table} className="mb-5">
                  <Text className="text-text-primary text-base font-semibold mb-2">
                    {table === 'food'
                      ? t('nutrientThresholds.food', {
                          defaultValue: 'Food (per 100 g)',
                        })
                      : t('nutrientThresholds.drink', {
                          defaultValue: 'Drink (per 100 ml)',
                        })}
                  </Text>
                  <View className="flex-row mb-1">
                    <View style={{ flex: 1 }} />
                    {UK_KEYS.map((key) => (
                      <Text
                        key={key}
                        className="text-text-secondary text-xs text-center"
                        style={{ width: 64, marginLeft: 6 }}
                      >
                        {ukKeyLabels[key]}
                      </Text>
                    ))}
                  </View>
                  {UK_LEVEL_NUTRIENTS.map((nutrient) => (
                    <View key={nutrient} className="flex-row items-center mb-2">
                      <Text
                        className="text-text-primary text-base"
                        style={{ flex: 1 }}
                      >
                        {nutrientLabels[nutrient]}
                      </Text>
                      {UK_KEYS.map((key) => (
                        <View key={key} style={{ marginLeft: 6 }}>
                          <ThresholdField
                            testID={`threshold-uk-${table}-${nutrient}-${key}`}
                            accessibilityLabel={`${table === 'food' ? 'Food' : 'Drink'} ${nutrientLabels[nutrient]} ${ukKeyLabels[key]}`}
                            value={resolved.uk[table][nutrient][key]}
                            max={100}
                            customized={
                              resolved.uk[table][nutrient][key] !==
                              NUTRIENT_LEVEL_DEFAULTS.uk[table][nutrient][key]
                            }
                            onCommit={(value) =>
                              save(
                                withUkThreshold(
                                  overrides,
                                  table,
                                  nutrient,
                                  key,
                                  value
                                )
                              )
                            }
                          />
                        </View>
                      ))}
                    </View>
                  ))}
                </View>
              ))
            )}

            {issues.length > 0 ? (
              <Text className="text-text-danger text-sm mb-3">
                {t('nutrientThresholds.order', {
                  defaultValue: 'Each Low must be below its High.',
                })}
              </Text>
            ) : null}

            <Button
              testID="nutrient-thresholds-reset"
              variant="secondary"
              disabled={!custom || mutation.isPending}
              onPress={() => {
                const rest = { ...overrides };
                delete rest[activeRegion];
                save(rest);
              }}
            >
              {t('nutrientThresholds.reset', {
                defaultValue: 'Reset to published',
              })}
            </Button>
          </>
        )}
      </ScrollView>
    </View>
  );
};

export default NutrientLevelThresholdsScreen;
