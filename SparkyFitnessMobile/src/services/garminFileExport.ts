import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { buildAuthedImageSource } from '../utils/authedImageSource';
import { getActiveServerConfig } from './storage';

/**
 * Downloads a Garmin workout's original upload (a ZIP) through the server and
 * opens the share sheet. Throws when there is no file or no connection.
 */
export async function shareGarminActivityFile(
  workoutId: string,
  title: string
): Promise<void> {
  const config = await getActiveServerConfig();
  const source =
    config &&
    buildAuthedImageSource(
      config,
      `/api/v2/garmin-records/activity-file/${encodeURIComponent(workoutId)}`
    );
  if (!source) throw new Error('No server to download from');
  const file = await File.downloadFileAsync(
    source.uri,
    new File(Paths.cache, `garmin-${workoutId}.zip`),
    { headers: source.headers, idempotent: true }
  );
  try {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/zip',
      UTI: 'public.zip-archive',
      dialogTitle: title,
    });
  } catch (error: unknown) {
    // Closing the sheet is not a failure.
    if (!(error instanceof Error && error.message.includes('cancel'))) {
      throw error;
    }
  }
}
