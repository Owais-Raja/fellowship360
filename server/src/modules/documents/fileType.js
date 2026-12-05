// Detects an upload's real type from its first bytes (magic numbers).
// The file name and the browser's Content-Type are never trusted.

const SIGNATURES = Object.freeze([
  { mediaType: 'image/jpeg', extension: 'jpg', bytes: [0xff, 0xd8, 0xff] },
  { mediaType: 'image/png', extension: 'png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mediaType: 'application/pdf', extension: 'pdf', bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] } // "%PDF-"
]);

export const ACCEPTED_MEDIA_TYPES = Object.freeze(SIGNATURES.map(({ mediaType }) => mediaType));

/** Extension for a stored media type, used for generated storage keys and download names. */
export function extensionFor(mediaType) {
  return SIGNATURES.find((signature) => signature.mediaType === mediaType)?.extension ?? null;
}

/**
 * @param {Buffer} buffer
 * @returns {{ mediaType: string, extension: string } | null} null for anything but JPG, PNG or PDF
 */
export function detectFileType(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;
  const match = SIGNATURES.find(({ bytes }) => buffer.length >= bytes.length && bytes.every((byte, index) => buffer[index] === byte));
  return match ? { mediaType: match.mediaType, extension: match.extension } : null;
}
