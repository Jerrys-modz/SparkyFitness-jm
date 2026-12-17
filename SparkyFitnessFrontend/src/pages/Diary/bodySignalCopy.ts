import type { TFunction } from 'i18next';
import type { BodySignalVital } from '@workspace/shared';

export const bodySignalVitalLabel = (
  t: TFunction,
  vital: BodySignalVital
): string => {
  switch (vital) {
    case 'restingHeartRate':
      return t('bodySignals.vital.restingHeartRate', 'Resting heart rate');
    case 'hrv':
      return t('bodySignals.vital.hrv', 'HRV');
    case 'respiration':
      return t('bodySignals.vital.respiration', 'Breathing rate');
    case 'skinTemperature':
      return t('bodySignals.vital.skinTemperature', 'Skin temperature');
    case 'spo2':
      return t('bodySignals.vital.spo2', 'Blood oxygen');
  }
};
