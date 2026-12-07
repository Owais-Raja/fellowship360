// M6 D3 — the synthetic files the demo seed writes next to its database records.
//
// SYNTHETIC ONLY. Marksheets reuse Member 3's real test images (read-only) so a
// live OCR run on a seeded case gives the same answer the matrix promises:
//   clean     -> marksheet-a-clean.png      (74%)
//   mismatch  -> marksheet-b-mismatch.png   (72%)
//   corrected -> marksheet-b-mismatch.png   (72%: the re-scan that matches a corrected declared value of 72)
//   failed    -> marksheet-u-unreadable.png (blurred; OCR is expected to fail)
// Every other document is a plain, text-free placeholder image. A placeholder
// marksheet makes OCR find no percentage, which is the honest "not found" case.
import { readFile } from 'node:fs/promises';
import { crc32, deflateSync } from 'node:zlib';

const OCR_FIXTURE_DIR = new URL('../ocr/fixtures/', import.meta.url);

export const OCR_IMAGE_BY_FIXTURE = Object.freeze({
  clean: 'marksheet-a-clean.png',
  mismatch: 'marksheet-b-mismatch.png',
  corrected: 'marksheet-b-mismatch.png',
  failed: 'marksheet-u-unreadable.png'
});

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, checksum]);
}

/** A valid, single-colour PNG. No text, no real document. */
export function placeholderPng({ width = 480, height = 160, rgb = [226, 232, 240] } = {}) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // colour type: RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => rgb).flat())]);
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([PNG_SIGNATURE, chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}

/**
 * Loads the images once and returns `fileFor({ type, ocrFixture })`, which gives
 * `{ buffer, extension, mediaType }` for one document version.
 */
export async function loadSyntheticFiles({ read = (name) => readFile(new URL(name, OCR_FIXTURE_DIR)) } = {}) {
  const images = {};
  for (const [fixture, name] of Object.entries(OCR_IMAGE_BY_FIXTURE)) images[fixture] = await read(name);
  const placeholder = placeholderPng();
  return {
    fileFor({ type, ocrFixture }) {
      const useImage = type === 'MARKSHEET' && images[ocrFixture];
      return { buffer: Buffer.from(useImage || placeholder), extension: 'png', mediaType: 'image/png' };
    }
  };
}
