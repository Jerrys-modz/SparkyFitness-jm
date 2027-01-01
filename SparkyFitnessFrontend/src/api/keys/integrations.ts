export const garminKeys = {
  status: ['garminStatus'] as const,
  courses: (userId?: string) => ['garminCourses', userId] as const,
  courseFeatures: (courseId: number, userId?: string) =>
    ['garminCourseFeatures', courseId, userId] as const,
  multiDay: (userId?: string) => ['garminMultiDay', userId] as const,
};
