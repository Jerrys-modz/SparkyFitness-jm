import React, { useState } from 'react';
import Toast from 'react-native-toast-message';
import { useTranslation } from 'react-i18next';
import Button from '../ui/Button';
import { shareGarminActivityFile } from '../../services/garminFileExport';

/** Shares a Garmin workout's original upload; nothing for other sources. */
const GarminFileButton: React.FC<{
  workoutId: string;
  source: string | null;
  name: string;
}> = ({ workoutId, source, name }) => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  if (source?.toLowerCase() !== 'garmin') return null;

  const share = async () => {
    setLoading(true);
    try {
      await shareGarminActivityFile(workoutId, name);
    } catch {
      Toast.show({
        type: 'error',
        text1: t('garminRecords.fileFailed', {
          defaultValue: 'Could not get the original file',
        }),
        text2: t('garminRecords.fileFailedHint', {
          defaultValue: 'Garmin may not have one for this workout.',
        }),
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button
      variant="link"
      testID="garmin-original-file"
      loading={loading}
      onPress={() => void share()}
    >
      {t('garminRecords.originalFile', {
        defaultValue: 'Share original file from Garmin',
      })}
    </Button>
  );
};

export default GarminFileButton;
