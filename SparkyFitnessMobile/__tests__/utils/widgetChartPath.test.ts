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
});
