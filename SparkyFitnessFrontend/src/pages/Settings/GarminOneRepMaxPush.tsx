import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useActiveUser } from '@/contexts/ActiveUserContext';
import { usePushOneRepMaxesMutation } from '@/hooks/Integrations/useGarminAccount';

/** Sends estimated one-rep maxes to Garmin Connect when asked to. */
export const GarminOneRepMaxPush = () => {
  const { t } = useTranslation();
  const { isActingOnBehalf } = useActiveUser();
  const push = usePushOneRepMaxesMutation();
  // Owner-only: someone acting on the person's behalf cannot send.
  if (isActingOnBehalf) return null;

  const result = push.data;
  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={push.isPending}
          onClick={() => push.mutate()}
        >
          {t('integrations.garminOneRepMaxSend', 'Send one-rep maxes')}
        </Button>
        {result && (
          <span className="text-xs text-muted-foreground" role="status">
            {t(
              'integrations.garminOneRepMaxResult',
              '{{sent}} sent, {{kept}} left as they are, {{missing}} not on Garmin',
              {
                sent: result.sent.length,
                kept: result.kept.length,
                missing: result.not_on_garmin.length,
              }
            )}
          </span>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {t(
          'integrations.garminOneRepMaxHint',
          'Sends your best estimate of the last 90 days for each lift Garmin keeps a one-rep max for. A higher value on Garmin stays.'
        )}
      </p>
    </div>
  );
};
