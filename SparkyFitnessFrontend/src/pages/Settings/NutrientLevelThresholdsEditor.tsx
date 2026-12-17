import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  NUTRIENT_LEVEL_DEFAULTS,
  UK_LEVEL_NUTRIENTS,
  UK_LEVEL_TABLES,
  nutrientLevelThresholdIssues,
  nutrientLevelThresholdsAreCustom,
  resolveNutrientLevelThresholds,
  withUkThreshold,
  withUsaThreshold,
  type NutrientLevelRegion,
  type NutrientLevelThresholdOverrides,
  type UkLevelNutrient,
  type UkLevelTable,
  type UkThresholdKey,
  type UsaThresholdKey,
} from '@workspace/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const UK_NUTRIENT_LABELS: Record<UkLevelNutrient, string> = {
  fat: 'Fat',
  saturated_fat: 'Sat fat',
  sugars: 'Sugars',
  salt: 'Salt',
};
const UK_KEYS: readonly UkThresholdKey[] = [
  'low_max',
  'high_above',
  'portion_high_above',
];

interface NumberFieldProps {
  id: string;
  label: string;
  value: number;
  isDefault: boolean;
  step: number;
  max: number;
  onCommit: (value: number | null) => void;
}

/** Keeps what is typed until it is a number, so clearing a box to retype it does not reset it. */
const NumberField = ({
  id,
  label,
  value,
  isDefault,
  step,
  max,
  onCommit,
}: NumberFieldProps) => {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      id={id}
      aria-label={label}
      type="number"
      inputMode="decimal"
      min={0}
      max={max}
      step={step}
      className={isDefault ? 'h-8 w-20' : 'h-8 w-20 border-primary'}
      value={draft ?? String(value)}
      onChange={(event) => {
        setDraft(event.target.value);
        const typed = event.target.value.trim();
        const parsed = typed === '' ? NaN : Number(typed);
        if (Number.isFinite(parsed)) onCommit(parsed);
      }}
      onBlur={() => setDraft(null)}
    />
  );
};

interface Props {
  region: NutrientLevelRegion;
  overrides: NutrientLevelThresholdOverrides;
  onChange: (overrides: NutrientLevelThresholdOverrides) => void;
}

/**
 * Lets a person move the Low and High cut-offs of the US or UK rating. Only
 * changed values are stored; the rest keep following the published ones.
 */
const NutrientLevelThresholdsEditor = ({
  region,
  overrides,
  onChange,
}: Props) => {
  const { t } = useTranslation();
  const resolved = resolveNutrientLevelThresholds(overrides);
  const issues = nutrientLevelThresholdIssues(resolved);
  const custom = nutrientLevelThresholdsAreCustom(region, resolved);

  const title =
    region === 'usa'
      ? t(
          'settings.preferences.thresholds.titleUsa',
          'Your thresholds: US Nutrition Info'
        )
      : t(
          'settings.preferences.thresholds.titleUk',
          'Your thresholds: UK traffic light'
        );

  const reset = () => {
    const rest = { ...overrides };
    delete rest[region];
    onChange(rest);
  };

  return (
    <div
      className="md:col-span-3 space-y-3 rounded-md border p-3"
      data-testid="nutrient-level-thresholds"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">{title}</p>
          <p className="text-xs text-muted-foreground">
            {region === 'usa'
              ? t(
                  'settings.preferences.thresholds.helpUsa',
                  'Rates saturated fat, sodium and added sugars by % Daily Value per serving. The FDA proposal is Low at 5% or less and High at 20% or more.'
                )
              : t(
                  'settings.preferences.thresholds.helpUk',
                  'Grams per 100 g (food) or 100 ml (drink). Low is at or below, High is above. A portion over 100 g (150 ml for a drink) is also High above its per-portion limit. The published values are the UK guidance.'
                )}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!custom}
          onClick={reset}
        >
          {t('settings.preferences.thresholds.reset', 'Reset to published')}
        </Button>
      </div>

      {region === 'usa' ? (
        <div className="flex flex-wrap items-end gap-4">
          {(
            [
              ['low_max_percent', 'Low up to (% DV)'],
              ['high_min_percent', 'High from (% DV)'],
            ] as const satisfies readonly (readonly [UsaThresholdKey, string])[]
          ).map(([key, fallback]) => (
            <div key={key} className="space-y-1">
              <Label htmlFor={`nl-usa-${key}`} className="text-xs">
                {t(`settings.preferences.thresholds.usa.${key}`, fallback)}
              </Label>
              <NumberField
                id={`nl-usa-${key}`}
                label={t(
                  `settings.preferences.thresholds.usa.${key}`,
                  fallback
                )}
                value={resolved.usa[key]}
                isDefault={
                  resolved.usa[key] === NUTRIENT_LEVEL_DEFAULTS.usa[key]
                }
                step={1}
                max={100}
                onCommit={(value) =>
                  onChange(withUsaThreshold(overrides, key, value))
                }
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4 overflow-x-auto">
          {UK_LEVEL_TABLES.map((table: UkLevelTable) => (
            <table key={table} className="text-sm">
              <caption className="pb-1 text-left text-xs font-medium">
                {table === 'food'
                  ? t(
                      'settings.preferences.thresholds.food',
                      'Food (per 100 g)'
                    )
                  : t(
                      'settings.preferences.thresholds.drink',
                      'Drink (per 100 ml)'
                    )}
              </caption>
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th className="pr-3 text-left font-normal" />
                  <th className="px-1 text-left font-normal">
                    {t('settings.preferences.thresholds.lowMax', 'Low up to')}
                  </th>
                  <th className="px-1 text-left font-normal">
                    {t(
                      'settings.preferences.thresholds.highAbove',
                      'High above'
                    )}
                  </th>
                  <th className="px-1 text-left font-normal">
                    {t(
                      'settings.preferences.thresholds.portionHighAbove',
                      'High above per portion'
                    )}
                  </th>
                </tr>
              </thead>
              <tbody>
                {UK_LEVEL_NUTRIENTS.map((nutrient) => (
                  <tr key={nutrient}>
                    <th scope="row" className="pr-3 text-left font-normal">
                      {t(
                        `foods.healthScore.levelNutrients.${nutrient}`,
                        UK_NUTRIENT_LABELS[nutrient]
                      )}
                    </th>
                    {UK_KEYS.map((key) => {
                      const label = `${table} ${nutrient} ${key}`;
                      return (
                        <td key={key} className="px-1 py-0.5">
                          <NumberField
                            id={`nl-uk-${table}-${nutrient}-${key}`}
                            label={label}
                            value={resolved.uk[table][nutrient][key]}
                            isDefault={
                              resolved.uk[table][nutrient][key] ===
                              NUTRIENT_LEVEL_DEFAULTS.uk[table][nutrient][key]
                            }
                            step={0.05}
                            max={100}
                            onCommit={(value) =>
                              onChange(
                                withUkThreshold(
                                  overrides,
                                  table,
                                  nutrient,
                                  key,
                                  value
                                )
                              )
                            }
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      )}

      {issues.length > 0 && (
        <p role="alert" className="text-sm text-destructive">
          {t(
            'settings.preferences.thresholds.order',
            'Each Low must be below its High before this can be saved.'
          )}
        </p>
      )}
    </div>
  );
};

export default NutrientLevelThresholdsEditor;
