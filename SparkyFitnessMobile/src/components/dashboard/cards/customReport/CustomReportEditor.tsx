import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { useCustomReportList } from '../../../../hooks/useCustomReports';
import { trendRangeSegments } from '../../../../utils/trendRange';
import { SettingsRowGroup } from '../../../SettingsRow';
import type { DashboardEditorProps } from '../defineDashboardCard';
import { title, type Settings } from './index';

export default function CustomReportEditor({
  settings,
  onChange,
}: DashboardEditorProps<Settings>) {
  const { t } = useTranslation();
  const { reports } = useCustomReportList();
  const chosen = settings.reportId ?? reports[0]?.id;
  const choices = (
    caption: string,
    options: {
      key: string;
      label: string;
      checked: boolean;
      pick: () => void;
    }[]
  ) => (
    <View className="gap-2 px-4 py-3">
      <Text className="font-semibold text-text-primary">{caption}</Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={caption}
        className="flex-row flex-wrap gap-2"
      >
        {options.map(({ key, label, checked, pick }) => (
          <Pressable
            key={key}
            accessibilityRole="radio"
            accessibilityState={{ checked }}
            className={
              checked
                ? 'rounded-xl bg-accent-primary/20 px-3 py-2'
                : 'rounded-xl bg-control px-3 py-2'
            }
            onPress={pick}
          >
            <Text className="text-text-primary">{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
  return (
    <SettingsRowGroup>
      {reports.length ? (
        choices(
          title(t),
          reports.map(({ id, name }) => ({
            key: id,
            label: name,
            checked: id === chosen,
            pick: () => onChange({ ...settings, reportId: id }),
          }))
        )
      ) : (
        <Text className="px-4 py-3 text-text-secondary">
          {t('dashboardAdditions.noReports', {
            defaultValue: 'No saved reports yet',
          })}
        </Text>
      )}
      {choices(
        t('dashboardAdditions.period', { defaultValue: 'Period' }),
        trendRangeSegments(t).map(({ key, label }) => ({
          key,
          label,
          checked: key === settings.range,
          pick: () => onChange({ ...settings, range: key }),
        }))
      )}
    </SettingsRowGroup>
  );
}
