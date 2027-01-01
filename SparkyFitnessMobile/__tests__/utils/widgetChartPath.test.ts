import { CUSTOM_REPORT_CHART_TYPES } from '@workspace/shared';
import {
  sampleWidgetPoints,
  widgetChartPaths,
} from '../../src/utils/widgetChartPath';

describe('widgetChartPaths', () => {
  it.each(CUSTOM_REPORT_CHART_TYPES)('draws something for %s', (type) => {
    const paths = widgetChartPaths(type, sampleWidgetPoints(0), 100, 50);
    expect(paths.line ?? paths.fill).toMatch(/^M/);
    expect(`${paths.line}${paths.fill}`).not.toMatch(/NaN/);
  });

  it('draws nothing without points', () => {
    expect(widgetChartPaths('line', [], 100, 50)).toEqual({});
  });

  it('marks the newest reading of a line, inside the plot', () => {
    const { dot, fill } = widgetChartPaths(
      'line',
      [
        [0, 0.5],
        [1, 1],
      ],
      100,
      50
    );
    expect(dot).toEqual({ x: 96.5, y: 3.5 });
    expect(fill).toBeUndefined();
  });

  it('fills under a line that is alone, and under an area always', () => {
    const points = sampleWidgetPoints(0);
    const fillOf = (type: 'line' | 'area', filled: boolean) =>
      widgetChartPaths(type, points, 100, 50, { filled }).fill;
    expect(fillOf('line', true)).toMatch(/Z$/);
    expect(fillOf('area', false)).toMatch(/Z$/);
  });

  it('draws one reading as only a dot', () => {
    const paths = widgetChartPaths('line', [[1, 0.5]], 100, 50, {
      filled: true,
    });
    expect(Object.keys(paths)).toEqual(['dot']);
  });

  it('draws the newest bar apart from the others, and none overlap', () => {
    // Two days next to each other at the end of a 31 day window.
    const { fill, latestBar } = widgetChartPaths(
      'bar',
      [
        [29 / 30, 0.5],
        [1, 1],
      ],
      310,
      50
    );
    const xs = (d: string | undefined) =>
      [...(d ?? '').matchAll(/[MH]([\d.]+)/g)].map(([, x]) => Number(x));
    expect(Math.max(...xs(fill))).toBeLessThan(Math.min(...xs(latestBar)));
  });
});
