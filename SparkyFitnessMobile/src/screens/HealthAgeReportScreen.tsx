import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import type { HealthAgeResponse } from '@workspace/shared';

import ReportScreenLayout from '../components/reports/ReportScreenLayout';
import { healthAgeQueryKey } from '../hooks/queryKeys';
import { useScreenHeader } from '../hooks/useScreenHeader';
import { fetchHealthAge } from '../services/api/healthAgeApi';
import type { RootStackScreenProps } from '../types/navigation';
import { formatDate } from '../utils/dateUtils';

type Part = HealthAgeResponse['parts'][number];
type MetricId = Part['id'];

/**
 * The person's health age with every part that went into it. A comparison with
 * typical people: no colour or wording here reads as a warning.
 */
const HealthAgeReportScreen: React.FC<
  RootStackScreenProps<'HealthAgeReport'>
> = () => {
  const { t, i18n } = useTranslation();
  const { data, isError } = useQuery({
    queryKey: healthAgeQueryKey,
    queryFn: fetchHealthAge,
    // Worked out from entries that change on other screens.
    staleTime: 0,
  });
  const header = useScreenHeader({
    title: t('healthAge.title', { defaultValue: 'Health age' }),
    left: { kind: 'back' },
  });

  const number = (value: number, digits = 1) =>
    new Intl.NumberFormat(i18n.language, {
      maximumFractionDigits: digits,
    }).format(value);

  const metricName = (id: MetricId | 'dateOfBirth') => {
    switch (id) {
      case 'steps':
        return t('healthAge.metric.steps', { defaultValue: 'Steps a day' });
      case 'exercise':
        return t('healthAge.metric.exercise', {
          defaultValue: 'Exercise minutes a day',
        });
      case 'vo2Max':
        return t('healthAge.metric.vo2Max', { defaultValue: 'VO₂ max' });
      case 'restingHeartRate':
        return t('healthAge.metric.restingHeartRate', {
          defaultValue: 'Resting heart rate',
        });
      case 'hrv':
        return t('healthAge.metric.hrv', { defaultValue: 'Overnight HRV' });
      case 'sleepScore':
        return t('healthAge.metric.sleepScore', {
          defaultValue: 'Sleep score',
        });
      case 'hba1c':
        return t('healthAge.metric.hba1c', { defaultValue: 'HbA1c (%)' });
      case 'ldl':
        return t('healthAge.metric.ldl', {
          defaultValue: 'LDL cholesterol (mg/dL)',
        });
      case 'dateOfBirth':
        return t('healthAge.metric.dateOfBirth', {
          defaultValue: 'Date of birth',
        });
    }
  };

  const reason = (part: Part) => {
    switch (part.reason) {
      case 'notEnoughDays':
        return t('healthAge.reason.notEnoughDays', {
          defaultValue: 'Not counted: too few days',
        });
      case 'hrvNotSdnn':
        return t('healthAge.reason.hrvNotSdnn', {
          defaultValue: 'Not counted: only Apple Health HRV can be compared',
        });
      case 'unknownUnit':
        return t('healthAge.reason.unknownUnit', {
          defaultValue: 'Not counted: unit not recognised',
        });
      default:
        return t('healthAge.reason.noData', {
          defaultValue: 'Not counted: no data',
        });
    }
  };

  const years = (value: number) => {
    const size = Math.abs(value);
    if (size < 0.05) {
      return t('healthAge.noChange', { defaultValue: 'No change' });
    }
    return value > 0
      ? t('healthAge.yearsAdded', {
          years: number(size),
          defaultValue: '+{{years}} years',
        })
      : t('healthAge.yearsTaken', {
          years: number(size),
          defaultValue: '−{{years}} years',
        });
  };

  const difference = (value: number) =>
    Math.abs(value) < 0.05
      ? t('healthAge.sameAsAge', { defaultValue: 'The same as your age' })
      : value < 0
        ? t('healthAge.belowAge', {
            years: number(-value),
            defaultValue: '{{years}} years below your age',
          })
        : t('healthAge.aboveAge', {
            years: number(value),
            defaultValue: '{{years}} years above your age',
          });

  const nextStep = (step: NonNullable<HealthAgeResponse['nextStep']>) => {
    const values = {
      from: number(step.from, 0),
      to: number(step.to, 0),
      years: number(step.years),
    };
    switch (step.metric) {
      case 'steps':
        return t('healthAge.nextStep.steps', {
          ...values,
          defaultValue:
            'Going from {{from}} to {{to}} steps a day would take off about {{years}} years.',
        });
      case 'exercise':
        return t('healthAge.nextStep.exercise', {
          ...values,
          defaultValue:
            'Going from {{from}} to {{to}} minutes of exercise a day would take off about {{years}} years.',
        });
      case 'sleepScore':
        return t('healthAge.nextStep.sleepScore', {
          ...values,
          defaultValue:
            'Going from a sleep score of {{from}} to {{to}} would take off about {{years}} years.',
        });
    }
  };

  const emptyMessage = (result: HealthAgeResponse) => {
    switch (result.status) {
      case 'underAge':
        return t('healthAge.underAge', {
          defaultValue: 'Health age is for adults, 18 and over.',
        });
      case 'overAge':
        return t('healthAge.overAge', {
          defaultValue: 'Health age covers ages up to 80.',
        });
      case 'pregnancy':
        return t('healthAge.pregnancy', {
          defaultValue:
            'Health age is paused during pregnancy and for 12 weeks after it.',
        });
      default:
        return t('healthAge.missing', {
          list: result.missing.map(metricName).join(', '),
          defaultValue: 'No number yet. Still needed: {{list}}.',
        });
    }
  };

  const parts = data
    ? [
        ...data.parts.filter((part) => part.years !== null),
        ...data.parts.filter((part) => part.years === null),
      ]
    : [];
  const past = (data?.history ?? [])
    .filter((week) => week.healthAge !== null)
    .reverse();

  return (
    <ReportScreenLayout header={header}>
      {isError ? (
        <Text className="text-base text-text-secondary">
          {t('healthAge.loadError', {
            defaultValue: 'Could not load your health age.',
          })}
        </Text>
      ) : !data ? (
        <ActivityIndicator />
      ) : (
        <>
          <View className="bg-surface rounded-xl p-4 mb-3 shadow-sm">
            {data.healthAge !== null && data.difference !== null ? (
              <>
                <Text
                  testID="health-age-value"
                  className="text-5xl font-extrabold text-text-primary"
                >
                  {number(data.healthAge)}
                </Text>
                <Text className="text-base text-text-primary mt-1">
                  {difference(data.difference)}
                </Text>
                <Text className="text-sm text-text-secondary mt-1">
                  {t('healthAge.asOf', {
                    date: formatDate(data.asOf, i18n.language),
                    defaultValue: 'Week ending {{date}}',
                  })}
                </Text>
              </>
            ) : (
              <Text
                testID="health-age-empty"
                className="text-base text-text-primary"
              >
                {emptyMessage(data)}
              </Text>
            )}
            <Text className="text-sm text-text-secondary mt-3">
              {t('healthAge.disclaimer', {
                defaultValue:
                  'A comparison with typical people, not a medical result.',
              })}
            </Text>
          </View>

          {parts.length > 0 ? (
            <View className="bg-surface rounded-xl mb-3 shadow-sm">
              {parts.map((part, index) => (
                <View
                  key={part.id}
                  testID={`health-age-part-${part.id}`}
                  className={`px-4 py-3 flex-row items-center ${
                    index > 0 ? 'border-t border-border-subtle' : ''
                  }`}
                >
                  <View className="flex-1 mr-3">
                    <Text className="text-base font-semibold text-text-primary">
                      {metricName(part.id)}
                    </Text>
                    <Text className="text-sm text-text-secondary">
                      {part.value === null
                        ? reason(part)
                        : t('healthAge.valueAgainstTypical', {
                            value: number(part.value),
                            typical: number(part.typical ?? 0),
                            defaultValue:
                              'You: {{value}} · Compared with: {{typical}}',
                          })}
                    </Text>
                  </View>
                  <Text className="text-base text-text-primary">
                    {part.years === null ? '—' : years(part.years)}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {data.nextStep ? (
            <View className="bg-surface rounded-xl p-4 mb-3 shadow-sm">
              <Text className="text-base text-text-primary">
                {nextStep(data.nextStep)}
              </Text>
            </View>
          ) : null}

          {past.length > 1 ? (
            <View className="bg-surface rounded-xl p-4 mb-3 shadow-sm">
              <Text className="text-base font-semibold text-text-primary mb-2">
                {t('healthAge.history', { defaultValue: 'Earlier weeks' })}
              </Text>
              {past.map((week) => (
                <View key={week.asOf} className="flex-row justify-between py-1">
                  <Text className="text-sm text-text-secondary">
                    {formatDate(week.asOf, i18n.language)}
                  </Text>
                  <Text className="text-sm text-text-primary">
                    {number(week.healthAge ?? 0)}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          <Text className="text-sm text-text-secondary">
            {[
              data.exerciseFromWorkouts
                ? t('healthAge.fromWorkouts', {
                    defaultValue:
                      'Exercise minutes come from your logged workouts, because no device reported them.',
                  })
                : null,
              data.sexAveraged
                ? t('healthAge.sexAveraged', {
                    defaultValue:
                      'Typical values are the average of male and female, because your profile has neither set.',
                  })
                : null,
              t('healthAge.about', {
                defaultValue:
                  "Sparky's own estimate, based on Apple's published method. It uses typical values from watches, so it can differ from the fitness age on the VO₂ max card.",
              }),
            ]
              .filter(Boolean)
              .join('\n\n')}
          </Text>
        </>
      )}
    </ReportScreenLayout>
  );
};

export default HealthAgeReportScreen;
