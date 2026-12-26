import {
  bodyBatteryStressPaths,
  dayFraction,
  STRESS_BANDS,
  type BodyBatteryEvent,
  type BodyBatteryStressPoint,
  type StressBand,
} from '@workspace/shared';
import { useId, useMemo, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { KineticsClock } from '@/utils/kineticsTime';
import { STRESS_BAND_COLORS } from '@/utils/bodyBatteryColors';
import { BodyBatteryEventIcon } from './BodyBatteryEventIcon';

const GRID_LEVELS = [100, 75, 50, 25, 0];
const HOUR_MARKS = [0, 6, 12, 18, 24];
const HOUR_MS = 3_600_000;
/** The drawing's own units; the browser stretches it to the card. */
const BOX_WIDTH = 1000;
const BOX_HEIGHT = 100;

const percent = (fraction: number) => `${fraction * 100}%`;

interface BodyBatteryStressChartProps {
  points: BodyBatteryStressPoint[];
  events: BodyBatteryEvent[];
  clock: KineticsClock;
  batteryName: string;
  stressName: string;
  /** What an event is called, for its marker's tooltip. */
  eventName: (event: BodyBatteryEvent) => string;
}

/** The Body Battery curve over the day's stress, with sleep and workouts below. */
const BodyBatteryStressChart = ({
  points,
  events,
  clock,
  batteryName,
  stressName,
  eventName,
}: BodyBatteryStressChartProps) => {
  const { t } = useTranslation();
  const gradientId = useId();
  const [hovered, setHovered] = useState<number | null>(null);
  const paths = useMemo(
    () => bodyBatteryStressPaths(points, BOX_WIDTH, BOX_HEIGHT),
    [points]
  );
  const dayStart = points[0]?.startMs ?? 0;
  const point = hovered === null ? undefined : points[hovered];
  const hasReading =
    point !== undefined &&
    (point.bodyBattery !== null || point.stress !== null);
  const at = hovered === null ? 0 : (hovered + 0.5) / points.length;

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width === 0) return;
    const index = Math.floor(
      ((event.clientX - box.left) / box.width) * points.length
    );
    setHovered(Math.min(points.length - 1, Math.max(0, index)));
  };

  return (
    <div className="pl-8">
      <div
        role="img"
        aria-label={t(
          'bodyBatteryStress.chart',
          'Body Battery and stress through the day'
        )}
        className="relative h-44 touch-pan-y"
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHovered(null)}
      >
        {GRID_LEVELS.map((level) => (
          <div
            key={level}
            className="absolute inset-x-0 border-t border-border/70"
            style={{ top: percent(1 - level / 100) }}
          >
            <span className="absolute -left-8 w-6 -translate-y-1/2 text-right text-[11px] tabular-nums text-muted-foreground">
              {level}
            </span>
          </div>
        ))}
        <svg
          viewBox={`0 0 ${BOX_WIDTH} ${BOX_HEIGHT}`}
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-visible text-foreground"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity={0.4} />
              <stop offset="100%" stopColor="currentColor" stopOpacity={0} />
            </linearGradient>
          </defs>
          {/* Behind the bars, so their colors stay the legend's. */}
          <path d={paths.area} fill={`url(#${gradientId})`} />
          {STRESS_BANDS.map((band: StressBand) => (
            <path
              key={band}
              d={paths.bands[band]}
              fill={STRESS_BAND_COLORS[band]}
            />
          ))}
          <path
            d={paths.line}
            fill="none"
            stroke="currentColor"
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {hasReading && (
          <>
            <div
              className="pointer-events-none absolute inset-y-0 w-px bg-foreground/50"
              style={{ left: percent(at) }}
            />
            {point.bodyBattery !== null && (
              <div
                className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-foreground"
                style={{
                  left: percent(at),
                  top: percent(1 - point.bodyBattery / 100),
                }}
              />
            )}
            <div
              className="pointer-events-none absolute top-1 z-10 whitespace-nowrap rounded-lg border bg-background/95 px-3 py-2 text-xs shadow-md"
              style={
                at < 0.5
                  ? { left: `calc(${percent(at)} + 12px)` }
                  : { right: `calc(${percent(1 - at)} + 12px)` }
              }
            >
              <p className="mb-1 font-medium text-muted-foreground">
                {clock.time(point.startMs)}
              </p>
              {point.bodyBattery !== null && (
                <p className="flex justify-between gap-4">
                  <span>{batteryName}</span>
                  <span className="font-bold tabular-nums">
                    {point.bodyBattery}
                  </span>
                </p>
              )}
              {point.stress !== null && (
                <p className="flex justify-between gap-4">
                  <span>{stressName}</span>
                  <span className="font-bold tabular-nums">{point.stress}</span>
                </p>
              )}
            </div>
          </>
        )}
      </div>

      {events.length > 0 && (
        <div className="relative mt-2 h-6 rounded-full bg-muted/60">
          {events.map((event) => {
            const from = dayFraction(event.startMs, points);
            const to = dayFraction(event.endMs, points);
            return (
              <div
                key={event.id}
                title={`${eventName(event)}, ${clock.time(event.startMs)} – ${clock.time(event.endMs)}`}
                className="absolute inset-y-0 flex min-w-6 -translate-x-1/2 justify-center"
                style={{
                  // Centered, and kept whole at either end of the day.
                  left: `clamp(12px, ${percent((from + to) / 2)}, calc(100% - 12px))`,
                  width: percent(to - from),
                }}
              >
                <BodyBatteryEventIcon kind={event.kind} className="w-full" />
              </div>
            );
          })}
        </div>
      )}

      <div className="relative mt-1.5 h-4 text-[11px] text-muted-foreground">
        {/* Both midnights go on a phone, where they would run into 6 o'clock. */}
        {HOUR_MARKS.map((hour, index) => (
          <span
            key={hour}
            className={
              index === 0
                ? 'absolute left-0 hidden sm:inline'
                : index === HOUR_MARKS.length - 1
                  ? 'absolute right-0 hidden sm:inline'
                  : 'absolute -translate-x-1/2'
            }
            style={
              index === 0 || index === HOUR_MARKS.length - 1
                ? undefined
                : {
                    left: percent(
                      dayFraction(dayStart + hour * HOUR_MS, points)
                    ),
                  }
            }
          >
            {clock.time(dayStart + hour * HOUR_MS)}
          </span>
        ))}
      </div>
    </div>
  );
};

export default BodyBatteryStressChart;
