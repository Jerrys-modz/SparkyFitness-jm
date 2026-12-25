import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTreadmillPace, parseTreadmillPace } from '@workspace/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useActiveUser } from '@/contexts/ActiveUserContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import { PastTreadmillRunsDialog } from './PastTreadmillRunsDialog';
import {
  useGarminTreadmillPace,
  useSetGarminTreadmillPaceMutation,
} from '@/hooks/Settings/useGarminTreadmillPace';

interface GarminTreadmillPaceProps {
  providerId: string;
}

/** The belt pace that sets the running laps of synced treadmill runs. */
export const GarminTreadmillPace = ({
  providerId,
}: GarminTreadmillPaceProps) => {
  const { t } = useTranslation();
  // Owner-only: someone acting on the person's behalf neither sees nor changes it.
  const { isActingOnBehalf } = useActiveUser();
  const { distanceUnit } = usePreferences();
  const { data } = useGarminTreadmillPace(!isActingOnBehalf);
  const setPace = useSetGarminTreadmillPaceMutation();
  // Null until something is typed: the field then shows what is saved.
  const [typed, setTyped] = useState<string | null>(null);

  if (isActingOnBehalf || !data) return null;

  const unit = distanceUnit === 'miles' ? 'miles' : 'km';
  const saved =
    data.secPerKm === null ? '' : formatTreadmillPace(data.secPerKm, unit);
  const text = typed ?? saved;
  const empty = text.trim() === '';
  const secPerKm = empty ? null : parseTreadmillPace(text, unit);
  const invalid = !empty && secPerKm === null;
  const inputId = `garmin-treadmill-pace-${providerId}`;
  const hintId = `${inputId}-hint`;

  return (
    <form
      className="mt-3 space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (invalid) return;
        setPace.mutate(secPerKm, { onSuccess: () => setTyped(null) });
      }}
    >
      <label htmlFor={inputId} className="text-sm">
        {t('integrations.garminTreadmillPaceLabel', 'Treadmill belt pace')}
      </label>
      <div className="flex items-center gap-2">
        <Input
          id={inputId}
          className="w-24"
          value={text}
          placeholder={t('integrations.garminTreadmillPaceOff', 'Off')}
          aria-invalid={invalid}
          aria-describedby={hintId}
          onChange={(event) => setTyped(event.target.value)}
        />
        <span className="text-sm text-muted-foreground">
          {unit === 'miles' ? '/mi' : '/km'}
        </span>
        <Button
          type="submit"
          variant="outline"
          size="sm"
          disabled={invalid || text === saved || setPace.isPending}
        >
          {t('common.save', 'Save')}
        </Button>
      </div>
      {invalid && (
        <p role="alert" className="text-xs text-destructive">
          {t(
            'integrations.garminTreadmillPaceInvalid',
            'Enter a pace as minutes and seconds, such as 9:30.'
          )}
        </p>
      )}
      <p id={hintId} className="text-xs text-muted-foreground">
        {t(
          'integrations.garminTreadmillPaceHint',
          'The watch guesses distance on a treadmill. New treadmill runs from Garmin use this pace for their running laps instead. Leave it empty to turn it off.'
        )}
      </p>
      {data.secPerKm !== null && (
        <PastTreadmillRunsDialog secPerKm={data.secPerKm} unit={unit} />
      )}
    </form>
  );
};
