import { useTranslation } from 'react-i18next';
import { parseISO } from 'date-fns';
import {
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { HealthAgeResponse } from '@workspace/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useHealthAge } from '@/hooks/Reports/useHealthAge';

type Part = HealthAgeResponse['parts'][number];
type MetricId = Part['id'];

/**
 * The person's health age with every part that went into it. A comparison with
 * typical people: no colour or wording here reads as a warning.
 */
const HealthAgeCard = () => {
  const { t, i18n } = useTranslation();
  const { formatDateInUserTimezone } = usePreferences();
  const { data, isError } = useHealthAge();

  const number = (value: number, digits = 1) =>
    new Intl.NumberFormat(i18n.language, {
      maximumFractionDigits: digits,
    }).format(value);

  const metricName = (id: MetricId | 'dateOfBirth') =>
    ({
      steps: t('healthAge.metric.steps', 'Steps a day'),
      exercise: t('healthAge.metric.exercise', 'Exercise minutes a day'),
      vo2Max: t('healthAge.metric.vo2Max', 'VO₂ max'),
      restingHeartRate: t(
        'healthAge.metric.restingHeartRate',
        'Resting heart rate'
      ),
      hrv: t('healthAge.metric.hrv', 'Overnight HRV'),
      sleepScore: t('healthAge.metric.sleepScore', 'Sleep score'),
      hba1c: t('healthAge.metric.hba1c', 'HbA1c (%)'),
      ldl: t('healthAge.metric.ldl', 'LDL cholesterol (mg/dL)'),
      dateOfBirth: t('healthAge.metric.dateOfBirth', 'Date of birth'),
    })[id];

  const reason = (part: Part) =>
    ({
      noData: t('healthAge.reason.noData', 'Not counted: no data'),
      notEnoughDays: t(
        'healthAge.reason.notEnoughDays',
        'Not counted: too few days'
      ),
      hrvNotSdnn: t(
        'healthAge.reason.hrvNotSdnn',
        'Not counted: only Apple Health HRV can be compared'
      ),
      unknownUnit: t(
        'healthAge.reason.unknownUnit',
        'Not counted: unit not recognised'
      ),
    })[part.reason ?? 'noData'];

  const years = (value: number) => {
    const size = Math.abs(value);
    if (size < 0.05) return t('healthAge.noChange', 'No change');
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
      ? t('healthAge.sameAsAge', 'The same as your age')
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
    if (step.metric === 'steps') {
      return t('healthAge.nextStep.steps', {
        ...values,
        defaultValue:
          'Going from {{from}} to {{to}} steps a day would take off about {{years}} years.',
      });
    }
    if (step.metric === 'exercise') {
      return t('healthAge.nextStep.exercise', {
        ...values,
        defaultValue:
          'Going from {{from}} to {{to}} minutes of exercise a day would take off about {{years}} years.',
      });
    }
    return t('healthAge.nextStep.sleepScore', {
      ...values,
      defaultValue:
        'Going from a sleep score of {{from}} to {{to}} would take off about {{years}} years.',
    });
  };

  const emptyMessage = (result: HealthAgeResponse) => {
    switch (result.status) {
      case 'underAge':
        return t(
          'healthAge.underAge',
          'Health age is for adults, 18 and over.'
        );
      case 'overAge':
        return t('healthAge.overAge', 'Health age covers ages up to 80.');
      case 'pregnancy':
        return t(
          'healthAge.pregnancy',
          'Health age is paused during pregnancy and for 12 weeks after it.'
        );
      default:
        return t('healthAge.missing', {
          list: result.missing.map(metricName).join(', '),
          defaultValue: 'No number yet. Still needed: {{list}}.',
        });
    }
  };

  const trend = (data?.history ?? [])
    .filter((week) => week.healthAge !== null)
    .map((week) => ({
      ...week,
      label: formatDateInUserTimezone(parseISO(week.asOf), 'MMM dd'),
    }));
  const counted = data?.parts.filter((part) => part.years !== null) ?? [];
  const leftOut = data?.parts.filter((part) => part.years === null) ?? [];

  return (
    <Card data-testid="health-age">
      <CardHeader>
        <CardTitle>{t('healthAge.title', 'Health age')}</CardTitle>
        <p className="text-xs text-muted-foreground">
          {t(
            'healthAge.disclaimer',
            'A comparison with typical people, not a medical result.'
          )}
        </p>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {isError ? (
          <p>{t('healthAge.loadError', 'Could not load your health age.')}</p>
        ) : !data ? (
          <p>{t('common.loading', 'Loading...')}</p>
        ) : (
          <>
            {data.healthAge !== null && data.difference !== null ? (
              <div>
                <div
                  className="text-3xl font-bold"
                  data-testid="health-age-value"
                >
                  {number(data.healthAge)}
                </div>
                <div>{difference(data.difference)}</div>
                <div className="text-xs text-muted-foreground">
                  {t('healthAge.asOf', {
                    date: formatDateInUserTimezone(
                      parseISO(data.asOf),
                      'MMM dd'
                    ),
                    defaultValue: 'Week ending {{date}}',
                  })}
                </div>
              </div>
            ) : (
              <p data-testid="health-age-empty">{emptyMessage(data)}</p>
            )}

            {data.parts.length > 0 ? (
              <ul className="divide-y">
                {[...counted, ...leftOut].map((part) => (
                  <li
                    key={part.id}
                    className="flex items-center justify-between gap-4 py-2"
                    data-testid={`health-age-part-${part.id}`}
                  >
                    <div>
                      <div className="font-medium">{metricName(part.id)}</div>
                      <div className="text-xs text-muted-foreground">
                        {part.value === null
                          ? reason(part)
                          : t('healthAge.valueAgainstTypical', {
                              value: number(part.value),
                              typical: number(part.typical ?? 0),
                              defaultValue:
                                'You: {{value}} · Compared with: {{typical}}',
                            })}
                      </div>
                    </div>
                    <div className="whitespace-nowrap">
                      {part.years === null ? '—' : years(part.years)}
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}

            {data.nextStep ? <p>{nextStep(data.nextStep)}</p> : null}

            {trend.length > 1 ? (
              <div className="h-40 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trend}>
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis
                      domain={['auto', 'auto']}
                      tick={{ fontSize: 11 }}
                      width={36}
                    />
                    <Tooltip
                      formatter={(value) => [
                        number(Number(value)),
                        t('healthAge.title', 'Health age'),
                      ]}
                    />
                    <Line
                      type="monotone"
                      dataKey="healthAge"
                      stroke="hsl(var(--primary))"
                      strokeWidth={2}
                      dot={{ r: 2 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : null}

            <div className="space-y-1 text-xs text-muted-foreground">
              {data.exerciseFromWorkouts ? (
                <p>
                  {t(
                    'healthAge.fromWorkouts',
                    'Exercise minutes come from your logged workouts, because no device reported them.'
                  )}
                </p>
              ) : null}
              {data.sexAveraged ? (
                <p>
                  {t(
                    'healthAge.sexAveraged',
                    'Typical values are the average of male and female, because your profile has neither set.'
                  )}
                </p>
              ) : null}
              <p>
                {t(
                  'healthAge.about',
                  "Sparky's own estimate, based on Apple's published method. It uses typical values from watches, so it can differ from the fitness age on the VO₂ max card."
                )}
              </p>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default HealthAgeCard;
