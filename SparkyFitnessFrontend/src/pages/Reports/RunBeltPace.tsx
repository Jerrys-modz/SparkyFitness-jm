import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTreadmillPace, parseTreadmillPace } from '@workspace/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useActiveUser } from '@/contexts/ActiveUserContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import {
  useRunTreadmillPace,
  useSetRunTreadmillPaceMutation,
} from '@/hooks/Settings/useGarminTreadmillPace';

/** The belt pace of one synced treadmill run, for a day it was not the usual. */
export const RunBeltPace = ({ entryId }: { entryId: string }) => {
  const { t } = useTranslation();
  // Owner-only, like the setting.
  const { isActingOnBehalf } = useActiveUser();
  const { distanceUnit } = usePreferences();
  const { data } = useRunTreadmillPace(entryId, !isActingOnBehalf);
  const setPace = useSetRunTreadmillPaceMutation(entryId);
  // Null until something is typed: the field then shows what is saved.
  const [typed, setTyped] = useState<string | null>(null);

  if (isActingOnBehalf || !data?.available) return null;

  const unit = distanceUnit === 'miles' ? 'miles' : 'km';
  const saved =
    data.secPerKm === null ? '' : formatTreadmillPace(data.secPerKm, unit);
  const text = typed ?? saved;
  const empty = text.trim() === '';
  const secPerKm = empty ? null : parseTreadmillPace(text, unit);
  const invalid = !empty && secPerKm === null;
  const inputId = `run-belt-pace-${entryId}`;

  return (
    <form
      className="mt-4 space-y-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (invalid) return;
        setPace.mutate(secPerKm, { onSuccess: () => setTyped(null) });
      }}
    >
      <label htmlFor={inputId} className="text-sm">
        {t('reports.activityReport.beltPace', 'Belt pace of this run')}
      </label>
      <div className="flex items-center gap-2">
        <Input
          id={inputId}
          className="w-24"
          value={text}
          placeholder={t('reports.activityReport.beltPaceWatch', 'Watch')}
          aria-invalid={invalid}
          aria-describedby={`${inputId}-hint`}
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
      <p id={`${inputId}-hint`} className="text-xs text-muted-foreground">
        {t(
          'reports.activityReport.beltPaceHint',
          "Sets the running laps of this run only. Leave it empty to use the watch's own laps."
        )}
      </p>
    </form>
  );
};
