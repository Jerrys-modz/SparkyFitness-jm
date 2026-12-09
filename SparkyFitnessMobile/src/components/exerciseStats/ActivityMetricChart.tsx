import React, { useMemo } from 'react';
import { View, Text } from 'react-native';
import { Area, CartesianChart } from 'victory-native';
import { formatLocalizedNumber } from '../../localization';
import {
  useChartFont,
  CHART_LABEL_FONT_SIZE,
  computeNiceYAxisScale,
} from '../charts/chartFormatting';
import LineSeriesMark from '../charts/LineSeriesMark';

export interface ActivityMetricChartPoint {
  /** Minutes from the start of the session. */
  minute: number;
  /** Null is a gap in the line (no reading, or a stop). */
  value: number | null;
}

interface ActivityMetricChartProps {
  data: readonly ActivityMetricChartPoint[];
  color: string;
  /** Muted colour for the axis labels. */
  labelColor: string;
  /** Caption under the x axis, whose ticks are bare minute counts. */
  xAxisCaption: string;
  /** Fills under the line, for elevation. */
  filled?: boolean;
  formatValue?: (value: number) => string;
}

const defaultFormat = (value: number) =>
  formatLocalizedNumber(value, { maximumFractionDigits: 0 });

/**
 * One telemetry metric of a session over time (elevation, cadence, power).
 * A missing reading breaks the line rather than dropping it to zero.
 */
const ActivityMetricChart: React.FC<ActivityMetricChartProps> = ({
  data,
  color,
  labelColor,
  xAxisCaption,
  filled = false,
  formatValue = defaultFormat,
}) => {
  const font = useChartFont(CHART_LABEL_FONT_SIZE);
  const points = useMemo(
    () => data.map((point) => ({ minute: point.minute, value: point.value })),
    [data]
  );

  const yAxisScale = useMemo(() => {
    const values = points
      .map((point) => point.value)
      .filter((value): value is number => value != null);
    return values.length > 0
      ? computeNiceYAxisScale(Math.min(...values), Math.max(...values))
      : undefined;
  }, [points]);

  return (
    <View>
      <View style={{ height: 180 }}>
        <CartesianChart
          data={points}
          xKey="minute"
          yKeys={['value']}
          domain={
            yAxisScale ? { y: [yAxisScale.min, yAxisScale.max] } : undefined
          }
          domainPadding={{ top: 8, bottom: filled ? 0 : 8 }}
          xAxis={{
            font,
            tickCount: 5,
            labelColor,
            formatXLabel: (value) =>
              formatLocalizedNumber(Math.round(Number(value))),
          }}
          yAxis={[
            {
              font,
              tickCount: yAxisScale?.tickValues.length ?? 5,
              tickValues: yAxisScale?.tickValues,
              labelColor,
              formatYLabel: (value) => formatValue(Number(value)),
            },
          ]}
        >
          {({ points: chartPoints, chartBounds }) => (
            <>
              {filled ? (
                <Area
                  points={chartPoints.value}
                  y0={chartBounds.bottom}
                  color={color}
                  opacity={0.2}
                  curveType="linear"
                />
              ) : null}
              <LineSeriesMark
                points={chartPoints.value}
                color={color}
                strokeWidth={2}
                curveType="linear"
              />
            </>
          )}
        </CartesianChart>
      </View>
      <Text className="text-text-muted text-xs text-center mt-1">
        {xAxisCaption}
      </Text>
    </View>
  );
};

export default ActivityMetricChart;
