import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { formatTreadmillPace, parseTreadmillPace } from '@workspace/shared';

import { useGarminLinked } from '../hooks/useGarminWorkoutPush';
import { garminTreadmillPaceQueryKey } from '../hooks/queryKeys';
import {
  fetchGarminTreadmillPace,
  saveGarminTreadmillPace,
} from '../services/api/garminApi';
import FormInput from './FormInput';
import PastTreadmillRuns from './PastTreadmillRuns';
import { SettingsRowGroup } from './SettingsRow';
import Button from './ui/Button';

interface Props {
  unit: 'km' | 'miles';
  unitLabel: string;
}

/**
 * The belt pace the server uses for the running laps of treadmill runs synced
 * from Garmin. Shown only with Garmin linked, on a server that has the setting.
 */
const GarminTreadmillPaceSetting: React.FC<Props> = ({ unit, unitLabel }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const linked = useGarminLinked();
  const { data } = useQuery({
    queryKey: garminTreadmillPaceQueryKey,
    queryFn: fetchGarminTreadmillPace,
    enabled: linked,
    retry: false,
  });
  // Null until something is typed: the field then shows what is saved.
  const [typed, setTyped] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: saveGarminTreadmillPace,
    onSuccess: (saved) => {
      queryClient.setQueryData(garminTreadmillPaceQueryKey, saved);
      setTyped(null);
    },
  });

  if (!linked || !data) return null;

  const saved =
    data.secPerKm === null ? '' : formatTreadmillPace(data.secPerKm, unit);
  const text = typed ?? saved;
  const empty = text.trim() === '';
  const secPerKm = empty ? null : parseTreadmillPace(text, unit);
  const invalid = !empty && secPerKm === null;
  const label = t('treadmillSettings.garminPace', {
    defaultValue: 'Belt pace',
  });

  return (
    <View testID="garmin-treadmill-pace">
      <SettingsRowGroup
        title={t('treadmillSettings.garminSection', {
          defaultValue: 'Garmin treadmill runs',
        })}
        subtitle={t('treadmillSettings.garminSectionHint', {
          defaultValue:
            'A Garmin watch guesses distance on a treadmill. New treadmill runs from Garmin use this pace for their running laps instead. Leave it empty to turn it off.',
        })}
      >
        <View className="px-4 py-3">
          <Text className="text-text-secondary text-sm mb-1">{label}</Text>
          <View className="flex-row items-center" style={{ gap: 12 }}>
            <FormInput
              className="flex-1"
              keyboardType="numbers-and-punctuation"
              value={text}
              placeholder={t('treadmillSettings.garminPaceOff', {
                defaultValue: 'Off',
              })}
              accessibilityLabel={label}
              onChangeText={setTyped}
            />
            <Text className="text-text-secondary text-base">/{unitLabel}</Text>
            <Button
              variant="secondary"
              disabled={invalid || text === saved || save.isPending}
              onPress={() => save.mutate(secPerKm)}
            >
              {t('common.save', { defaultValue: 'Save' })}
            </Button>
          </View>
          {invalid || save.isError ? (
            <Text className="text-text-danger-subtle text-sm mt-2">
              {invalid
                ? t('treadmillSettings.garminPaceInvalid', {
                    defaultValue:
                      'Enter a pace as minutes and seconds, such as 9:30.',
                  })
                : t('treadmillSettings.garminPaceError', {
                    defaultValue: 'Could not save the treadmill pace.',
                  })}
            </Text>
          ) : null}
        </View>
        {data.secPerKm !== null ? (
          <PastTreadmillRuns
            secPerKm={data.secPerKm}
            unit={unit}
            unitLabel={unitLabel}
          />
        ) : null}
      </SettingsRowGroup>
    </View>
  );
};

export default GarminTreadmillPaceSetting;
