import {
  bodyBatteryLevel,
  sourceDisplayName,
  STRESS_BANDS,
  stressBand,
  type BodyBatteryLevel,
  type BodyBatteryStressDay,
  type StressBand,
} from '@workspace/shared';
import type { TFunction } from 'i18next';
import { BatteryCharging } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useKineticsClock } from '@/hooks/useKineticsClock';
import { BODY_BATTERY_LEVEL_COLORS } from '@/utils/bodyBatteryColors';

/** The line on the chart; the level's own color is on its number. */
const BATTERY_COLOR = '#10b981';
const BAND_COLORS: Record<StressBand, string> = {
  rest: '#60a5fa',
  low: '#fcd34d',
  medium: '#fb923c',
  high: '#dc2626',
};
/** Every third hour of quarter-hour points. */
const TICK_EVERY = 12;

const levelLabel = (t: TFunction, level: BodyBatteryLevel): string => {
  switch (level) {
    case 'low':
      return t('bodyBatteryStress.level.low', 'Low');
    case 'moderate':
      return t('bodyBatteryStress.level.moderate', 'Moderate');
    case 'good':
      return t('bodyBatteryStress.level.good', 'Good');
    case 'excellent':
      return t('bodyBatteryStress.level.excellent', 'Excellent');
  }
};

const bandLabel = (t: TFunction, band: StressBand): string => {
  switch (band) {
    case 'rest':
      return t('bodyBatteryStress.band.rest', 'Rest');
    case 'low':
      return t('bodyBatteryStress.band.low', 'Low');
    case 'medium':
      return t('bodyBatteryStress.band.medium', 'Medium');
    case 'high':
      return t('bodyBatteryStress.band.high', 'High');
  }
};

interface StatProps {
  title: string;
  value: number;
  color: string;
  word: string;
  details: string[];
}

const Stat = ({ title, value, color, word, details }: StatProps) => (
  <div className="flex-1 rounded-xl border bg-muted/50 p-3.5">
    <p className="text-xs font-medium text-muted-foreground">{title}</p>
    <div className="mt-1 flex items-baseline gap-2">
      <span className="text-3xl font-black">{value}</span>
      <span className="flex items-center gap-1.5 text-sm font-medium">
        <span
          className="h-2.5 w-2.5 rounded-full"
          style={{ backgroundColor: color }}
        />
        {word}
      </span>
    </div>
    <p className="text-xs text-muted-foreground">{details.join(' · ')}</p>
  </div>
);

interface BodyBatteryStressCardProps {
  day: BodyBatteryStressDay;
}

/**
 * A day of Body Battery and stress on one chart, as the watch reported them:
 * stress as bars in their band's color with the Body Battery line on top.
 */
const BodyBatteryStressCard = ({ day }: BodyBatteryStressCardProps) => {
  const { t } = useTranslation();
  const clock = useKineticsClock();
  const { bodyBattery, stress, points } = day;
  const sources = [
    ...new Set(
      [bodyBattery?.source, stress?.source]
        .filter((source) => source !== undefined)
        .map(sourceDisplayName)
    ),
  ];
  // Without readings through the day there is no latest level, only the peak.
  const batteryValue = bodyBattery?.latest?.value ?? bodyBattery?.highest;
  const batteryName = t('bodyBatteryStress.bodyBattery', 'Body Battery');
  const stressName = t('bodyBatteryStress.stress', 'Stress');

  const duration = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    return hours > 0
      ? t('bodyBatteryStress.hoursMinutes', '{{hours}}h {{minutes}}m', {
          hours,
          minutes: minutes % 60,
        })
      : t('bodyBatteryStress.minutes', '{{minutes}}m', { minutes });
  };

  return (
    <Card className="w-full overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BatteryCharging className="h-5 w-5 shrink-0 text-emerald-500" />
            <CardTitle className="text-base font-bold">
              {t('bodyBatteryStress.title', 'Body Battery & Stress')}
            </CardTitle>
          </div>
          <Badge variant="secondary">{sources.join(' · ')}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 pt-0">
        <div className="flex flex-wrap gap-3">
          {bodyBattery && batteryValue != null && (
            <Stat
              title={batteryName}
              value={batteryValue}
              color={BODY_BATTERY_LEVEL_COLORS[bodyBatteryLevel(batteryValue)]}
              word={levelLabel(t, bodyBatteryLevel(batteryValue))}
              details={[
                bodyBattery.latest
                  ? t('bodyBatteryStress.asOf', 'At {{time}}', {
                      time: clock.time(bodyBattery.latest.atMs),
                    })
                  : t('bodyBatteryStress.dayPeak', "The day's peak"),
                ...(bodyBattery.charged !== null && bodyBattery.drained !== null
                  ? [
                      t(
                        'bodyBatteryStress.chargedDrained',
                        '+{{charged}} / -{{drained}}',
                        {
                          charged: bodyBattery.charged,
                          drained: bodyBattery.drained,
                        }
                      ),
                    ]
                  : []),
              ]}
            />
          )}
          {stress && (
            <Stat
              title={stressName}
              value={stress.average}
              color={BAND_COLORS[stressBand(stress.average)]}
              word={bandLabel(t, stressBand(stress.average))}
              details={[
                t('bodyBatteryStress.dayAverage', 'Average for the day'),
                ...(stress.highest !== null
                  ? [
                      t('bodyBatteryStress.max', 'Max {{value}}', {
                        value: stress.highest,
                      }),
                    ]
                  : []),
              ]}
            />
          )}
        </div>

        {points.length > 0 && (
          <>
            <div
              role="img"
              aria-label={t(
                'bodyBatteryStress.chart',
                'Body Battery and stress through the day'
              )}
            >
              <ResponsiveContainer width="100%" height={190}>
                <ComposedChart
                  data={points}
                  margin={{ top: 5, right: 10, left: -14, bottom: 0 }}
                  barCategoryGap={0}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="hsl(var(--border))"
                  />
                  <XAxis
                    dataKey="startMs"
                    ticks={points
                      .filter((_, index) => index % TICK_EVERY === 0)
                      .map((point) => point.startMs)}
                    tickFormatter={(ms: number) => clock.time(ms)}
                    fontSize={11}
                    tickLine={false}
                    tick={{ fill: 'hsl(var(--muted-foreground))' }}
                    minTickGap={16}
                  />
                  <YAxis
                    domain={[0, 100]}
                    ticks={[0, 25, 50, 75, 100]}
                    fontSize={11}
                    width={42}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: 'hsl(var(--muted-foreground))' }}
                  />
                  <Tooltip
                    labelFormatter={(ms) => clock.time(Number(ms))}
                    contentStyle={{
                      backgroundColor: 'hsl(var(--background))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '6px',
                      fontSize: 12,
                    }}
                    itemStyle={{ color: 'hsl(var(--foreground))' }}
                  />
                  <Bar
                    dataKey="stress"
                    name={stressName}
                    isAnimationActive={false}
                  >
                    {points.map((point) => (
                      <Cell
                        key={point.startMs}
                        fill={BAND_COLORS[stressBand(point.stress ?? 0)]}
                      />
                    ))}
                  </Bar>
                  <Line
                    dataKey="bodyBattery"
                    name={batteryName}
                    stroke={BATTERY_COLOR}
                    strokeWidth={3}
                    dot={false}
                    connectNulls
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {bodyBattery?.latest && (
                <span className="flex items-center gap-1.5">
                  <span
                    className="h-[3px] w-4"
                    style={{ backgroundColor: BATTERY_COLOR }}
                  />
                  {batteryName}
                </span>
              )}
              {stress?.bandSeconds &&
                STRESS_BANDS.map((band) => (
                  <span key={band} className="flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 rounded-sm"
                      style={{ backgroundColor: BAND_COLORS[band] }}
                    />
                    {`${bandLabel(t, band)} ${duration(stress.bandSeconds?.[band] ?? 0)}`}
                  </span>
                ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default BodyBatteryStressCard;
