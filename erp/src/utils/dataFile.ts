/** The type and size of a file kept as a base64 data URL; null when it is not one. */
function dataFile(url: string): { type: string; bytes: number } | null {
  const found = /^data:([\w.+-]+\/[\w.+-]+);base64,/.exec(url);
  return found ? { type: found[1], bytes: Math.floor((url.length - found[0].length) * 0.75) } : null;
}

const MB = 1024 * 1024;
const IMAGES = ['image/png', 'image/jpeg', 'image/webp'];

/** The error of a petty cash receipt (PDF or picture, 5 MB), as a translation key. */
export function receiptFileError(url: string): string | undefined {
  const file = dataFile(url);
  if (!file || ![...IMAGES, 'application/pdf'].includes(file.type)) return 'finance.petty.attachmentType';
  return file.bytes > 5 * MB ? 'finance.petty.attachmentSize' : undefined;
}

/** The error of a catalogue picture (2 MB). */
export function productImageError(url: string): string | undefined {
  const file = dataFile(url);
  if (!file || !IMAGES.includes(file.type)) return 'presales.image.type';
  return file.bytes > 2 * MB ? 'presales.image.size' : undefined;
}
