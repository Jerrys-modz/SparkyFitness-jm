import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { useCustomReportList } from '../../../../hooks/useCustomReports';
import CustomReportTrendPage from '../../../reports/CustomReportTrendPage';
import { CardAction, CardStatus } from '../AdditionCard';
import type {
  DashboardCardProps,
  DashboardNavigation,
} from '../defineDashboardCard';
import { title, type Settings } from './index';

/**
 * A saved report at full width, drawn as on a Health Trends page. Until one is
 * chosen in the card's settings it shows the first.
 */
export default function CustomReportCard({
  settings,
}: DashboardCardProps<Settings>) {
  const { t } = useTranslation();
  const navigation = useNavigation<DashboardNavigation>();
  const { reports, isLoading, isError, serverTooOld } = useCustomReportList();
  const report =
    settings.reportId === null
      ? reports[0]
      : reports.find(({ id }) => id === settings.reportId);
  const open = () => navigation.navigate('CustomReports');
  if (report) {
    return <CustomReportTrendPage report={report} range={settings.range} />;
  }
  return (
    <View className="bg-surface rounded-xl p-4 my-2 shadow-sm">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title(t)}
        onPress={open}
      >
        <Text className="text-lg font-semibold text-text-primary">
          {title(t)}
        </Text>
      </Pressable>
      <View className="h-24">
        <CardStatus
          label={
            serverTooOld
              ? t('customReports.serverTooOld', {
                  defaultValue:
                    'Your server is too old for custom charts. Update it to use them here.',
                })
              : reports.length
                ? t('dashboardAdditions.reportGone', {
                    defaultValue:
                      'This report was deleted. Choose another in the card settings.',
                  })
                : t('dashboardAdditions.noReports', {
                    defaultValue: 'No saved reports yet',
                  })
          }
          loading={isLoading}
          error={isError}
        >
          {serverTooOld || isError ? null : (
            <CardAction
              label={t('dashboardAdditions.openReports', {
                defaultValue: 'Open custom reports',
              })}
              onPress={open}
            />
          )}
        </CardStatus>
      </View>
    </View>
  );
}
