import type { BodyBatteryLevel } from '@workspace/shared';

/** A Body Battery level's color, in the Diary card and in Reports. */
export const BODY_BATTERY_LEVEL_COLORS: Record<BodyBatteryLevel, string> = {
  low: '#ef4444',
  moderate: '#f97316',
  good: '#3b82f6',
  excellent: '#22c55e',
};
