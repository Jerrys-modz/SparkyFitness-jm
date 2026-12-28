import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useNavigation, type NavigationProp } from '@react-navigation/native';

import Button from './ui/Button';
import { fetchExerciseHistory } from '../services/api/exerciseApi';
import { exerciseHistoryForExerciseQueryKey } from '../hooks/queryKeys';
import { usePreferences } from '../hooks/usePreferences';
import { liftSetsFromHistory, testedMaxFromSets } from '../utils/maxDay';
import { weightFromKg } from '../utils/unitConversions';
import { formatLocalizedNumber } from '../localization';
import { workoutWeightUnit } from '@workspace/shared';
import type { Exercise } from '../types/exercise';
import type { RootStackParamList } from '../types/navigation';

/** "Plan a max" on a lift's page, with the max last tested on a max day. */
export default function PlanMaxSection({ exercise }: { exercise: Exercise }) {
  const { t } = useTranslation();
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const { preferences } = usePreferences();
  const unit = workoutWeightUnit(preferences?.default_weight_unit);
  const { data } = useQuery({
    queryKey: [...exerciseHistoryForExerciseQueryKey(exercise.id), 'testedMax'],
    queryFn: () => fetchExerciseHistory(1, 50, exercise.id),
  });
  const tested = data
    ? testedMaxFromSets(liftSetsFromHistory(data.sessions, exercise.id))
    : null;

  return (
    <View>
      {tested && (
        <Text className="text-text-secondary text-sm text-center">
          {t('maxDay.testedMax', {
            weight: formatLocalizedNumber(
              Math.round(weightFromKg(tested.weightKg, unit) * 10) / 10,
              { maximumFractionDigits: 1 }
            ),
            unit,
            date: tested.date,
            defaultValue: 'Tested max: {{weight}} {{unit}} on {{date}}',
          })}
        </Text>
      )}
      <Button
        variant="ghost"
        onPress={() => navigation.navigate('MaxDay', { exercise })}
      >
        <Text className="text-accent-primary text-base font-semibold">
          {t('maxDay.planAMax', { defaultValue: 'Plan a max' })}
        </Text>
      </Button>
    </View>
  );
}
