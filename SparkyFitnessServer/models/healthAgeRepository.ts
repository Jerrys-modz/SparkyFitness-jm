import type {
  HealthAgeDayValue,
  HealthAgeLabValue,
  HealthAgePregnancy,
} from '@workspace/shared';
import { getClient } from '../db/poolManager.js';
import { linkedCopySql } from '../utils/exerciseLoadSql.js';
import { MAIN_SLEEP_ORDER_SQL } from '../utils/mainSleepOrderSql.js';

/** Fitbit and Withings keep these as custom measurements only. */
const RESTING_HEART_RATE_CATEGORY = 'Resting Heart Rate';
/** Apple's exercise ring, synced from the phone. */
const APPLE_EXERCISE_CATEGORY = 'apple_exercise_time';

/** What health age reads, as stored: one row per day in each series. */
export interface HealthAgeRows {
  steps: HealthAgeDayValue[];
  /** Device moderate plus vigorous minutes. */
  intensityMinutes: HealthAgeDayValue[];
  /** Apple exercise time, in the unit the phone sent. */
  appleExercise: HealthAgeDayValue[];
  workoutMinutes: HealthAgeDayValue[];
  vo2Max: HealthAgeDayValue[];
  restingHeartRate: HealthAgeDayValue[];
  appleHrv: HealthAgeDayValue[];
  hasOtherHrv: boolean;
  sleepScore: HealthAgeDayValue[];
  hba1c: HealthAgeLabValue[];
  ldl: HealthAgeLabValue[];
  pregnancies: HealthAgePregnancy[];
}

const DAY = "TO_CHAR(entry_date, 'YYYY-MM-DD') AS day";

/**
 * Everything health age needs from `from` to `to` (labs from `labsFrom`), on
 * one connection. Several sources on a day are never added up.
 */
export async function getHealthAgeRows(
  userId: string,
  from: string,
  to: string,
  labsFrom: string
): Promise<HealthAgeRows> {
  const client = await getClient(userId);
  try {
    const series = async (sql: string): Promise<HealthAgeDayValue[]> => {
      const result = await client.query(sql, [userId, from, to]);
      return (result.rows as { day: string; value: string | number }[]).map(
        (row) => ({ day: row.day, value: Number(row.value) })
      );
    };

    const steps = await series(
      `SELECT ${DAY}, MAX(steps) AS value
         FROM (
           SELECT entry_date, steps::float8 AS steps
             FROM check_in_measurements
            WHERE user_id = $1 AND entry_date BETWEEN $2 AND $3
           UNION ALL
           SELECT entry_date, total_steps::float8
             FROM daily_health_metrics
            WHERE user_id = $1 AND entry_date BETWEEN $2 AND $3
         ) sources
        WHERE steps > 0
        GROUP BY entry_date`
    );
    // `exercise_minutes` is not read: Garmin fills it with its intensity total,
    // which may count vigorous minutes twice.
    const intensityMinutes = await series(
      `SELECT ${DAY},
              MAX(COALESCE(moderate_intensity_minutes, 0)
                  + COALESCE(vigorous_intensity_minutes, 0)) AS value
         FROM daily_health_metrics
        WHERE user_id = $1 AND entry_date BETWEEN $2 AND $3
          AND (moderate_intensity_minutes IS NOT NULL
               OR vigorous_intensity_minutes IS NOT NULL)
        GROUP BY entry_date`
    );
    const customSeries = (category: string, aggregate: 'MAX' | 'AVG') =>
      series(
        `SELECT ${DAY}, ${aggregate}(cm.value::float8) AS value
           FROM custom_measurements cm
           JOIN custom_categories cc ON cc.id = cm.category_id
          WHERE cm.user_id = $1 AND cm.entry_date BETWEEN $2 AND $3
            AND cc.name = '${category}'
            AND cm.value ~ '^[0-9]+(\\.[0-9]+)?$'
          GROUP BY entry_date`
      );
    const appleExercise = await customSeries(APPLE_EXERCISE_CATEGORY, 'MAX');
    const workoutMinutes = await series(
      `SELECT ${DAY}, SUM(duration_minutes::float8) AS value
         FROM exercise_entries ee
        WHERE ee.user_id = $1 AND ee.entry_date BETWEEN $2 AND $3
          AND ee.exercise_name IS DISTINCT FROM 'Active Calories'
          AND NOT ${linkedCopySql('ee')}
          AND ee.duration_minutes > 0
        GROUP BY ee.entry_date`
    );
    const vo2Max = await series(
      `SELECT ${DAY}, AVG(vo2_max::float8) AS value
         FROM daily_health_metrics
        WHERE user_id = $1 AND entry_date BETWEEN $2 AND $3 AND vo2_max > 0
        GROUP BY entry_date`
    );

    // Per day, the first of these that has a reading: the daily summary, the
    // main sleep, then the custom measurement.
    const dailyRhr = await series(
      `SELECT ${DAY}, AVG(resting_heart_rate::float8) AS value
         FROM daily_health_metrics
        WHERE user_id = $1 AND entry_date BETWEEN $2 AND $3
          AND resting_heart_rate > 0
        GROUP BY entry_date`
    );
    const sleepRhr = await series(
      `SELECT DISTINCT ON (entry_date) ${DAY}, resting_heart_rate AS value
         FROM sleep_entries
        WHERE user_id = $1 AND entry_date BETWEEN $2 AND $3
          AND resting_heart_rate > 0
        ORDER BY ${MAIN_SLEEP_ORDER_SQL}`
    );
    const customRhr = await customSeries(RESTING_HEART_RATE_CATEGORY, 'AVG');
    const restingByDay = new Map<string, number>();
    for (const row of [...customRhr, ...sleepRhr, ...dailyRhr]) {
      if (row.value > 0) restingByDay.set(row.day, row.value);
    }

    // Apple Health records SDNN; other sources usually RMSSD, which the
    // typical values cannot be compared with.
    const appleHrv = await series(
      `SELECT DISTINCT ON (entry_date) ${DAY}, avg_overnight_hrv AS value
         FROM sleep_entries
        WHERE user_id = $1 AND entry_date BETWEEN $2 AND $3
          AND avg_overnight_hrv > 0 AND LOWER(source) = 'healthkit'
        ORDER BY ${MAIN_SLEEP_ORDER_SQL}`
    );
    const otherHrv = await client.query(
      `SELECT 1 FROM sleep_entries
        WHERE user_id = $1 AND entry_date BETWEEN $2 AND $3
          AND avg_overnight_hrv > 0 AND LOWER(source) <> 'healthkit'
        LIMIT 1`,
      [userId, from, to]
    );
    // The device's own score when it gave one, as `sleepScoreOf` does.
    const sleepScore = await series(
      `SELECT DISTINCT ON (entry_date) ${DAY},
              COALESCE(NULLIF(sleep_score, 0), sparky_sleep_score) AS value
         FROM sleep_entries
        WHERE user_id = $1 AND entry_date BETWEEN $2 AND $3
          AND COALESCE(NULLIF(sleep_score, 0), sparky_sleep_score) IS NOT NULL
        ORDER BY ${MAIN_SLEEP_ORDER_SQL}`
    );

    const labs = await client.query(
      `SELECT marker_key, ${DAY}, value_numeric AS value, unit
         FROM lab_results
        WHERE user_id = $1 AND entry_date BETWEEN $2 AND $3
          AND marker_key IN ('hba1c', 'ldl') AND value_numeric IS NOT NULL
        ORDER BY entry_date DESC, created_at DESC`,
      [userId, labsFrom, to]
    );
    const labRows = labs.rows as {
      marker_key: string;
      day: string;
      value: string | number;
      unit: string | null;
    }[];
    const labSeries = (key: string): HealthAgeLabValue[] =>
      labRows
        .filter((row) => row.marker_key === key)
        .map((row) => ({
          day: row.day,
          value: Number(row.value),
          unit: row.unit ?? '',
        }));

    const pregnancies = await client.query(
      `SELECT TO_CHAR(COALESCE(lmp_date, due_date - 280), 'YYYY-MM-DD') AS started_on,
              TO_CHAR(ended_on, 'YYYY-MM-DD') AS ended_on,
              status
         FROM pregnancies
        WHERE user_id = $1`,
      [userId]
    );

    return {
      steps,
      intensityMinutes,
      appleExercise,
      workoutMinutes,
      vo2Max,
      restingHeartRate: [...restingByDay].map(([day, value]) => ({
        day,
        value,
      })),
      appleHrv,
      hasOtherHrv: otherHrv.rows.length > 0,
      sleepScore,
      hba1c: labSeries('hba1c'),
      ldl: labSeries('ldl'),
      pregnancies: (
        pregnancies.rows as {
          started_on: string;
          ended_on: string | null;
          status: string;
        }[]
      )
        // A closed record with no end day says nothing about today.
        .filter((row) => row.status === 'active' || row.ended_on !== null)
        .map((row) => ({
          startedOn: row.started_on,
          endedOn: row.ended_on,
        })),
    };
  } finally {
    client.release();
  }
}
