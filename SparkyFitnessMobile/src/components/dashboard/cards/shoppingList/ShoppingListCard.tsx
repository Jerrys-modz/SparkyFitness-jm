import type { ShoppingListItem } from '@workspace/shared';
import { useTranslation } from 'react-i18next';
import { Pressable, Text } from 'react-native';
import { useCSSVariable } from 'uniwind';
import {
  useShoppingList,
  useShoppingListMutations,
} from '../../../../hooks/useShoppingList';
import Icon from '../../../Icon';
import {
  AdditionCard,
  Caption,
  CardStatus,
  Headline,
  number,
  type ViewStatus,
} from '../AdditionCard';
import { moreLines } from '../additionLabels';
import type {
  DashboardCardProps,
  DashboardSampleProps,
} from '../defineDashboardCard';
import { title, type Settings } from './index';

type Item = Pick<
  ShoppingListItem,
  'id' | 'name' | 'quantity' | 'unit' | 'checked'
>;

export default function ShoppingListCard({
  size,
  settings,
  isConnected,
  onPress,
}: DashboardCardProps<Settings>) {
  const { items, isLoading, isError } = useShoppingList();
  const { update } = useShoppingListMutations();
  return (
    <ShoppingListView
      {...{ size, settings, isConnected, onPress, items }}
      loading={isLoading}
      error={isError}
      // Ticking is saved on the server only; offline the list is read-only.
      onTick={
        isConnected
          ? (id) => update.mutate({ id, body: { checked: true } })
          : undefined
      }
    />
  );
}

export function Sample({ size, settings }: DashboardSampleProps<Settings>) {
  const { t } = useTranslation();
  const items = [
    t('dashboardAdditions.sampleShoppingOats', { defaultValue: 'Oats' }),
    t('dashboardAdditions.sampleShoppingEggs', { defaultValue: 'Eggs' }),
    t('dashboardAdditions.sampleShoppingSpinach', { defaultValue: 'Spinach' }),
  ].map((name, index) => ({
    id: String(index),
    name,
    quantity: null,
    unit: null,
    checked: false,
  }));
  return <ShoppingListView {...{ size, settings, items }} isConnected />;
}

function ShoppingListView({
  size,
  settings,
  isConnected,
  items,
  loading,
  error,
  onPress,
  onTick,
}: Omit<DashboardSampleProps<Settings>, 'date'> &
  ViewStatus & {
    items: readonly Item[];
    onTick?: (id: string) => void;
  }) {
  const { t } = useTranslation();
  const color = useCSSVariable('--color-text-secondary') as string;
  const open = items.filter(({ checked }) => !checked);
  const rows = size.rowSpan === 1 ? 0 : size.rowSpan === 2 ? 3 : 7;
  const amount = ({ quantity, unit }: Item) =>
    [quantity == null ? null : number(quantity, 3), unit]
      .filter(Boolean)
      .join(' ');
  return (
    <AdditionCard
      title={title(t)}
      showTitle={settings.showTitle}
      tone="cat-green"
      size={size}
      onPress={onPress}
    >
      {!open.length ? (
        <CardStatus
          label={t('dashboardAdditions.nothingToBuy', {
            defaultValue: 'Nothing to buy',
          })}
          loading={loading}
          error={error}
          connected={isConnected}
        />
      ) : rows === 0 ? (
        <>
          <Headline compact>{number(open.length)}</Headline>
          <Caption>
            {t('dashboardAdditions.itemsToBuy', {
              count: open.length,
              defaultValue: 'items to buy',
              defaultValue_one: 'item to buy',
              defaultValue_other: 'items to buy',
            })}
          </Caption>
        </>
      ) : (
        <>
          {open.slice(0, rows).map((item) => (
            <Pressable
              key={item.id}
              disabled={!onTick}
              onPress={() => onTick?.(item.id)}
              accessibilityRole="checkbox"
              accessibilityLabel={[item.name, amount(item)]
                .filter(Boolean)
                .join(', ')}
              accessibilityState={{ checked: false, disabled: !onTick }}
              className="flex-row items-center gap-2 py-1.5"
            >
              <Icon name="radio-button-off" size={18} color={color} />
              <Text
                numberOfLines={1}
                className="flex-1 text-sm text-text-primary"
              >
                {item.name}
              </Text>
              {amount(item) ? <Caption>{amount(item)}</Caption> : null}
            </Pressable>
          ))}
          {open.length > rows ? (
            <Caption>{moreLines(t, open.length - rows)}</Caption>
          ) : null}
        </>
      )}
    </AdditionCard>
  );
}
