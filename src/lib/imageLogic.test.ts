import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_PRESETS,
  buildOutputFilename,
  computeTargetDimensions,
  estimateBatchOutput,
  settingsToBatchConfig,
  getDefaultSettings,
} from './utils';
import {
  detectFormatFromMagicBytes,
  detectPngAlphaFromHeader,
  readJpegExifOrientation,
} from './exif';
import type { QueuedImage, ResizeConfig } from '../types';

const baseResize: ResizeConfig = {
  mode: 'custom',
  width: 800,
  height: 600,
  lockAspectRatio: true,
  presetId: '1920x1080',
  percentage: 50,
  longestSide: 1024,
  fitMode: 'contain',
  allowUpscaling: false,
};

test('Contain mode preserves aspect ratio and prevents upscaling by default', () => {
  const down = computeTargetDimensions(2000, 1000, baseResize, BUILTIN_PRESETS);
  assert.deepEqual({ w: down.width, h: down.height }, { w: 800, h: 400 });
  assert.equal(down.upscaled, false);

  const noUp = computeTargetDimensions(400, 200, baseResize, BUILTIN_PRESETS);
  assert.deepEqual({ w: noUp.width, h: noUp.height }, { w: 400, h: 200 });
  assert.equal(noUp.upscaled, false);

  const allowUp = computeTargetDimensions(
    400,
    200,
    { ...baseResize, allowUpscaling: true },
    BUILTIN_PRESETS
  );
  assert.deepEqual({ w: allowUp.width, h: allowUp.height }, { w: 800, h: 400 });
  assert.equal(allowUp.upscaled, true);
});

test('Cover mode crops excess centered and Fill mode matches exact dimensions', () => {
  const cover = computeTargetDimensions(
    1600,
    800,
    { ...baseResize, width: 500, height: 500, fitMode: 'cover' },
    BUILTIN_PRESETS
  );
  assert.equal(cover.width, 500);
  assert.equal(cover.height, 500);
  assert.equal(cover.cropW, 800);
  assert.equal(cover.cropH, 800);
  assert.equal(cover.cropX, 400);
  assert.equal(cover.cropY, 0);

  const fill = computeTargetDimensions(
    1600,
    800,
    { ...baseResize, width: 500, height: 700, fitMode: 'fill', allowUpscaling: false },
    BUILTIN_PRESETS
  );
  assert.equal(fill.width, 500);
  assert.equal(fill.height, 700);
});

test('Percentage and Longest Side modes compute accurate dimensions', () => {
  const pct = computeTargetDimensions(
    1000,
    500,
    { ...baseResize, mode: 'percentage', percentage: 50 },
    BUILTIN_PRESETS
  );
  assert.deepEqual({ w: pct.width, h: pct.height }, { w: 500, h: 250 });

  const longSide = computeTargetDimensions(
    4000,
    3000,
    { ...baseResize, mode: 'longest_side', longestSide: 2000 },
    BUILTIN_PRESETS
  );
  assert.deepEqual({ w: longSide.width, h: longSide.height }, { w: 2000, h: 1500 });
});

test('1:1 and 9:16 presets in Cover mode produce distinct exact ratios for landscape 3:2 images', () => {
  const square = computeTargetDimensions(
    2400,
    1600,
    { ...baseResize, mode: 'preset', presetId: '1080x1080', fitMode: 'cover' },
    BUILTIN_PRESETS
  );
  assert.deepEqual({ w: square.width, h: square.height }, { w: 1080, h: 1080 });

  const vertical = computeTargetDimensions(
    2400,
    1600,
    { ...baseResize, mode: 'preset', presetId: '1080x1920', fitMode: 'cover' },
    BUILTIN_PRESETS
  );
  // Without upscaling, 2400x1600 caps 1080x1920 proportionally to 900x1600 (exact 9:16)
  assert.deepEqual({ w: vertical.width, h: vertical.height }, { w: 900, h: 1600 });
  assert.ok(Math.abs(vertical.width / vertical.height - 9 / 16) < 0.001);
});

test('Magic-byte validator recognizes JPEG, PNG, WebP and rejects invalid headers', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]).buffer;
  assert.equal(detectFormatFromMagicBytes(jpeg), 'jpeg');

  const png = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d,
    0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6,
  ]).buffer;
  assert.equal(detectFormatFromMagicBytes(png), 'png');
  assert.equal(detectPngAlphaFromHeader(png), true);

  const webp = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
  ]).buffer;
  assert.equal(detectFormatFromMagicBytes(webp), 'webp');

  const corrupt = new Uint8Array([0x48, 0x45, 0x4c, 0x4c, 0x4f, 0, 0, 0, 0, 0, 0, 0]).buffer;
  assert.equal(detectFormatFromMagicBytes(corrupt), null);
});

test('JPEG EXIF Orientation parser extracts orientation tag 6 (Rotate 90 CW)', () => {
  // Minimal valid JPEG SOI + APP1 Exif header (little-endian II, 1 IFD entry: tag 0x0112 = 6)
  const buf = new ArrayBuffer(42);
  const view = new DataView(buf);
  view.setUint16(0, 0xffd8, false); // SOI
  view.setUint16(2, 0xffe1, false); // APP1
  view.setUint16(4, 38, false); // length
  view.setUint32(6, 0x45786966, false); // "Exif"
  view.setUint16(10, 0x0000, false);
  // TIFF header starts at offset 12
  view.setUint16(12, 0x4949, false); // "II" little-endian
  view.setUint16(14, 42, true);
  view.setUint32(16, 8, true); // IFD0 offset = 8 -> byte 20
  view.setUint16(20, 1, true); // 1 entry
  view.setUint16(22, 0x0112, true); // Orientation tag
  view.setUint16(24, 3, true); // SHORT
  view.setUint32(26, 1, true); // count
  view.setUint16(30, 6, true); // value = 6
  assert.equal(readJpegExifOrientation(buf), 6);
});

test('Output filename builder sanitizes path traversal characters', () => {
  const safe = buildOutputFilename('portrait.png', '../../_resized:*?', 'webp');
  assert.equal(safe, 'portrait...._resized.webp');
});

test('Size estimator warns when PNG lossless cannot guarantee smaller size', () => {
  const cfg = settingsToBatchConfig(getDefaultSettings());
  cfg.compression.outputFormat = 'png';
  const sample: QueuedImage[] = [
    {
      id: '1',
      path: 'photo.jpg',
      relativePath: 'photo.jpg',
      filename: 'photo.jpg',
      format: 'jpeg',
      width: 2000,
      height: 1500,
      fileSize: 500_000,
      exifOrientation: 1,
      hasAlpha: false,
      thumbnailUrl: '',
    },
  ];
  const est = estimateBatchOutput(sample, cfg, BUILTIN_PRESETS);
  assert.equal(est.cannotGuaranteeReduction, true);
  assert.ok(est.reason?.includes('PNG'));
});
