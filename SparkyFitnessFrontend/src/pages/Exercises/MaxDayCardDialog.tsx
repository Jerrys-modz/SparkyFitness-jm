import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Printer } from 'lucide-react';
import {
  ATTEMPT_STEP,
  EXPECTED_MAX_WINDOW_DAYS,
  addDays,
  expectedMaxFromSets,
  isWarmupOrDropSetType,
  planAttempts,
  planMaxDayWarmups,
  workoutWeightUnit,
  type AttemptStyle,
  type ExerciseSessionResponse,
} from '@workspace/shared';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useMaxDayHistory } from '@/hooks/Exercises/useExerciseEntries';

const KG_PER_LB = 0.45359237;

/** Only the card is printed, not the page behind the dialog. */
const PRINT_CSS = `@media print {
  body > *:not(:has(#max-day-card)) { display: none !important; }
  [role='dialog'] { position: static !important; translate: none !important; transform: none !important; max-width: none !important; max-height: none !important; overflow: visible !important; padding: 0 !important; border: 0 !important; box-shadow: none !important; }
  [role='dialog'] > :not(#max-day-card) { display: none !important; }
  #max-day-card, #max-day-card * { color: #000; }
}`;

function liftSets(
  sessions: readonly ExerciseSessionResponse[],
  exerciseId: string
) {
  return sessions.flatMap((session) => {
    const entries = session.type === 'preset' ? session.exercises : [session];
    const maxDay = session.type === 'preset' && session.is_max_day === true;
    const date = session.entry_date?.slice(0, 10) ?? '';
    return entries
      .filter((entry) => entry.exercise_id === exerciseId)
      .flatMap((entry) => entry.sets ?? [])
      .filter((set) => !isWarmupOrDropSetType(set.set_type))
      .map((set) => ({
        weightKg: set.weight ?? 0,
        reps: set.reps ?? 0,
        date,
        maxDay,
      }));
  });
}

interface MaxDayCardDialogProps {
  exercise: { id: string; name: string };
  onClose: () => void;
}

/** A printable card with the warm-ups and three attempts for one lift. */
export default function MaxDayCardDialog({
  exercise,
  onClose,
}: MaxDayCardDialogProps) {
  const { t } = useTranslation();
  const { weightUnit, formatDate, formatDateInUserTimezone } = usePreferences();
  const [unit, setUnit] = useState(workoutWeightUnit(weightUnit));
  const [style, setStyle] = useState<AttemptStyle>('normal');
  const [typed, setTyped] = useState<string | null>(null);
  const [today] = useState(() =>
    formatDateInUserTimezone(new Date(), 'yyyy-MM-dd')
  );

  const { data: history, isPending } = useMaxDayHistory(exercise.id);
  const sets = history ? liftSets(history.sessions, exercise.id) : undefined;

  const inUnit = (kg: number) =>
    Math.round((unit === 'kg' ? kg : kg / KG_PER_LB) * 10) / 10;
  const from = sets
    ? expectedMaxFromSets(sets, addDays(today, -EXPECTED_MAX_WINDOW_DAYS))
    : null;
  const tested = sets
    ?.filter((set) => set.maxDay && set.reps > 0)
    .sort((a, b) => b.weightKg - a.weightKg)[0];
  const expected =
    typed != null
      ? Number(typed.replace(',', '.'))
      : from
        ? inUnit(from.oneRepMaxKg)
        : NaN;
  const step = ATTEMPT_STEP[unit];
  const attempts = planAttempts(expected, style, step);
  const warmups = attempts[0] ? planMaxDayWarmups(attempts[0], step) : [];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <style>{PRINT_CSS}</style>
        <DialogHeader>
          <DialogTitle>{t('maxDay.planAMax', 'Plan a max')}</DialogTitle>
          <DialogDescription>
            {t(
              'maxDay.styleNote',
              'Attempt percentages are common coaching practice, not tested research.'
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-2">
          <div className="space-y-1">
            <Label htmlFor="max-day-expected">
              {t('maxDay.expectedMax', 'Expected max')}
            </Label>
            <Input
              id="max-day-expected"
              inputMode="decimal"
              value={typed ?? (from ? String(inUnit(from.oneRepMaxKg)) : '')}
              onChange={(e) => setTyped(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>{t('maxDay.unit', 'Unit')}</Label>
            <Select
              value={unit}
              onValueChange={(value) => {
                setUnit(workoutWeightUnit(value));
                setTyped(null);
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="kg">{t('units.kg', 'kg')}</SelectItem>
                <SelectItem value="lbs">{t('units.lbs', 'lbs')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>{t('maxDay.style', 'Style')}</Label>
            <Select
              value={style}
              onValueChange={(value) => setStyle(value as AttemptStyle)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="safe">{t('maxDay.safe', 'Safe')}</SelectItem>
                <SelectItem value="normal">
                  {t('maxDay.normal', 'Normal')}
                </SelectItem>
                <SelectItem value="push">{t('maxDay.push', 'Push')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div id="max-day-card" className="space-y-3 rounded-lg border p-4">
          <h3 className="text-lg font-semibold">{exercise.name}</h3>
          <p className="text-sm text-muted-foreground">
            {typed == null && from
              ? t('maxDay.from', {
                  weight: inUnit(from.weightKg),
                  unit,
                  reps: from.reps,
                  date: formatDate(from.date),
                  defaultValue:
                    'From {{weight}} {{unit}} × {{reps}} on {{date}}',
                })
              : !from && !isPending && typed == null
                ? t(
                    'maxDay.enterMax',
                    'No sets of 1 to 5 reps in the last six weeks. Enter a number.'
                  )
                : null}
          </p>
          {tested && (
            <p className="text-sm">
              {t('maxDay.testedMax', {
                weight: inUnit(tested.weightKg),
                unit,
                date: formatDate(tested.date),
                defaultValue: 'Tested max: {{weight}} {{unit}} on {{date}}',
              })}
            </p>
          )}
          {attempts.length > 0 && (
            <table className="w-full text-sm">
              <tbody>
                {warmups.map((warmup) => (
                  <tr key={warmup.weight} className="border-b">
                    <td className="py-1">{t('maxDay.warmup', 'Warm-up')}</td>
                    <td className="py-1 text-right">
                      {`${warmup.weight} ${unit} × ${warmup.reps}`}
                    </td>
                    <td className="w-8 py-1 text-right">☐</td>
                  </tr>
                ))}
                {attempts.map((weight, index) => (
                  <tr key={index} className="border-b font-semibold">
                    <td className="py-1">
                      {t('maxDay.attemptNumber', {
                        number: index + 1,
                        defaultValue: 'Attempt {{number}}',
                      })}
                    </td>
                    <td className="py-1 text-right">{`${weight} ${unit}`}</td>
                    <td className="w-8 py-1 text-right">☐</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="text-xs">
            {t(
              'maxDay.safetyMessage',
              'Heavy singles need a spotter or safety bars.'
            )}
          </p>
        </div>

        <Button onClick={() => window.print()} disabled={attempts.length === 0}>
          <Printer className="mr-2 h-4 w-4" />
          {t('maxDay.print', 'Print')}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
