import { isShownByFeature } from '@workspace/shared';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import {
  APP_ICON_SHORTCUTS,
  resolveAppIconShortcutLabel,
  type AppIconShortcutId,
} from '../../../../constants/appIconShortcuts';
import { useMobileFeatures } from '../../../../hooks/useMobileFeatures';
import { runQuickAction } from '../../../../hooks/useQuickActions';
import AddMenuIconTile, {
  useAddMenuTintColors,
} from '../../../AddMenuIconTile';
import { AdditionCard, CardStatus } from '../AdditionCard';
import type {
  DashboardCardProps,
  DashboardSampleProps,
} from '../defineDashboardCard';
import { title, type Settings } from './index';

/** The app icon's shortcuts as buttons: the same actions, run the same way. */
export default function QuickActionsCard({
  size,
  settings,
}: DashboardCardProps<Settings>) {
  return <ActionsView {...{ size, settings }} onAction={runQuickAction} />;
}

export function Sample({ size, settings }: DashboardSampleProps<Settings>) {
  return <ActionsView {...{ size, settings }} />;
}

function ActionsView({
  size,
  settings,
  onAction,
}: Omit<DashboardSampleProps<Settings>, 'date'> & {
  onAction?: (id: AppIconShortcutId) => void;
}) {
  const { t } = useTranslation();
  const { isEnabled } = useMobileFeatures();
  const tints = useAddMenuTintColors();
  const columns = size.columnSpan >= 3 ? 4 : 2;
  const actions = settings.actions.filter((id) =>
    isShownByFeature(APP_ICON_SHORTCUTS[id].feature, isEnabled)
  );
  return (
    <AdditionCard
      title={title(t)}
      showTitle={settings.showTitle}
      tone="accent-primary"
      size={size}
    >
      {!actions.length ? (
        <CardStatus
          label={t('dashboardAdditions.actionsOff', {
            defaultValue: 'The features of these buttons are turned off.',
          })}
        />
      ) : (
        <View className="flex-row flex-wrap" style={{ rowGap: 6 }}>
          {actions.map((id) => {
            const label = resolveAppIconShortcutLabel(id, t);
            const { icon, tint } = APP_ICON_SHORTCUTS[id];
            return (
              <Pressable
                key={id}
                disabled={!onAction}
                onPress={() => onAction?.(id)}
                accessibilityRole="button"
                accessibilityLabel={label}
                className="items-center gap-0.5"
                style={{ width: `${100 / columns}%` }}
              >
                <AddMenuIconTile icon={icon} color={tints[tint]} size="row" />
                <Text
                  numberOfLines={1}
                  className="text-xs text-text-primary text-center"
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </AdditionCard>
  );
}
