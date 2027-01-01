import { z } from 'zod';

/** What is read live from a linked Garmin account; nothing here is stored. */

export const garminCourseSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  distance_km: z.number().nullable(),
});
export type GarminCourse = z.infer<typeof garminCourseSchema>;

/** Response of GET /api/integrations/garmin/courses. */
export const garminCoursesResponseSchema = z.object({
  courses: z.array(garminCourseSchema),
});
export type GarminCoursesResponse = z.infer<typeof garminCoursesResponseSchema>;

export const garminCourseFeatureSchema = z.object({
  /** Garmin's own word for a hazard, such as `TRAFFIC`. */
  type: z.string().nullable(),
  /** Distance from the start, when Garmin gives it. */
  at_km: z.number().nullable(),
});
export type GarminCourseFeature = z.infer<typeof garminCourseFeatureSchema>;

/**
 * Response of GET /api/integrations/garmin/courses/:id/features. A kind is
 * null when Garmin did not answer for it (a running course gets only hazards),
 * which is not the same as an empty list.
 */
export const garminCourseFeaturesSchema = z.object({
  climbs: z.array(garminCourseFeatureSchema).nullable(),
  hazards: z.array(garminCourseFeatureSchema).nullable(),
  unpaved: z.array(garminCourseFeatureSchema).nullable(),
  busy: z.array(garminCourseFeatureSchema).nullable(),
});
export type GarminCourseFeatures = z.infer<typeof garminCourseFeaturesSchema>;

export const garminMultiDayActivitySchema = z.object({
  id: z.string(),
  name: z.string(),
  start_date: z.string().nullable(),
  end_date: z.string().nullable(),
  activity_count: z.number().int().nullable(),
  duration_minutes: z.number().nullable(),
  distance_km: z.number().nullable(),
  elevation_gain_m: z.number().nullable(),
});
export type GarminMultiDayActivity = z.infer<
  typeof garminMultiDayActivitySchema
>;

/** Response of GET /api/integrations/garmin/multi-day-activities. */
export const garminMultiDayActivitiesResponseSchema = z.object({
  activities: z.array(garminMultiDayActivitySchema),
});
export type GarminMultiDayActivitiesResponse = z.infer<
  typeof garminMultiDayActivitiesResponseSchema
>;

/** Response of POST /api/integrations/garmin/one-rep-max-push. */
export const garminOneRepMaxPushResponseSchema = z.object({
  sent: z.array(z.string()),
  /** Garmin already has the same or a higher value. */
  kept: z.array(z.string()),
  /** Garmin keeps no one-rep max for these. */
  not_on_garmin: z.array(z.string()),
});
export type GarminOneRepMaxPushResponse = z.infer<
  typeof garminOneRepMaxPushResponseSchema
>;
