import { firstCadenceTarget, isNearCadenceTarget } from '@workspace/shared';
import type { CadenceBeatResult, CadenceBeatSettings } from './cadenceBeat';

/** The beat as last set up, and how the person is getting on. Kept on this phone. */
export interface CadenceBeatPreference extends Omit<
  CadenceBeatSettings,
  'target'
> {
  enabled: boolean;
  /** Null until a run is started with the beat: the suggestion is shown. */
  target: number | null;
  /** The usual cadence when the beat was first used; no offer goes 10% above it. */
  firstUsual: number | null;
  /** Runs held near `target` since it was set or last offered higher. */
  runsNearTarget: number;
}

export const DEFAULT_CADENCE_BEAT_PREFERENCE: CadenceBeatPreference = {
  enabled: false,
  target: null,
  mode: 'oneInFive',
  sound: 'click',
  everyOther: false,
  volume: 'medium',
  firstUsual: null,
  runsNearTarget: 0,
};

/** Where the target starts with no runs to suggest one from. */
const UNKNOWN_USUAL_TARGET = 160;

/** The target in force: the one set, else the one suggested. */
export const cadenceBeatTarget = (
  preference: CadenceBeatPreference,
  usual: number | null
): number =>
  preference.target ??
  (usual != null ? firstCadenceTarget(usual) : null) ??
  UNKNOWN_USUAL_TARGET;

/** What a run started now plays. Work steps need a plan to have any. */
export const cadenceBeatForRun = (
  preference: CadenceBeatPreference,
  usual: number | null,
  hasPlan: boolean
): CadenceBeatSettings => ({
  target: cadenceBeatTarget(preference, usual),
  mode: preference.mode === 'work' && !hasPlan ? 'oneInFive' : preference.mode,
  sound: preference.sound,
  everyOther: preference.everyOther,
  volume: preference.volume,
});

/** The preference after a saved run: one more near the target, if it was. */
export const afterCadenceBeatRun = (
  preference: CadenceBeatPreference,
  result: CadenceBeatResult
): CadenceBeatPreference =>
  preference.target === result.target &&
  isNearCadenceTarget(result.onAverage, result.target)
    ? { ...preference, runsNearTarget: preference.runsNearTarget + 1 }
    : preference;
