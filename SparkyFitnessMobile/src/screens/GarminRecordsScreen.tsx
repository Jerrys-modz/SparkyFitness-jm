import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  HEALTH_SNAPSHOT_UNITS,
  formatRaceTime,
  garminAmount,
  garminPersonalRecordInfo,
  garminPersonalRecords,
  garminRecordsOfKind,
  lifestyleHabits,
  powerCurveHighlights,
  readableGarminName,
  shortDuration,
  type GarminRecord,
  type GarminRecordMeasure,
} from '@workspace/shared';
import StatusView from '../components/StatusView';
import TrendBarChart from '../components/TrendBarChart';
import { formatTooltipDate } from '../components/charts/chartFormatting';
import ReportScreenLayout from '../components/reports/ReportScreenLayout';
import ReportSummaryCard, {
  type ReportSummaryRow,
} from '../components/reports/ReportSummaryCard';
import Button from '../components/ui/Button';
import { useGarminRecords } from '../hooks/useGarminRecords';
import { usePreferences } from '../hooks/usePreferences';
import { useReportCustomization } from '../hooks/useReportCustomization';
import { useScreenHeader } from '../hooks/useScreenHeader';
import { formatLocalizedNumber } from '../localization';
import type { RootStackScreenProps } from '../types/navigation';
import { formatDateWithYear } from '../utils/dayLabel';
import { formatDateToTimeLabel } from '../utils/entryTimeDisplay';
import {
  ecgLabel,
  personalRecordLabel,
  snapshotMetricLabel,
} from '../utils/garminRecordLabels';
import type { HealthTrendDateRange } from '../types/healthTrends';
import { normalizeWeightUnit } from '../utils/workoutSession';

type Props = RootStackScreenProps<'GarminRecords'>;

/** Badges shown before "Show all". */
const BADGES_SHOWN = 10;

interface DayValue {
  day: string;
  value: number;
}
const valueOf = (point: DayValue) => point.value;

/** Reports > Garmin: what Garmin Connect keeps beside the daily metrics. */
const GarminRecordsScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useTranslation();
  const { window: reportWindow, rangeProps } = useReportCustomization();
  const { data, isLoading, isError, refetch } = useGarminRecords(
    reportWindow.startDate,
    reportWindow.endDate
  );
  const header = useScreenHeader({
    title: t('garminRecords.title', { defaultValue: 'Garmin' }),
    left: { kind: 'back' },
  });

  return (
    <ReportScreenLayout header={header} {...rangeProps}>
      {isLoading || isError || !data?.length ? (
        <StatusView
          loading={isLoading}
          icon="watch-settings"
          iconTone="muted"
          inline
          title={
            isLoading
              ? undefined
              : isError
                ? t('garminRecords.loadFailed', {
                    defaultValue: 'Could not load your Garmin records',
                  })
                : t('garminRecords.empty', {
                    defaultValue: 'Nothing from Garmin yet',
                  })
          }
          action={
            isError
              ? {
                  label: t('common.retry', { defaultValue: 'Retry' }),
                  onPress: () => {
                    void refetch();
                  },
                  variant: 'secondary',
                }
              : undefined
          }
        />
      ) : (
        <Sections
          records={data}
          chartRange={reportWindow.chartRange}
          onOpenEcg={(id) => navigation.navigate('GarminEcg', { id })}
        />
      )}
    </ReportScreenLayout>
  );
};

const Sections: React.FC<{
  records: GarminRecord[];
  chartRange: HealthTrendDateRange;
  onOpenEcg: (id: string) => void;
}> = ({ records, chartRange, onOpenEcg }) => {
  const { t } = useTranslation();
  const { preferences } = usePreferences();
  const [allBadges, setAllBadges] = useState(false);

  const units = {
    distance:
      preferences?.default_distance_unit === 'miles'
        ? ('miles' as const)
        : ('km' as const),
    weight: normalizeWeightUnit(preferences?.default_weight_unit),
  };
  const number = (value: number, maximumFractionDigits = 0) =>
    formatLocalizedNumber(value, { maximumFractionDigits });
  const measured = (value: number, measure: GarminRecordMeasure | null) => {
    const amount = garminAmount(value, measure, units);
    if (!amount) return formatRaceTime(value);
    const text = number(amount.value, amount.decimals);
    return amount.unit ? `${text} ${amount.unit}` : text;
  };
  const day = (date: string | null) =>
    date ? formatDateWithYear(date) : undefined;
  const clock = (time: string | null) =>
    time
      ? formatDateToTimeLabel(new Date(time), preferences?.time_format)
      : undefined;
  const joined = (...parts: (string | null | undefined)[]) =>
    parts.filter(Boolean).join(' · ') || undefined;
  const plainRows = (
    fields: Record<string, string | number>
  ): ReportSummaryRow[] =>
    Object.entries(fields).map(([name, value]) => ({
      label: readableGarminName(name),
      value:
        typeof value === 'number'
          ? number(value, 2)
          : readableGarminName(value),
    }));

  const curve = garminRecordsOfKind(records, 'power_curve')[0];
  const ftp = garminRecordsOfKind(records, 'cycling_ftp')[0];
  const economy = garminRecordsOfKind(records, 'running_economy')[0];
  const jetLag = garminRecordsOfKind(records, 'jet_lag')[0];
  const tolerance = garminRecordsOfKind(records, 'running_tolerance');
  const latestTolerance = tolerance[0];
  const acclimation = garminRecordsOfKind(records, 'heat_altitude');
  const badges = garminRecordsOfKind(records, 'badge');
  const ecgs = garminRecordsOfKind(records, 'ecg');

  const series = <T extends { date: string | null }>(
    rows: T[],
    read: (row: T) => number | undefined
  ): DayValue[] =>
    rows
      .flatMap((row) => {
        const value = read(row);
        return row.date && value ? [{ day: row.date, value }] : [];
      })
      .reverse();
  const metres = (value: number | undefined, measure: 'metres' | 'ascent') =>
    value === undefined
      ? undefined
      : garminAmount(value, measure, units)?.value;

  const cards: { key: string; title: string; rows: ReportSummaryRow[] }[] = [
    {
      key: 'pr',
      title: t('garminRecords.prTitle', { defaultValue: 'Personal records' }),
      rows: garminPersonalRecords(records).map((record) => ({
        label: personalRecordLabel(t, record.data),
        value: measured(
          record.data.value,
          garminPersonalRecordInfo(record.data).measure
        ),
        hint: day(record.date),
      })),
    },
    {
      key: 'max',
      title: t('garminRecords.oneRepMaxTitle', {
        defaultValue: 'Estimated one-rep max',
      }),
      rows: garminRecordsOfKind(records, 'one_rep_max')
        .sort((a, b) => b.data.kg - a.data.kg)
        .map((record) => ({
          label: readableGarminName(record.data.exercise),
          value: measured(record.data.kg * 1000, 'grams'),
          hint: day(record.date),
        })),
    },
    {
      key: 'cycling',
      title: t('garminRecords.cyclingTitle', { defaultValue: 'Cycling power' }),
      rows: [
        ...(ftp
          ? [
              {
                label: t('garminRecords.ftp', {
                  defaultValue: 'Threshold power (FTP)',
                }),
                value: measured(ftp.data.watts, 'watts'),
                hint: day(ftp.date),
              },
            ]
          : []),
        ...(curve
          ? powerCurveHighlights(curve.data.points).map((point) => ({
              label: t('garminRecords.bestPower', {
                defaultValue: 'Best {{duration}}',
                duration: shortDuration(point.seconds),
              }),
              value: measured(point.watts, 'watts'),
              hint: point.date ? day(point.date) : undefined,
            }))
          : []),
      ],
    },
    {
      key: 'tolerance',
      title: t('garminRecords.toleranceTitle', {
        defaultValue: 'Running tolerance',
      }),
      rows: latestTolerance
        ? [
            ...(latestTolerance.data.impact_load_m === undefined
              ? []
              : [
                  {
                    label: t('garminRecords.impactLoad', {
                      defaultValue: 'Impact load',
                    }),
                    value: measured(
                      latestTolerance.data.impact_load_m,
                      'metres'
                    ),
                    hint: day(latestTolerance.date),
                  },
                ]),
            ...(latestTolerance.data.tolerance_m === undefined
              ? []
              : [
                  {
                    label: t('garminRecords.tolerance', {
                      defaultValue: 'Tolerance',
                    }),
                    value: measured(latestTolerance.data.tolerance_m, 'metres'),
                    hint: day(latestTolerance.date),
                  },
                ]),
          ]
        : [],
    },
    {
      key: 'economy',
      title: t('garminRecords.economyTitle', {
        defaultValue: 'Running economy',
      }),
      rows: economy ? plainRows(economy.data.fields) : [],
    },
  ];

  const charts = [
    {
      key: 'impact',
      title: t('garminRecords.impactLoad', { defaultValue: 'Impact load' }),
      data: series(tolerance, (row) =>
        metres(row.data.impact_load_m, 'metres')
      ),
      format: (value: number) =>
        `${number(value, 1)} ${units.distance === 'miles' ? 'mi' : 'km'}`,
    },
    {
      key: 'heat',
      title: t('garminRecords.heatTitle', { defaultValue: 'Heat acclimation' }),
      data: series(acclimation, (row) => row.data.heat_percent),
      format: (value: number) => `${number(value)}%`,
    },
    {
      key: 'altitude',
      title: t('garminRecords.altitudeTitle', {
        defaultValue: 'Altitude acclimation',
      }),
      data: series(acclimation, (row) => metres(row.data.altitude_m, 'ascent')),
      format: (value: number) =>
        `${number(value)} ${units.distance === 'miles' ? 'ft' : 'm'}`,
    },
  ];

  const laterCards: typeof cards = [
    {
      key: 'lifestyle',
      title: t('garminRecords.lifestyleTitle', {
        defaultValue: 'Lifestyle log',
      }),
      rows: lifestyleHabits(records).map((habit) => ({
        label: readableGarminName(habit.name),
        value: t('garminRecords.lifestyleDays', {
          defaultValue: '{{yes}} of {{answered}} days',
          yes: habit.yes,
          answered: habit.answered,
        }),
      })),
    },
    {
      key: 'jetLag',
      title: t('garminRecords.jetLagTitle', { defaultValue: 'Jet lag' }),
      rows: jetLag ? plainRows(jetLag.data.fields) : [],
    },
    {
      key: 'badges',
      title: t('garminRecords.badgesTitle', {
        defaultValue: 'Badges ({{total}})',
        total: number(badges.length),
      }),
      rows: (allBadges ? badges : badges.slice(0, BADGES_SHOWN)).map(
        (badge) => ({
          label: badge.data.name,
          value: day(badge.date) ?? '',
          hint:
            badge.data.times && badge.data.times > 1
              ? `×${number(badge.data.times)}`
              : undefined,
        })
      ),
    },
  ];

  return (
    <View>
      {cards.map((card) => (
        <CardOf key={card.key} title={card.title} rows={card.rows} />
      ))}
      {charts.map((chart) =>
        chart.data.length > 0 ? (
          <TrendBarChart
            key={chart.key}
            data={chart.data}
            isLoading={false}
            isError={false}
            range={chartRange}
            title={chart.title}
            getValue={valueOf}
            formatTooltip={(point) =>
              `${chart.format(point.value)} · ${formatTooltipDate(point.day)}`
            }
            errorText=""
            emptyText=""
            testIDPrefix={`garmin-${chart.key}`}
          />
        ) : null
      )}
      {ecgs.length > 0 ? (
        <View className="bg-surface rounded-xl p-4 my-2 shadow-sm">
          <Text className="text-text-primary text-lg font-semibold mb-2">
            {t('garminRecords.ecgTitle', { defaultValue: 'ECG recordings' })}
          </Text>
          {ecgs.map((record) => (
            <Pressable
              key={record.id}
              testID={`garmin-ecg-${record.id}`}
              accessibilityRole={record.has_detail ? 'button' : undefined}
              disabled={!record.has_detail}
              onPress={() => onOpenEcg(record.id)}
              className="py-2.5 border-b border-border-subtle"
              style={({ pressed }) => (pressed ? { opacity: 0.7 } : null)}
            >
              <Text className="text-text-primary text-sm font-semibold">
                {ecgLabel(t, record.data.classification)}
              </Text>
              <Text className="text-text-muted text-xs mt-0.5">
                {joined(
                  day(record.date),
                  clock(record.time),
                  record.data.heart_rate
                    ? `${number(record.data.heart_rate)} bpm`
                    : null
                )}
              </Text>
              {record.has_detail ? (
                <Text className="text-accent-primary text-xs mt-1">
                  {t('garminRecords.ecg.open', { defaultValue: 'View trace' })}
                </Text>
              ) : null}
            </Pressable>
          ))}
          <EcgNote />
        </View>
      ) : null}
      {garminRecordsOfKind(records, 'health_snapshot').map((record) => (
        <CardOf
          key={record.id}
          title={
            joined(
              t('garminRecords.snapshotTitle', {
                defaultValue: 'Health Snapshot',
              }),
              day(record.date),
              clock(record.time)
            ) ?? ''
          }
          rows={record.data.metrics.flatMap((metric) => {
            const value = metric.avg ?? metric.max ?? metric.min;
            return value === undefined
              ? []
              : [
                  {
                    label: snapshotMetricLabel(t, metric.type),
                    value:
                      `${number(value)} ${HEALTH_SNAPSHOT_UNITS[metric.type] ?? ''}`.trim(),
                  },
                ];
          })}
        />
      ))}
      {laterCards.map((card) => (
        <CardOf key={card.key} title={card.title} rows={card.rows} />
      ))}
      {badges.length > BADGES_SHOWN ? (
        <Button variant="link" onPress={() => setAllBadges((all) => !all)}>
          {allBadges
            ? t('garminRecords.showFewer', {
                defaultValue: 'Show fewer badges',
              })
            : t('garminRecords.showAll', { defaultValue: 'Show all badges' })}
        </Button>
      ) : null}
    </View>
  );
};

const CardOf: React.FC<{ title: string; rows: ReportSummaryRow[] }> = ({
  title,
  rows,
}) =>
  rows.length > 0 ? <ReportSummaryCard title={title} rows={rows} /> : null;

export const EcgNote: React.FC = () => {
  const { t } = useTranslation();
  return (
    <Text className="text-text-muted text-xs mt-3">
      {t('garminRecords.ecg.note', {
        defaultValue:
          "The result is Garmin's, from one lead on the wrist. It is not a diagnosis and cannot detect a heart attack. Ask a doctor about anything that worries you.",
      })}
    </Text>
  );
};

export default GarminRecordsScreen;
