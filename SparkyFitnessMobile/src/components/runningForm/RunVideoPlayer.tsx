import { useEffect, useEffectEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { VideoView, useVideoPlayer, type VideoPlayer } from 'expo-video';
import {
  indexAtTime,
  onlySide,
  type BodySide,
  type PoseFrame,
  type RunLanding,
} from '@workspace/shared';
import PoseOverlay from '../repCounting/PoseOverlay';
import Button from '../ui/Button';
import { formatLocalizedNumber } from '../../localization';
import { degreesText } from '../../utils/runVideo';

interface Props {
  uri: string;
  frames: PoseFrame[];
  aspectRatio: number;
  side: BodySide | null;
  landings: RunLanding[];
  /** The video is already slow motion, so it plays at its own speed. */
  alreadySlow: boolean;
  width: number;
}

const TICK_MS = 33;
const MAX_HEIGHT = 380;
const KNEE = { left: 25, right: 26 } as const;
const ANKLE = { left: 27, right: 28 } as const;
/** Drawn on video, so the colours are fixed. */
const SHIN_COLOR = '#f59e0b';

// The player is a native object that is driven by setting its properties.
function playVideo(player: VideoPlayer, rate: number) {
  player.playbackRate = rate;
  player.play();
}

function seekVideo(player: VideoPlayer, timeMs: number) {
  player.currentTime = timeMs / 1000;
}

/** The video with the near side's dots, and a step through each landing. */
export default function RunVideoPlayer({
  uri,
  frames,
  aspectRatio,
  side,
  landings,
  alreadySlow,
  width,
}: Props) {
  const { t } = useTranslation();
  const start = frames[0]?.timeMs ?? 0;
  const end = frames.at(-1)?.timeMs ?? 0;
  const [playhead, setPlayhead] = useState(start);
  const [playing, setPlaying] = useState(false);
  const [landingAt, setLandingAt] = useState<number | null>(null);
  const player = useVideoPlayer(uri, (created) => {
    created.muted = true;
    created.currentTime = start / 1000;
  });

  const follow = useEffectEvent(() => {
    const now = player.currentTime * 1000;
    if (now >= end || now < start) {
      seekVideo(player, start);
      player.play();
      setPlayhead(start);
      return;
    }
    setPlayhead(now);
  });

  useEffect(() => {
    if (!playing) return;
    playVideo(player, alreadySlow ? 1 : 0.25);
    const timer = setInterval(() => follow(), TICK_MS);
    return () => {
      clearInterval(timer);
      player.pause();
    };
  }, [playing, player, alreadySlow]);

  const showLanding = (index: number) => {
    const landing = landings[index];
    if (!landing) return;
    setPlaying(false);
    setLandingAt(index);
    setPlayhead(landing.timeMs);
    seekVideo(player, landing.timeMs);
  };

  const pictureWidth = Math.min(width, MAX_HEIGHT * aspectRatio);
  const pictureHeight = pictureWidth / aspectRatio;
  const frame = frames[indexAtTime(frames, playhead)] ?? frames[0];
  const landmarks = frame
    ? side
      ? onlySide([frame], 'knee', side)[0].landmarks
      : frame.landmarks
    : [];
  const landing = landingAt !== null ? landings[landingAt] : undefined;
  const knee = side ? landmarks[KNEE[side]] : undefined;
  const ankle = side ? landmarks[ANKLE[side]] : undefined;

  return (
    <View className="gap-3">
      <View
        className="self-center overflow-hidden rounded-xl bg-black"
        accessible
        accessibilityLabel={t('runVideo.video', {
          defaultValue: 'Your running video with body points on it',
        })}
      >
        <VideoView
          player={player}
          style={{ width: pictureWidth, height: pictureHeight }}
          contentFit="contain"
          nativeControls={false}
        />
        <View className="absolute top-0 left-0" pointerEvents="none">
          <PoseOverlay
            landmarks={landmarks}
            joint="knee"
            width={pictureWidth}
            height={pictureHeight}
          />
        </View>
        {landing && !playing && knee && ankle && (
          <View className="absolute top-0 left-0" pointerEvents="none">
            <Svg width={pictureWidth} height={pictureHeight}>
              <Line
                x1={knee.x * pictureWidth}
                y1={knee.y * pictureHeight}
                x2={knee.x * pictureWidth}
                y2={ankle.y * pictureHeight}
                stroke="white"
                strokeWidth={2}
                strokeDasharray="4 4"
              />
              <Line
                x1={knee.x * pictureWidth}
                y1={knee.y * pictureHeight}
                x2={ankle.x * pictureWidth}
                y2={ankle.y * pictureHeight}
                stroke={SHIN_COLOR}
                strokeWidth={4}
                strokeLinecap="round"
              />
            </Svg>
          </View>
        )}
      </View>
      <Button
        variant="secondary"
        onPress={() => {
          setLandingAt(null);
          setPlaying((on) => !on);
        }}
      >
        {playing
          ? t('runVideo.pause', { defaultValue: 'Pause' })
          : t('runVideo.play', { defaultValue: 'Play slowly' })}
      </Button>
      {landings.length > 0 && (
        <View className="gap-2">
          <View className="flex-row gap-3">
            <Button
              variant="secondary"
              className="flex-1"
              disabled={landingAt === 0}
              onPress={() => showLanding((landingAt ?? 1) - 1)}
            >
              {t('runVideo.previousLanding', {
                defaultValue: 'Previous landing',
              })}
            </Button>
            <Button
              variant="secondary"
              className="flex-1"
              disabled={landingAt === landings.length - 1}
              onPress={() => showLanding((landingAt ?? -1) + 1)}
            >
              {t('runVideo.nextLanding', { defaultValue: 'Next landing' })}
            </Button>
          </View>
          {landing && landingAt !== null && (
            <Text className="text-text-secondary text-sm text-center">
              {t('runVideo.landingOf', {
                defaultValue:
                  'Landing {{number}} of {{total}} · shin {{angle}}',
                number: formatLocalizedNumber(landingAt + 1),
                total: formatLocalizedNumber(landings.length),
                angle: degreesText(t, landing.shinAngle),
              })}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}
