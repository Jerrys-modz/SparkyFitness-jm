import type { TFunction } from 'i18next';
import {
  classifyActivitySport,
  type ExerciseActivityQueryItem,
  type RunFootStrike,
  type RunFormProblem,
  type RunFormResult,
  type RunVideoSlowdown,
} from '@workspace/shared';
import { formatLocalizedNumber } from '../localization';
import { spmText } from './cardioSessionStats';

/** Enough to see the foot land; more only takes longer to read. */
export const RUN_VIDEO_MAX_FPS = 120;
/** About 12 seconds at 120 pictures a second. */
export const RUN_VIDEO_MAX_FRAMES = 1500;
/** How many of the newest runs can be picked to go with a video. */
const RUNS_OFFERED = 4;

/** The newest runs first; walks, rides and strength sessions are left out. */
export function recentRuns(
  sessions: readonly ExerciseActivityQueryItem[]
): ExerciseActivityQueryItem[] {
  return sessions
    .filter(
      (session) =>
        classifyActivitySport({
          exerciseName: session.exerciseName,
          category: session.category,
        }).sport === 'running'
    )
    .sort((a, b) =>
      `${b.entryDate} ${b.entryTime ?? ''}`.localeCompare(
        `${a.entryDate} ${a.entryTime ?? ''}`
      )
    )
    .slice(0, RUNS_OFFERED);
}

export function runVideoProblemText(
  t: TFunction,
  problem: RunFormProblem
): string {
  const text: Record<RunFormProblem, string> = {
    no_person: t('runVideo.problem.noPerson', {
      defaultValue: 'No person was found in that video.',
    }),
    legs_hidden: t('runVideo.problem.legsHidden', {
      defaultValue:
        'Your legs are out of sight for too much of the video. Film your whole body, feet included.',
    }),
    not_from_side: t('runVideo.problem.notFromSide', {
      defaultValue:
        'This looks filmed from the front or back. Film straight from the side.',
    }),
    too_few_strides: t('runVideo.problem.tooFewStrides', {
      defaultValue:
        'There are too few clear strides. Film at least 5 seconds of running with the camera still.',
    }),
  };
  return text[problem];
}

export function footStrikeText(t: TFunction, strike: RunFootStrike): string {
  const text: Record<RunFootStrike, string> = {
    heel: t('runVideo.strike.heel', { defaultValue: 'Heel first' }),
    midfoot: t('runVideo.strike.midfoot', { defaultValue: 'Flat' }),
    forefoot: t('runVideo.strike.forefoot', { defaultValue: 'Front first' }),
  };
  return text[strike];
}

export function runFocusText(
  t: TFunction,
  {
    focus,
    targetCadence,
    landing,
  }: Pick<RunFormResult, 'focus' | 'targetCadence' | 'landing'>
): string {
  if (focus === 'shorter_steps') {
    return targetCadence !== null
      ? t('runVideo.focus.shorterSteps', {
          defaultValue:
            'Your foot lands well ahead of your knee. At the same speed, try slightly shorter, quicker steps: about {{cadence}}.',
          cadence: spmText(t, targetCadence),
        })
      : t('runVideo.focus.shorterStepsOnly', {
          defaultValue:
            'Your foot lands well ahead of your knee. Try landing it a little closer under you.',
        });
  }
  if (focus === 'leaning_back') {
    return t('runVideo.focus.leaningBack', {
      defaultValue:
        'Your upper body leans back. Try running tall with a slight lean from the ankles.',
    });
  }
  if (focus === 'leaning_far') {
    return t('runVideo.focus.leaningFar', {
      defaultValue:
        'Your upper body leans well forward. Try running taller, with your chest up.',
    });
  }
  // Never call it fine when the landing was not seen.
  if (landing === null) {
    return t('runVideo.focus.partly', {
      defaultValue:
        'Your landing could not be checked, so this is only part of the picture.',
    });
  }
  return t('runVideo.focus.none', {
    defaultValue: 'Nothing stands out. Film again when you want to compare.',
  });
}

export const degreesText = (t: TFunction, degrees: number): string =>
  t('runVideo.degrees', {
    defaultValue: '{{value}}°',
    value: formatLocalizedNumber(Math.round(degrees)),
  });

/** A length in centimetres, in inches when the account uses them. */
export function bounceText(
  t: TFunction,
  cm: number,
  unit: 'cm' | 'inches'
): string {
  const value = formatLocalizedNumber(unit === 'inches' ? cm / 2.54 : cm, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return unit === 'inches'
    ? t('runVideo.inches', { defaultValue: '{{value}} in', value })
    : t('runVideo.centimetres', { defaultValue: '{{value}} cm', value });
}

export function slowdownText(t: TFunction, slowdown: RunVideoSlowdown): string {
  return slowdown === 1
    ? t('runVideo.speed.normal', { defaultValue: 'Normal' })
    : t('runVideo.speed.slower', {
        defaultValue: '{{times}}× slower',
        times: formatLocalizedNumber(slowdown),
      });
}
