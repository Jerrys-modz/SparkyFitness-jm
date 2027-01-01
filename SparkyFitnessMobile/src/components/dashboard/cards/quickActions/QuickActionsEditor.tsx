import { isShownByFeature } from '@workspace/shared';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native';
import {
  APP_ICON_SHORTCUT_IDS,
  APP_ICON_SHORTCUTS,
  resolveAppIconShortcutLabel,
} from '../../../../constants/appIconShortcuts';
import { useMobileFeatures } from '../../../../hooks/useMobileFeatures';
import SettingsRow, { SettingsRowGroup } from '../../../SettingsRow';
import Switch from '../../../ui/Switch';
import { additionLabels } from '../additionLabels';
import type { DashboardEditorProps } from '../defineDashboardCard';
import { MAX_ACTIONS, type Settings } from './index';

/** Buttons appear in the order they are turned on. */
export default function QuickActionsEditor({
  settings,
  onChange,
}: DashboardEditorProps<Settings>) {
  const { t } = useTranslation();
  const { isEnabled } = useMobileFeatures();
  const { actions } = settings;
  const showTitle = additionLabels.showTitle(t);
  const offered = APP_ICON_SHORTCUT_IDS.filter((id) =>
    isShownByFeature(APP_ICON_SHORTCUTS[id].feature, isEnabled)
  );
  return (
    <>
      <SettingsRowGroup>
        <SettingsRow
          title={showTitle}
          rightAccessory={
            <Switch
              accessibilityLabel={showTitle}
              value={settings.showTitle}
              onValueChange={(next) =>
                onChange({ ...settings, showTitle: next })
              }
            />
          }
        />
      </SettingsRowGroup>
      <Text className="text-sm text-text-secondary">
        {t('dashboardAdditions.actionsHint', {
          defaultValue:
            'Choose 1 to {{max}} buttons. They appear in the order you turn them on.',
          max: MAX_ACTIONS,
        })}
      </Text>
      <SettingsRowGroup>
        {offered.map((id) => {
          const label = resolveAppIconShortcutLabel(id, t);
          const on = actions.includes(id);
          return (
            <SettingsRow
              key={id}
              title={label}
              rightAccessory={
                <Switch
                  accessibilityLabel={label}
                  value={on}
                  disabled={
                    on ? actions.length === 1 : actions.length >= MAX_ACTIONS
                  }
                  onValueChange={(next) =>
                    onChange({
                      ...settings,
                      actions: next
                        ? [...actions, id]
                        : actions.filter((action) => action !== id),
                    })
                  }
                />
              }
            />
          );
        })}
      </SettingsRowGroup>
    </>
  );
}
