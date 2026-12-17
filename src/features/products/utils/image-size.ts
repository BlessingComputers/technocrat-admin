/**
 * Small-image check for product photos.
 *
 * The storefront product page shows the main photo about 640 px wide. On a
 * phone or a high-density laptop screen that box needs about 1,300 real
 * pixels, so the browser enlarges anything smaller and it looks blurry. A
 * 500 px supplier photo, the usual case, is enlarged more than two times.
 *
 * This is a warning, not a limit: a small photo is still better than none.
 */

/** Longest side, in pixels, under which a product photo is flagged. */
export const MIN_PRODUCT_IMAGE_EDGE = 1000;

export interface ImageSize {
  width: number;
  height: number;
}

/** True when a measured image is too small for the product page. */
export function isSmallProductImage(size: ImageSize | undefined): boolean {
  if (!size || size.width <= 0 || size.height <= 0) return false;
  return Math.max(size.width, size.height) < MIN_PRODUCT_IMAGE_EDGE;
}

/** The decoded pixel size of a loaded `<img>`, for its `onLoad` handler. */
export function naturalSizeOf(img: HTMLImageElement): ImageSize {
  return { width: img.naturalWidth, height: img.naturalHeight };
}

/** The note shown above a gallery that has small photos in it. */
export function smallImagesNote(count: number): string {
  const subject = count === 1 ? "1 image is" : `${count} images are`;
  return `${subject} smaller than ${MIN_PRODUCT_IMAGE_EDGE} px and will look blurry on the product page. Use a larger photo if you have one.`;
}
