import React, { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { File } from 'expo-file-system';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Toast from 'react-native-toast-message';
import { useCSSVariable } from 'uniwind';
import {
  FOOD_ESTIMATE_TEXT_MAX_LENGTH,
  type EnergyUnit,
  type MenuDish,
  type MenuRange,
  type MenuScanResponse,
} from '@workspace/shared';
import type { TFunction } from 'i18next';
import Button from '../components/ui/Button';
import Icon from '../components/Icon';
import { useEnergyUnit } from '../hooks/useEnergyUnit';
import { useEstimateFoodPhoto } from '../hooks/useEstimateFoodPhoto';
import { useHeaderActionColors } from '../hooks/useHeaderActionColors';
import { menuScanErrorCode, scanMenu } from '../services/api/menuScanApi';
import { formatLocalizedNumber } from '../localization';
import { localizeAllergen } from '../utils/allergens';
import { closeFoodPhotoFlow } from '../utils/closeFoodPhotoFlow';
import { getTodayDate } from '../utils/dateUtils';
import { createDuplicatePressGuard } from '../utils/duplicatePress';
import { energyUnitLabel, formatEnergyNumber } from '../utils/energyUnit';
import type {
  FoodPhotoFlowScreenProps,
  RootStackParamList,
} from '../types/navigation';

type Props = FoodPhotoFlowScreenProps<'MenuResults'>;

function energyRange(range: MenuRange, unit: EnergyUnit, t: TFunction) {
  const low = formatEnergyNumber(range.low, unit);
  const high = formatEnergyNumber(range.high, unit);
  const label = energyUnitLabel(unit, t);
  return low === high ? `${low} ${label}` : `${low}–${high} ${label}`;
}

const gramRange = (range: MenuRange) =>
  `${formatLocalizedNumber(range.low)}–${formatLocalizedNumber(range.high)}`;

function reasonText(dish: MenuDish, unit: EnergyUnit, t: TFunction) {
  const { reason } = dish;
  if (!reason) return null;
  const amount = `${formatEnergyNumber(reason.kcal, unit)} ${energyUnitLabel(unit, t)}`;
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
}

function errorText(error: unknown, t: TFunction) {
  switch (menuScanErrorCode(error)) {
    case 'NO_AI_CONFIGURED':
    case 'UNSUPPORTED_PROVIDER':
    case 'API_KEY_MISSING':
    case 'PRIVATE_NETWORK_FORBIDDEN':
      return t('menuScan.errors.aiSetup', {
        defaultValue:
          'Reading a menu needs an AI service that supports images. Check Settings → AI in the web app.',
      });
    case 'IMAGE_TOO_LARGE':
    case 'UNSUPPORTED_MIME_TYPE':
      return t('menuScan.errors.badImage', {
        defaultValue: 'This photo could not be sent. Take it again.',
      });
    case 'PARSE_ERROR':
    case 'CONTENT_BLOCKED':
      return t('menuScan.errors.unreadable', {
        defaultValue:
          'The menu could not be read. Try a sharper, well-lit photo.',
      });
    case 'TIMEOUT':
    case 'UPSTREAM_ERROR':
      return t('menuScan.errors.unavailable', {
        defaultValue: 'Your AI service did not answer. Try again.',
      });
    default:
      return t('menuScan.errors.connection', {
        defaultValue:
          'Menu scan needs a connection to your server. Check it and try again.',
      });
  }
}

const MenuResultsScreen: React.FC<Props> = ({ navigation, route }) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { backColor } = useHeaderActionColors();
  const accentPrimary = String(useCSSVariable('--color-accent-primary'));
  const energyUnit = useEnergyUnit();
  const { photos, mealTypeId } = route.params;
  const date = route.params.date ?? getTodayDate();

  // Each run is a paid AI call, so it happens once: no retries or refetches.
  const scan = useQuery<MenuScanResponse>({
    queryKey: ['menuScan', date, ...photos.map((photo) => photo.uri)],
    queryFn: async ({ signal }) => {
      const images = [];
      // One at a time: several base64 photos at once can exhaust memory.
      for (const photo of photos) {
        images.push({
          image: await new File(photo.uri).base64(),
          mime_type: photo.mimeType ?? 'image/jpeg',
        });
      }
      return scanMenu({ images, date, signal });
    },
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnReconnect: false,
    // Offline must fail and say so, not wait paused behind a spinner.
    networkMode: 'always',
  });

  const estimate = useEstimateFoodPhoto();
  const allowPress = useRef(createDuplicatePressGuard()).current;

  const logDish = (dish: MenuDish) => {
    if (estimate.isPending || !allowPress('dish')) return;
    const printed = dish.caloriesFromMenu
      ? `. Menu calories: ${dish.calories.low} kcal`
      : '';
    const description = [dish.name, dish.description]
      .filter(Boolean)
      .join('. ')
      .concat(printed)
      .slice(0, FOOD_ESTIMATE_TEXT_MAX_LENGTH);
    estimate.mutate(
      { description },
      {
        onSuccess: (result) => {
          navigation.navigate('EstimateReview', {
            date,
            estimate: result,
            request: { description },
            mealTypeId,
          });
        },
        onError: () => {
          Toast.show({
            type: 'error',
            text1: t('menuScan.errors.estimate', {
              defaultValue: 'Could not estimate this dish',
            }),
            text2: t('foodPhotoImprove.providerUnreachableMessage', {
              defaultValue: 'Try again, or log this food manually.',
            }),
          });
        },
      }
    );
  };

  const close = () =>
    closeFoodPhotoFlow(
      navigation.getParent<NativeStackNavigationProp<RootStackParamList>>()
    );

  const renderDish = (dish: MenuDish, key: string) => {
    const reason = reasonText(dish, energyUnit, t);
    return (
      <Pressable
        key={key}
        testID={`menu-dish-${key}`}
        accessibilityRole="button"
        accessibilityHint={t('menuScan.dishHint', {
          defaultValue: 'Opens this dish to review and log it',
        })}
        onPress={() => logDish(dish)}
        className="bg-surface rounded-xl p-4 mb-2 gap-1"
      >
        <Text className="text-text-primary text-base font-semibold">
          {dish.name}
        </Text>
        {dish.description ? (
          <Text className="text-text-secondary text-sm">
            {dish.description}
          </Text>
        ) : null}
        <Text className="text-text-primary text-sm">
          {energyRange(dish.calories, energyUnit, t)}
          {dish.caloriesFromMenu
            ? ` · ${t('menuScan.fromMenu', { defaultValue: 'From the menu' })}`
            : ''}
        </Text>
        <Text className="text-text-secondary text-xs">
          {t('menuScan.macros', {
            defaultValue:
              'Protein {{protein}} g · Carbs {{carbs}} g · Fat {{fat}} g',
            protein: gramRange(dish.protein),
            carbs: gramRange(dish.carbs),
            fat: gramRange(dish.fat),
          })}
        </Text>
        {reason ? (
          <Text className="text-sm" style={{ color: accentPrimary }}>
            {reason}
          </Text>
        ) : null}
        {dish.allergenMentions.map((allergen) => (
          <Text
            key={allergen}
            className="text-text-danger-subtle text-sm font-semibold"
          >
            {t('menuScan.mentions', {
              defaultValue: 'Mentions {{allergen}}. Ask the restaurant.',
              allergen: localizeAllergen(t, allergen),
            })}
          </Text>
        ))}
      </Pressable>
    );
  };

  const heading = (text: string) => (
    <Text className="text-text-primary text-lg font-semibold mt-3 mb-2">
      {text}
    </Text>
  );

  const renderMenu = (menu: MenuScanResponse) => {
    if (menu.dishes.length === 0) {
      return (
        <Text className="text-text-secondary text-base text-center mt-10">
          {t('menuScan.noDishes', {
            defaultValue:
              'No dishes found. Take a clear photo of a restaurant menu.',
          })}
        </Text>
      );
    }
    return (
      <>
        <Text className="text-text-secondary text-sm">
          {t('menuScan.disclaimer', {
            defaultValue:
              'Ranges are estimates. Ask the restaurant about allergens.',
          })}
        </Text>
        {menu.ranking === 'no_calories_left' ? (
          <Text className="text-text-secondary text-sm mt-1">
            {t('menuScan.noCaloriesLeft', {
              defaultValue:
                'No calories are left today, so the lightest dishes come first.',
            })}
          </Text>
        ) : null}
        {menu.ranking === 'no_goals' ? (
          <Text className="text-text-secondary text-sm mt-1">
            {t('menuScan.noGoals', {
              defaultValue:
                'Set a goal to rank dishes. Shown in the order of the menu.',
            })}
          </Text>
        ) : null}
        {menu.dishesOmitted ? (
          <Text className="text-text-secondary text-sm mt-1">
            {t('menuScan.omitted', {
              defaultValue:
                'This menu is long, so some dishes were left out. Photograph fewer pages to see them.',
            })}
          </Text>
        ) : null}
        {menu.bestFit.length > 0 ? (
          <>
            {heading(t('menuScan.bestFit', { defaultValue: 'Best fit' }))}
            {menu.bestFit.map((index) => {
              const dish = menu.dishes[index];
              return dish ? renderDish(dish, `best-${index}`) : null;
            })}
          </>
        ) : null}
        {heading(t('menuScan.fullMenu', { defaultValue: 'Full menu' }))}
        {menu.dishes.map((dish, index) => (
          <React.Fragment key={`menu-${index}`}>
            {dish.section &&
            dish.section !== menu.dishes[index - 1]?.section ? (
              <Text className="text-text-secondary text-sm font-semibold mt-1 mb-2">
                {dish.section}
              </Text>
            ) : null}
            {renderDish(dish, `menu-${index}`)}
          </React.Fragment>
        ))}
      </>
    );
  };

  return (
    <View
      className="flex-1 bg-background"
      style={Platform.OS === 'android' ? { paddingTop: insets.top } : undefined}
    >
      <View className="flex-row items-center justify-between px-4 py-3 border-b border-border-subtle">
        <Button
          variant="ghost"
          onPress={close}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          className="z-10 p-0"
          accessibilityLabel={t('common.close', { defaultValue: 'Close' })}
        >
          <Icon name="close" size={22} color={backColor} />
        </Button>
        <Text className="absolute left-0 right-0 text-center text-text-primary text-lg font-semibold">
          {t('menuScan.title', { defaultValue: 'Menu' })}
        </Text>
        {estimate.isPending ? (
          <ActivityIndicator size="small" color={accentPrimary} />
        ) : (
          <View />
        )}
      </View>

      {scan.isPending ? (
        <View className="flex-1 items-center justify-center px-4">
          <ActivityIndicator size="large" color={accentPrimary} />
          <Text className="text-text-primary text-base font-semibold mt-4">
            {t('menuScan.reading', { defaultValue: 'Reading the menu…' })}
          </Text>
        </View>
      ) : scan.isError ? (
        <View className="flex-1 items-center justify-center px-8 gap-4">
          <Text className="text-text-primary text-base text-center">
            {errorText(scan.error, t)}
          </Text>
          <Button variant="primary" onPress={() => void scan.refetch()}>
            {t('common.retry', { defaultValue: 'Retry' })}
          </Button>
        </View>
      ) : (
        <ScrollView
          contentContainerClassName="px-4 pt-4"
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        >
          {renderMenu(scan.data)}
        </ScrollView>
      )}
    </View>
  );
};

export default MenuResultsScreen;
