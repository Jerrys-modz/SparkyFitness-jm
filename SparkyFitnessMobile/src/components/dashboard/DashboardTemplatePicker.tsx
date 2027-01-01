import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useCSSVariable } from 'uniwind';
import { dashboardCardDefinition } from '../../constants/dashboardCards';
import {
  DASHBOARD_TEMPLATES,
  dashboardTemplateCards,
  type DashboardTemplate,
} from '../../constants/dashboardTemplates';
import { useMobileFeatures } from '../../hooks/useMobileFeatures';
import type { DashboardPage } from '../../utils/dashboardLayout';
import Icon from '../Icon';
import { DashboardIcon } from './DashboardPageBar';
import DashboardSheet from './DashboardSheet';

/** Where a new page starts: empty, or as an editable copy of a template. */
export default function DashboardTemplatePicker({
  otherPages,
  onClose,
  onBlank,
  onSelect,
}: {
  otherPages: readonly DashboardPage[];
  onClose: () => void;
  onBlank: () => void;
  onSelect: (
    template: DashboardTemplate,
    cards: DashboardPage['cards']
  ) => void;
}) {
  const { t } = useTranslation();
  const { isEnabled } = useMobileFeatures();
  const accent = useCSSVariable('--color-text-link') as string;
  const templates = DASHBOARD_TEMPLATES.map((template) => ({
    template,
    cards: dashboardTemplateCards(template, isEnabled, otherPages),
  })).filter(({ cards }) => cards.length > 0);
  const categories = [
    [
      'general',
      t('dashboardPages.categoryGeneral', { defaultValue: 'General' }),
    ],
    [
      'activity',
      t('dashboardPages.categoryActivity', { defaultValue: 'Activity' }),
    ],
    [
      'nutrition',
      t('dashboardPages.categoryNutrition', { defaultValue: 'Nutrition' }),
    ],
    [
      'wellness',
      t('dashboardPages.categoryWellness', { defaultValue: 'Wellness' }),
    ],
  ];
  return (
    <DashboardSheet
      title={t('dashboardTemplates.title', { defaultValue: 'New page' })}
      full
      onClose={onClose}
    >
      <Pressable
        accessibilityRole="button"
        onPress={onBlank}
        className="flex-row items-center gap-3 rounded-xl bg-raised p-3"
      >
        <View className="h-10 w-10 items-center justify-center rounded-xl bg-accent-primary/15">
          <Icon name="add" size={22} color={accent} />
        </View>
        <View className="flex-1 gap-1">
          <Text className="font-semibold text-text-primary">
            {t('dashboardTemplates.blank', { defaultValue: 'Blank page' })}
          </Text>
          <Text className="text-sm text-text-secondary">
            {t('dashboardTemplates.blankSubtitle', {
              defaultValue: 'Choose every card yourself',
            })}
          </Text>
        </View>
      </Pressable>
      <Text className="text-sm text-text-secondary">
        {t('dashboardTemplates.hint', {
          defaultValue:
            'Or start from a template. You can change, move or remove any card afterwards.',
        })}
      </Text>
      {categories.map(([category, label]) => {
        const items = templates.filter(
          ({ template }) => template.category === category
        );
        if (!items.length) return null;
        return (
          <View key={category} className="gap-2">
            <Text
              accessibilityRole="header"
              className="font-semibold text-text-primary"
            >
              {label}
            </Text>
            {items.map(({ template, cards }) => (
              <Pressable
                key={template.id}
                testID={`dashboard-template-${template.id}`}
                accessibilityRole="button"
                onPress={() => onSelect(template, cards)}
                className="flex-row items-center gap-3 rounded-xl bg-raised p-3"
              >
                <View className="h-10 w-10 items-center justify-center rounded-xl bg-accent-primary/15">
                  <DashboardIcon icon={template.icon} color={accent} />
                </View>
                <View className="flex-1 gap-1">
                  <Text className="font-semibold text-text-primary">
                    {template.title(t)}
                  </Text>
                  <Text className="text-sm text-text-secondary">
                    {template.description(t)}
                  </Text>
                  <Text className="text-xs text-text-secondary">
                    {cards
                      .map(({ cardKey }) =>
                        dashboardCardDefinition(cardKey).title(t)
                      )
                      .join(' · ')}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        );
      })}
    </DashboardSheet>
  );
}
