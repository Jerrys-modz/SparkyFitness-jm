import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  GarminCourseFeature,
  GarminCourseFeatures,
  Race,
} from '@workspace/shared';
import { Button } from '@/components/ui/button';
import {
  useGarminCourseFeatures,
  useGarminCourses,
} from '@/hooks/Integrations/useGarminAccount';
import { useGarminLinked } from '@/hooks/Integrations/useGarminWorkoutPush';
import { useRaceMutations } from '@/hooks/Reports/useRaces';
import { useRaceFormat } from './useRaceFormat';

const KINDS = ['climbs', 'hazards', 'unpaved', 'busy'] as const;

/** Garmin's own word for a hazard, made readable: `LOOSE_DOG` -> "Loose dog". */
const hazardName = (type: string) => {
  const words = type.toLowerCase().replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The Garmin course of a race, and what Garmin knows lies along it. */
export const RaceGarminCourse = ({ race }: { race: Race }) => {
  const { t } = useTranslation();
  const format = useRaceFormat();
  const linked = useGarminLinked(true);
  const [choosing, setChoosing] = useState(false);
  const { update } = useRaceMutations();
  const courseId = race.garmin_course_id ?? null;
  const courses = useGarminCourses(linked && choosing);
  const features = useGarminCourseFeatures(courseId, linked);

  if (!linked) return null;

  const choose = (id: number | null) =>
    update.mutate(
      { id: race.id, body: { garmin_course_id: id } },
      { onSuccess: () => setChoosing(false) }
    );
  const place = (km: number) =>
    `${Math.round((km / format.perUnit) * 10) / 10} ${format.unit}`;
  const kindName = (kind: keyof GarminCourseFeatures) =>
    ({
      climbs: t('races.course.climbs', 'Climbs'),
      hazards: t('races.course.hazards', 'Hazards'),
      unpaved: t('races.course.unpaved', 'Unpaved stretches'),
      busy: t('races.course.busy', 'Busy roads'),
    })[kind];
  const describe = (feature: GarminCourseFeature) =>
    [
      feature.type ? hazardName(feature.type) : null,
      feature.at_km !== null
        ? t('races.course.at', {
            distance: place(feature.at_km),
            defaultValue: 'at {{distance}}',
          })
        : null,
    ]
      .filter(Boolean)
      .join(' ');

  return (
    <section className="space-y-2 rounded-md border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">
          {t('races.course.title', 'Garmin course')}
        </h3>
        {!choosing && (
          <span className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setChoosing(true)}
            >
              {courseId === null
                ? t('races.course.choose', 'Choose course')
                : t('races.course.change', 'Change')}
            </Button>
            {courseId !== null && (
              <Button
                variant="ghost"
                size="sm"
                disabled={update.isPending}
                onClick={() => choose(null)}
              >
                {t('races.course.remove', 'Remove')}
              </Button>
            )}
          </span>
        )}
      </div>

      {choosing &&
        (courses.isError ? (
          <p className="text-muted-foreground">
            {t(
              'races.course.listError',
              'Could not read your courses from Garmin.'
            )}
          </p>
        ) : courses.data?.courses.length === 0 ? (
          <p className="text-muted-foreground">
            {t(
              'races.course.none',
              'No courses on your Garmin account. Make one in Garmin Connect, or send a route from the app.'
            )}
          </p>
        ) : (
          <select
            aria-label={t('races.course.title', 'Garmin course')}
            className="w-full rounded border bg-background px-2 py-1"
            disabled={!courses.data || update.isPending}
            value=""
            onChange={(event) => choose(Number(event.target.value))}
          >
            <option value="" disabled>
              {courses.data
                ? t('races.course.choose', 'Choose course')
                : t('races.course.loading', 'Reading from Garmin…')}
            </option>
            {courses.data?.courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.distance_km
                  ? `${course.name} (${place(course.distance_km)})`
                  : course.name}
              </option>
            ))}
          </select>
        ))}

      {courseId !== null && features.isLoading && (
        <p className="text-muted-foreground">
          {t('races.course.loading', 'Reading from Garmin…')}
        </p>
      )}
      {courseId !== null && features.isError && (
        <p className="text-muted-foreground">
          {t(
            'races.course.readError',
            'Could not read this course from Garmin.'
          )}
        </p>
      )}
      {courseId !== null && features.data && (
        <dl className="space-y-1">
          {KINDS.map((kind) => {
            const list = features.data[kind];
            return (
              <div key={kind}>
                <dt className="inline font-medium">{kindName(kind)}: </dt>
                <dd className="inline text-muted-foreground">
                  {list === null
                    ? t('races.course.unknown', 'not given by Garmin')
                    : list.length === 0
                      ? t('races.course.noneReported', 'none reported')
                      : [
                          String(list.length),
                          list.map(describe).filter(Boolean).join(', '),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </section>
  );
};
