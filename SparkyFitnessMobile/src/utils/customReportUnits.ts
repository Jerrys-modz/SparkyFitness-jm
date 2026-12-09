import {
  customReportUnitLabel,
  type CustomReportConfig,
  type CustomReportDisplayUnits,
} from '@workspace/shared';

/**
 * The unit text of each series by id as shown. A formula mixes metrics, so it has none,
 * the same as on the web.
 */
export function customReportUnitsById(
  config: Pick<CustomReportConfig, 'bucket' | 'series'>,
  units: CustomReportDisplayUnits
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const series of config.series) {
    out[series.id] =
      series.source.kind === 'metric'
        ? customReportUnitLabel(series.source.metric, units, config.bucket)
        : '';
  }
  return out;
}
