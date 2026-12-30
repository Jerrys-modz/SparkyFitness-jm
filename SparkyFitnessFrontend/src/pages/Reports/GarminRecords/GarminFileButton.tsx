import { Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useActiveUser } from '@/contexts/ActiveUserContext';
import { useDownloadGarminActivityFile } from '@/hooks/Reports/useGarminRecords';

const DownloadButton = ({ workoutId }: { workoutId: string }) => {
  const { t } = useTranslation();
  const { isActingOnBehalf } = useActiveUser();
  const { mutate, isPending } = useDownloadGarminActivityFile();
  if (isActingOnBehalf) return null;
  return (
    <Button
      variant="outline"
      size="sm"
      className="ml-auto"
      disabled={isPending}
      onClick={() => mutate(workoutId)}
    >
      <Download className="mr-2 h-4 w-4" />
      {t('garminRecords.originalFile', 'Original file')}
    </Button>
  );
};

/** Downloads a Garmin workout's original upload; nothing for other sources. */
const GarminFileButton = ({
  workoutId,
  source,
}: {
  workoutId: string;
  source?: string | null;
}) =>
  source?.toLowerCase() === 'garmin' ? (
    <DownloadButton workoutId={workoutId} />
  ) : null;

export default GarminFileButton;
