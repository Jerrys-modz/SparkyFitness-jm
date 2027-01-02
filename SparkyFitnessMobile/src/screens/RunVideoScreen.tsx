import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import {
  RUN_VIDEO_SLOWDOWNS,
  analyzeRunningForm,
  guessRunVideoSlowdown,
  type PoseFrame,
  type RunVideoSlowdown,
} from '@workspace/shared';

import { poseTracking, toPoseFrame } from '../../modules/pose-tracking';
import { useActiveWorkoutBarPadding } from '../components/ActiveWorkoutBar';
import SegmentedControl from '../components/SegmentedControl';
import RunVideoPlayer from '../components/runningForm/RunVideoPlayer';
import RunVideoResults from '../components/runningForm/RunVideoResults';
import Button from '../components/ui/Button';
import { useBodyHeightCm } from '../hooks/useBodyHeightCm';
import { usePreferences } from '../hooks/usePreferences';
import { useRunWatchNumbers } from '../hooks/useRunWatchNumbers';
import { useScreenHeader } from '../hooks/useScreenHeader';
import { formatLocalizedNumber } from '../localization';
import { addLog } from '../services/LogService';
import { deleteVideoCopy } from '../services/repRecordingHolder';
import { formatShortDate } from '../utils/dateUtils';
import { getFormSafetyNoticeCopy } from '../utils/formFeedbackCopy';
import {
  RUN_VIDEO_MAX_FPS,
  RUN_VIDEO_MAX_FRAMES,
  runVideoProblemText,
  slowdownText,
} from '../utils/runVideo';

interface ReadVideo {
  uri: string;
  frames: PoseFrame[];
  aspectRatio: number;
}

const NO_RUN = 'none';

/** Running form from a side-on video, next to what the watch measured. */
export default function RunVideoScreen() {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const barPadding = useActiveWorkoutBarPadding('stack');
  const { width } = useWindowDimensions();
  const heightCm = useBodyHeightCm();
  const { preferences } = usePreferences();
  const lengthUnit =
    preferences?.default_measurement_unit === 'inches' ? 'inches' : 'cm';
  const {
    runs,
    runId,
    setRunId,
    watch,
    distanceUnit,
    nothingMeasured,
    isError,
  } = useRunWatchNumbers();
  const [video, setVideo] = useState<ReadVideo | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [pickedSpeed, setPickedSpeed] = useState<RunVideoSlowdown | null>(null);
  const left = useRef(false);
  const copyUri = useRef<string | undefined>(undefined);

  useEffect(() => {
    left.current = false;
    const subscription = poseTracking?.addListener(
      'onProgress',
      ({ done, total }) => setProgress(total > 0 ? done / total : 0)
    );
    return () => {
      left.current = true;
      subscription?.remove();
      poseTracking?.cancelAnalysis();
      deleteVideoCopy(copyUri.current);
    };
  }, []);

  const asPlayed = useMemo(
    () =>
      video
        ? analyzeRunningForm(video.frames, { aspectRatio: video.aspectRatio })
        : null,
    [video]
  );
  // Until one is picked, the speed that makes the cadence a running one.
  const slowdown =
    pickedSpeed ??
    (asPlayed?.ok
      ? guessRunVideoSlowdown(asPlayed.result.cadence, watch?.cadence)
      : 1);
  const analysis = useMemo(
    () =>
      video
        ? analyzeRunningForm(video.frames, {
            aspectRatio: video.aspectRatio,
            slowdown,
            heightCm,
          })
        : null,
    [video, slowdown, heightCm]
  );

  const pickVideo = async () => {
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      // The original, so a 120 or 240 picture video is not converted to 30.
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
    });
    const uri = picked.canceled ? null : picked.assets[0]?.uri;
    if (!uri || !poseTracking?.analyzeRunVideo) return;
    setFailed(false);
    setProgress(0);
    let kept = false;
    try {
      const read = await poseTracking.analyzeRunVideo(
        uri,
        RUN_VIDEO_MAX_FPS,
        RUN_VIDEO_MAX_FRAMES
      );
      if (left.current) return;
      const previous = copyUri.current;
      copyUri.current = uri;
      kept = true;
      setPickedSpeed(null);
      setVideo({
        uri,
        frames: read.frames.map(toPoseFrame),
        aspectRatio: read.frames[0]?.aspectRatio ?? 16 / 9,
      });
      if (previous !== uri) deleteVideoCopy(previous);
    } catch (error) {
      const message = String(error);
      if (!message.includes('cancelled')) {
        addLog(`Reading a running video failed: ${message}`, 'ERROR');
        setFailed(true);
      }
    } finally {
      if (!kept) deleteVideoCopy(uri);
      if (!left.current) setProgress(null);
    }
  };

  const header = useScreenHeader({
    title: t('runVideo.title', { defaultValue: 'Running form video' }),
    left: { kind: 'back' },
  });
  const reading = progress !== null;
  const result = analysis?.ok ? analysis.result : null;

  return (
    <View className="flex-1 bg-background">
      {header}
      <ScrollView
        contentContainerStyle={{
          padding: 16,
          gap: 16,
          paddingBottom: insets.bottom + barPadding + 24,
        }}
      >
        {!video && (
          <View className="bg-surface rounded-xl p-4 gap-2">
            <Text className="text-text-primary text-base font-bold">
              {t('runVideo.how.title', { defaultValue: 'How to film' })}
            </Text>
            <Text className="text-text-secondary text-sm">
              {t('runVideo.how.side', {
                defaultValue:
                  'Put the phone straight to your side at hip height, with your whole body and both feet in view. A treadmill works best.',
              })}
            </Text>
            <Text className="text-text-secondary text-sm">
              {t('runVideo.how.speed', {
                defaultValue:
                  'Keep the phone still and film about 10 seconds in slow motion, or at 60 or more frames per second.',
              })}
            </Text>
            <Text className="text-text-muted text-xs">
              {t('runVideo.privacy', {
                defaultValue:
                  'The video is read on this phone and never uploaded. Please do not film other people.',
              })}
            </Text>
          </View>
        )}

        {video && (
          <RunVideoPlayer
            key={video.uri}
            uri={video.uri}
            frames={video.frames}
            aspectRatio={video.aspectRatio}
            side={result?.side ?? null}
            landings={result?.landings ?? []}
            alreadySlow={slowdown > 1}
            width={width - 32}
          />
        )}

        {analysis && !analysis.ok && (
          <Text className="text-text-primary text-sm">
            {runVideoProblemText(t, analysis.problem)}
          </Text>
        )}

        {asPlayed?.ok && (
          <View className="gap-2">
            <Text className="text-text-primary text-sm font-semibold">
              {t('runVideo.speed.title', { defaultValue: 'Video speed' })}
            </Text>
            <SegmentedControl
              segments={RUN_VIDEO_SLOWDOWNS.map((value) => ({
                key: String(value),
                label: slowdownText(t, value),
              }))}
              activeKey={String(slowdown)}
              onSelect={(key) =>
                setPickedSpeed(Number(key) as RunVideoSlowdown)
              }
            />
            {slowdown > 1 && pickedSpeed === null && (
              <Text className="text-text-secondary text-xs">
                {t('runVideo.speed.guessed', {
                  defaultValue:
                    'This looks like slow motion. Change it if that is wrong.',
                })}
              </Text>
            )}
            {result && !result.cadencePlausible && (
              <Text className="text-text-secondary text-xs">
                {t('runVideo.speed.unlikely', {
                  defaultValue:
                    'Nobody runs at this cadence. Try another video speed.',
                })}
              </Text>
            )}
          </View>
        )}

        {result && runs.length > 0 && (
          <View className="gap-2">
            <Text className="text-text-primary text-sm font-semibold">
              {t('runVideo.run.title', {
                defaultValue: 'Which run was this?',
              })}
            </Text>
            <SegmentedControl
              segments={[
                {
                  key: NO_RUN,
                  label: t('runVideo.run.none', { defaultValue: 'None' }),
                },
                ...runs.map((run) => ({
                  key: run.id,
                  label: `${formatShortDate(run.entryDate, i18n.language)}${
                    run.distanceFormatted
                      ? `\n${formatLocalizedNumber(run.distanceFormatted, {
                          maximumFractionDigits: 1,
                        })} ${
                          distanceUnit === 'miles'
                            ? t('exerciseStatistics.cardio.unitMi', {
                                defaultValue: 'mi',
                              })
                            : t('exerciseStatistics.cardio.unitKm', {
                                defaultValue: 'km',
                              })
                        }`
                      : ''
                  }`,
                })),
              ]}
              activeKey={runId ?? NO_RUN}
              onSelect={(key) => setRunId(key === NO_RUN ? null : key)}
            />
            {nothingMeasured && (
              <Text className="text-text-secondary text-xs">
                {t('runVideo.run.nothing', {
                  defaultValue: 'No watch measured your form on that run.',
                })}
              </Text>
            )}
            {isError && (
              <Text className="text-text-secondary text-xs">
                {t('runVideo.run.error', {
                  defaultValue: 'That run could not be loaded.',
                })}
              </Text>
            )}
          </View>
        )}

        {result && (
          <>
            <RunVideoResults
              result={result}
              watch={watch}
              distanceUnit={distanceUnit}
              lengthUnit={lengthUnit}
            />
            <Text className="text-text-muted text-xs text-center">
              {getFormSafetyNoticeCopy(t).shortLine}
            </Text>
          </>
        )}

        {failed && (
          <Text className="text-text-danger-subtle text-sm">
            {t('runVideo.failed', {
              defaultValue: 'That video could not be read.',
            })}
          </Text>
        )}
        {reading ? (
          <View className="gap-2">
            <Text className="text-text-secondary text-sm text-center">
              {t('runVideo.reading', {
                defaultValue: 'Reading your video: {{percent}}%',
                percent: formatLocalizedNumber(
                  Math.round((progress ?? 0) * 100)
                ),
              })}
            </Text>
            <Button
              variant="secondary"
              onPress={() => poseTracking?.cancelAnalysis()}
            >
              {t('common.cancel', { defaultValue: 'Cancel' })}
            </Button>
          </View>
        ) : (
          <Button
            variant={video ? 'secondary' : 'primary'}
            onPress={() => void pickVideo()}
          >
            {video
              ? t('runVideo.another', { defaultValue: 'Choose another video' })
              : t('runVideo.choose', { defaultValue: 'Choose a video' })}
          </Button>
        )}
      </ScrollView>
    </View>
  );
}
