import { useTranslation } from 'react-i18next';
import { Mountain } from 'lucide-react';
import { formatRaceTime, type GarminMultiDayActivity } from '@workspace/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useGarminMultiDayActivities } from '@/hooks/Integrations/useGarminAccount';
import { useGarminLinked } from '@/hooks/Integrations/useGarminWorkoutPush';

const KM_PER_MILE = 1.609344;
const FEET_PER_METER = 3.28084;

/** Trips and stage races grouped over several days on Garmin Connect. */
export const MultiDayActivitiesCard = () => {
  const { t } = useTranslation();
  const { distanceUnit, formatDate } = usePreferences();
  const linked = useGarminLinked(true);
  const { data } = useGarminMultiDayActivities(linked);
  // Most people have none, so the card shows only once there is one.
  if (!linked || !data || data.activities.length === 0) return null;

  const miles = distanceUnit === 'miles';
  const days = (trip: GarminMultiDayActivity) =>
    [trip.start_date, trip.end_date]
      .filter((day): day is string => day !== null)
      .filter((day, index, all) => all.indexOf(day) === index)
      .map((day) => formatDate(day))
      .join(' – ');
  const totals = (trip: GarminMultiDayActivity) =>
    [
      trip.distance_km !== null
        ? miles
          ? t('multiDay.miles', '{{distance}} mi', {
              distance: Math.round((trip.distance_km / KM_PER_MILE) * 10) / 10,
            })
          : t('multiDay.km', '{{distance}} km', {
              distance: Math.round(trip.distance_km * 10) / 10,
            })
        : null,
      trip.duration_minutes !== null
        ? formatRaceTime(Math.round(trip.duration_minutes * 60))
        : null,
      trip.elevation_gain_m !== null
        ? miles
          ? t('multiDay.feetUp', '{{height}} ft up', {
              height: Math.round(trip.elevation_gain_m * FEET_PER_METER),
            })
          : t('multiDay.metersUp', '{{height}} m up', {
              height: trip.elevation_gain_m,
            })
        : null,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <Card data-testid="multi-day-card">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center text-base">
          <Mountain className="mr-2 h-4 w-4" />
          {t('multiDay.title', 'Multi-day activities')}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-2">
          {data.activities.map((trip) => (
            <li key={trip.id} className="rounded-lg border px-3 py-2">
              <p className="text-sm font-medium">
                {trip.name || t('multiDay.unnamed', 'Trip')}
              </p>
              <p className="text-xs text-muted-foreground">
                {[
                  days(trip),
                  trip.activity_count !== null
                    ? t('multiDay.activities', {
                        count: trip.activity_count,
                        defaultValue_one: '{{count}} activity',
                        defaultValue_other: '{{count}} activities',
                      })
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <p className="text-sm">{totals(trip)}</p>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted-foreground">
          {t('multiDay.source', 'Your 10 newest from Garmin Connect.')}
        </p>
      </CardContent>
    </Card>
  );
};
