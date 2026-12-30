import React from 'react';
import { Platform, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  cadenceCeiling,
  clampCadenceTarget,
  firstCadenceTarget,
  nextCadenceTarget,
} from '@workspace/shared';
import Button from '../ui/Button';
import SegmentedControl from '../SegmentedControl';
import RangeStepperRow from './RangeStepperRow';
import RecordingSwitchRow from './RecordingSwitchRow';
import {
  cadenceBeatTarget,
  type CadenceBeatPreference,
} from '../../utils/cadenceBeatPreference';
import { spmText } from '../../utils/cardioSessionStats';
import type {
  CadenceBeatMode,
  CadenceBeatSound,
  CadenceBeatVolume,
} from '../../utils/cadenceBeat';

interface Props {
  preference: CadenceBeatPreference;
  onChange: (change: Partial<CadenceBeatPreference>) => void;
  /** The person's usual cadence, or null without enough measured runs. */
  usual: number | null;
  /** Whether a plan is chosen, which is what has work steps. */
  hasPlan: boolean;
  indoor: boolean;
}

const Choice = <T extends string>({
  label,
  segments,
  value,
  onSelect,
}: {
  label: string;
  segments: { key: T; label: string }[];
  value: T;
  onSelect: (value: T) => void;
}) => (
  <View className="mt-4">
    <Text className="text-text-secondary text-sm mb-2">{label}</Text>
    <SegmentedControl<T>
      segments={segments}
      activeKey={value}
      onSelect={onSelect}
    />
  </View>
);

/**
 * Before a run: a quiet beat to step to. The target starts 5% above the
 * person's own usual cadence and is never suggested more than 10% above it.
 */
const CadenceBeatCard: React.FC<Props> = ({
  preference,
  onChange,
  usual,
  hasPlan,
  indoor,
}) => {
  const { t } = useTranslation();
  const target = cadenceBeatTarget(preference, usual);
  // Once a target is chosen, the offer to go up is what suggests the next one.
  const suggested =
    usual != null && preference.target == null
      ? firstCadenceTarget(usual)
      : null;
  const next = nextCadenceTarget({
    target,
    runsNearTarget: preference.runsNearTarget,
    firstUsual: preference.firstUsual,
  });
  const base = preference.firstUsual ?? usual;
  // A target set by hand starts its count of runs again.
  const setTarget = (value: number) =>
    onChange({ target: clampCadenceTarget(value), runsNearTarget: 0 });
  const targetLabel = t('recordActivity.cadenceBeat.target', {
    defaultValue: 'Target',
  });

  return (
    <View>
      <RecordingSwitchRow
        testID="cadence-beat-switch"
        title={t('recordActivity.cadenceBeat.title', {
          defaultValue: 'Cadence beat',
        })}
        description={t('recordActivity.cadenceBeat.description', {
          defaultValue:
            'A quiet beat to step to, set a little above your usual cadence.',
        })}
        value={preference.enabled}
        onValueChange={(enabled) => onChange({ enabled })}
      />
      {preference.enabled ? (
        <View
          testID="cadence-beat-options"
          className="bg-surface rounded-xl p-4 mt-2"
        >
          <Text className="text-text-primary text-sm">
            {usual == null
              ? t('recordActivity.cadenceBeat.needsRuns', {
                  defaultValue:
                    'After three runs with a measured cadence, a target is suggested from your own runs. Until then, set one yourself.',
                })
              : suggested != null
                ? t('recordActivity.cadenceBeat.suggestion', {
                    defaultValue: 'Your usual is {{usual}}. Try {{target}}.',
                    usual,
                    target: suggested,
                  })
                : t('recordActivity.cadenceBeat.usual', {
                    defaultValue: 'Your usual is {{usual}}.',
                    usual,
                  })}
          </Text>
          {next != null ? (
            <View
              testID="cadence-beat-offer"
              className="bg-raised rounded-lg p-3 mt-3"
            >
              <Text className="text-text-primary text-sm">
                {t('recordActivity.cadenceBeat.offer', {
                  defaultValue:
                    'Your last runs held {{target}} well. Go up to {{next}}, or stay?',
                  target,
                  next,
                })}
              </Text>
              <View className="flex-row mt-2" style={{ gap: 8 }}>
                <Button className="flex-1" onPress={() => setTarget(next)}>
                  {t('recordActivity.cadenceBeat.goUp', {
                    defaultValue: 'Go to {{next}}',
                    next,
                  })}
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  onPress={() => onChange({ runsNearTarget: 0 })}
                >
                  {t('recordActivity.cadenceBeat.stay', {
                    defaultValue: 'Stay at {{target}}',
                    target,
                  })}
                </Button>
              </View>
            </View>
          ) : null}
          <RangeStepperRow
            label={targetLabel}
            testIDPrefix="cadence-beat-target"
            valueText={spmText(t, target)}
            decreaseLabel={t('recordActivity.cadenceBeat.lower', {
              defaultValue: 'One step a minute lower',
            })}
            increaseLabel={t('recordActivity.cadenceBeat.higher', {
              defaultValue: 'One step a minute higher',
            })}
            onDecrease={() => setTarget(target - 1)}
            onIncrease={() => setTarget(target + 1)}
          />
          {base != null && target > cadenceCeiling(base) ? (
            <Text className="text-text-secondary text-xs mt-2">
              {t('recordActivity.cadenceBeat.tooHigh', {
                defaultValue:
                  'This is more than 10% above your usual. A big change all at once can make your legs sore.',
              })}
            </Text>
          ) : null}
          <Choice<CadenceBeatMode>
            label={t('recordActivity.cadenceBeat.when', {
              defaultValue: 'When it plays',
            })}
            segments={[
              {
                key: 'oneInFive',
                label: t('recordActivity.cadenceBeat.oneInFive', {
                  defaultValue: '1 min in 5',
                }),
              },
              {
                key: 'whole',
                label: t('recordActivity.cadenceBeat.whole', {
                  defaultValue: 'Whole run',
                }),
              },
              ...(hasPlan
                ? [
                    {
                      key: 'work' as const,
                      label: t('recordActivity.cadenceBeat.work', {
                        defaultValue: 'Work steps',
                      }),
                    },
                  ]
                : []),
            ]}
            value={
              preference.mode === 'work' && !hasPlan
                ? 'oneInFive'
                : preference.mode
            }
            onSelect={(mode) => onChange({ mode })}
          />
          <Choice<CadenceBeatSound>
            label={t('recordActivity.cadenceBeat.sound', {
              defaultValue: 'Sound',
            })}
            segments={[
              {
                key: 'click',
                label: t('recordActivity.cadenceBeat.click', {
                  defaultValue: 'Click',
                }),
              },
              {
                key: 'wood',
                label: t('recordActivity.cadenceBeat.wood', {
                  defaultValue: 'Wood block',
                }),
              },
            ]}
            value={preference.sound}
            onSelect={(sound) => onChange({ sound })}
          />
          <Choice<'every' | 'other'>
            label={t('recordActivity.cadenceBeat.beatOn', {
              defaultValue: 'Beat on',
            })}
            segments={[
              {
                key: 'every',
                label: t('recordActivity.cadenceBeat.everyStep', {
                  defaultValue: 'Every step',
                }),
              },
              {
                key: 'other',
                label: t('recordActivity.cadenceBeat.everyOther', {
                  defaultValue: 'Every other step',
                }),
              },
            ]}
            value={preference.everyOther ? 'other' : 'every'}
            onSelect={(value) => onChange({ everyOther: value === 'other' })}
          />
          <Choice<CadenceBeatVolume>
            label={t('recordActivity.cadenceBeat.volume', {
              defaultValue: 'Volume',
            })}
            segments={[
              {
                key: 'low',
                label: t('recordActivity.cadenceBeat.low', {
                  defaultValue: 'Low',
                }),
              },
              {
                key: 'medium',
                label: t('recordActivity.cadenceBeat.medium', {
                  defaultValue: 'Medium',
                }),
              },
              {
                key: 'high',
                label: t('recordActivity.cadenceBeat.high', {
                  defaultValue: 'High',
                }),
              },
            ]}
            value={preference.volume}
            onSelect={(volume) => onChange({ volume })}
          />
          {/* Indoors there is no location service to keep Android from
              stopping the app once the screen is locked. */}
          {indoor && Platform.OS === 'android' ? (
            <Text className="text-text-secondary text-xs mt-3">
              {t('recordActivity.cadenceBeat.androidIndoor', {
                defaultValue:
                  'Keep the app open on an indoor run. Android can stop the beat when the screen is locked.',
              })}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

export default CadenceBeatCard;
