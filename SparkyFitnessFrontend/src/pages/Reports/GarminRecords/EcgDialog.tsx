import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ecgStrips,
  readableGarminName,
  type EcgTrace,
} from '@workspace/shared';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useGarminEcg } from '@/hooks/Reports/useGarminRecords';
import { ecgLabel } from './labels';

const EcgPaper = ({ trace }: { trace: EcgTrace }) => {
  const { t } = useTranslation();
  const { strips, width, height } = useMemo(() => ecgStrips(trace), [trace]);
  return (
    <div className="space-y-2">
      {strips.map((strip) => (
        <svg
          key={strip.startSeconds}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full rounded border bg-background"
          role="img"
          aria-label={t(
            'garminRecords.ecg.stripLabel',
            'ECG from second {{start}}',
            { start: strip.startSeconds }
          )}
        >
          {/* 5 mm squares, as on ECG paper. */}
          {Array.from({ length: width / 5 + 1 }, (_, i) => (
            <line
              key={`x${i}`}
              x1={i * 5}
              x2={i * 5}
              y1={0}
              y2={height}
              className="stroke-red-300/50 dark:stroke-red-400/20"
              strokeWidth={0.15}
            />
          ))}
          {Array.from({ length: height / 5 + 1 }, (_, i) => (
            <line
              key={`y${i}`}
              x1={0}
              x2={width}
              y1={i * 5}
              y2={i * 5}
              className="stroke-red-300/50 dark:stroke-red-400/20"
              strokeWidth={0.15}
            />
          ))}
          <path
            d={strip.path}
            fill="none"
            className="stroke-foreground"
            strokeWidth={0.4}
            strokeLinejoin="round"
          />
        </svg>
      ))}
    </div>
  );
};

/** One ECG recording: Garmin's result and the trace, ten seconds a line. */
const EcgDialog = ({ id, onClose }: { id: string; onClose: () => void }) => {
  const { t } = useTranslation();
  const { formatDateInUserTimezone, formatTime } = usePreferences();
  const { data, isLoading, isError, refetch } = useGarminEcg(id);
  const record = data?.record.kind === 'ecg' ? data.record : null;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {record
              ? ecgLabel(t, record.data.classification)
              : t('garminRecords.ecg.title', 'ECG')}
          </DialogTitle>
          <DialogDescription>
            {record?.time
              ? `${formatDateInUserTimezone(record.time, 'PPP')} ${formatTime(record.time)}`
              : t('garminRecords.ecg.title', 'ECG')}
          </DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">
            {t('common.loading', 'Loading...')}
          </p>
        ) : isError || !data ? (
          <div className="flex flex-col items-start gap-2">
            <p className="text-sm text-destructive">
              {t(
                'garminRecords.ecg.loadFailed',
                'Could not load this recording.'
              )}
            </p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              {t('common.retry', 'Retry')}
            </Button>
          </div>
        ) : (
          <>
            <EcgPaper trace={data.trace} />
            <p className="text-xs text-muted-foreground">
              {t(
                'garminRecords.ecg.scale',
                '25 mm/s, 10 mm/mV. Each line is 10 seconds.'
              )}
            </p>
            {record && record.data.symptoms.length > 0 ? (
              <p className="text-sm">
                {t('garminRecords.ecg.symptoms', 'Symptoms: {{list}}', {
                  list: record.data.symptoms.map(readableGarminName).join(', '),
                })}
              </p>
            ) : null}
            <EcgNote />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

export const EcgNote = () => {
  const { t } = useTranslation();
  return (
    <p className="text-xs text-muted-foreground">
      {t(
        'garminRecords.ecg.note',
        "The result is Garmin's, from one lead on the wrist. It is not a diagnosis and cannot detect a heart attack. Ask a doctor about anything that worries you."
      )}
    </p>
  );
};

export default EcgDialog;
