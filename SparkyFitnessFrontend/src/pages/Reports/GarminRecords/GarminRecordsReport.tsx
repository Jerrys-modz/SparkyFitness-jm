import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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
  type GarminAmount,
  type GarminRecord,
  type GarminRecordMeasure,
} from '@workspace/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useGarminRecords } from '@/hooks/Reports/useGarminRecords';
import { useIsMounted } from '@/hooks/useIsMounted';
import EcgDialog, { EcgNote } from './EcgDialog';
import { ecgLabel, personalRecordLabel, snapshotMetricLabel } from './labels';

const TOOLTIP_STYLE = {
  backgroundColor: 'hsl(var(--background))',
  border: '1px solid hsl(var(--border))',
  borderRadius: '6px',
  color: 'hsl(var(--foreground))',
};
const TICK = { fill: 'hsl(var(--muted-foreground))' };
/** Badges shown before "Show all". */
const BADGES_SHOWN = 12;

const Section = ({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) => (
  <Card className="mb-6 break-inside-avoid">
    <CardHeader className="pb-2">
      <CardTitle className="text-base">{title}</CardTitle>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </CardHeader>
    <CardContent>{children}</CardContent>
  </Card>
);

const Row = ({
  label,
  note,
  value,
}: {
  label: string;
  note?: string | null;
  value: ReactNode;
}) => (
  <li className="flex items-baseline justify-between gap-4 py-2">
    <span className="min-w-0 text-sm">
      {label}
      {note ? (
        <span className="block text-xs text-muted-foreground">{note}</span>
      ) : null}
    </span>
    <span className="shrink-0 text-right text-sm font-semibold">{value}</span>
  </li>
);

interface TrendLine {
  key: string;
  name: string;
  color: string;
}

const Trend = <T extends { date: string }>({
  data,
  lines,
  format,
}: {
  data: T[];
  lines: TrendLine[];
  format: (value: number) => string;
}) => {
  const { formatDateInUserTimezone } = usePreferences();
  const isMounted = useIsMounted();
  if (!isMounted) return <div className="h-56" />;
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%" debounce={100}>
        <LineChart data={data}>
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="hsl(var(--border))"
          />
          <XAxis
            dataKey="date"
            fontSize={11}
            tickLine={false}
            tick={TICK}
            tickFormatter={(date: string) =>
              formatDateInUserTimezone(date, 'MMM d')
            }
          />
          <YAxis
            fontSize={11}
            tickLine={false}
            axisLine={false}
            tick={TICK}
            width={44}
          />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            labelFormatter={(date) =>
              formatDateInUserTimezone(String(date), 'MMM d, yyyy')
            }
            formatter={(value) => format(Number(value))}
          />
          {lines.length > 1 ? <Legend wrapperStyle={{ fontSize: 12 }} /> : null}
          {lines.map((line) => (
            <Line
              key={line.key}
              dataKey={line.key}
              name={line.name}
              stroke={line.color}
              strokeWidth={2}
              dot={data.length < 15}
              connectNulls
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

/** Reports > Garmin: what Garmin Connect keeps beside the daily metrics. */
const GarminRecordsReport = ({
  startDate,
  endDate,
}: {
  startDate: string;
  endDate: string;
}) => {
  const { t } = useTranslation();
  const { data, isLoading, isError, refetch } = useGarminRecords(
    startDate,
    endDate
  );

  if (isLoading) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('common.loading', 'Loading...')}
      </p>
    );
  }
  if (isError) {
    return (
      <div className="flex flex-col items-start gap-2 py-4">
        <p className="text-sm text-destructive">
          {t('garminRecords.loadFailed', 'Could not load your Garmin records.')}
        </p>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          {t('common.retry', 'Retry')}
        </Button>
      </div>
    );
  }
  if (!data || data.length === 0) {
    return (
      <p className="py-4 text-sm text-muted-foreground">
        {t(
          'garminRecords.empty',
          'Nothing from Garmin yet. Personal records, ECGs and more appear here after a sync with Garmin Connect (sign-in).'
        )}
      </p>
    );
  }
  return <GarminRecordsSections records={data} />;
};

const GarminRecordsSections = ({ records }: { records: GarminRecord[] }) => {
  const { t, i18n } = useTranslation();
  const { formatDateInUserTimezone, formatTime, weightUnit, distanceUnit } =
    usePreferences();
  const [openEcg, setOpenEcg] = useState<string | null>(null);
  const [allBadges, setAllBadges] = useState(false);

  const day = (date: string | null) =>
    date ? formatDateInUserTimezone(date, 'MMM d, yyyy') : null;
  const number = (value: number, decimals = 0) =>
    value.toLocaleString(i18n.language, { maximumFractionDigits: decimals });
  const amountText = ({ value, unit, decimals }: GarminAmount) =>
    unit ? `${number(value, decimals)} ${unit}` : number(value, decimals);
  const units = {
    distance: distanceUnit,
    weight: weightUnit === 'kg' ? ('kg' as const) : ('lbs' as const),
  };
  const measured = (value: number, measure: GarminRecordMeasure | null) => {
    const amount = garminAmount(value, measure, units);
    return amount ? amountText(amount) : formatRaceTime(value);
  };
  const distance = (metres: number | undefined) =>
    metres === undefined ? null : garminAmount(metres, 'metres', units)!.value;

  const personalRecords = garminPersonalRecords(records);
  const maxes = garminRecordsOfKind(records, 'one_rep_max').sort(
    (a, b) => b.data.kg - a.data.kg
  );
  const ftp = garminRecordsOfKind(records, 'cycling_ftp');
  const curve = garminRecordsOfKind(records, 'power_curve')[0];
  const oldestFirst = <T extends { date: string | null }>(rows: T[]) =>
    rows
      .filter((row): row is T & { date: string } => row.date !== null)
      .reverse();
  const tolerance = oldestFirst(
    garminRecordsOfKind(records, 'running_tolerance')
  );
  const economy = garminRecordsOfKind(records, 'running_economy')[0];
  const acclimation = oldestFirst(
    garminRecordsOfKind(records, 'heat_altitude')
  );
  const altitude = acclimation.filter((row) => row.data.altitude_m);
  const heat = acclimation.filter((row) => row.data.heat_percent);
  const jetLag = garminRecordsOfKind(records, 'jet_lag')[0];
  const habits = lifestyleHabits(records);
  const snapshots = garminRecordsOfKind(records, 'health_snapshot');
  const ecgs = garminRecordsOfKind(records, 'ecg');
  const badges = garminRecordsOfKind(records, 'badge');
  const distanceLabel = distanceUnit === 'miles' ? 'mi' : 'km';

  const plainRows = (fields: Record<string, string | number>) =>
    Object.entries(fields).map(([name, value]) => (
      <Row
        key={name}
        label={readableGarminName(name)}
        value={
          typeof value === 'number'
            ? number(value, 2)
            : readableGarminName(value)
        }
      />
    ));

  return (
    <div className="gap-6 lg:columns-2">
      {personalRecords.length > 0 && (
        <Section title={t('garminRecords.prTitle', 'Personal records')}>
          <ul className="divide-y">
            {personalRecords.map((record) => (
              <Row
                key={record.id}
                label={personalRecordLabel(t, record.data)}
                note={[day(record.date), record.data.activity_name]
                  .filter(Boolean)
                  .join(' · ')}
                value={measured(
                  record.data.value,
                  garminPersonalRecordInfo(record.data).measure
                )}
              />
            ))}
          </ul>
        </Section>
      )}

      {maxes.length > 0 && (
        <Section
          title={t('garminRecords.oneRepMaxTitle', 'Estimated one-rep max')}
          hint={t(
            'garminRecords.oneRepMaxHint',
            "Garmin's estimates. The ones from your own sets are under Exercise."
          )}
        >
          <ul className="divide-y">
            {maxes.map((record) => (
              <Row
                key={record.id}
                label={readableGarminName(record.data.exercise)}
                note={day(record.date)}
                value={measured(record.data.kg * 1000, 'grams')}
              />
            ))}
          </ul>
        </Section>
      )}

      {(ftp[0] || curve) && (
        <Section
          title={t('garminRecords.cyclingTitle', 'Cycling power')}
          hint={
            curve
              ? t(
                  'garminRecords.curveHint',
                  'Best power per duration, {{start}} to {{end}}.',
                  {
                    start: day(curve.data.start_date),
                    end: day(curve.data.end_date),
                  }
                )
              : undefined
          }
        >
          {ftp[0] ? (
            <ul>
              <Row
                label={t('garminRecords.ftp', 'Threshold power (FTP)')}
                note={day(ftp[0].date)}
                value={measured(ftp[0].data.watts, 'watts')}
              />
            </ul>
          ) : null}
          {curve ? (
            <>
              <PowerCurveChart points={curve.data.points} />
              <ul className="mt-2 grid grid-cols-2 gap-x-6 sm:grid-cols-3">
                {powerCurveHighlights(curve.data.points).map((point) => (
                  <Row
                    key={point.seconds}
                    label={shortDuration(point.seconds)}
                    value={measured(point.watts, 'watts')}
                  />
                ))}
              </ul>
            </>
          ) : null}
        </Section>
      )}

      {tolerance.length > 0 && (
        <Section
          title={t('garminRecords.toleranceTitle', 'Running tolerance')}
          hint={t(
            'garminRecords.toleranceHint',
            'The impact of your recent running beside what Garmin estimates you can absorb, in {{unit}}.',
            { unit: distanceLabel }
          )}
        >
          <Trend
            data={tolerance.map((row) => ({
              date: row.date,
              load: distance(row.data.impact_load_m),
              tolerance: distance(row.data.tolerance_m),
            }))}
            lines={[
              {
                key: 'load',
                name: t('garminRecords.impactLoad', 'Impact load'),
                color: '#f97316',
              },
              {
                key: 'tolerance',
                name: t('garminRecords.tolerance', 'Tolerance'),
                color: '#3b82f6',
              },
            ]}
            format={(value) => `${number(value, 1)} ${distanceLabel}`}
          />
        </Section>
      )}

      {economy && (
        <Section
          title={t('garminRecords.economyTitle', 'Running economy')}
          hint={day(economy.date) ?? undefined}
        >
          <ul className="divide-y">{plainRows(economy.data.fields)}</ul>
        </Section>
      )}

      {heat.length > 0 && (
        <Section title={t('garminRecords.heatTitle', 'Heat acclimation')}>
          <Trend
            data={heat.map((row) => ({
              date: row.date,
              heat: row.data.heat_percent,
            }))}
            lines={[
              {
                key: 'heat',
                name: t('garminRecords.heatTitle', 'Heat acclimation'),
                color: '#ef4444',
              },
            ]}
            format={(value) => `${number(value)}%`}
          />
        </Section>
      )}

      {altitude.length > 0 && (
        <Section
          title={t('garminRecords.altitudeTitle', 'Altitude acclimation')}
        >
          <Trend
            data={altitude.map((row) => ({
              date: row.date,
              altitude: garminAmount(row.data.altitude_m ?? 0, 'ascent', units)!
                .value,
            }))}
            lines={[
              {
                key: 'altitude',
                name: t('garminRecords.altitudeTitle', 'Altitude acclimation'),
                color: '#0ea5e9',
              },
            ]}
            format={(value) =>
              `${number(value)} ${distanceUnit === 'miles' ? 'ft' : 'm'}`
            }
          />
        </Section>
      )}

      {ecgs.length > 0 && (
        <Section title={t('garminRecords.ecgTitle', 'ECG recordings')}>
          <ul className="divide-y">
            {ecgs.map((record) => (
              <Row
                key={record.id}
                label={ecgLabel(t, record.data.classification)}
                note={[
                  day(record.date),
                  record.time ? formatTime(record.time) : null,
                  record.data.heart_rate
                    ? `${number(record.data.heart_rate)} bpm`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                value={
                  record.has_detail ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setOpenEcg(record.id)}
                    >
                      {t('garminRecords.ecg.open', 'View trace')}
                    </Button>
                  ) : null
                }
              />
            ))}
          </ul>
          <EcgNote />
        </Section>
      )}

      {snapshots.length > 0 && (
        <Section title={t('garminRecords.snapshotTitle', 'Health Snapshots')}>
          <ul className="divide-y">
            {snapshots.map((record) => (
              <li key={record.id} className="py-2">
                <p className="text-sm font-medium">
                  {[day(record.date), record.time && formatTime(record.time)]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  {record.data.metrics.map((metric) => {
                    const value = metric.avg ?? metric.max ?? metric.min;
                    return value === undefined ? null : (
                      <span key={metric.type}>
                        {snapshotMetricLabel(t, metric.type)}{' '}
                        <span className="font-semibold text-foreground">
                          {number(value)}{' '}
                          {HEALTH_SNAPSHOT_UNITS[metric.type] ?? ''}
                        </span>
                      </span>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {habits.length > 0 && (
        <Section
          title={t('garminRecords.lifestyleTitle', 'Lifestyle log')}
          hint={t(
            'garminRecords.lifestyleHint',
            'Days answered yes, of the days you answered in this range.'
          )}
        >
          <ul className="divide-y">
            {habits.map((habit) => (
              <Row
                key={habit.name}
                label={readableGarminName(habit.name)}
                value={t(
                  'garminRecords.lifestyleDays',
                  '{{yes}} of {{answered}}',
                  { yes: habit.yes, answered: habit.answered }
                )}
              />
            ))}
          </ul>
        </Section>
      )}

      {jetLag && (
        <Section
          title={t('garminRecords.jetLagTitle', 'Jet lag')}
          hint={day(jetLag.date) ?? undefined}
        >
          <ul className="divide-y">{plainRows(jetLag.data.fields)}</ul>
        </Section>
      )}

      {badges.length > 0 && (
        <Section
          title={t('garminRecords.badgesTitle', 'Badges ({{total}})', {
            total: number(badges.length),
          })}
        >
          <ul className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
            {(allBadges ? badges : badges.slice(0, BADGES_SHOWN)).map(
              (badge) => (
                <Row
                  key={badge.id}
                  label={badge.data.name}
                  note={day(badge.date)}
                  value={
                    badge.data.times && badge.data.times > 1
                      ? `×${number(badge.data.times)}`
                      : null
                  }
                />
              )
            )}
          </ul>
          {badges.length > BADGES_SHOWN ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setAllBadges((shown) => !shown)}
            >
              {allBadges
                ? t('garminRecords.showFewer', 'Show fewer')
                : t('garminRecords.showAll', 'Show all')}
            </Button>
          ) : null}
        </Section>
      )}

      {openEcg ? (
        <EcgDialog id={openEcg} onClose={() => setOpenEcg(null)} />
      ) : null}
    </div>
  );
};

const PowerCurveChart = ({
  points,
}: {
  points: { seconds: number; watts: number }[];
}) => {
  const { t } = useTranslation();
  const isMounted = useIsMounted();
  if (!isMounted) return <div className="h-56" />;
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%" debounce={100}>
        <LineChart data={points}>
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="hsl(var(--border))"
          />
          {/* Seconds to hours only read together on a log scale. */}
          <XAxis
            dataKey="seconds"
            type="number"
            scale="log"
            domain={['dataMin', 'dataMax']}
            ticks={powerCurveHighlights(points).map((point) => point.seconds)}
            tickFormatter={shortDuration}
            fontSize={11}
            tickLine={false}
            tick={TICK}
          />
          <YAxis
            fontSize={11}
            tickLine={false}
            axisLine={false}
            tick={TICK}
            width={44}
          />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            labelFormatter={(seconds) => shortDuration(Number(seconds))}
            formatter={(value) => [
              `${Math.round(Number(value))} W`,
              t('garminRecords.power', 'Power'),
            ]}
          />
          <Line
            dataKey="watts"
            stroke="#8b5cf6"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export default GarminRecordsReport;
