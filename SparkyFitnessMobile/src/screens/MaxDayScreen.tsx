import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { useCSSVariable } from 'uniwind';
import {
  ATTEMPT_STEP,
  DEFAULT_ATTEMPT_REST_SEC,
  EXPECTED_MAX_WINDOW_DAYS,
  addDays,
  bestGoodAttempt,
  calculatePlateLoad,
  expectedMaxFromSets,
  plateCalcInputFor,
  planAttempts,
  planMaxDayWarmups,
  roundDownToStep,
  suggestBar,
  suggestNextAttempt,
  usesBarbell,
  workoutWeightUnit,
  type AttemptResult,
  type AttemptStyle,
} from '@workspace/shared';

import Button from '../components/ui/Button';
import SegmentedControl from '../components/SegmentedControl';
import { useActiveWorkoutBarPadding } from '../components/ActiveWorkoutBar';
import { useScreenHeader } from '../hooks/useScreenHeader';
import { usePreferences } from '../hooks/usePreferences';
import { usePlateInventory } from '../hooks/usePlateInventory';
import { useSelectedExercise } from '../hooks/useSelectedExercise';
import { invalidateExerciseCache } from '../hooks/invalidateExerciseCache';
import {
  createWorkout,
  fetchExerciseHistory,
} from '../services/api/exerciseApi';
import { getApiErrorMessage } from '../services/api/errors';
import { useMaxDayStore, type MaxDayLift } from '../stores/maxDayStore';
import {
  buildMaxDaySession,
  liftSetsFromHistory,
  maxDayTotal,
} from '../utils/maxDay';
import { getTodayDate } from '../utils/dateUtils';
import { newUuid } from '../utils/ids';
import { weightFromKg } from '../utils/unitConversions';
import { formatLocalizedNumber } from '../localization';
import type { Exercise } from '../types/exercise';
import type { RootStackScreenProps } from '../types/navigation';

type MaxDayScreenProps = RootStackScreenProps<'MaxDay'>;

const HAND_IN_SEC = 60;

const format = (value: number) =>
  formatLocalizedNumber(value, { maximumFractionDigits: 2 });

/** Re-renders each second while a countdown is running. */
function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

const clock = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

/** A weight field that keeps what is typed until it is left. */
function WeightInput({
  value,
  label,
  onCommit,
  large = false,
}: {
  value: number | null;
  label: string;
  onCommit: (value: number | null) => void;
  large?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const color = useCSSVariable('--color-text-primary') as string;
  return (
    <TextInput
      accessibilityLabel={label}
      value={draft ?? (value == null ? '' : String(value))}
      onChangeText={setDraft}
      onEndEditing={() => {
        if (draft == null) return;
        const parsed = Number(draft.replace(',', '.'));
        onCommit(Number.isFinite(parsed) && parsed > 0 ? parsed : null);
        setDraft(null);
      }}
      keyboardType="decimal-pad"
      selectTextOnFocus
      className="font-bold text-center bg-raised rounded-lg"
      style={{
        color,
        fontSize: large ? 44 : 18,
        minWidth: large ? 180 : 96,
        paddingVertical: large ? 8 : 10,
        paddingHorizontal: 12,
      }}
    />
  );
}

const MaxDayScreen: React.FC<MaxDayScreenProps> = ({ navigation, route }) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const barPadding = useActiveWorkoutBarPadding('stack');
  const queryClient = useQueryClient();
  const { preferences } = usePreferences();
  const day = useMaxDayStore((s) => s.day);
  const setDay = useMaxDayStore((s) => s.setDay);
  const update = useMaxDayStore((s) => s.update);
  const clear = useMaxDayStore((s) => s.clear);
  const [saving, setSaving] = useState(false);
  const { inventory } = usePlateInventory(day?.unit ?? 'kg');
  const now = useNow(day?.restEndsAt != null || day?.handInBy != null);

  const header = useScreenHeader({
    title: t('maxDay.title', { defaultValue: 'Max day' }),
    left: { kind: 'back' },
  });

  useEffect(() => {
    if (day || !preferences) return;
    setDay({
      id: newUuid(),
      unit: workoutWeightUnit(preferences.default_weight_unit),
      style: 'normal',
      started: false,
      lifts: [],
      current: 0,
      restSec: DEFAULT_ATTEMPT_REST_SEC,
      restEndsAt: null,
      handInBy: null,
    });
  }, [day, preferences, setDay]);

  const addLift = useCallback(
    async (exercise: Exercise) => {
      const state = useMaxDayStore.getState().day;
      if (!state || state.lifts.some((l) => l.exerciseId === exercise.id)) {
        return;
      }
      const unit = state.unit;
      let from: MaxDayLift['from'] = null;
      let expectedMax: number | null = null;
      try {
        const history = await fetchExerciseHistory(1, 50, exercise.id);
        const best = expectedMaxFromSets(
          liftSetsFromHistory(history.sessions, exercise.id),
          addDays(getTodayDate(), -EXPECTED_MAX_WINDOW_DAYS)
        );
        if (best) {
          from = { weightKg: best.weightKg, reps: best.reps, date: best.date };
          expectedMax =
            Math.round(weightFromKg(best.oneRepMaxKg, unit) * 10) / 10;
        }
      } catch {
        // With no history to read, the number is typed in.
      }
      update((current) =>
        current.lifts.some((l) => l.exerciseId === exercise.id)
          ? current
          : {
              ...current,
              lifts: [
                ...current.lifts,
                {
                  exerciseId: exercise.id,
                  name: exercise.name,
                  equipment: exercise.equipment ?? [],
                  expectedMax,
                  from,
                  attempts: [],
                  stopped: false,
                  override: null,
                },
              ],
            }
      );
    },
    [update]
  );

  // The lift this screen was opened from, once the day exists.
  const openedFor = route.params?.exercise;
  const ready = day != null;
  useEffect(() => {
    const current = useMaxDayStore.getState().day;
    if (!openedFor || !ready || !current || current.started) return;
    // A plan never started gives way to the lift asked for now.
    if (!current.lifts.some((l) => l.exerciseId === openedFor.id)) {
      update((d) => ({ ...d, lifts: [] }));
      void addLift(openedFor);
    }
  }, [openedFor, ready, addLift, update]);
  useSelectedExercise(route.params, addLift);

  if (!day) return <View className="flex-1 bg-background">{header}</View>;

  const step = ATTEMPT_STEP[day.unit];
  const unit = day.unit;
  const meet = day.lifts.length > 1;

  const barFor = (lift: MaxDayLift) =>
    usesBarbell(lift.equipment)
      ? suggestBar(lift.equipment, inventory.bars)
      : null;

  /** The lightest weight this lift can be loaded to, in the day's unit. */
  const minWeight = (lift: MaxDayLift) => {
    const bar = barFor(lift);
    if (!bar) return 0;
    return inventory.unit === unit
      ? bar.weight
      : Math.round(
          weightFromKg(
            inventory.unit === 'kg' ? bar.weight : bar.weight * 0.45359237,
            unit
          )
        );
  };

  const planFor = (lift: MaxDayLift) =>
    lift.expectedMax == null
      ? []
      : planAttempts(lift.expectedMax, day.style, step, minWeight(lift));

  const nextFor = (lift: MaxDayLift) =>
    lift.stopped
      ? null
      : (lift.override ??
        suggestNextAttempt(planFor(lift), lift.attempts, step));

  const updateLift = (index: number, patch: Partial<MaxDayLift>) =>
    update((current) => ({
      ...current,
      lifts: current.lifts.map((lift, i) =>
        i === index ? { ...lift, ...patch } : lift
      ),
    }));

  const weightLabel = (weight: number) => `${format(weight)} ${unit}`;

  const platesText = (lift: MaxDayLift, weight: number) => {
    const bar = barFor(lift);
    if (!bar) return null;
    const result = calculatePlateLoad(
      plateCalcInputFor(inventory, bar, weight, unit)
    );
    const load = result.load ?? result.below;
    if (!load) return null;
    const plates = load.plates.length
      ? load.plates
          .map((p) =>
            p.count > 1 ? `${p.count}×${format(p.weight)}` : format(p.weight)
          )
          .join(' + ')
      : t('maxDay.emptyBar', { defaultValue: 'empty bar' });
    const side = t('maxDay.perSide', {
      plates,
      unit: inventory.unit,
      defaultValue: 'Per side: {{plates}} {{unit}}',
    });
    return result.status === 'exact'
      ? side
      : `${side} ${t('maxDay.loadsAs', {
          total: format(load.totalWeight),
          unit: inventory.unit,
          defaultValue: '(loads {{total}} {{unit}})',
        })}`;
  };

  const addExercise = () =>
    navigation.navigate('ExerciseSearch', { returnKey: route.key });

  const discard = () =>
    Alert.alert(
      t('maxDay.discardTitle', { defaultValue: 'Discard this max day?' }),
      t('maxDay.discardMessage', {
        defaultValue: 'Attempts that are not saved will be lost.',
      }),
      [
        {
          text: t('common.cancel', { defaultValue: 'Cancel' }),
          style: 'cancel',
        },
        {
          text: t('maxDay.discard', { defaultValue: 'Discard' }),
          style: 'destructive',
          onPress: () => {
            clear();
            navigation.goBack();
          },
        },
      ]
    );

  const start = () =>
    Alert.alert(
      t('maxDay.safetyTitle', { defaultValue: 'Before you start' }),
      t('maxDay.safetyMessage', {
        defaultValue: 'Heavy singles need a spotter or safety bars.',
      }),
      [
        {
          text: t('common.cancel', { defaultValue: 'Cancel' }),
          style: 'cancel',
        },
        {
          text: t('maxDay.start', { defaultValue: 'Start' }),
          onPress: () => update((current) => ({ ...current, started: true })),
        },
      ]
    );

  const record = (lift: MaxDayLift, weight: number, result: AttemptResult) => {
    const index = day.current;
    update((current) => ({
      ...current,
      lifts: current.lifts.map((l, i) =>
        i === index
          ? {
              ...l,
              attempts: [...l.attempts, { weight, result }],
              override: null,
            }
          : l
      ),
      restEndsAt: Date.now() + current.restSec * 1000,
      handInBy: meet ? Date.now() + HAND_IN_SEC * 1000 : null,
    }));
  };

  const save = async () => {
    setSaving(true);
    const date = getTodayDate();
    try {
      await createWorkout(
        buildMaxDaySession({
          id: day.id,
          name: meet
            ? t('maxDay.meetName', { defaultValue: 'Meet day' })
            : t('maxDay.title', { defaultValue: 'Max day' }),
          date,
          finishedAt: new Date().toISOString(),
          unit,
          lifts: day.lifts,
          missedNote: (weight) =>
            t('maxDay.missedNote', {
              weight: weightLabel(weight),
              defaultValue: 'Missed {{weight}}',
            }),
        })
      );
      invalidateExerciseCache(queryClient, date);
      clear();
      navigation.goBack();
    } catch (error) {
      // The day stays on the phone, so Save can be pressed again.
      Alert.alert(
        t('maxDay.saveFailed', { defaultValue: 'Could not save' }),
        getApiErrorMessage(error) ??
          t('maxDay.saveFailedHint', {
            defaultValue:
              'Your attempts are kept on this phone. Try again, and check that your server is up to date.',
          })
      );
    }
    setSaving(false);
  };

  const lift = day.lifts[day.current];
  const next = lift ? nextFor(lift) : null;
  const finished = day.started && day.lifts.every((l) => nextFor(l) == null);
  const attempted = day.lifts.some((l) => l.attempts.length > 0);

  const setup = (
    <>
      <SegmentedControl
        segments={[
          { key: 'kg', label: t('units.kg', { defaultValue: 'kg' }) },
          { key: 'lbs', label: t('units.lbs', { defaultValue: 'lbs' }) },
        ]}
        activeKey={unit}
        onSelect={(key) =>
          update((current) =>
            current.unit === key
              ? current
              : {
                  ...current,
                  unit: key as 'kg' | 'lbs',
                  lifts: current.lifts.map((l) => ({
                    ...l,
                    expectedMax:
                      l.expectedMax == null
                        ? null
                        : Math.round(
                            (key === 'lbs'
                              ? l.expectedMax / 0.45359237
                              : l.expectedMax * 0.45359237) * 10
                          ) / 10,
                  })),
                }
          )
        }
      />
      <SegmentedControl
        segments={[
          { key: 'safe', label: t('maxDay.safe', { defaultValue: 'Safe' }) },
          {
            key: 'normal',
            label: t('maxDay.normal', { defaultValue: 'Normal' }),
          },
          { key: 'push', label: t('maxDay.push', { defaultValue: 'Push' }) },
        ]}
        activeKey={day.style}
        onSelect={(key) =>
          update((current) => ({ ...current, style: key as AttemptStyle }))
        }
      />
      <Text className="text-text-secondary text-sm">
        {t('maxDay.styleNote', {
          defaultValue:
            'Attempt percentages are common coaching practice, not tested research.',
        })}
      </Text>

      {day.lifts.map((l, index) => (
        <View key={l.exerciseId} className="bg-surface rounded-xl p-4 gap-2">
          <View className="flex-row items-center justify-between">
            <Text className="text-text-primary text-base font-semibold flex-1">
              {l.name}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                update((current) => ({
                  ...current,
                  lifts: current.lifts.filter((_, i) => i !== index),
                  current: 0,
                }))
              }
            >
              <Text className="text-accent-primary">
                {t('maxDay.remove', { defaultValue: 'Remove' })}
              </Text>
            </Pressable>
          </View>
          <View className="flex-row items-center gap-2">
            <Text className="text-text-secondary">
              {t('maxDay.expectedMax', { defaultValue: 'Expected max' })}
            </Text>
            <WeightInput
              value={l.expectedMax}
              label={t('maxDay.expectedMax', { defaultValue: 'Expected max' })}
              onCommit={(value) =>
                updateLift(index, { expectedMax: value, from: null })
              }
            />
            <Text className="text-text-secondary">{unit}</Text>
          </View>
          <Text className="text-text-secondary text-sm">
            {l.from
              ? t('maxDay.from', {
                  weight: format(
                    Math.round(weightFromKg(l.from.weightKg, unit) * 10) / 10
                  ),
                  unit,
                  reps: l.from.reps,
                  date: l.from.date,
                  defaultValue:
                    'From {{weight}} {{unit}} × {{reps}} on {{date}}',
                })
              : l.expectedMax == null
                ? t('maxDay.enterMax', {
                    defaultValue:
                      'No sets of 1 to 5 reps in the last six weeks. Enter a number.',
                  })
                : ''}
          </Text>
          {l.expectedMax != null && (
            <Text className="text-text-primary text-sm">
              {t('maxDay.attemptsList', {
                list: planFor(l).map(format).join(' · '),
                unit,
                defaultValue: 'Attempts: {{list}} {{unit}}',
              })}
            </Text>
          )}
        </View>
      ))}

      <Button variant="ghost" onPress={addExercise}>
        <Text className="text-accent-primary text-base font-semibold">
          {day.lifts.length === 0
            ? t('maxDay.addLift', { defaultValue: 'Add a lift' })
            : t('maxDay.addAnother', {
                defaultValue: 'Add another lift (meet day)',
              })}
        </Text>
      </Button>
      {meet && (
        <Text className="text-text-secondary text-sm">
          {t('maxDay.orderHint', {
            defaultValue:
              'Lifts run in the order added. A powerlifting meet goes squat, bench, deadlift.',
          })}
        </Text>
      )}
      <Button
        variant="primary"
        onPress={start}
        disabled={
          day.lifts.length === 0 || day.lifts.some((l) => l.expectedMax == null)
        }
      >
        {t('maxDay.start', { defaultValue: 'Start' })}
      </Button>
    </>
  );

  const resultRow = (l: MaxDayLift) =>
    l.attempts.map((attempt, i) => (
      <Text
        key={i}
        className={
          attempt.result === 'missed'
            ? 'text-text-secondary line-through'
            : 'text-text-primary'
        }
      >
        {weightLabel(attempt.weight)}
      </Text>
    ));

  const onTheDay = lift && (
    <>
      {day.lifts.length > 1 && (
        <SegmentedControl
          segments={day.lifts.map((l, i) => ({
            key: String(i),
            label: l.name,
          }))}
          activeKey={String(day.current)}
          onSelect={(key) =>
            update((current) => ({ ...current, current: Number(key) }))
          }
        />
      )}

      <View className="bg-surface rounded-xl p-4 items-center gap-3">
        <Text className="text-text-primary text-lg font-semibold">
          {lift.name}
        </Text>
        {next != null ? (
          <>
            <Text className="text-text-secondary">
              {t('maxDay.attemptNumber', {
                number: lift.attempts.length + 1,
                defaultValue: 'Attempt {{number}}',
              })}
            </Text>
            <View className="flex-row items-center gap-2">
              <WeightInput
                large
                value={next}
                label={t('maxDay.weight', { defaultValue: 'Weight' })}
                onCommit={(value) =>
                  updateLift(day.current, {
                    override:
                      value == null ? null : roundDownToStep(value, 0.25),
                  })
                }
              />
              <Text className="text-text-secondary text-xl">{unit}</Text>
            </View>
            <Text className="text-text-secondary">
              {platesText(lift, next)}
            </Text>
            <Button
              variant="primary"
              className="self-stretch"
              onPress={() => record(lift, next, 'good')}
            >
              {t('maxDay.good', { defaultValue: 'Good' })}
            </Button>
            <Button
              variant="secondary"
              className="self-stretch"
              onPress={() => record(lift, next, 'hard')}
            >
              {t('maxDay.hard', { defaultValue: 'Hard but good' })}
            </Button>
            <Button
              variant="destructive"
              className="self-stretch"
              onPress={() => record(lift, next, 'missed')}
            >
              {t('maxDay.missed', { defaultValue: 'Missed' })}
            </Button>
            {lift.attempts[lift.attempts.length - 1]?.result === 'missed' && (
              <Button
                variant="ghost"
                onPress={() => updateLift(day.current, { stopped: true })}
              >
                <Text className="text-accent-primary">
                  {t('maxDay.stopLift', { defaultValue: 'Stop this lift' })}
                </Text>
              </Button>
            )}
          </>
        ) : (
          <Text className="text-text-secondary">
            {t('maxDay.liftDone', { defaultValue: 'This lift is done.' })}
          </Text>
        )}
        <View className="flex-row gap-3 flex-wrap">{resultRow(lift)}</View>
      </View>

      {next != null && lift.attempts.length === 0 && (
        <View className="bg-surface rounded-xl p-4 gap-2">
          <Text className="text-text-primary font-semibold">
            {t('maxDay.warmups', { defaultValue: 'Warm-ups' })}
          </Text>
          {planMaxDayWarmups(next, step, minWeight(lift)).map((w) => (
            <Text key={w.weight} className="text-text-primary">
              {`${weightLabel(w.weight)} × ${w.reps}`}
              <Text className="text-text-secondary">
                {platesText(lift, w.weight)
                  ? `   ${platesText(lift, w.weight)}`
                  : ''}
              </Text>
            </Text>
          ))}
        </View>
      )}

      <View className="bg-surface rounded-xl p-4 gap-2 items-center">
        <Text className="text-text-secondary">
          {t('maxDay.rest', { defaultValue: 'Rest' })}
        </Text>
        <Text className="text-text-primary text-3xl font-bold">
          {clock(
            day.restEndsAt != null ? day.restEndsAt - now : day.restSec * 1000
          )}
        </Text>
        <View className="flex-row gap-6">
          {[-30, 30].map((delta) => (
            <Pressable
              key={delta}
              accessibilityRole="button"
              onPress={() =>
                update((current) => ({
                  ...current,
                  restSec: Math.max(30, current.restSec + delta),
                  restEndsAt:
                    current.restEndsAt == null
                      ? null
                      : current.restEndsAt + delta * 1000,
                }))
              }
            >
              <Text className="text-accent-primary text-base">
                {delta > 0
                  ? t('maxDay.restMore', { defaultValue: '+30 s' })
                  : t('maxDay.restLess', { defaultValue: '−30 s' })}
              </Text>
            </Pressable>
          ))}
        </View>
        {day.handInBy != null && !finished && (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              update((current) => ({ ...current, handInBy: null }))
            }
          >
            <Text className="text-text-primary">
              {t('maxDay.handIn', {
                time: clock(day.handInBy - now),
                defaultValue:
                  'Hand in your next attempt: {{time}} (tap when done)',
              })}
            </Text>
          </Pressable>
        )}
      </View>
    </>
  );

  return (
    <View className="flex-1 bg-background">
      {header}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: 16,
          gap: 12,
          paddingBottom: insets.bottom + barPadding + 24,
        }}
      >
        {day.started ? onTheDay : setup}

        {day.started && meet && (
          <Text className="text-text-primary text-center text-base font-semibold">
            {t('maxDay.total', {
              total: weightLabel(maxDayTotal(day.lifts)),
              defaultValue: 'Total: {{total}}',
            })}
          </Text>
        )}
        {finished && (
          <View className="bg-surface rounded-xl p-4 gap-2">
            {day.lifts.map((l) => {
              const best = bestGoodAttempt(l.attempts);
              return (
                <Text key={l.exerciseId} className="text-text-primary">
                  {`${l.name}: ${best == null ? '—' : weightLabel(best)}`}
                </Text>
              );
            })}
          </View>
        )}
        {day.started && attempted && (
          <Button
            variant={finished ? 'primary' : 'secondary'}
            onPress={save}
            disabled={saving}
          >
            {t('maxDay.save', { defaultValue: 'Finish and save' })}
          </Button>
        )}
        <Button variant="ghost" onPress={discard}>
          <Text className="text-accent-primary">
            {t('maxDay.discard', { defaultValue: 'Discard' })}
          </Text>
        </Button>
      </ScrollView>
    </View>
  );
};

export default MaxDayScreen;
