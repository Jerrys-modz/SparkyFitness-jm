import React from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Text, TouchableOpacity, View } from 'react-native';
import {
  convertTemperatureDelta,
  isBodySignalAlert,
  type BodySignalVital,
  type BodySignalsResponse,
  type TemperatureUnit,
} from '@workspace/shared';

import { formatLocalizedNumber } from '../localization';
import { useMobileFeatures } from '../hooks/useMobileFeatures';
import { useSymptomActions } from '../hooks/useSymptoms';
import { useTemperatureUnit } from '../hooks/useTemperatureUnit';

type BodySignal = BodySignalsResponse['signals'][number];

const signed = (value: number, digits: number) => {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${formatLocalizedNumber(Math.abs(value), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
};

const vitalLabel = (t: TFunction, vital: BodySignalVital): string => {
  switch (vital) {
    case 'restingHeartRate':
      return t('bodySignals.vital.restingHeartRate', {
        defaultValue: 'Resting heart rate',
      });
    case 'hrv':
      return t('bodySignals.vital.hrv', { defaultValue: 'HRV' });
    case 'respiration':
      return t('bodySignals.vital.respiration', {
        defaultValue: 'Breathing rate',
      });
    case 'skinTemperature':
      return t('bodySignals.vital.skinTemperature', {
        defaultValue: 'Skin temperature',
      });
    case 'spo2':
      return t('bodySignals.vital.spo2', { defaultValue: 'Blood oxygen' });
  }
};

const changeText = (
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
      return t('bodySignals.level.veryUnusual', {
        defaultValue: 'Clearly different from your usual',
      });
    case 'unusual':
      return t('bodySignals.level.unusual', {
        defaultValue: 'Different from your usual',
      });
    case 'normal':
      return t('bodySignals.level.normal', { defaultValue: 'Like your usual' });
    case 'learning':
      return t('bodySignals.level.learning', {
        defaultValue: 'Learning your usual',
      });
    case 'noData':
      return t('bodySignals.level.noData', {
        defaultValue: 'Not enough data last night',
      });
  }
};

const tagline = (t: TFunction, data: BodySignalsResponse): string => {
  if (data.level === 'learning') {
    return t('bodySignals.tagline.learning', {
      defaultValue:
        'Body signals compare last night with at least two weeks of your own nights. Keep wearing your watch or ring to sleep.',
    });
  }
  if (data.level === 'noData') {
    return t('bodySignals.tagline.noData', {
      defaultValue:
        'Body signals need at least two of resting heart rate, HRV, breathing, skin temperature or blood oxygen from last night.',
    });
  }
  if (!isBodySignalAlert(data.level)) {
    return t('bodySignals.tagline.normal', {
      defaultValue: 'Your overnight vitals look like your usual.',
    });
  }
  if (data.nightsInARow >= 2) {
    return t('bodySignals.tagline.twoNights', {
      defaultValue:
        'Several of your overnight vitals have been away from your usual two nights running. This pattern often shows up a day or two before people feel ill.',
    });
  }
  return t('bodySignals.tagline.unusual', {
    defaultValue:
      'Several of your overnight vitals moved away from your usual at once. This pattern often shows up a day or two before people feel ill.',
  });
};

const explanationText = (
  t: TFunction,
  explanation: BodySignalsResponse['explanations'][number]
): string => {
  switch (explanation.kind) {
    case 'alcohol':
      return t('bodySignals.explanation.alcohol', {
        defaultValue: 'You logged {{grams}} g of alcohol the evening before.',
        grams: formatLocalizedNumber(explanation.grams ?? 0),
      });
    case 'hardTraining':
      return t('bodySignals.explanation.hardTraining', {
        defaultValue: 'The day before was a hard training day.',
      });
    case 'lutealPhase':
      return t('bodySignals.explanation.lutealPhase', {
        defaultValue:
          'You are in the luteal phase of your cycle, which raises temperature and resting heart rate.',
      });
  }
};

interface BodySignalsSectionProps {
  data: BodySignalsResponse;
  /** The day the scores are for; "I feel fine" marks it symptom-free. */
  date: string;
  onLogSymptoms?: () => void;
}

/**
 * Body signals under the Dashboard's Daily Scores rings: last night's vitals
 * against the person's own usual (shared `computeBodySignals`, worked out on
 * the server). Shown only while the `bodySignals` feature is on in this app.
 * Never a diagnosis; what the person logged is listed as an explanation.
 */
const BodySignalsSection: React.FC<BodySignalsSectionProps> = ({
  data,
  date,
  onLogSymptoms,
}) => {
  const { t } = useTranslation();
  const { isEnabled } = useMobileFeatures();
  const temperatureUnit = useTemperatureUnit();
  const { markFree } = useSymptomActions();

  if (!isEnabled('bodySignals')) return null;
  const alert = isBodySignalAlert(data.level);
  const markedFine = markFree.isPending || markFree.isSuccess;

  return (
    <View
      testID="body-signals-section"
      className="bg-surface rounded-xl p-4 mb-3 shadow-sm"
    >
      <Text className="text-text-muted text-xs font-medium uppercase">
        {t('bodySignals.title', { defaultValue: 'Body signals' })}
      </Text>
      <Text className="text-text-primary font-bold mt-0.5">
        {headline(t, data)}
      </Text>
      <Text className="text-text-secondary text-xs mt-1">
        {tagline(t, data)}
      </Text>

      {data.signals.length > 0 && (
        <View className="flex-row flex-wrap mt-2" style={{ gap: 6 }}>
          {data.signals.map((signal) => (
            <View
              key={signal.vital}
              className={`rounded-full border px-2 py-0.5 ${
                signal.raised ? 'border-text-secondary' : 'border-border-subtle'
              }`}
            >
              <Text
                className={`text-xs ${
                  signal.raised
                    ? 'text-text-primary font-medium'
                    : 'text-text-secondary'
                }`}
              >
                {`${vitalLabel(t, signal.vital)} ${changeText(
                  t,
                  signal,
                  temperatureUnit
                )}`}
              </Text>
            </View>
          ))}
        </View>
      )}

      {alert && data.explanations.length > 0 && (
        <View className="mt-2">
          <Text className="text-text-primary text-xs font-medium">
            {t('bodySignals.explanationsTitle', {
              defaultValue: 'This can also explain it:',
            })}
          </Text>
          {data.explanations.map((explanation) => (
            <Text
              key={explanation.kind}
              className="text-text-secondary text-xs"
            >
              {`• ${explanationText(t, explanation)}`}
            </Text>
          ))}
        </View>
      )}

      {alert && (
        <>
          <View className="flex-row mt-3" style={{ gap: 8 }}>
            {onLogSymptoms && (
              <TouchableOpacity
                testID="body-signals-log-symptoms"
                onPress={onLogSymptoms}
                accessibilityRole="button"
                className="border border-border-subtle rounded-lg px-3 py-2"
              >
                <Text className="text-accent-primary text-sm font-medium">
                  {t('bodySignals.logSymptoms', {
                    defaultValue: 'Log how you feel',
                  })}
                </Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              testID="body-signals-feel-fine"
              onPress={() => markFree.mutate(date)}
              disabled={markedFine}
              accessibilityRole="button"
              accessibilityState={{ disabled: markedFine }}
              className="rounded-lg px-3 py-2"
            >
              <Text className="text-text-secondary text-sm font-medium">
                {t('bodySignals.feelFine', { defaultValue: 'I feel fine' })}
              </Text>
            </TouchableOpacity>
          </View>
          <Text className="text-text-muted text-xs mt-2">
            {t('bodySignals.disclaimer', {
              defaultValue:
                'An estimate against your own history, not a diagnosis. If you feel unwell, go by how you feel.',
            })}
          </Text>
        </>
      )}
    </View>
  );
};

export default BodySignalsSection;
