import type {
  GarminCourseFeatures,
  GarminCoursesResponse,
  GarminMultiDayActivitiesResponse,
  GarminOneRepMaxPushResponse,
} from '@workspace/shared';
import { apiCall } from '@/api/api';

export const pushOneRepMaxesToGarmin =
  async (): Promise<GarminOneRepMaxPushResponse> =>
    apiCall('/integrations/garmin/one-rep-max-push', {
      method: 'POST',
      suppressErrorToast: true,
    });

export const getGarminCourses = async (): Promise<GarminCoursesResponse> =>
  apiCall('/integrations/garmin/courses', {
    method: 'GET',
    suppressErrorToast: true,
  });

export const getGarminCourseFeatures = async (
  courseId: number
): Promise<GarminCourseFeatures> =>
  apiCall(`/integrations/garmin/courses/${courseId}/features`, {
    method: 'GET',
    suppressErrorToast: true,
  });

export const getGarminMultiDayActivities =
  async (): Promise<GarminMultiDayActivitiesResponse> =>
    apiCall('/integrations/garmin/multi-day-activities', {
      method: 'GET',
      suppressErrorToast: true,
    });
