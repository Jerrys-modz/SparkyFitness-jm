import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';
import { useTranslation } from 'react-i18next';
import {
  ecgStrips,
  readableGarminName,
  type EcgTrace,
} from '@workspace/shared';
import StatusView from '../components/StatusView';
import ReportScreenLayout from '../components/reports/ReportScreenLayout';
import { useGarminEcg } from '../hooks/useGarminRecords';
import { usePreferences } from '../hooks/usePreferences';
import { useScreenHeader } from '../hooks/useScreenHeader';
import type { RootStackScreenProps } from '../types/navigation';
import { formatDateWithYear } from '../utils/dayLabel';
import { formatDateToTimeLabel } from '../utils/entryTimeDisplay';
import { ecgLabel } from '../utils/garminRecordLabels';
import { EcgNote } from './GarminRecordsScreen';

type Props = RootStackScreenProps<'GarminEcg'>;

/** Seconds on one line: ten would be unreadably small on a phone. */
const STRIP_SECONDS = 5;

const EcgPaper: React.FC<{ trace: EcgTrace }> = ({ trace }) => {
  const { t } = useTranslation();
  const [boxWidth, setBoxWidth] = useState(0);
  const [lineColor, gridColor] = useCSSVariable([
    '--color-text-primary',
    '--color-border-subtle',
  ]) as [string, string];
  const { strips, width, height } = useMemo(
    () => ecgStrips(trace, STRIP_SECONDS),
    [trace]
  );
  // 5 mm squares, as on ECG paper.
  const grid = useMemo(() => {
    let path = '';
    for (let x = 0; x <= width; x += 5) path += `M${x} 0V${height}`;
    for (let y = 0; y <= height; y += 5) path += `M0 ${y}H${width}`;
    return path;
  }, [width, height]);

  return (
    <View
      className="gap-2"
      onLayout={(event) => setBoxWidth(event.nativeEvent.layout.width)}
    >
      {boxWidth > 0
        ? strips.map((strip) => (
            <View
              key={strip.startSeconds}
              className="bg-surface rounded-lg overflow-hidden"
              accessible
              accessibilityLabel={t('garminRecords.ecg.stripLabel', {
                defaultValue: 'ECG from second {{start}}',
                start: strip.startSeconds,
              })}
            >
              <Svg
                width={boxWidth}
                height={(boxWidth * height) / width}
                viewBox={`0 0 ${width} ${height}`}
              >
                <Path d={grid} stroke={gridColor} strokeWidth={0.2} />
                <Path
                  d={strip.path}
                  stroke={lineColor}
                  strokeWidth={0.5}
                  strokeLinejoin="round"
                  fill="none"
                />
              </Svg>
            </View>
          ))
        : null}
    </View>
  );
};

/** One ECG recording: Garmin's result and the trace, five seconds a line. */
const GarminEcgScreen: React.FC<Props> = ({ route }) => {
  const { t } = useTranslation();
  const { preferences } = usePreferences();
  const { data, isLoading, refetch } = useGarminEcg(route.params.id);
  const record = data?.record.kind === 'ecg' ? data.record : null;
  const header = useScreenHeader({
    title: t('garminRecords.ecg.title', { defaultValue: 'ECG' }),
    left: { kind: 'back' },
  });

  return (
    <ReportScreenLayout header={header}>
      {!data || !record ? (
        <StatusView
          loading={isLoading}
          icon="heart-rate"
          iconTone="muted"
          inline
          title={
            isLoading
              ? undefined
              : t('garminRecords.ecg.loadFailed', {
                  defaultValue: 'Could not load this recording',
                })
          }
          action={
            isLoading
              ? undefined
              : {
                  label: t('common.retry', { defaultValue: 'Retry' }),
                  onPress: () => {
                    void refetch();
                  },
                  variant: 'secondary',
                }
          }
        />
      ) : (
        <View className="gap-3">
          <View>
            <Text className="text-text-primary text-xl font-bold">
              {ecgLabel(t, record.data.classification)}
            </Text>
            <Text className="text-text-secondary text-sm mt-1">
              {[
                record.date && formatDateWithYear(record.date),
                record.time &&
                  formatDateToTimeLabel(
                    new Date(record.time),
                    preferences?.time_format
                  ),
                record.data.heart_rate &&
                  `${Math.round(record.data.heart_rate)} bpm`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
          <EcgPaper trace={data.trace} />
          <Text className="text-text-muted text-xs">
            {t('garminRecords.ecg.scale', {
              defaultValue:
                'Each line is 5 seconds. A large square is 0.2 s wide and 0.5 mV tall.',
            })}
          </Text>
          {record.data.symptoms.length > 0 ? (
            <Text className="text-text-primary text-sm">
              {t('garminRecords.ecg.symptoms', {
                defaultValue: 'Symptoms: {{list}}',
                list: record.data.symptoms.map(readableGarminName).join(', '),
              })}
            </Text>
          ) : null}
          <EcgNote />
        </View>
      )}
    </ReportScreenLayout>
  );
};

export default GarminEcgScreen;
