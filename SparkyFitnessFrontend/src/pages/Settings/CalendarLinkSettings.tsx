import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays } from 'lucide-react';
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
import {
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import ConfirmationDialog from '@/components/ui/ConfirmationDialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  useCalendarFeed,
  useCalendarFeedActions,
} from '@/hooks/Settings/useCalendarFeed';
import { settingsSectionElementId } from '@/hooks/Settings/useOpenSettingsSections';
import { useToast } from '@/hooks/use-toast';
import { relativeTime } from '@/pages/Social/socialCopy';

/**
 * Settings > Developer & Integrations > Calendar link: a private address that
 * shows planned workouts in the person's own calendar. Owner-only. The address
 * is sent once, when it is made, so it is on screen until the page is left.
 */
export const CalendarLinkSettings = () => {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const { data, isError, refetch } = useCalendarFeed(true);
  const { create, update, remove } = useCalendarFeedActions();
  const [url, setUrl] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<'replace' | 'remove' | null>(
    null
  );

  const feed = data?.feed ?? null;
  const busy = create.isPending || update.isPending || remove.isPending;

  const includeLabels: Record<CalendarFeedInclude, string> = {
    both: t('settings.calendarLink.includeBoth', 'Runs and lifts'),
    runs: t('settings.calendarLink.includeRuns', 'Runs only'),
    lifts: t('settings.calendarLink.includeLifts', 'Lifts only'),
  };
  const readerLabels: Record<CalendarReader, string> = {
    google: 'Google',
    apple: 'Apple',
    outlook: 'Outlook',
    other: t('settings.calendarLink.otherReader', 'Another calendar'),
  };

  const makeLink = () =>
    create.mutate({}, { onSuccess: (made) => setUrl(made.url) });

  const confirm = () => {
    if (confirming === 'replace') makeLink();
    else remove.mutate(undefined, { onSuccess: () => setUrl(null) });
    setConfirming(null);
  };

  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      toast({ title: t('settings.calendarLink.copied', 'Link copied') });
    } catch {
      // No clipboard without HTTPS; the field can still be selected.
      toast({
        title: t(
          'settings.calendarLink.copyFailed',
          'Could not copy. Select the link and copy it by hand.'
        ),
        variant: 'destructive',
      });
    }
  };

  const lastRead = ({ last_read_at, last_read_by }: CalendarFeed) =>
    last_read_at
      ? t('settings.calendarLink.lastRead', {
          reader: readerLabels[last_read_by ?? 'other'],
          time: relativeTime(last_read_at, i18n.language),
          defaultValue: 'Last read: {{reader}}, {{time}}',
        })
      : t(
          'settings.calendarLink.neverRead',
          'Last read: no calendar has read this link yet'
        );

  return (
    <AccordionItem
      value="calendar-link"
      id={settingsSectionElementId('calendar-link')}
      className="border rounded-lg mb-4 scroll-mt-4"
    >
      <AccordionTrigger
        className="flex items-center gap-2 p-4 hover:no-underline"
        description={t(
          'settings.calendarLink.description',
          'See your planned workouts in Google, Apple or Outlook calendar'
        )}
      >
        <CalendarDays className="h-5 w-5" />
        {t('settings.calendarLink.title', 'Calendar link')}
      </AccordionTrigger>
      <AccordionContent className="space-y-4 p-4 pt-0 text-sm">
        <p className="text-muted-foreground">
          {t('settings.calendarLink.intro', {
            past: CALENDAR_FEED_PAST_DAYS,
            future: CALENDAR_FEED_FUTURE_DAYS,
            defaultValue:
              'A private link you add to your calendar once. It shows your planned workouts as all-day events, from {{past}} days back to {{future}} days ahead. Changes in your calendar never change your plan.',
          })}
        </p>
        <Alert>
          <AlertDescription>
            {data?.private_address
              ? t(
                  'settings.calendarLink.privateAddress',
                  'This server has a home network address, so Google and Outlook on the web can never read the link. Apple Calendar can, while the device is on the same network as the server.'
                )
              : t(
                  'settings.calendarLink.publicAddress',
                  'Google and Outlook read the link from their own servers, so it works with them only if this server can be reached from the internet. Google can take a day to show a change.'
                )}
          </AlertDescription>
        </Alert>

        {isError && (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-destructive">
              {t(
                'settings.calendarLink.loadFailed',
                'Could not load your calendar link.'
              )}
            </p>
            <Button size="sm" variant="outline" onClick={() => refetch()}>
              {t('common.retry', 'Retry')}
            </Button>
          </div>
        )}

        {data && !feed && (
          <Button onClick={makeLink} disabled={busy}>
            {t('settings.calendarLink.create', 'Create link')}
          </Button>
        )}

        {feed && (
          <>
            {url ? (
              <div className="space-y-2 rounded-md border p-3">
                <Label htmlFor="calendar-link-url">
                  {t('settings.calendarLink.yourLink', 'Your link')}
                </Label>
                <Input
                  id="calendar-link-url"
                  value={url}
                  readOnly
                  onFocus={(event) => event.target.select()}
                  className="font-mono text-xs"
                />
                <p className="text-muted-foreground">
                  {t(
                    'settings.calendarLink.shownOnce',
                    'Add it now: it is not shown again after you leave this page. Anyone who has it can see these workouts, so keep it to yourself.'
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => copy(url)}>
                    {t('settings.calendarLink.copy', 'Copy')}
                  </Button>
                  {!data?.private_address && (
                    <Button size="sm" variant="outline" asChild>
                      <a
                        href={googleCalendarLink(url)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {t(
                          'settings.calendarLink.addToGoogle',
                          'Add to Google'
                        )}
                      </a>
                    </Button>
                  )}
                  <Button size="sm" variant="outline" asChild>
                    <a href={webcalLink(url)}>
                      {t(
                        'settings.calendarLink.addToApple',
                        'Add to Apple Calendar'
                      )}
                    </a>
                  </Button>
                </div>
              </div>
            ) : (
              <p>
                {t(
                  'settings.calendarLink.active',
                  'Your link is on. It was shown once, when it was made. To add it to another calendar, replace it and add the new one everywhere.'
                )}
              </p>
            )}

            <div className="space-y-2">
              <Label htmlFor="calendar-link-include">
                {t('settings.calendarLink.include', 'Show in the calendar')}
              </Label>
              <Select
                value={feed.include}
                disabled={busy}
                onValueChange={(value) =>
                  update.mutate({
                    include: calendarFeedIncludeSchema.parse(value),
                  })
                }
              >
                <SelectTrigger
                  id="calendar-link-include"
                  className="w-full sm:w-64"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {calendarFeedIncludeSchema.options.map((option) => (
                    <SelectItem key={option} value={option}>
                      {includeLabels[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <Label htmlFor="calendar-link-hide-details">
                  {t('settings.calendarLink.hideDetails', 'Hide details')}
                </Label>
                <p className="text-muted-foreground">
                  {t(
                    'settings.calendarLink.hideDetailsHelp',
                    'Every event says only "Workout", with no steps or exercises.'
                  )}
                </p>
              </div>
              <Switch
                id="calendar-link-hide-details"
                checked={feed.hide_details}
                disabled={busy}
                onCheckedChange={(hide_details) =>
                  update.mutate({ hide_details })
                }
              />
            </div>

            <p className="text-muted-foreground">{lastRead(feed)}</p>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setConfirming('replace')}
              >
                {t('settings.calendarLink.replace', 'Replace link')}
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={busy}
                onClick={() => setConfirming('remove')}
              >
                {t('settings.calendarLink.remove', 'Remove link')}
              </Button>
            </div>
          </>
        )}

        <ConfirmationDialog
          open={confirming !== null}
          onOpenChange={(open) => !open && setConfirming(null)}
          onConfirm={confirm}
          variant="destructive"
          title={
            confirming === 'replace'
              ? t('settings.calendarLink.replaceTitle', 'Replace this link?')
              : t('settings.calendarLink.removeTitle', 'Remove this link?')
          }
          description={
            confirming === 'replace'
              ? t(
                  'settings.calendarLink.replaceBody',
                  'The old link stops working at once. Remove the old calendar from your calendar app and add the new link.'
                )
              : t(
                  'settings.calendarLink.removeBody',
                  'The link stops working at once. Events already copied stay in your calendar app until you remove the calendar there.'
                )
          }
          confirmLabel={
            confirming === 'replace'
              ? t('settings.calendarLink.replace', 'Replace link')
              : t('settings.calendarLink.remove', 'Remove link')
          }
        />
      </AccordionContent>
    </AccordionItem>
  );
};
