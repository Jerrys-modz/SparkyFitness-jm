import type { FoodPhotoEstimateErrorCode } from '@workspace/shared';
import type { PhotoImage } from '../services/foodPhotoEstimationService.js';

/** The photo limits of every AI food photo route. */
const ALLOWED_PHOTO_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);
const MAX_BASE64_IMAGE_LENGTH = 8 * 1024 * 1024;
const MAX_PHOTO_IMAGES = (() => {
  const raw = Number(process.env.AI_PHOTO_ESTIMATE_MAX_IMAGES);
  return Number.isInteger(raw) && raw > 0 ? raw : 6;
})();
// Cap the combined base64 payload across all images. The per-image 8MB limit
// alone allows up to MAX_PHOTO_IMAGES * 8MB, which (parsed, mapped, and
// re-stringified for the provider) can spike memory enough to OOM a small box
// under concurrent load.
const MAX_TOTAL_BASE64_LENGTH = 24 * 1024 * 1024;

export type ParsedPhotoImages =
  | { ok: true; images: PhotoImage[] }
  | { ok: false; code: FoodPhotoEstimateErrorCode; error: string };

const fail = (
  code: FoodPhotoEstimateErrorCode,
  error: string
): ParsedPhotoImages => ({ ok: false, code, error });

/** Checks a request's `images` array of `{ image, mime_type }` entries. */
export function parsePhotoImages(rawImages: unknown): ParsedPhotoImages {
  if (!Array.isArray(rawImages) || rawImages.length === 0) {
    return fail('INVALID_REQUEST', 'images must be a non-empty array.');
  }
  if (rawImages.length > MAX_PHOTO_IMAGES) {
    return fail(
      'INVALID_REQUEST',
      `A maximum of ${MAX_PHOTO_IMAGES} images is allowed per estimate.`
    );
  }

  const images: PhotoImage[] = [];
  let totalBase64Length = 0;
  for (const entry of rawImages) {
    const img = (entry as { image?: unknown } | null)?.image;
    const mt = (entry as { mime_type?: unknown } | null)?.mime_type;
    if (typeof img !== 'string' || img.length === 0) {
      return fail('INVALID_REQUEST', 'image is required.');
    }
    if (typeof mt !== 'string' || mt.length === 0) {
      return fail('INVALID_REQUEST', 'mime_type is required.');
    }
    const currentMaxLen = process.env.TEST_MAX_BASE64_IMAGE_LENGTH
      ? parseInt(process.env.TEST_MAX_BASE64_IMAGE_LENGTH, 10)
      : MAX_BASE64_IMAGE_LENGTH;
    if (img.length > currentMaxLen) {
      return fail(
        'IMAGE_TOO_LARGE',
        'image exceeds the maximum allowed size of 8MB (base64).'
      );
    }
    totalBase64Length += img.length;
    const currentMaxTotalLen = process.env.TEST_MAX_TOTAL_BASE64_LENGTH
      ? parseInt(process.env.TEST_MAX_TOTAL_BASE64_LENGTH, 10)
      : MAX_TOTAL_BASE64_LENGTH;
    if (totalBase64Length > currentMaxTotalLen) {
      return fail(
        'IMAGE_TOO_LARGE',
        'The combined size of all images exceeds the allowed limit of 24MB (base64).'
      );
    }
    if (!ALLOWED_PHOTO_MIME_TYPES.has(mt)) {
      return fail(
        'UNSUPPORTED_MIME_TYPE',
        `Unsupported mime_type '${mt}'. Allowed: ${[...ALLOWED_PHOTO_MIME_TYPES].join(', ')}.`
      );
    }
    images.push({ base64: img, mimeType: mt });
  }
  return { ok: true, images };
}
