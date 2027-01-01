import type { InsightFinding, InsightsResponse } from '@workspace/shared';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { useInsights } from '../../../../hooks/useInsights';
import { findingCounts, findingSentence } from '../../../../utils/insightCopy';
import {
  AdditionCard,
  Caption,
  CardStatus,
  type ViewStatus,
} from '../AdditionCard';
import type {
  DashboardCardProps,
  DashboardSampleProps,
} from '../defineDashboardCard';
import { title, type Settings } from './index';

export default function WhatAffectsMeCard({
  size,
  settings,
  isConnected,
  onPress,
}: DashboardCardProps<Settings>) {
  const { data, isError } = useInsights();
  return (
    <InsightsView
      {...{ size, settings, isConnected, onPress, data }}
      loading={!data && !isError}
      error={!data && isError}
    />
  );
}

const SAMPLE: InsightFinding[] = [
  {
    thing: { kind: 'metric', key: 'caffeine' },
    outcome: 'timeAsleep',
    timing: 1,
    split: 'halves',
    with: { count: 31, mean: 6.9 },
    without: { count: 30, mean: 7.4 },
    difference: -0.5,
  },
  {
    thing: { kind: 'metric', key: 'steps' },
    outcome: 'mood',
    timing: 0,
    split: 'halves',
    with: { count: 28, mean: 78 },
    without: { count: 29, mean: 70 },
    difference: 8,
  },
];

export function Sample({ size, settings }: DashboardSampleProps<Settings>) {
  return (
    <InsightsView
      {...{ size, settings }}
      isConnected
      data={{ findings: SAMPLE, tested: 2 }}
    />
  );
}

function InsightsView({
  size,
  settings,
  isConnected,
  data,
  loading,
  error,
  onPress,
}: Omit<DashboardSampleProps<Settings>, 'date'> &
  ViewStatus & {
    data: Pick<InsightsResponse, 'findings' | 'tested'> | undefined;
  }) {
  const { t } = useTranslation();
  const findings = data?.findings ?? [];
  return (
    <AdditionCard
      title={title(t)}
      showTitle={settings.showTitle}
      tone="cat-violet"
      size={size}
      onPress={onPress}
    >
      {!findings.length ? (
        <CardStatus
          label={
            data && data.tested > 0
              ? t('compareReport.insights.nothing', {
                  defaultValue: 'Nothing stands out in the last 90 days.',
                })
              : t('compareReport.insights.keepLogging', {
                  defaultValue:
                    'Keep logging your sleep, mood and days. Patterns will show here.',
                })
          }
          loading={loading}
          error={error}
          connected={isConnected}
        />
      ) : (
        <>
          {findings.slice(0, Math.max(1, size.rowSpan - 1)).map((finding) => (
            <View
              key={`${finding.thing.kind === 'routine' ? finding.thing.id : finding.thing.key}-${finding.outcome}`}
            >
              <Text className="text-sm text-text-primary">
                {findingSentence(finding, t)}
              </Text>
              {size.rowSpan > 1 ? (
                <Caption>{findingCounts(finding, t)}</Caption>
              ) : null}
            </View>
          ))}
          <Caption>
            {t('compareReport.insights.caveat', {
              defaultValue:
                'These go together. That does not mean one causes the other.',
            })}
          </Caption>
        </>
      )}
    </AdditionCard>
  );
}
