import type { TFunction } from 'i18next';
import {
  ecgResult,
  garminPersonalRecordInfo,
  readableGarminName,
  type GarminPersonalRecordId,
  type GarminRecordOf,
} from '@workspace/shared';

const personalRecordName = (
  t: TFunction,
  id: GarminPersonalRecordId
): string => {
  switch (id) {
    case 'run1k':
      return t('garminRecords.pr.run1k', { defaultValue: 'Fastest 1 km' });
    case 'run1mi':
      return t('garminRecords.pr.run1mi', { defaultValue: 'Fastest mile' });
    case 'run5k':
      return t('garminRecords.pr.run5k', { defaultValue: 'Fastest 5 km' });
    case 'run10k':
      return t('garminRecords.pr.run10k', { defaultValue: 'Fastest 10 km' });
    case 'runHalf':
      return t('garminRecords.pr.runHalf', {
        defaultValue: 'Fastest half marathon',
      });
    case 'runMarathon':
      return t('garminRecords.pr.runMarathon', {
        defaultValue: 'Fastest marathon',
      });
    case 'longestRun':
      return t('garminRecords.pr.longestRun', { defaultValue: 'Longest run' });
    case 'longestRide':
      return t('garminRecords.pr.longestRide', {
        defaultValue: 'Longest ride',
      });
    case 'mostAscent':
      return t('garminRecords.pr.mostAscent', {
        defaultValue: 'Most ascent on a ride',
      });
    case 'best20MinPower':
      return t('garminRecords.pr.best20MinPower', {
        defaultValue: 'Best 20 minute power',
      });
    case 'ride40k':
      return t('garminRecords.pr.ride40k', {
        defaultValue: 'Fastest 40 km ride',
      });
    case 'stepsDay':
      return t('garminRecords.pr.stepsDay', {
        defaultValue: 'Most steps in a day',
      });
    case 'stepsWeek':
      return t('garminRecords.pr.stepsWeek', {
        defaultValue: 'Most steps in a week',
      });
    case 'stepsMonth':
      return t('garminRecords.pr.stepsMonth', {
        defaultValue: 'Most steps in a month',
      });
    case 'stepStreakLongest':
      return t('garminRecords.pr.stepStreakLongest', {
        defaultValue: 'Longest step goal streak',
      });
    case 'stepStreakCurrent':
      return t('garminRecords.pr.stepStreakCurrent', {
        defaultValue: 'Current step goal streak',
      });
    case 'longestSwim':
      return t('garminRecords.pr.longestSwim', {
        defaultValue: 'Longest pool swim',
      });
  }
};

export const personalRecordLabel = (
  t: TFunction,
  data: GarminRecordOf<'personal_record'>['data']
): string => {
  const { id, fallback } = garminPersonalRecordInfo(data);
  if (id) return personalRecordName(t, id);
  return (
    fallback ??
    t('garminRecords.pr.other', {
      defaultValue: 'Record type {{id}}',
      id: data.type_id,
    })
  );
};

export const ecgLabel = (
  t: TFunction,
  classification: string | undefined
): string => {
  switch (ecgResult(classification)) {
    case 'sinus':
      return t('garminRecords.ecg.sinus', { defaultValue: 'Sinus rhythm' });
    case 'afib':
      return t('garminRecords.ecg.afib', {
        defaultValue: 'Signs of atrial fibrillation',
      });
    case 'inconclusive':
      return t('garminRecords.ecg.inconclusive', {
        defaultValue: 'Inconclusive',
      });
    default:
      return classification
        ? readableGarminName(classification)
        : t('garminRecords.ecg.noResult', { defaultValue: 'No result' });
  }
};

export const snapshotMetricLabel = (t: TFunction, type: string): string => {
  switch (type) {
    case 'heart_rate':
      return t('garminRecords.snapshot.heartRate', {
        defaultValue: 'Heart rate',
      });
    case 'respiration':
      return t('garminRecords.snapshot.respiration', {
        defaultValue: 'Respiration',
      });
    case 'stress':
      return t('garminRecords.snapshot.stress', { defaultValue: 'Stress' });
    case 'spo2':
      return t('garminRecords.snapshot.spo2', { defaultValue: 'Blood oxygen' });
    case 'rmssd_hrv':
      return t('garminRecords.snapshot.rmssd', { defaultValue: 'HRV (RMSSD)' });
    case 'sdrr_hrv':
      return t('garminRecords.snapshot.sdrr', { defaultValue: 'HRV (SDRR)' });
    default:
      return readableGarminName(type);
  }
};
