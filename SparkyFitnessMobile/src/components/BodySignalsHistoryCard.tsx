import React from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import type { BodySignalsResponse } from '@workspace/shared';
import { getAppLocale } from '../localization';
import { useDailyScores } from '../hooks/useDailyScores';
import { useMobileFeatures } from '../hooks/useMobileFeatures';
import { bodySignalVitalLabel } from '../utils/bodySignalCopy';
import { formatShortDate } from '../utils/dateUtils';

type BodySignalAccuracy = NonNullable<BodySignalsResponse['accuracy']>;

/** "X of Y alerts were followed by a symptom within 3 days." */
export const BodySignalsAccuracyLine: React.FC<{
  accuracy: BodySignalAccuracy;
}> = ({ accuracy }) => {
  const { t } = useTranslation();
  if (accuracy.alerts === 0) return null;
  return (
    <Text className="text-text-muted text-xs mt-2">
      {t('bodySignals.accuracy.line', {
        defaultValue:
          'Past alerts followed by a symptom you logged within 3 days: {{followed}} of {{alerts}} (last {{nights}} nights).',
        followed: accuracy.followed,
        alerts: accuracy.alerts,
        nights: accuracy.windowNights,
      })}
    </Text>
  );
};

/**
 * Past body signal alerts beside the symptom history: the vitals that moved
 * and whether a symptom followed within 3 days. Only while the feature is on;
 * the history comes with today's daily scores, for the person themself.
 */
const BodySignalsHistoryCard: React.FC = () => {
  const { t } = useTranslation();
  const shown = useMobileFeatures().isEnabled('bodySignals');
  const { scores } = useDailyScores(undefined, shown);
  const accuracy = scores?.bodySignals?.accuracy;
  if (!shown || !accuracy || accuracy.recent.length === 0) return null;
  const locale = getAppLocale();

  const followedText = (followed: boolean | null) =>
    followed === null
      ? t('bodySignals.accuracy.open', { defaultValue: 'Still within 3 days' })
      : followed
        ? t('bodySignals.accuracy.followed', {
            defaultValue: 'A symptom followed',
          })
        : t('bodySignals.accuracy.notFollowed', {
            defaultValue: 'No symptom logged',
          });

  return (
    <View
      testID="body-signals-history"
      className="p-3.5 rounded-xl bg-surface border border-border"
    >
      <Text className="text-text-primary text-sm font-semibold">
        {t('bodySignals.accuracy.title', {
          defaultValue: 'Body signals before symptoms',
        })}
      </Text>
      <BodySignalsAccuracyLine accuracy={accuracy} />
      <View className="mt-2 gap-1.5">
        {accuracy.recent.map((alert) => (
          <View key={alert.night} className="flex-row justify-between gap-2">
            <Text className="text-text-primary text-xs flex-1">
              <Text className="font-semibold">
                {formatShortDate(alert.night, locale)}
              </Text>{' '}
              {alert.raised
                .map((vital) => bodySignalVitalLabel(t, vital))
                .join(', ')}
            </Text>
            <Text className="text-text-muted text-xs">
              {followedText(alert.followed)}
            </Text>
          </View>
        ))}
      </View>
      <Text className="text-text-muted text-xs mt-2">
        {t('bodySignals.disclaimer', {
          defaultValue:
            'An estimate against your own history, not a diagnosis. If you feel unwell, go by how you feel.',
        })}
      </Text>
    </View>
  );
};

export default BodySignalsHistoryCard;
