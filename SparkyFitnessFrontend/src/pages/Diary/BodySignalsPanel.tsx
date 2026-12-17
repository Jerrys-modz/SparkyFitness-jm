import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Link } from 'react-router-dom';
import {
  convertTemperatureDelta,
  isBodySignalAlert,
  type BodySignalVital,
  type BodySignalsResponse,
  type TemperatureUnit,
} from '@workspace/shared';
import { Activity, Check, ClipboardPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useWebFeatures } from '@/hooks/Settings/useWebFeatures';
import { useMarkSymptomFreeMutation } from '@/hooks/useSymptoms';

type BodySignal = BodySignalsResponse['signals'][number];

const signed = (value: number, digits: number) =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(digits)}`;

const bodySignalVitalLabel = (t: TFunction, vital: BodySignalVital): string => {
  switch (vital) {
    case 'restingHeartRate':
      return t('bodySignals.vital.restingHeartRate', 'Resting heart rate');
    case 'hrv':
      return t('bodySignals.vital.hrv', 'HRV');
    case 'respiration':
      return t('bodySignals.vital.respiration', 'Breathing rate');
    case 'skinTemperature':
      return t('bodySignals.vital.skinTemperature', 'Skin temperature');
    case 'spo2':
      return t('bodySignals.vital.spo2', 'Blood oxygen');
  }
};

/** How far last night was from the usual, in the vital's own unit. */
const bodySignalChangeText = (
  t: TFunction,
  signal: BodySignal,
  temperatureUnit: TemperatureUnit
): string => {
  switch (signal.vital) {
    case 'restingHeartRate':
      return t('bodySignals.change.bpm', {
        defaultValue: '{{value}} bpm',
        value: signed(signal.change, 0),
      });
    case 'hrv':
      return signal.changePercent === null
        ? t('bodySignals.change.ms', {
            defaultValue: '{{value}} ms',
            value: signed(signal.change, 0),
          })
        : t('bodySignals.change.percent', {
            defaultValue: '{{value}}%',
            value: signed(signal.changePercent, 0),
          });
    case 'respiration':
      return t('bodySignals.change.breaths', {
        defaultValue: '{{value}} breaths/min',
        value: signed(signal.change, 1),
      });
    case 'skinTemperature':
      return temperatureUnit === 'fahrenheit'
        ? t('bodySignals.change.fahrenheit', {
            defaultValue: '{{value}} °F',
            value: signed(
              convertTemperatureDelta(signal.change, 'fahrenheit'),
              1
            ),
          })
        : t('bodySignals.change.celsius', {
            defaultValue: '{{value}} °C',
            value: signed(signal.change, 1),
          });
    case 'spo2':
      return t('bodySignals.change.points', {
        defaultValue: '{{value}} points',
        value: signed(signal.change, 1),
      });
  }
};

const headline = (t: TFunction, data: BodySignalsResponse): string => {
  switch (data.level) {
    case 'veryUnusual':
      return t(
        'bodySignals.level.veryUnusual',
        'Clearly different from your usual'
      );
    case 'unusual':
      return t('bodySignals.level.unusual', 'Different from your usual');
    case 'normal':
      return t('bodySignals.level.normal', 'Like your usual');
    case 'learning':
      return t('bodySignals.level.learning', 'Learning your usual');
    case 'noData':
      return t('bodySignals.level.noData', 'Not enough data last night');
  }
};

const tagline = (t: TFunction, data: BodySignalsResponse): string => {
  if (data.level === 'learning') {
    return t(
      'bodySignals.tagline.learning',
      'Body signals compare last night with at least two weeks of your own nights. Keep wearing your watch or ring to sleep.'
    );
  }
  if (data.level === 'noData') {
    return t(
      'bodySignals.tagline.noData',
      'Body signals need at least two of resting heart rate, HRV, breathing, skin temperature or blood oxygen from last night.'
    );
  }
  if (!isBodySignalAlert(data.level)) {
    return t(
      'bodySignals.tagline.normal',
      'Your overnight vitals look like your usual.'
    );
  }
  if (data.nightsInARow >= 2) {
    return t(
      'bodySignals.tagline.twoNights',
      'Several of your overnight vitals have been away from your usual two nights running. This pattern often shows up a day or two before people feel ill.'
    );
  }
  return t(
    'bodySignals.tagline.unusual',
    'Several of your overnight vitals moved away from your usual at once. This pattern often shows up a day or two before people feel ill.'
  );
};

const explanationText = (
  t: TFunction,
  explanation: BodySignalsResponse['explanations'][number]
): string => {
  switch (explanation.kind) {
    case 'alcohol':
      return t('bodySignals.explanation.alcohol', {
        defaultValue: 'You logged {{grams}} g of alcohol the evening before.',
        grams: explanation.grams ?? 0,
      });
    case 'hardTraining':
      return t(
        'bodySignals.explanation.hardTraining',
        'The day before was a hard training day.'
      );
    case 'lutealPhase':
      return t(
        'bodySignals.explanation.lutealPhase',
        'You are in the luteal phase of your cycle, which raises temperature and resting heart rate.'
      );
  }
};

interface BodySignalsPanelProps {
  data: BodySignalsResponse;
  /** The day shown, YYYY-MM-DD; "I feel fine" marks it symptom-free. */
  date: string;
}

/**
 * Body signals on the Diary's Daily scores card: last night's vitals against
 * the person's own usual (shared `computeBodySignals`, worked out on the
 * server). Shown only while the `bodySignals` feature is on. Never a
 * diagnosis; what the person logged is listed as a possible explanation.
 */
export const BodySignalsPanel = ({ data, date }: BodySignalsPanelProps) => {
  const { t } = useTranslation();
  const { isShown } = useWebFeatures();
  const { temperatureUnit } = usePreferences();
  const markFine = useMarkSymptomFreeMutation();

  if (!isShown('bodySignals')) return null;
  const alert = isBodySignalAlert(data.level);

  return (
    <section
      className="rounded-xl border bg-card px-4 py-3 shadow-sm"
      aria-label={t('bodySignals.title', 'Body signals')}
    >
      <div className="flex items-start gap-3">
        <Activity
          className={cn(
            'mt-0.5 h-5 w-5 shrink-0',
            alert ? 'text-foreground' : 'text-muted-foreground'
          )}
          aria-hidden
        />
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t('bodySignals.title', 'Body signals')}
            </p>
            <h3 className="text-sm font-semibold">{headline(t, data)}</h3>
            <p className="text-xs text-muted-foreground">{tagline(t, data)}</p>
          </div>

          {data.signals.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {data.signals.map((signal) => (
                <li
                  key={signal.vital}
                  className={cn(
                    'rounded-full border px-2 py-0.5 text-xs',
                    signal.raised
                      ? 'border-foreground/40 font-medium'
                      : 'text-muted-foreground'
                  )}
                >
                  {bodySignalVitalLabel(t, signal.vital)}{' '}
                  {bodySignalChangeText(t, signal, temperatureUnit)}
                </li>
              ))}
            </ul>
          )}

          {alert && data.explanations.length > 0 && (
            <div className="text-xs">
              <p className="font-medium">
                {t(
                  'bodySignals.explanationsTitle',
                  'This can also explain it:'
                )}
              </p>
              <ul className="list-disc pl-4 text-muted-foreground">
                {data.explanations.map((explanation) => (
                  <li key={explanation.kind}>
                    {explanationText(t, explanation)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {alert && (
            <>
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm" variant="outline">
                  <Link to="/checkin?tab=symptoms">
                    <ClipboardPlus className="mr-1 h-4 w-4" />
                    {t('bodySignals.logSymptoms', 'Log how you feel')}
                  </Link>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={markFine.isPending || markFine.isSuccess}
                  onClick={() => markFine.mutate(date)}
                >
                  <Check className="mr-1 h-4 w-4" />
                  {t('bodySignals.feelFine', 'I feel fine')}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {t(
                  'bodySignals.disclaimer',
                  'An estimate against your own history, not a diagnosis. If you feel unwell, go by how you feel.'
                )}
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
