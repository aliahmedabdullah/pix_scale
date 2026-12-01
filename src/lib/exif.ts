import type { ImageFormat } from '../types';

/**
 * Validates actual image magic bytes so renamed or corrupted files are caught reliably.
 */
export function detectFormatFromMagicBytes(buffer: ArrayBuffer): ImageFormat | null {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }

  return null;
}

/**
 * Reads JPEG EXIF Orientation tag (1..8) directly from binary APP1 EXIF segment.
 * Returns 1 if not present or not a JPEG.
 */
export function readJpegExifOrientation(buffer: ArrayBuffer): number {
  const view = new DataView(buffer);
  if (view.byteLength < 14 || view.getUint16(0, false) !== 0xffd8) {
    return 1;
  }

  let offset = 2;
  const length = view.byteLength;

  while (offset + 4 <= length) {
    const marker = view.getUint16(offset, false);
    offset += 2;

    if (marker === 0xffe1) {
      // APP1 segment
      if (offset + 8 > length) return 1;
      // Check "Exif\0\0"
      if (view.getUint32(offset + 2, false) !== 0x45786966) {
        return 1;
      }
      const tiffStart = offset + 8;
      if (tiffStart + 8 > length) return 1;

      const endianTag = view.getUint16(tiffStart, false);
      const littleEndian = endianTag === 0x4949; // "II"
      if (!littleEndian && endianTag !== 0x4d4d) return 1;

      const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
      const ifdStart = tiffStart + firstIfdOffset;
      if (ifdStart + 2 > length) return 1;

      const entries = view.getUint16(ifdStart, littleEndian);
      for (let i = 0; i < entries; i++) {
        const entryOffset = ifdStart + 2 + i * 12;
        if (entryOffset + 12 > length) break;
        const tag = view.getUint16(entryOffset, littleEndian);
        if (tag === 0x0112) {
          const val = view.getUint16(entryOffset + 8, littleEndian);
          if (val >= 1 && val <= 8) return val;
          return 1;
        }
      }
      return 1;
    } else if ((marker & 0xff00) !== 0xff00) {
      break;
    } else if (marker === 0xffda || marker === 0xffd9) {
      break;
    } else {
      const segLen = view.getUint16(offset, false);
      if (segLen < 2) break;
      offset += segLen;
    }
  }

  return 1;
}

/**
 * Checks PNG IHDR color type to detect alpha channel support without decoding full pixels.
 */
export function detectPngAlphaFromHeader(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer);
  // IHDR chunk starts at byte 8; color type is at byte 25 (4=gray+alpha, 6=RGBA)
  if (bytes.length >= 26) {
    const colorType = bytes[25];
    if (colorType === 4 || colorType === 6) return true;
  }
  // Also check for tRNS transparency chunk in indexed PNGs
  const limit = Math.min(bytes.length - 4, 4096);
  for (let i = 26; i < limit; i++) {
    if (
      bytes[i] === 0x74 &&
      bytes[i + 1] === 0x52 &&
      bytes[i + 2] === 0x4e &&
      bytes[i + 3] === 0x53
    ) {
      return true;
    }
  }
  return false;
}

export function describeExifOrientation(orientation: number): string {
  switch (orientation) {
    case 2:
      return 'Flipped Horizontal';
    case 3:
      return 'Rotated 180°';
    case 4:
      return 'Flipped Vertical';
    case 5:
      return 'Transposed';
    case 6:
      return 'Rotated 90° CW';
    case 7:
      return 'Transverse';
    case 8:
      return 'Rotated 270° CW';
    default:
      return 'Normal (1)';
  }
}
