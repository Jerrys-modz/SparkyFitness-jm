import { useMutation } from '@tanstack/react-query';
import { HttpApiError } from '@/api/api';
import { estimateDescribedFood, scanMenu } from '@/api/Foods/foodService';
import { prepareLabelImage } from '@/utils/nutritionLabelScan';

/** Prepares the photos one at a time, then ranks the dishes on them. */
export const useMenuScanMutation = () =>
  useMutation({
    mutationFn: async ({
      files,
      date,
      signal,
    }: {
      files: File[];
      date: string;
      signal?: AbortSignal;
    }) => {
      const images = [];
      for (const file of files) {
        images.push(await prepareLabelImage(file));
      }
      return scanMenu({ images, date }, signal);
    },
  });

export const useDishEstimateMutation = () =>
  useMutation({
    mutationFn: ({
      description,
      signal,
    }: {
      description: string;
      signal?: AbortSignal;
    }) => estimateDescribedFood(description, signal),
  });

/** The server's reason for a failed scan, such as `NO_AI_CONFIGURED`. */
export const menuScanErrorCode = (error: unknown): string | undefined =>
  error instanceof HttpApiError ? error.code : undefined;
