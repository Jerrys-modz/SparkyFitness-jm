import { ActivityIndicator } from 'react-native';
import { NotSearchable } from './SettingsTarget';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  FRONT_OF_PACK_REGIONS,
  isNutrientLevelRegion,
  resolveNutrientLevelThresholds,
  nutrientLevelThresholdsAreCustom,
  type FrontOfPackRegion,
} from '@workspace/shared';
import Toast from 'react-native-toast-message';
import BottomSheetPicker from './BottomSheetPicker';
import SettingsRow from './SettingsRow';
import { usePreferences } from '../hooks/usePreferences';
import { useServerConnection } from '../hooks/useServerConnection';
import { preferencesQueryKey } from '../hooks/queryKeys';
import { updatePreferences } from '../services/api/preferencesApi';
import type { UserPreferences } from '../types/preferences';

/** Account-level front-of-pack warning region. Nutri-Score itself is the `nutriScore` optional feature. */
export default function NutriScoreSetting({
  onOpenThresholds,
}: {
  /** Opens the screen where the person sets their own US/UK cut-offs. */
  onOpenThresholds?: () => void;
}) {
  const { t } = useTranslation();
  const { isConnected } = useServerConnection();
  const { preferences, isLoading, isError, refetch } = usePreferences({
    enabled: isConnected,
  });
  const client = useQueryClient();
  const mutation = useMutation({
    scope: { id: 'nutri-score-preference' },
    mutationFn: (update: Partial<UserPreferences>) => updatePreferences(update),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: preferencesQueryKey });
    },
    onError: () =>
      Toast.show({
        type: 'error',
        text1: t('settings.nutriScore.saveFailed', {
          defaultValue: 'Could not save food label settings.',
        }),
      }),
  });
  if (!isConnected) return null;

  const regionTitle = t('settings.nutriScore.regionTitle', {
    defaultValue: 'Front-of-pack labels',
  });
  if (isError)
    return (
      <NotSearchable reason="the caller wraps the setting">
        <SettingsRow
          title={regionTitle}
          subtitle={t('settings.nutriScore.loadFailed', {
            defaultValue: 'Could not load preference. Tap to retry.',
          })}
          onPress={() => {
            void refetch();
          }}
        />
      </NotSearchable>
    );

  const regionLabels: Record<FrontOfPackRegion, string> = {
    none: t('settings.nutriScore.regionNone', { defaultValue: 'None' }),
    brazil: t('settings.nutriScore.regionBrazil', {
      defaultValue: 'Brazil (ANVISA)',
    }),
    chile: t('settings.nutriScore.regionChile', { defaultValue: 'Chile' }),
    mexico: t('settings.nutriScore.regionMexico', { defaultValue: 'Mexico' }),
    usa: t('settings.nutriScore.regionUsa', {
      defaultValue: 'United States (FDA, proposed)',
    }),
    uk: t('settings.nutriScore.regionUk', {
      defaultValue: 'United Kingdom (traffic light)',
    }),
  };
  const busy = isLoading || mutation.isPending;
  const region = preferences?.front_of_pack_region ?? 'none';
  const customThresholds =
    isNutrientLevelRegion(region) &&
    nutrientLevelThresholdsAreCustom(
      region,
      resolveNutrientLevelThresholds(preferences?.nutrient_level_thresholds)
    );

  return (
    <NotSearchable reason="the caller wraps the setting">
      <SettingsRow
        title={regionTitle}
        subtitle={t('settings.nutriScore.regionSubtitle', {
          defaultValue:
            'Warning seals or low, medium and high ratings for sugar, fat and salt.',
        })}
        subtitleNumberOfLines={0}
        rightAccessory={
          busy ? (
            <ActivityIndicator />
          ) : (
            <BottomSheetPicker
              value={preferences?.front_of_pack_region ?? 'none'}
              options={FRONT_OF_PACK_REGIONS.map((value) => ({
                value,
                label: regionLabels[value],
              }))}
              title={regionTitle}
              onSelect={(value) =>
                mutation.mutate({ front_of_pack_region: value })
              }
              containerStyle={{ flex: 1, maxWidth: 160 }}
            />
          )
        }
      />
      {onOpenThresholds && isNutrientLevelRegion(region) ? (
        <SettingsRow
          testID="nutrient-thresholds-row"
          title={t('nutrientThresholds.rowTitle', {
            defaultValue: 'Your thresholds',
          })}
          subtitle={
            customThresholds
              ? t('nutrientThresholds.rowCustom', {
                  defaultValue: 'Changed from the published values',
                })
              : t('nutrientThresholds.rowPublished', {
                  defaultValue: 'Using the published values',
                })
          }
          onPress={onOpenThresholds}
        />
      ) : null}
    </NotSearchable>
  );
}
