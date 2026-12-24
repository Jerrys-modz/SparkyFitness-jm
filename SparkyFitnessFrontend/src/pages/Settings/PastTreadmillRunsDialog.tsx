import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTreadmillPace } from '@workspace/shared';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { usePreferences } from '@/contexts/PreferencesContext';
import {
  useFixPastTreadmillRunsMutation,
  usePastTreadmillRuns,
} from '@/hooks/Settings/useGarminTreadmillPace';

interface PastTreadmillRunsDialogProps {
  secPerKm: number;
  unit: 'km' | 'miles';
}

/** Shows what the belt pace would change in past runs, then changes them. */
export const PastTreadmillRunsDialog = ({
  secPerKm,
  unit,
}: PastTreadmillRunsDialogProps) => {
  const { t } = useTranslation();
  const { formatDate, convertDistance } = usePreferences();
  const { data } = usePastTreadmillRuns(secPerKm);
  const fixRuns = useFixPastTreadmillRunsMutation();
  const [open, setOpen] = useState(false);
  const [leftOut, setLeftOut] = useState<readonly string[]>([]);

  const runs = data?.runs ?? [];
  if (runs.length === 0) return null;

  const chosen = runs.filter((run) => !leftOut.includes(run.entryId));
  const unitLabel = unit === 'miles' ? 'mi' : 'km';
  const pace = (value: number | null) =>
    value === null ? '–' : formatTreadmillPace(value, unit);
  const distance = (km: number) => convertDistance(km, 'km', unit).toFixed(2);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          {t(
            'integrations.garminPastRunsOpen',
            'Fix past treadmill runs ({{count}})',
            { count: runs.length }
          )}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t('integrations.garminPastRunsTitle', 'Fix past treadmill runs')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'integrations.garminPastRunsHint',
              'This is the pace of the running laps now and after the fix. Untick a run you did at another belt pace.'
            )}
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-80 space-y-3 overflow-y-auto">
          {runs.map((run) => {
            const id = `past-treadmill-run-${run.entryId}`;
            const before = distance(run.distanceKmBefore);
            const after = distance(run.distanceKmAfter);
            return (
              <li key={run.entryId} className="flex items-start gap-3">
                <Checkbox
                  id={id}
                  className="mt-0.5"
                  checked={!leftOut.includes(run.entryId)}
                  onCheckedChange={(checked) =>
                    setLeftOut((ids) =>
                      checked === true
                        ? ids.filter((other) => other !== run.entryId)
                        : [...ids, run.entryId]
                    )
                  }
                />
                <label htmlFor={id} className="text-sm">
                  <span className="block font-medium">
                    {formatDate(run.day)} · {run.name}
                  </span>
                  <span className="block text-muted-foreground">
                    {pace(run.paceBefore)} → {pace(run.paceAfter)} /{unitLabel}
                    {before === after
                      ? ` · ${after} ${unitLabel}`
                      : ` · ${before} → ${after} ${unitLabel}`}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(false)}
          >
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            type="button"
            disabled={chosen.length === 0 || fixRuns.isPending}
            onClick={() =>
              fixRuns.mutate(
                { entryIds: chosen.map((run) => run.entryId), secPerKm },
                { onSuccess: () => setOpen(false) }
              )
            }
          >
            {t('integrations.garminPastRunsFix', 'Fix {{count}} run(s)', {
              count: chosen.length,
            })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
