const MAX_SIDE = 1000;

/** Shrinks a photo to a web-sized JPEG, so phone photos upload fast and stay under the limit. */
export const prepareProductImage = (file: File) => prepareImage(file, MAX_SIDE);

/** A JPEG with sides up to this many pixels, without the place and time a phone adds. */
export async function prepareImage(file: File, maxSide: number): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('This file could not be read as a photo. Use a JPG, PNG or WebP image.');
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser could not prepare the photo.');
  // JPEG has no transparency; without this, transparent areas turn black.
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.85)
  );
  if (!blob) throw new Error('This browser could not prepare the photo.');
  return blob;
}
