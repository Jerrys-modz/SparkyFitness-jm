import { Fragment, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Loader2, Upload } from 'lucide-react';
import {
  FOOD_ESTIMATE_TEXT_MAX_LENGTH,
  type FoodPhotoEstimateResponse,
  type MenuDish,
  type MenuRange,
  type MenuScanResponse,
} from '@workspace/shared';
import { FoodPhotoEstimateCard } from '@/components/ai/FoodPhotoEstimateCard';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { usePreferences } from '@/contexts/PreferencesContext';
import {
  menuScanErrorCode,
  useDishEstimateMutation,
  useMenuScanMutation,
} from '@/hooks/Foods/useMenuScan';

const MAX_MENU_PHOTOS = 5;

interface MenuScanDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
  mealType?: string;
}

const MenuScanContent = ({
  date,
  mealType,
}: Pick<MenuScanDialogProps, 'date' | 'mealType'>) => {
  const { t } = useTranslation();
  const { energyUnit, convertEnergy, getEnergyUnitString } = usePreferences();
  const scan = useMenuScanMutation();
  const estimate = useDishEstimateMutation();
  const [chosen, setChosen] = useState<FoodPhotoEstimateResponse | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);

  // Closing the dialog stops a scan that is still running.
  useEffect(() => () => abort.current?.abort(), []);

  const nextSignal = () => {
    abort.current?.abort();
    abort.current = new AbortController();
    return abort.current.signal;
  };

  const energy = (kcal: number) =>
    Math.round(convertEnergy(kcal, 'kcal', energyUnit));
  const unit = getEnergyUnitString(energyUnit);
  const energyRange = ({ low, high }: MenuRange) =>
    low === high
      ? `${energy(low)} ${unit}`
      : `${energy(low)}–${energy(high)} ${unit}`;
  const grams = ({ low, high }: MenuRange) => `${low}–${high}`;

  const reasonText = ({ reason }: MenuDish) => {
    if (!reason) return null;
    const amount = `${energy(reason.kcal)} ${unit}`;
    switch (reason.code) {
      case 'leaves':
        return t('menuScan.reason.leaves', {
          defaultValue: 'Leaves about {{amount}}',
          amount,
        });
      case 'over':
        return t('menuScan.reason.over', {
          defaultValue: 'About {{amount}} over what is left',
          amount,
        });
      case 'low_protein':
        return t('menuScan.reason.lowProtein', {
          defaultValue: 'Low in protein, leaves about {{amount}}',
          amount,
        });
    }
  };

  const errorText = (error: unknown) => {
    switch (menuScanErrorCode(error)) {
      case 'NO_AI_CONFIGURED':
      case 'UNSUPPORTED_PROVIDER':
      case 'API_KEY_MISSING':
      case 'PRIVATE_NETWORK_FORBIDDEN':
        return t(
          'menuScan.errors.aiSetup',
          'Reading a menu needs an AI service that supports images. Check your AI settings.'
        );
      case 'IMAGE_TOO_LARGE':
      case 'UNSUPPORTED_MIME_TYPE':
        return t(
          'menuScan.errors.badImage',
          'This photo could not be used. Try a JPEG, PNG or WebP picture.'
        );
      case 'PARSE_ERROR':
      case 'CONTENT_BLOCKED':
        return t(
          'menuScan.errors.unreadable',
          'The menu could not be read. Try a sharper, well-lit photo.'
        );
      default:
        return t(
          'menuScan.errors.failed',
          'The menu could not be scanned. Try again.'
        );
    }
  };

  const onFiles = (list: FileList | null) => {
    const files = Array.from(list ?? []).slice(0, MAX_MENU_PHOTOS);
    if (files.length === 0) return;
    estimate.reset();
    setChosen(null);
    scan.mutate({ files, date, signal: nextSignal() });
  };

  const logDish = (dish: MenuDish) => {
    if (estimate.isPending) return;
    const printed = dish.caloriesFromMenu
      ? `. Menu calories: ${dish.calories.low} kcal`
      : '';
    const description = [dish.name, dish.description]
      .filter(Boolean)
      .join('. ')
      .concat(printed)
      .slice(0, FOOD_ESTIMATE_TEXT_MAX_LENGTH);
    estimate.mutate(
      { description, signal: nextSignal() },
      { onSuccess: setChosen }
    );
  };

  const renderDish = (dish: MenuDish, key: string) => {
    const reason = reasonText(dish);
    return (
      <button
        key={key}
        type="button"
        onClick={() => logDish(dish)}
        disabled={estimate.isPending}
        className="w-full rounded-lg border p-3 text-left hover:bg-muted/50 disabled:opacity-60"
      >
        <span className="block font-semibold">{dish.name}</span>
        {dish.description && (
          <span className="block text-sm text-muted-foreground">
            {dish.description}
          </span>
        )}
        <span className="block text-sm">
          {energyRange(dish.calories)}
          {dish.caloriesFromMenu &&
            ` · ${t('menuScan.fromMenu', 'From the menu')}`}
        </span>
        <span className="block text-xs text-muted-foreground">
          {t('menuScan.macros', {
            defaultValue:
              'Protein {{protein}} g · Carbs {{carbs}} g · Fat {{fat}} g',
            protein: grams(dish.protein),
            carbs: grams(dish.carbs),
            fat: grams(dish.fat),
          })}
        </span>
        {reason && <span className="block text-sm text-primary">{reason}</span>}
        {dish.allergenMentions.map((allergen) => (
          <span
            key={allergen}
            className="block text-sm font-semibold text-destructive"
          >
            {t('menuScan.mentions', {
              defaultValue: 'Mentions {{allergen}}. Ask the restaurant.',
              allergen,
            })}
          </span>
        ))}
      </button>
    );
  };

  const renderMenu = (menu: MenuScanResponse) => {
    if (menu.dishes.length === 0) {
      return (
        <p className="text-center text-muted-foreground">
          {t(
            'menuScan.noDishes',
            'No dishes found. Use a clear photo of a restaurant menu.'
          )}
        </p>
      );
    }
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">
          {t(
            'menuScan.disclaimer',
            'Ranges are estimates. Ask the restaurant about allergens.'
          )}
        </p>
        {menu.ranking === 'no_calories_left' && (
          <p className="text-sm text-muted-foreground">
            {t(
              'menuScan.noCaloriesLeft',
              'No calories are left today, so the lightest dishes come first.'
            )}
          </p>
        )}
        {menu.ranking === 'no_goals' && (
          <p className="text-sm text-muted-foreground">
            {t(
              'menuScan.noGoals',
              'Set a goal to rank dishes. Shown in the order of the menu.'
            )}
          </p>
        )}
        {menu.dishesOmitted && (
          <p className="text-sm text-muted-foreground">
            {t(
              'menuScan.omitted',
              'This menu is long, so some dishes were left out. Photograph fewer pages to see them.'
            )}
          </p>
        )}
        {menu.bestFit.length > 0 && (
          <>
            <h3 className="text-lg font-semibold">
              {t('menuScan.bestFit', 'Best fit')}
            </h3>
            {menu.bestFit.map((index) => {
              const dish = menu.dishes[index];
              return dish ? renderDish(dish, `best-${index}`) : null;
            })}
          </>
        )}
        <h3 className="text-lg font-semibold">
          {t('menuScan.fullMenu', 'Full menu')}
        </h3>
        {menu.dishes.map((dish, index) => (
          <Fragment key={`menu-${index}`}>
            {dish.section &&
              dish.section !== menu.dishes[index - 1]?.section && (
                <h4 className="text-sm font-semibold text-muted-foreground">
                  {dish.section}
                </h4>
              )}
            {renderDish(dish, `menu-${index}`)}
          </Fragment>
        ))}
      </div>
    );
  };

  if (chosen) {
    return (
      <div>
        <Button variant="ghost" size="sm" onClick={() => setChosen(null)}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          {t('menuScan.backToMenu', 'Back to the menu')}
        </Button>
        <FoodPhotoEstimateCard
          args={{ entry_date: date, meal_type: mealType }}
          result={{ estimate: chosen }}
          status={{ type: 'complete' }}
          isMealDescription
        />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        data-testid="menu-photo-input"
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <Button
        variant="outline"
        onClick={() => fileInput.current?.click()}
        disabled={scan.isPending}
      >
        <Upload className="mr-2 h-4 w-4" />
        {t('menuScan.choosePhotos', 'Choose menu photos')}
      </Button>
      {(scan.isPending || estimate.isPending) && (
        <p className="flex items-center gap-2 text-sm" role="status">
          <Loader2 className="h-4 w-4 animate-spin" />
          {scan.isPending
            ? t('menuScan.reading', 'Reading the menu…')
            : t('menuScan.estimating', 'Estimating the dish…')}
        </p>
      )}
      {scan.isError && (
        <p className="text-sm text-destructive">{errorText(scan.error)}</p>
      )}
      {estimate.isError && (
        <p className="text-sm text-destructive">
          {t('menuScan.errors.estimate', 'Could not estimate this dish')}
        </p>
      )}
      {scan.data && renderMenu(scan.data)}
    </div>
  );
};

const MenuScanDialog = ({
  open,
  onOpenChange,
  date,
  mealType,
}: MenuScanDialogProps) => {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        // A stray click must not throw away a scan the person has paid for.
        onInteractOutside={(event) => event.preventDefault()}
        className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>{t('menuScan.title', 'Scan a menu')}</DialogTitle>
          <DialogDescription>
            {t(
              'menuScan.intro',
              'See which dishes best fit what is left of your day. The photos go to your AI service and nothing is saved.'
            )}
          </DialogDescription>
        </DialogHeader>
        <MenuScanContent date={date} mealType={mealType} />
      </DialogContent>
    </Dialog>
  );
};

export default MenuScanDialog;
