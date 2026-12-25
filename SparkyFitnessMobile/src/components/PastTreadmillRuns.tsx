import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { formatTreadmillPace } from '@workspace/shared';

import { pastTreadmillRunsQueryKey } from '../hooks/queryKeys';
import {
  fetchPastTreadmillRuns,
  fixPastTreadmillRuns,
} from '../services/api/garminApi';
import { METERS_PER_KM, METERS_PER_MILE } from '../utils/gpsRecording';
import { formatDateWithYear } from '../utils/dayLabel';
import SettingsRow from './SettingsRow';
import Button from './ui/Button';
import Switch from './ui/Switch';

interface Props {
  secPerKm: number;
  unit: 'km' | 'miles';
  unitLabel: string;
}

/** Shows what the belt pace would change in past runs, then changes them. */
const PastTreadmillRuns: React.FC<Props> = ({ secPerKm, unit, unitLabel }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: [...pastTreadmillRunsQueryKey, secPerKm],
    queryFn: fetchPastTreadmillRuns,
    retry: false,
  });
  const [open, setOpen] = useState(false);
  const [leftOut, setLeftOut] = useState<readonly string[]>([]);
  const fix = useMutation({
    mutationFn: fixPastTreadmillRuns,
    onSuccess: () => {
      setOpen(false);
      // Paces feed the diary, the reports, best efforts and the coaches.
      void queryClient.invalidateQueries();
    },
  });

  const runs = data?.runs ?? [];
  if (runs.length === 0) return null;

  const chosen = runs.filter((run) => !leftOut.includes(run.entryId));
  const pace = (value: number | null) =>
    value === null ? '–' : formatTreadmillPace(value, unit);
  const kmPerUnit = unit === 'miles' ? METERS_PER_MILE / METERS_PER_KM : 1;
  const distance = (km: number) => (km / kmPerUnit).toFixed(2);

  if (!open) {
    return (
      <Button variant="link" onPress={() => setOpen(true)}>
        {t('treadmillSettings.pastRunsOpen', {
          defaultValue: 'Fix past treadmill runs ({{count}})',
          defaultValue_one: 'Fix past treadmill runs ({{count}})',
          defaultValue_other: 'Fix past treadmill runs ({{count}})',
          count: runs.length,
        })}
      </Button>
    );
  }

  return (
    <View testID="past-treadmill-runs">
      <Text className="text-text-secondary text-sm px-4 pb-2">
        {t('treadmillSettings.pastRunsHint', {
          defaultValue:
            'This is the pace of the running laps now and after the fix. Turn off a run you did at another belt pace.',
        })}
      </Text>
      {runs.map((run) => {
        const before = distance(run.distanceKmBefore);
        const after = distance(run.distanceKmAfter);
        const title = `${formatDateWithYear(run.day)} · ${run.name}`;
        return (
          <SettingsRow
            key={run.entryId}
            title={title}
            subtitle={`${pace(run.paceBefore)} → ${pace(run.paceAfter)} /${unitLabel} · ${
              before === after ? after : `${before} → ${after}`
            } ${unitLabel}`}
            subtitleNumberOfLines={0}
            rightAccessory={
              <Switch
                accessibilityLabel={title}
                value={!leftOut.includes(run.entryId)}
                onValueChange={(on) =>
                  setLeftOut((ids) =>
                    on
                      ? ids.filter((id) => id !== run.entryId)
                      : [...ids, run.entryId]
                  )
                }
              />
            }
          />
        );
      })}
      {fix.isError ? (
        <Text className="text-text-danger-subtle text-sm px-4 pt-2">
          {t('treadmillSettings.pastRunsError', {
            defaultValue: 'Could not fix the runs. Nothing was changed.',
          })}
        </Text>
      ) : null}
      <View className="flex-row justify-end px-4 py-3" style={{ gap: 12 }}>
        <Button variant="secondary" onPress={() => setOpen(false)}>
          {t('common.cancel', { defaultValue: 'Cancel' })}
        </Button>
        <Button
          disabled={chosen.length === 0 || fix.isPending}
          onPress={() =>
            fix.mutate({
              entryIds: chosen.map((run) => run.entryId),
              secPerKm,
            })
          }
        >
          {t('treadmillSettings.pastRunsFix', {
            defaultValue: 'Fix {{count}} runs',
            defaultValue_one: 'Fix {{count}} run',
            defaultValue_other: 'Fix {{count}} runs',
            count: chosen.length,
          })}
        </Button>
      </View>
    </View>
  );
};

export default PastTreadmillRuns;
