import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import {
  compareRunCadence,
  type RunFormResult,
  type RunWatchNumbers,
} from '@workspace/shared';
import { formatLocalizedNumber } from '../../localization';
import { spmText, strideText } from '../../utils/cardioSessionStats';
import {
  bounceText,
  degreesText,
  footStrikeText,
  runFocusText,
} from '../../utils/runVideo';

interface Props {
  result: RunFormResult;
  watch: RunWatchNumbers | null;
  distanceUnit: 'km' | 'miles';
  lengthUnit: 'cm' | 'inches';
}

interface Row {
  key: string;
  label: string;
  video: string | null;
  watch: string | null;
}

/** What the video shows, next to what the watch measured on that run. */
export default function RunVideoResults({
  result,
  watch,
  distanceUnit,
  lengthUnit,
}: Props) {
  const { t } = useTranslation();
  const { landing, trunkLean, bounceCm } = result;
  const all: Row[] = [
    {
      key: 'cadence',
      label: t('runVideo.row.cadence', { defaultValue: 'Cadence' }),
      video: spmText(t, result.cadence),
      watch: watch?.cadence != null ? spmText(t, watch.cadence) : null,
    },
    {
      key: 'bounce',
      label: t('runVideo.row.bounce', { defaultValue: 'Bounce' }),
      video: bounceCm !== null ? bounceText(t, bounceCm, lengthUnit) : null,
      watch:
        watch?.bounceCm != null
          ? bounceText(t, watch.bounceCm, lengthUnit)
          : null,
    },
    {
      key: 'contact',
      label: t('runVideo.row.contact', { defaultValue: 'Ground contact' }),
      video: null,
      watch:
        watch?.groundContactMs != null
          ? t('runVideo.milliseconds', {
              defaultValue: '{{value}} ms',
              value: formatLocalizedNumber(Math.round(watch.groundContactMs)),
            })
          : null,
    },
    {
      key: 'stride',
      label: t('runVideo.row.stride', { defaultValue: 'Stride length' }),
      video: null,
      watch:
        watch?.strideLengthCm != null
          ? strideText(t, watch.strideLengthCm, distanceUnit)
          : null,
    },
    {
      key: 'shin',
      label: t('runVideo.row.shin', { defaultValue: 'Shin at landing' }),
      video: landing ? degreesText(t, landing.shinAngle) : null,
      watch: null,
    },
    {
      key: 'knee',
      label: t('runVideo.row.knee', { defaultValue: 'Knee bend at landing' }),
      video: landing ? degreesText(t, landing.kneeBend) : null,
      watch: null,
    },
    {
      key: 'strike',
      label: t('runVideo.row.strike', { defaultValue: 'Foot at landing' }),
      video: landing?.footStrike ? footStrikeText(t, landing.footStrike) : null,
      watch: null,
    },
    {
      key: 'lean',
      label: t('runVideo.row.lean', { defaultValue: 'Body lean' }),
      video: trunkLean !== null ? degreesText(t, trunkLean) : null,
      watch: null,
    },
  ];
  // Something not measured is left out, never shown as zero.
  const rows = all.filter((row) => row.video !== null || row.watch !== null);
  const match = compareRunCadence(result.cadence, watch?.cadence ?? null);
  const cell = 'text-text-primary text-sm font-semibold text-right w-24';

  return (
    <View className="gap-3">
      {result.cadencePlausible && (
        <View className="bg-surface rounded-xl p-4">
          <Text className="text-text-primary text-base font-bold">
            {t('runVideo.focus.title', { defaultValue: 'One thing to try' })}
          </Text>
          <Text className="text-text-secondary text-sm mt-1">
            {runFocusText(t, result)}
          </Text>
        </View>
      )}
      <View className="bg-surface rounded-xl p-4 gap-2">
        <View className="flex-row items-end">
          <Text className="text-text-secondary text-xs flex-1">
            {t('runVideo.strides', {
              count: result.strides,
              defaultValue: 'From {{count}} strides',
              defaultValue_one: 'From {{count}} stride',
              defaultValue_other: 'From {{count}} strides',
            })}
          </Text>
          <Text className="text-text-secondary text-xs text-right w-24">
            {t('runVideo.fromVideo', { defaultValue: 'Video' })}
          </Text>
          {watch && (
            <Text className="text-text-secondary text-xs text-right w-24">
              {t('runVideo.fromWatch', { defaultValue: 'Run average' })}
            </Text>
          )}
        </View>
        {rows.map((row) => (
          <View
            key={row.key}
            className="flex-row items-center"
            testID={`run-video-${row.key}`}
          >
            <Text className="text-text-primary text-sm flex-1">
              {row.label}
            </Text>
            <Text className={cell}>{row.video ?? '–'}</Text>
            {watch && <Text className={cell}>{row.watch ?? '–'}</Text>}
          </View>
        ))}
        {result.cadencePlausible && match === 'different' && (
          <Text className="text-text-secondary text-xs">
            {t('runVideo.cadenceDiffers', {
              defaultValue:
                'The cadence here differs from the run average. You may have run at another pace on camera, or picked another run.',
            })}
          </Text>
        )}
        {landing === null && (
          <Text className="text-text-secondary text-xs">
            {t('runVideo.tooFewPictures', {
              defaultValue:
                'This video could not show how your foot lands. Film in slow motion, or at 60 or more frames per second.',
            })}
          </Text>
        )}
        {bounceCm === null && (
          <Text className="text-text-secondary text-xs">
            {t('runVideo.needsHeight', {
              defaultValue:
                'Log your height in a check-in to see your bounce from the video.',
            })}
          </Text>
        )}
      </View>
    </View>
  );
}
