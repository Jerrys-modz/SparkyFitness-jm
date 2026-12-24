import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { formatTreadmillPace, parseTreadmillPace } from '@workspace/shared';

import { runTreadmillPaceQueryKey } from '../hooks/queryKeys';
import {
  fetchRunTreadmillPace,
  saveRunTreadmillPace,
} from '../services/api/garminApi';
import FormInput from './FormInput';
import Button from './ui/Button';

interface Props {
  entryId: string;
  unit: 'km' | 'miles';
}

/**
 * The belt pace of one treadmill run synced from Garmin, for a day it was not
 * the usual one. Shows nothing for any other activity.
 */
const RunBeltPace: React.FC<Props> = ({ entryId, unit }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: runTreadmillPaceQueryKey(entryId),
    queryFn: () => fetchRunTreadmillPace(entryId),
    retry: false,
  });
  // Null until something is typed: the field then shows what is saved.
  const [typed, setTyped] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (secPerKm: number | null) =>
      saveRunTreadmillPace(entryId, secPerKm),
    onSuccess: (saved) => {
      queryClient.setQueryData(runTreadmillPaceQueryKey(entryId), saved);
      setTyped(null);
      // Paces feed the diary, the reports, best efforts and the coaches.
      void queryClient.invalidateQueries();
    },
  });

  if (!data?.available) return null;

  const saved =
    data.secPerKm === null ? '' : formatTreadmillPace(data.secPerKm, unit);
  const text = typed ?? saved;
  const empty = text.trim() === '';
  const secPerKm = empty ? null : parseTreadmillPace(text, unit);
  const invalid = !empty && secPerKm === null;
  const label = t('exerciseStatistics.cardio.beltPace', {
    defaultValue: 'Belt pace of this run',
  });

  return (
    <View testID="run-belt-pace" className="mt-3">
      <Text className="text-text-secondary text-sm mb-1">{label}</Text>
      <View className="flex-row items-center" style={{ gap: 12 }}>
        <FormInput
          className="flex-1"
          keyboardType="numbers-and-punctuation"
          value={text}
          placeholder={t('exerciseStatistics.cardio.beltPaceWatch', {
            defaultValue: 'Watch',
          })}
          accessibilityLabel={label}
          onChangeText={(value) => {
            save.reset();
            setTyped(value);
          }}
        />
        <Text className="text-text-secondary text-base">
          /
          {unit === 'miles'
            ? t('exerciseStatistics.cardio.unitMi', { defaultValue: 'mi' })
            : t('exerciseStatistics.cardio.unitKm', { defaultValue: 'km' })}
        </Text>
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
            : t('exerciseStatistics.cardio.beltPaceError', {
                defaultValue:
                  'Could not use this pace. Check that it fits the distance of the run.',
              })}
        </Text>
      ) : null}
      <Text className="text-text-secondary text-sm mt-2">
        {t('exerciseStatistics.cardio.beltPaceHint', {
          defaultValue:
            "Sets the running laps of this run only. Leave it empty to use the watch's own laps.",
        })}
      </Text>
    </View>
  );
};

export default RunBeltPace;
