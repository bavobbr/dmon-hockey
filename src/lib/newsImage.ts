// Must match the limits of the announcement-images bucket
// (supabase/migrations/20261225103000_announcement_images_staff_only.sql).
export const NEWS_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
];
const MAX_BYTES = 5 * 1024 * 1024;

/** Why the storage would refuse this file, or null when it is fine. */
export function newsImageProblem(file: {
  type: string;
  size: number;
}): string | null {
  if (!NEWS_IMAGE_TYPES.includes(file.type)) {
    return "Dit bestandstype kan niet. Kies een JPG-, PNG-, WebP- of GIF-afbeelding.";
  }
  if (file.size > MAX_BYTES) {
    return "Deze afbeelding is te groot. Kies een afbeelding van maximaal 5 MB.";
  }
  return null;
}
