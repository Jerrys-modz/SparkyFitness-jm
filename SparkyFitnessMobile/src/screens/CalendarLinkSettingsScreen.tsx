import React, { useState } from 'react';
import { Alert, Linking, Platform, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Clipboard from '@react-native-clipboard/clipboard';
import Toast from 'react-native-toast-message';
import {
  CALENDAR_FEED_FUTURE_DAYS,
  CALENDAR_FEED_PAST_DAYS,
  calendarFeedIncludeSchema,
  googleCalendarLink,
  webcalLink,
  type CalendarFeed,
  type CalendarFeedInclude,
  type CalendarReader,
} from '@workspace/shared';

import { useActiveWorkoutBarPadding } from '../components/ActiveWorkoutBar';
import BottomSheetPicker from '../components/BottomSheetPicker';
import SettingsRow, { SettingsRowGroup } from '../components/SettingsRow';
import { NotSearchable } from '../components/SettingsTarget';
import StatusView from '../components/StatusView';
import { relativeTime } from '../components/social/socialText';
import Button from '../components/ui/Button';
import Switch from '../components/ui/Switch';
import {
  useCalendarFeed,
  useCalendarFeedActions,
} from '../hooks/useCalendarFeed';
import { useNowMs } from '../hooks/useDeviceClock';
import { useScreenHeader } from '../hooks/useScreenHeader';
import { useServerConnection } from '../hooks/useServerConnection';
import { useNativeIOSHeadersActive } from '../services/nativeTabBarPreference';
import type { RootStackScreenProps } from '../types/navigation';

type Props = RootStackScreenProps<'CalendarLinkSettings'>;

/**
 * The private address that shows planned workouts in the person's own
 * calendar. It is sent once, when it is made, so it is on screen until the
 * page is left. The phone's own prompt does the subscribing.
 */
const CalendarLinkSettingsScreen: React.FC<Props> = () => {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const barPadding = useActiveWorkoutBarPadding('stack');
  const usesNativeHeader = useNativeIOSHeadersActive();
  const now = useNowMs();
  const { isConnected } = useServerConnection();
  const { settings, isLoading, isError, serverTooOld, refetch } =
    useCalendarFeed(isConnected);
  const [url, setUrl] = useState<string | null>(null);
  const { create, update, remove } = useCalendarFeedActions(() =>
    Toast.show({
      type: 'error',
      text1: t('calendarLink.saveFailed', {
        defaultValue: 'Could not change your calendar link. Try again.',
      }),
    })
  );

  const title = t('calendarLink.title', { defaultValue: 'Calendar link' });
  const header = useScreenHeader({ title, left: { kind: 'back' } });
  const feed = settings?.feed ?? null;
  const busy = create.isPending || update.isPending || remove.isPending;

  const includeLabels: Record<CalendarFeedInclude, string> = {
    both: t('calendarLink.includeBoth', { defaultValue: 'Runs and lifts' }),
    runs: t('calendarLink.includeRuns', { defaultValue: 'Runs only' }),
    lifts: t('calendarLink.includeLifts', { defaultValue: 'Lifts only' }),
  };
  const readerLabels: Record<CalendarReader, string> = {
    google: 'Google',
    apple: 'Apple',
    outlook: 'Outlook',
    other: t('calendarLink.otherReader', { defaultValue: 'Another calendar' }),
  };

  const makeLink = () =>
    create.mutate({}, { onSuccess: (made) => setUrl(made.url) });

  const confirmReplace = () =>
    Alert.alert(
      t('calendarLink.replaceTitle', { defaultValue: 'Replace this link?' }),
      t('calendarLink.replaceBody', {
        defaultValue:
          'The old link stops working at once. Remove the old calendar from your calendar app and add the new link.',
      }),
      [
        {
          text: t('common.cancel', { defaultValue: 'Cancel' }),
          style: 'cancel',
        },
        {
          text: t('calendarLink.replace', { defaultValue: 'Replace link' }),
          style: 'destructive',
          onPress: makeLink,
        },
      ]
    );

  const confirmRemove = () =>
    Alert.alert(
      t('calendarLink.removeTitle', { defaultValue: 'Remove this link?' }),
      t('calendarLink.removeBody', {
        defaultValue:
          'The link stops working at once. Events already copied stay in your calendar app until you remove the calendar there.',
      }),
      [
        {
          text: t('common.cancel', { defaultValue: 'Cancel' }),
          style: 'cancel',
        },
        {
          text: t('calendarLink.remove', { defaultValue: 'Remove link' }),
          style: 'destructive',
          onPress: () =>
            remove.mutate(undefined, { onSuccess: () => setUrl(null) }),
        },
      ]
    );

  const copy = (link: string) => {
    Clipboard.setString(link);
    Toast.show({
      type: 'success',
      text1: t('calendarLink.copied', { defaultValue: 'Link copied' }),
    });
  };

  const open = (link: string) =>
    Linking.openURL(link).catch(() =>
      Toast.show({
        type: 'error',
        text1: t('calendarLink.openFailed', {
          defaultValue: 'No calendar app opened. Copy the link instead.',
        }),
      })
    );

  const lastRead = ({ last_read_at, last_read_by }: CalendarFeed) =>
    last_read_at
      ? t('calendarLink.lastRead', {
          defaultValue: 'Last read: {{reader}}, {{time}}',
          reader: readerLabels[last_read_by ?? 'other'],
          time: relativeTime(t, last_read_at, i18n.language, now),
        })
      : t('calendarLink.neverRead', {
          defaultValue: 'Last read: no calendar has read this link yet',
        });

  if (!settings) {
    return (
      <View className="flex-1 bg-background">
        {header}
        {serverTooOld ? (
          <StatusView
            title={t('calendarLink.updateServer', {
              defaultValue: 'Update your server to use a calendar link.',
            })}
          />
        ) : isLoading ? (
          <StatusView loading />
        ) : (
          <StatusView
            title={
              isError
                ? t('calendarLink.loadFailed', {
                    defaultValue: 'Could not load your calendar link.',
                  })
                : t('calendarLink.offline', {
                    defaultValue: 'Connect to your server to see this.',
                  })
            }
            action={{
              label: t('common.retry', { defaultValue: 'Retry' }),
              onPress: () => void refetch(),
            }}
          />
        )}
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      {header}
      <ScrollView
        contentContainerStyle={{
          padding: 16,
          paddingBottom: insets.bottom + 80 + barPadding,
        }}
        contentInsetAdjustmentBehavior={
          usesNativeHeader ? 'automatic' : 'never'
        }
      >
        <Text className="text-text-secondary text-sm mb-4">
          {t('calendarLink.intro', {
            defaultValue:
              'A private link you add to your calendar once. It shows your planned workouts as all-day events, from {{past}} days back to {{future}} days ahead. Changes in your calendar never change your plan.',
            past: CALENDAR_FEED_PAST_DAYS,
            future: CALENDAR_FEED_FUTURE_DAYS,
          })}
        </Text>
        <View className="bg-surface rounded-xl p-4 mb-4 shadow-sm">
          <Text className="text-text-primary text-sm">
            {settings.private_address
              ? t('calendarLink.privateAddress', {
                  defaultValue:
                    'This server has a home network address, so Google and Outlook on the web can never read the link. Apple Calendar can, while the device is on the same network as the server.',
                })
              : t('calendarLink.publicAddress', {
                  defaultValue:
                    'Google and Outlook read the link from their own servers, so it works with them only if this server can be reached from the internet. Google can take a day to show a change.',
                })}
          </Text>
        </View>

        {!feed ? (
          <Button onPress={makeLink} loading={busy} disabled={busy}>
            {t('calendarLink.create', { defaultValue: 'Create link' })}
          </Button>
        ) : (
          <>
            {url ? (
              <View className="bg-surface rounded-xl p-4 mb-4 shadow-sm gap-3">
                <Text className="text-text-primary text-base font-semibold">
                  {t('calendarLink.yourLink', { defaultValue: 'Your link' })}
                </Text>
                <Text selectable className="text-text-primary text-sm">
                  {url}
                </Text>
                <Text className="text-text-secondary text-sm">
                  {t('calendarLink.shownOnce', {
                    defaultValue:
                      'Add it now: it is not shown again after you leave this page. Anyone who has it can see these workouts, so keep it to yourself.',
                  })}
                </Text>
                {Platform.OS === 'ios' && (
                  <Button onPress={() => void open(webcalLink(url))}>
                    {t('calendarLink.addToApple', {
                      defaultValue: 'Add to Apple Calendar',
                    })}
                  </Button>
                )}
                {!settings.private_address && (
                  <>
                    <Button
                      variant="secondary"
                      onPress={() => void open(googleCalendarLink(url))}
                    >
                      {t('calendarLink.addToGoogle', {
                        defaultValue: 'Add to Google',
                      })}
                    </Button>
                    <Text className="text-text-secondary text-sm">
                      {t('calendarLink.googleHint', {
                        defaultValue:
                          'If the Google Calendar app opens and asks nothing, copy the link and add it at calendar.google.com on a computer, under Other calendars, From URL.',
                      })}
                    </Text>
                  </>
                )}
                <Button variant="secondary" onPress={() => copy(url)}>
                  {t('calendarLink.copy', { defaultValue: 'Copy' })}
                </Button>
              </View>
            ) : (
              <Text className="text-text-primary text-sm mb-4">
                {t('calendarLink.active', {
                  defaultValue:
                    'Your link is on. It was shown once, when it was made. To add it to another calendar, replace it and add the new one everywhere.',
                })}
              </Text>
            )}

            <NotSearchable reason="drawn only while there is a calendar link">
              <SettingsRowGroup>
                <View className="p-4 gap-2">
                  <Text className="text-text-primary text-base">
                    {t('calendarLink.include', {
                      defaultValue: 'Show in the calendar',
                    })}
                  </Text>
                  <BottomSheetPicker
                    title={t('calendarLink.include', {
                      defaultValue: 'Show in the calendar',
                    })}
                    value={feed.include}
                    options={calendarFeedIncludeSchema.options.map((value) => ({
                      value,
                      label: includeLabels[value],
                    }))}
                    onSelect={(include) => update.mutate({ include })}
                  />
                </View>
                <SettingsRow
                  title={t('calendarLink.hideDetails', {
                    defaultValue: 'Hide details',
                  })}
                  subtitle={t('calendarLink.hideDetailsHelp', {
                    defaultValue:
                      'Every event says only "Workout", with no steps or exercises.',
                  })}
                  subtitleNumberOfLines={0}
                  rightAccessory={
                    <Switch
                      accessibilityLabel={t('calendarLink.hideDetails', {
                        defaultValue: 'Hide details',
                      })}
                      value={feed.hide_details}
                      disabled={busy}
                      onValueChange={(hide_details) =>
                        update.mutate({ hide_details })
                      }
                    />
                  }
                />
              </SettingsRowGroup>
            </NotSearchable>

            <Text className="text-text-secondary text-sm mb-4">
              {lastRead(feed)}
            </Text>
            <View className="gap-3">
              <Button
                variant="secondary"
                disabled={busy}
                onPress={confirmReplace}
              >
                {t('calendarLink.replace', { defaultValue: 'Replace link' })}
              </Button>
              <Button
                variant="destructive"
                disabled={busy}
                onPress={confirmRemove}
              >
                {t('calendarLink.remove', { defaultValue: 'Remove link' })}
              </Button>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
};

export default CalendarLinkSettingsScreen;
