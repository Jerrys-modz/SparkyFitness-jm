import { useTranslation } from 'react-i18next';
import { OctagonAlert, Search, type LucideIcon } from 'lucide-react';
import {
  isNutrientLevelRegion,
  NUTRI_SCORE_DARK_TEXT_GRADES,
  NUTRI_SCORE_GRADE_COLORS,
  NUTRI_SCORE_GRADES,
  type FoodHealthScore,
  applyNutrientLevelThresholds,
  nutrientLevelThresholdsAreCustom,
  resolveNutrientLevelThresholds,
  type FrontOfPackWarning,
  type FrontOfPackWarningRegion,
  type NutriScoreResult,
  type NutrientLevel,
  type NutrientLevelEntry,
  type NutrientLevelNutrient,
  type NutrientLevelRegion,
  type NutrientLevels,
} from '@workspace/shared';
import { Badge } from '@/components/ui/badge';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useWebFeatures } from '@/hooks/Settings/useWebFeatures';
import { cn } from '@/lib/utils';

const WARNING_LABELS: Record<FrontOfPackWarning, string> = {
  calories: 'High in calories',
  sugars: 'High in sugars',
  added_sugars: 'High in added sugar',
  saturated_fat: 'High in saturated fat',
  trans_fat: 'High in trans fat',
  sodium: 'High in sodium',
};

// Brazil's seal is a magnifying glass; Chile and Mexico use black octagons.
const REGION_ICONS: Record<
  Exclude<FrontOfPackWarningRegion, NutrientLevelRegion>,
  LucideIcon
> = {
  brazil: Search,
  chile: OctagonAlert,
  mexico: OctagonAlert,
};

const NUTRIENT_LABELS: Record<NutrientLevelNutrient, string> = {
  fat: 'Fat',
  saturated_fat: 'Sat fat',
  sugars: 'Sugars',
  added_sugars: 'Added sugars',
  sodium: 'Sodium',
  salt: 'Salt',
};

const LEVEL_LABELS: Record<NutrientLevel, string> = {
  low: 'Low',
  medium: 'Med',
  high: 'High',
};

// The UK label is a traffic light; the FDA box is black and white, so the US
// chips stay neutral and only the word carries the level.
const UK_LEVEL_CLASSES: Record<NutrientLevel, string> = {
  low: 'border-transparent bg-green-700 text-white',
  medium: 'border-transparent bg-amber-400 text-neutral-900',
  high: 'border-transparent bg-red-700 text-white',
};

const formatAmount = (entry: NutrientLevelEntry) => {
  if (entry.amount === null) return '';
  const digits = entry.unit === 'mg' || entry.amount >= 10 ? 0 : 1;
  return `${Number(entry.amount.toFixed(digits))} ${entry.unit}`;
};

const NutrientLevelChips = ({
  region,
  levels,
  custom,
}: {
  region: NutrientLevelRegion;
  levels: NutrientLevels;
  custom: boolean;
}) => {
  const { t } = useTranslation();
  const baseDescription =
    region === 'usa'
      ? t(
          'foods.healthScore.levelsUsa',
          'Nutrition Info per serving, % Daily Value (FDA proposed rule)'
        )
      : levels.basis === 'per_100ml'
        ? t('foods.healthScore.levelsUk100ml', 'UK traffic light, per 100 ml')
        : t('foods.healthScore.levelsUk100g', 'UK traffic light, per 100 g');
  const description = custom
    ? `${baseDescription} ${t(
        'foods.healthScore.levelsCustom',
        '(your thresholds)'
      )}`
    : baseDescription;

  return (
    <span
      role="group"
      aria-label={description}
      title={description}
      className="inline-flex flex-wrap items-center gap-1"
    >
      {levels.entries.map((entry) => {
        const nutrient = t(
          `foods.healthScore.levelNutrients.${entry.nutrient}`,
          NUTRIENT_LABELS[entry.nutrient]
        );
        const value =
          entry.level === null
            ? ''
            : region === 'usa'
              ? `${entry.daily_value_percent}%`
              : formatAmount(entry);
        const level = entry.level
          ? t(
              `foods.healthScore.levelNames.${entry.level}`,
              LEVEL_LABELS[entry.level]
            )
          : t('foods.healthScore.levelNames.unknown', 'Not given');
        return (
          <Badge
            key={entry.nutrient}
            variant="outline"
            data-testid="nutrient-level"
            data-level={entry.level ?? 'unknown'}
            className={cn(
              'h-5 gap-1 px-1.5 text-[10px] font-semibold',
              entry.level === null
                ? 'border-dashed text-muted-foreground'
                : region === 'uk'
                  ? UK_LEVEL_CLASSES[entry.level]
                  : 'border-neutral-900 text-foreground dark:border-neutral-100'
            )}
          >
            <span>
              {nutrient}
              {value ? ` ${value}` : ''}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-black uppercase">{level}</span>
          </Badge>
        );
      })}
    </span>
  );
};

const NutriScoreBadge = ({ nutriScore }: { nutriScore: NutriScoreResult }) => {
  const { t } = useTranslation();
  const grade = nutriScore.grade.toUpperCase();
  const label =
    nutriScore.source === 'provider'
      ? t('foods.healthScore.nutriScoreProvider', {
          grade,
          defaultValue: `Nutri-Score ${grade} (from Open Food Facts)`,
        })
      : t('foods.healthScore.nutriScoreComputed', {
          grade,
          defaultValue: `Nutri-Score ${grade} (calculated from nutrients)`,
        });

  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      data-testid="nutri-score-badge"
      className="inline-flex h-5 items-center overflow-hidden rounded-full border border-border bg-muted text-[10px] font-black leading-none"
    >
      {NUTRI_SCORE_GRADES.map((letter) => {
        const active = letter === nutriScore.grade;
        return (
          <span
            key={letter}
            aria-hidden="true"
            className={cn(
              'flex h-full items-center justify-center uppercase',
              active
                ? cn(
                    'w-5',
                    NUTRI_SCORE_DARK_TEXT_GRADES.has(letter)
                      ? 'text-neutral-900'
                      : 'text-white'
                  )
                : 'w-3 text-muted-foreground/60'
            )}
            style={
              active
                ? { backgroundColor: NUTRI_SCORE_GRADE_COLORS[letter] }
                : {}
            }
          >
            {letter}
          </span>
        );
      })}
    </span>
  );
};

interface FoodHealthBadgesProps {
  healthScore?: FoodHealthScore | null;
  className?: string;
}

/**
 * Nutri-Score plus the front-of-pack label of the region the user picked in
 * Settings: "high in" warnings (Brazil, Chile, Mexico) or a low / medium / high
 * rating per nutrient (United States, United Kingdom). Renders nothing when
 * there is nothing to show.
 */
const FoodHealthBadges = ({
  healthScore,
  className,
}: FoodHealthBadgesProps) => {
  const { t } = useTranslation();
  const { frontOfPackRegion, nutrientLevelThresholds } = usePreferences();
  const { isShown } = useWebFeatures();
  if (!healthScore) return null;

  const levelRegion = isNutrientLevelRegion(frontOfPackRegion)
    ? frontOfPackRegion
    : null;
  const warningRegion =
    frontOfPackRegion === 'none' || isNutrientLevelRegion(frontOfPackRegion)
      ? null
      : frontOfPackRegion;
  // `?? []`: an older server's answer has no list for a newer region.
  const warnings = warningRegion
    ? (healthScore.warnings[warningRegion] ?? [])
    : [];
  const serverLevels = levelRegion
    ? (healthScore.nutrient_levels?.[levelRegion] ?? null)
    : null;
  // The server rates with the published thresholds; the person's own are applied here.
  const thresholds = resolveNutrientLevelThresholds(nutrientLevelThresholds);
  const levels =
    levelRegion && serverLevels
      ? applyNutrientLevelThresholds(levelRegion, serverLevels, thresholds)
      : null;
  const customThresholds =
    levelRegion !== null &&
    nutrientLevelThresholdsAreCustom(levelRegion, thresholds);
  const nutriScore = isShown('nutriScore') ? healthScore.nutri_score : null;
  if (!nutriScore && warnings.length === 0 && !levels) return null;
  const WarningIcon = warningRegion ? REGION_ICONS[warningRegion] : null;

  return (
    <div className={cn('flex flex-wrap items-center gap-1', className)}>
      {nutriScore && <NutriScoreBadge nutriScore={nutriScore} />}
      {levelRegion && levels && (
        <NutrientLevelChips
          region={levelRegion}
          levels={levels}
          custom={customThresholds}
        />
      )}
      {warnings.map((warning) => (
        <Badge
          key={warning}
          data-testid="front-of-pack-warning"
          className="h-5 gap-1 border-transparent bg-neutral-900 px-1.5 text-[10px] font-bold uppercase text-white hover:bg-neutral-900 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-100"
        >
          {WarningIcon && (
            <WarningIcon className="h-3 w-3" aria-hidden="true" />
          )}
          {t(`foods.healthScore.warnings.${warning}`, WARNING_LABELS[warning])}
        </Badge>
      ))}
    </div>
  );
};

export default FoodHealthBadges;
