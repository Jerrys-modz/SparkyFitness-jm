import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Text, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import {
  WIDGET_ACTIONS,
  WIDGET_CHANGE_PERIODS,
  WIDGET_FAMILY_MAX_ACTIONS,
  WIDGET_FAMILY_STYLES,
  WIDGET_NAME_MAX_LENGTH,
  isWidgetReportSource,
  widgetMaxMetrics,
  type WidgetChangePeriod,
} from '@workspace/shared';

import FormInput from '../components/FormInput';
import { FooterSaveBar } from '../components/FormScreenChrome';
import SettingsRow, { SettingsRowGroup } from '../components/SettingsRow';
import Switch from '../components/ui/Switch';
import WidgetBackgroundField from '../components/widgets/WidgetBackgroundField';
import WidgetColorField from '../components/widgets/WidgetColorField';
import {
  WidgetChip,
  WidgetHelp,
  WidgetSectionTitle,
} from '../components/widgets/WidgetFormParts';
import WidgetPartFields from '../components/widgets/WidgetPartFields';
import WidgetPreview from '../components/widgets/WidgetPreview';
import WidgetSectionsField from '../components/widgets/WidgetSectionsField';
import {
  widgetFamiliesFor,
  widgetTemplatesFor,
} from '../constants/widgetBuilder';
import { useCustomReportList } from '../hooks/useCustomReports';
import { useCustomReportSources } from '../hooks/useCustomReportSources';
import { useScreenHeader } from '../hooks/useScreenHeader';
import { useNativeIOSHeadersActive } from '../services/nativeTabBarPreference';
import { useWidgetLayoutStore } from '../stores/widgetLayoutStore';
import type { RootStackScreenProps } from '../types/navigation';
import {
  applyWidgetTemplate,
  draftFromLayout,
  draftIsValid,
  draftToInput,
  emptyWidgetDraft,
  reconcileWidgetDraft,
  setDraftFamily,
  toggleDraftAction,
  widgetActionLabels,
  widgetFamilyLabels,
  widgetStyleLabels,
  widgetTemplateLabels,
  type WidgetDraft,
} from '../utils/widgetBuilder';

type WidgetEditorScreenProps = RootStackScreenProps<'WidgetEditor'>;

/**
 * Builds or edits one widget: a size, a style, up to a few numbers and a
 * color, with a live preview. Saving writes the layout to the device-local
 * store; `useWidgetSync` then mirrors it to the app group, and the person
 * places the "Custom widget" on the Home Screen or Lock Screen and picks this
 * layout in Edit Widget.
 */
const WidgetEditorScreen: React.FC<WidgetEditorScreenProps> = ({
  navigation,
  route,
}) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const usesNativeHeader = useNativeIOSHeadersActive();

  const layoutId = route.params?.layoutId;
  const layouts = useWidgetLayoutStore((state) => state.layouts);
  const addLayout = useWidgetLayoutStore((state) => state.addLayout);
  const updateLayout = useWidgetLayoutStore((state) => state.updateLayout);
  const existing = useMemo(
    () => layouts.find((l) => l.id === layoutId),
    [layouts, layoutId]
  );
  const isEditing = layoutId !== undefined;

  const [draft, setDraft] = useState<WidgetDraft>(() =>
    existing ? draftFromLayout(existing) : emptyWidgetDraft()
  );

  const familyLabels = widgetFamilyLabels(t);
  const styleLabels = widgetStyleLabels(t);
  const templateLabels = widgetTemplateLabels(t);
  const actionLabels = widgetActionLabels(t);
  const changeLabels: Record<WidgetChangePeriod, string> = {
    week: t('widgets.editor.changeWeek', { defaultValue: 'Last week' }),
    month: t('widgets.editor.changeMonth', { defaultValue: 'Last month' }),
  };

  // Everything a custom report can plot can be a number too, except what
  // reads as a yes or no.
  const { sections, labelOf } = useCustomReportSources();
  const reportSections = useMemo(
    () =>
      sections
        .map((section) => ({
          ...section,
          options: section.options.filter((o) => isWidgetReportSource(o.value)),
        }))
        .filter((section) => section.options.length > 0),
    [sections]
  );

  const { reports } = useCustomReportList();
  const isLock = draft.family.startsWith('lock');
  const maxActions = WIDGET_FAMILY_MAX_ACTIONS[draft.family];

  const save = () => {
    if (!draftIsValid(draft)) {
      Toast.show({
        type: 'error',
        text1: t('widgets.editor.nameRequired', {
          defaultValue: 'Name your widget',
        }),
        text2: t('widgets.editor.nameRequiredHelp', {
          defaultValue: 'It is how you find it when you place the widget.',
        }),
      });
      return;
    }
    const input = draftToInput(draft);
    if (isEditing && layoutId) {
      updateLayout(layoutId, input);
    } else if (addLayout(input) === null) {
      Toast.show({
        type: 'error',
        text1: t('widgets.editor.limitReached', {
          defaultValue: 'You have reached the widget limit',
        }),
        text2: t('widgets.editor.limitReachedHelp', {
          defaultValue: 'Delete one you no longer use to make room.',
        }),
      });
      return;
    }
    Toast.show({
      type: 'success',
      text1: t('widgets.editor.saved', { defaultValue: 'Widget saved' }),
      text2:
        Platform.OS === 'ios'
          ? t('widgets.editor.savedHint', {
              defaultValue:
                'Add "Custom widget" to your screen, then choose this one in Edit Widget.',
            })
          : t('widgets.editor.savedHintAndroid', {
              defaultValue:
                'Add "Custom widget" to your home screen and choose this one.',
            }),
    });
    navigation.goBack();
  };

  const header = useScreenHeader({
    title: isEditing
      ? t('widgets.editor.editTitle', { defaultValue: 'Edit widget' })
      : t('widgets.editor.createTitle', { defaultValue: 'New widget' }),
    left: { kind: 'back' },
    right: { kind: 'primary', placement: 'native-only', onPress: save },
  });

  const update = (changes: Partial<WidgetDraft>) =>
    setDraft((current) => reconcileWidgetDraft({ ...current, ...changes }));

  return (
    <View className="flex-1 bg-background">
      {header}
      <KeyboardAwareScrollView
        contentContainerStyle={{
          padding: 16,
          paddingBottom: insets.bottom + 96,
        }}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior={
          usesNativeHeader ? 'automatic' : 'never'
        }
      >
        <WidgetPreview draft={draft} reports={reports} />
        <Text className="text-xs text-text-muted text-center mt-2">
          {t('widgets.editor.previewNote', {
            defaultValue:
              'A preview with sample numbers. Your real widget uses your data.',
          })}
        </Text>

        {!isEditing ? (
          <>
            <WidgetSectionTitle>
              {t('widgets.editor.template', {
                defaultValue: 'Start from a template',
              })}
            </WidgetSectionTitle>
            <View className="flex-row flex-wrap gap-2">
              {widgetTemplatesFor(Platform.OS).map((template) => (
                <WidgetChip
                  key={template.key}
                  label={templateLabels[template.key]}
                  selected={false}
                  onPress={() =>
                    setDraft((current) =>
                      applyWidgetTemplate(
                        current,
                        template,
                        templateLabels[template.key]
                      )
                    )
                  }
                />
              ))}
            </View>
          </>
        ) : null}

        <WidgetSectionTitle>
          {t('widgets.editor.name', { defaultValue: 'Name' })}
        </WidgetSectionTitle>
        <FormInput
          value={draft.name}
          maxLength={WIDGET_NAME_MAX_LENGTH}
          placeholder={t('widgets.editor.namePlaceholder', {
            defaultValue: 'e.g. Morning macros',
          })}
          onChangeText={(name) => update({ name })}
        />

        <WidgetSectionTitle>
          {t('widgets.editor.size', { defaultValue: 'Designed for' })}
        </WidgetSectionTitle>
        <Text className="text-xs text-text-muted mb-2">
          {t('widgets.editor.sizeHelp', {
            defaultValue:
              'You pick the size when you add the widget, and it adapts. This sets the preview, the styles offered and how many numbers fit.',
          })}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {widgetFamiliesFor(Platform.OS, draft.family).map((family) => (
            <WidgetChip
              key={family}
              label={familyLabels[family]}
              selected={draft.family === family}
              onPress={() =>
                setDraft((current) => setDraftFamily(current, family))
              }
            />
          ))}
        </View>

        <WidgetSectionTitle>
          {t('widgets.editor.style', { defaultValue: 'Style' })}
        </WidgetSectionTitle>
        <View className="flex-row flex-wrap gap-2">
          {WIDGET_FAMILY_STYLES[draft.family].map((style) => (
            <WidgetChip
              key={style}
              label={styleLabels[style]}
              selected={draft.style === style}
              onPress={() => update({ style })}
            />
          ))}
        </View>

        {draft.style === 'mixed' ? (
          <WidgetSectionsField
            draft={draft}
            reports={reports}
            reportSections={reportSections}
            labelOf={labelOf}
            onChange={setDraft}
          />
        ) : (
          <WidgetPartFields
            part={draft}
            max={widgetMaxMetrics(
              draft.family,
              draft.style,
              draft.actions.length > 0
            )}
            reports={reports}
            reportSections={reportSections}
            labelOf={labelOf}
            onChange={(change) =>
              setDraft((current) =>
                reconcileWidgetDraft({ ...current, ...change(current) })
              )
            }
          />
        )}

        {maxActions > 0 ? (
          <>
            <WidgetSectionTitle>
              {t('widgets.editor.actions', { defaultValue: 'Buttons' })}
            </WidgetSectionTitle>
            <WidgetHelp>
              {t('widgets.editor.actionsHelp', {
                defaultValue:
                  'Pick up to {{max}}. The food buttons open the app; the others work from the widget. A button is hidden while it has nothing to do.',
                max: maxActions,
              })}
            </WidgetHelp>
            <View className="flex-row flex-wrap gap-2">
              {WIDGET_ACTIONS.map((action) => {
                const selected = draft.actions.includes(action);
                return (
                  <WidgetChip
                    key={action}
                    label={actionLabels[action]}
                    selected={selected}
                    disabled={!selected && draft.actions.length >= maxActions}
                    onPress={() =>
                      setDraft((current) => toggleDraftAction(current, action))
                    }
                  />
                );
              })}
            </View>
          </>
        ) : null}

        {draft.family !== 'lockCircular' && draft.family !== 'lockInline' ? (
          <>
            <WidgetSectionTitle>
              {t('widgets.editor.change', {
                defaultValue: 'Compare with',
              })}
            </WidgetSectionTitle>
            <WidgetHelp>
              {t('widgets.editor.changeHelp', {
                defaultValue:
                  'Shows how much a number went up or down. Daily numbers compare averages of full days, so today is not counted.',
              })}
            </WidgetHelp>
            <View className="flex-row flex-wrap gap-2">
              <WidgetChip
                label={t('widgets.editor.changeOff', {
                  defaultValue: 'Nothing',
                })}
                selected={!draft.change}
                onPress={() => update({ change: undefined })}
              />
              {WIDGET_CHANGE_PERIODS.map((change) => (
                <WidgetChip
                  key={change}
                  label={changeLabels[change]}
                  selected={draft.change === change}
                  onPress={() => update({ change })}
                />
              ))}
            </View>
          </>
        ) : null}

        <WidgetSectionTitle>
          {t('widgets.editor.color', { defaultValue: 'Color' })}
        </WidgetSectionTitle>
        <WidgetColorField
          value={draft.accent}
          label={t('widgets.editor.color', { defaultValue: 'Color' })}
          onChange={(accent) => update({ accent })}
        />

        {!isLock ? (
          <WidgetBackgroundField
            value={draft.background}
            onChange={(background) => update({ background })}
          />
        ) : null}

        {!isLock || draft.family === 'small' ? (
          <View className="mt-5">
            <SettingsRowGroup>
              {!isLock ? (
                <SettingsRow
                  title={t('widgets.editor.showTitle', {
                    defaultValue: 'Show name',
                  })}
                  rightAccessory={
                    <Switch
                      accessibilityLabel={t('widgets.editor.showTitle', {
                        defaultValue: 'Show name',
                      })}
                      value={draft.showTitle}
                      onValueChange={(showTitle) => update({ showTitle })}
                    />
                  }
                />
              ) : null}
              {draft.family === 'small' && Platform.OS === 'ios' ? (
                <SettingsRow
                  title={t('widgets.editor.standBy', {
                    defaultValue: 'Easy to read in StandBy',
                  })}
                  subtitle={t('widgets.editor.standByHelp', {
                    defaultValue:
                      'Larger numbers and no name, for a charging iPhone on its side.',
                  })}
                  rightAccessory={
                    <Switch
                      accessibilityLabel={t('widgets.editor.standBy', {
                        defaultValue: 'Easy to read in StandBy',
                      })}
                      value={draft.standByFriendly}
                      onValueChange={(standByFriendly) =>
                        update({ standByFriendly })
                      }
                    />
                  }
                />
              ) : null}
            </SettingsRowGroup>
          </View>
        ) : null}
      </KeyboardAwareScrollView>
      {!usesNativeHeader ? <FooterSaveBar onPress={save} /> : null}
    </View>
  );
};

export default WidgetEditorScreen;
