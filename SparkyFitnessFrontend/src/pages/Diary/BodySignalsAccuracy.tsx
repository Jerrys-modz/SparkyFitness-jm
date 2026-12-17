import { useTranslation } from 'react-i18next';
import { parseISO } from 'date-fns';
import { todayInZone, type BodySignalsResponse } from '@workspace/shared';
import { Activity } from 'lucide-react';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useActiveUser } from '@/contexts/ActiveUserContext';
import { useWebFeatures } from '@/hooks/Settings/useWebFeatures';
import { useDailyScores } from '@/hooks/Reports/useReports';
import { bodySignalVitalLabel } from './bodySignalCopy';

type BodySignalAccuracy = NonNullable<BodySignalsResponse['accuracy']>;

/** "X of Y alerts were followed by a symptom within 3 days." */
export const BodySignalsAccuracyLine = ({
  accuracy,
}: {
  accuracy: BodySignalAccuracy;
}) => {
  const { t } = useTranslation();
  if (accuracy.alerts === 0) return null;
  return (
    <p className="text-xs text-muted-foreground">
      {t('bodySignals.accuracy.line', {
        defaultValue:
          'Past alerts followed by a symptom you logged within 3 days: {{followed}} of {{alerts}} (last {{nights}} nights).',
        followed: accuracy.followed,
        alerts: accuracy.alerts,
        nights: accuracy.windowNights,
      })}
    </p>
  );
};

/**
 * Body signals beside the Symptoms report: the past alerts with the vitals
 * that moved and whether a symptom followed. Owner only (the server sends
 * the history to the person themself), and only while the feature is on.
 */
export const BodySignalsHistoryCard = () => {
  const { t } = useTranslation();
  const { timezone, formatDateInUserTimezone } = usePreferences();
  const { activeUserId, isActingOnBehalf } = useActiveUser();
  const { isShown } = useWebFeatures();
  const shown = isShown('bodySignals') && !isActingOnBehalf;
  const { data } = useDailyScores(
    todayInZone(timezone),
    shown ? activeUserId : null
  );
  const accuracy = data?.bodySignals?.accuracy;
  if (!shown || !accuracy || accuracy.recent.length === 0) return null;

  const followedText = (followed: boolean | null) =>
    followed === null
      ? t('bodySignals.accuracy.open', 'Still within 3 days')
      : followed
        ? t('bodySignals.accuracy.followed', 'A symptom followed')
        : t('bodySignals.accuracy.notFollowed', 'No symptom logged');

  return (
    <section
      className="rounded-xl border bg-card px-4 py-3 shadow-sm print:hidden"
      aria-label={t(
        'bodySignals.accuracy.title',
        'Body signals before symptoms'
      )}
    >
      <div className="flex items-start gap-3">
        <Activity className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1 space-y-2">
          <h3 className="text-sm font-semibold">
            {t('bodySignals.accuracy.title', 'Body signals before symptoms')}
          </h3>
          <BodySignalsAccuracyLine accuracy={accuracy} />
          <ul className="space-y-1 text-xs">
            {accuracy.recent.map((alert) => (
              <li
                key={alert.night}
                className="flex flex-wrap justify-between gap-x-3"
              >
                <span>
                  <span className="font-medium">
                    {formatDateInUserTimezone(parseISO(alert.night), 'PP')}
                  </span>{' '}
                  {alert.raised
                    .map((vital) => bodySignalVitalLabel(t, vital))
                    .join(', ')}
                </span>
                <span className="text-muted-foreground">
                  {followedText(alert.followed)}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            {t(
              'bodySignals.disclaimer',
              'An estimate against your own history, not a diagnosis. If you feel unwell, go by how you feel.'
            )}
          </p>
        </div>
      </div>
    </section>
  );
};
