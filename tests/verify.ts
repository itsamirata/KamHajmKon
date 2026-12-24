import assert from 'node:assert/strict';
import {
  signEitaaInitDataForTest,
  verifyEitaaInitData,
} from '../server/eitaaAuth.ts';
import { computeTargetDimensions } from '../src/features/compressor/imageCompressor.ts';
import {
  getUserSettingsKey,
  getUserThemeKey,
  GUEST_SETTINGS_KEY,
} from '../src/features/compressor/settings.ts';
import {
  computeScopeStorageBytes,
  evaluateStorageNearLimit,
  getHistoryEntryDownloadName,
  getHistoryScopeKey,
  isQuotaExceededError,
  makeBlobKey,
  paginateHistoryList,
} from '../src/features/history/historyDb.ts';
import {
  buildCompressionPlan,
  classifySampledPixels,
  getAutoDimensionCap,
  getCompressionLevelLabel,
  mapLevelToCodecQuality,
} from '../src/features/compressor/smartEngine.ts';
import type { ImageProfile } from '../src/types/compressor.ts';
import {
  calculateSavings,
  formatFileSize,
  formatSavingsPercent,
  mimeToExtension,
  mimeToShortLabel,
  sanitizeDownloadName,
} from '../src/utils/fileSize.ts';
import { createZipBlob } from '../src/utils/zip.ts';

async function runTests() {
  const botToken = '123456:TEST_EITAA_BOT_TOKEN_ONLY_FOR_TESTS';
  const now = 1_760_000_000;

  // 1. Valid signed initData succeeds and returns parsed verified user
  const validInitData = signEitaaInitDataForTest(
    {
      query_id: 'AAH12345',
      auth_date: String(now - 30),
      user: JSON.stringify({
        id: 987654321,
        first_name: 'امیررضا',
        last_name: 'محمدی',
        username: 'amir_test',
        language_code: 'fa',
      }),
    },
    botToken
  );

  const okResult = verifyEitaaInitData(validInitData, botToken, { nowUnixSeconds: now });
  assert.equal(okResult.isValid, true);
  if (okResult.isValid) {
    assert.equal(okResult.user.id, 987654321);
    assert.equal(okResult.user.firstName, 'امیررضا');
    assert.equal(okResult.user.fullName, 'امیررضا محمدی');
  }

  // 2. Tampered user payload fails HMAC check
  const tampered = validInitData.replace(
    encodeURIComponent('امیررضا'),
    encodeURIComponent('هکر')
  );
  assert.equal(
    verifyEitaaInitData(tampered, botToken, { nowUnixSeconds: now }).isValid,
    false
  );

  // 3. Wrong/missing token, expired/future auth_date, bad hash, oversized payload fail
  assert.equal(
    verifyEitaaInitData(validInitData, '999:OTHER', { nowUnixSeconds: now }).isValid,
    false
  );
  assert.equal(
    verifyEitaaInitData(validInitData, undefined, { nowUnixSeconds: now }).isValid,
    false
  );
  const expired = signEitaaInitDataForTest(
    { auth_date: String(now - 90_000), user: JSON.stringify({ id: 1, first_name: 'Ali' }) },
    botToken
  );
  assert.equal(verifyEitaaInitData(expired, botToken, { nowUnixSeconds: now }).isValid, false);
  const future = signEitaaInitDataForTest(
    { auth_date: String(now + 600), user: JSON.stringify({ id: 1, first_name: 'Ali' }) },
    botToken
  );
  assert.equal(verifyEitaaInitData(future, botToken, { nowUnixSeconds: now }).isValid, false);
  assert.equal(verifyEitaaInitData('auth_date=123', botToken).isValid, false);
  assert.equal(verifyEitaaInitData('a'.repeat(9000), botToken).isValid, false);

  // 4. Smart compression slider labels & non-linear monotonic curve (0 -> 100)
  assert.equal(getCompressionLevelLabel(0), 'ملایم');
  assert.equal(getCompressionLevelLabel(29), 'ملایم');
  assert.equal(getCompressionLevelLabel(50), 'متعادل');
  assert.equal(getCompressionLevelLabel(75), 'قوی');
  assert.equal(getCompressionLevelLabel(100), 'حداکثر');

  for (const mime of ['image/webp', 'image/avif', 'image/jpeg'] as const) {
    const q0 = mapLevelToCodecQuality(0, mime, 'photo')!;
    const q25 = mapLevelToCodecQuality(25, mime, 'photo')!;
    const q50 = mapLevelToCodecQuality(50, mime, 'photo')!;
    const q75 = mapLevelToCodecQuality(75, mime, 'photo')!;
    const q100 = mapLevelToCodecQuality(100, mime, 'photo')!;
    assert.ok(q0 > q25 && q25 > q50 && q50 > q75 && q75 > q100, `Monotonic check failed for ${mime}`);
  }
  assert.equal(mapLevelToCodecQuality(80, 'image/png', 'graphic'), undefined);

  // 5. Smart planner selects modern formats & preserves transparency
  const photoProfile: ImageProfile = {
    width: 3200,
    height: 2400,
    fileSize: 3_000_000,
    mime: 'image/jpeg',
    hasAlpha: false,
    kind: 'photo',
    bytesPerPixel: 0.39,
  };
  const transparentGraphic: ImageProfile = {
    width: 1200,
    height: 800,
    fileSize: 450_000,
    mime: 'image/png',
    hasAlpha: true,
    kind: 'graphic',
    bytesPerPixel: 0.47,
  };

  const photoPlan50 = buildCompressionPlan(
    photoProfile,
    {
      format: 'auto',
      compressionLevel: 50,
      resizeEnabled: false,
      width: null,
      height: null,
      lockAspectRatio: true,
      preventUpscale: true,
      keepOriginalIfLarger: true,
    },
    { webp: true, avif: true }
  );
  assert.ok(photoPlan50.candidates.some((c) => c.mimeType === 'image/avif'));
  assert.ok(photoPlan50.candidates.some((c) => c.mimeType === 'image/webp'));
  assert.ok(photoPlan50.candidates.some((c) => c.mimeType === 'image/jpeg'));
  assert.equal(photoPlan50.candidates[0].autoMaxLongSide, null); // 50% does not auto-downscale

  const photoPlan95 = buildCompressionPlan(
    photoProfile,
    {
      format: 'auto',
      compressionLevel: 95,
      resizeEnabled: false,
      width: null,
      height: null,
      lockAspectRatio: true,
      preventUpscale: true,
      keepOriginalIfLarger: true,
    },
    { webp: true, avif: true }
  );
  assert.equal(photoPlan95.candidates[0].autoMaxLongSide, 1440);

  // Transparent graphic MUST never include opaque JPEG candidate in auto mode
  const alphaPlan = buildCompressionPlan(
    transparentGraphic,
    {
      format: 'auto',
      compressionLevel: 50,
      resizeEnabled: false,
      width: null,
      height: null,
      lockAspectRatio: true,
      preventUpscale: true,
      keepOriginalIfLarger: true,
    },
    { webp: true, avif: true }
  );
  assert.ok(!alphaPlan.candidates.some((c) => c.mimeType === 'image/jpeg'));
  assert.ok(alphaPlan.candidates.some((c) => c.mimeType === 'image/webp'));

  // Graphic auto dimension cap protects text readability until >= 92%
  assert.equal(
    getAutoDimensionCap(transparentGraphic, 85, {
      format: 'auto',
      compressionLevel: 85,
      resizeEnabled: false,
      width: null,
      height: null,
      lockAspectRatio: true,
      preventUpscale: true,
      keepOriginalIfLarger: true,
    }),
    null
  );

  // 6. Pixel classification detects alpha transparency and flat graphics
  const flatRgba = new Uint8ClampedArray(16 * 4);
  for (let i = 0; i < 16; i++) {
    flatRgba[i * 4] = 255;
    flatRgba[i * 4 + 1] = 255;
    flatRgba[i * 4 + 2] = 255;
    flatRgba[i * 4 + 3] = i === 0 ? 120 : 255;
  }
  const classified = classifySampledPixels(flatRgba, 4, 4);
  assert.equal(classified.hasAlpha, true);
  assert.equal(classified.kind, 'graphic');

  // 7. Per-user preference & history scope keys isolate verified Eitaa accounts cleanly
  assert.equal(getUserSettingsKey(null), GUEST_SETTINGS_KEY);
  assert.equal(getUserSettingsKey(12345), 'kamhajmkon_prefs_eitaa_12345_v3');
  assert.notEqual(getUserSettingsKey(111), getUserSettingsKey(222));
  assert.notEqual(getUserThemeKey(111), getUserThemeKey(222));
  assert.equal(getHistoryScopeKey(null), 'guest');
  assert.equal(getHistoryScopeKey(12345), 'eitaa:12345');
  assert.notEqual(getHistoryScopeKey(111), getHistoryScopeKey(222));

  // 8. File sizes, AVIF labels, savings math, sanitization
  assert.equal(formatFileSize(512, false), '512 B');
  assert.equal(formatFileSize(1024 * 50, false), '50 KB');
  assert.equal(mimeToExtension('image/avif'), 'avif');
  assert.equal(mimeToShortLabel('image/avif'), 'AVIF');
  assert.equal(calculateSavings(1000, 350).savedPercent, 65);
  assert.equal(formatSavingsPercent(65), '۶۵٪ کاهش');
  assert.equal(sanitizeDownloadName('../../evil<name>?.PNG', 'avif'), 'evilname-compressed.avif');

  // 9. Resize & auto-cap math never upscales
  assert.deepEqual(
    computeTargetDimensions(4000, 2000, {
      resizeEnabled: true,
      width: 1000,
      height: null,
      lockAspectRatio: true,
      preventUpscale: true,
    }),
    { width: 1000, height: 500 }
  );
  assert.deepEqual(
    computeTargetDimensions(
      800,
      600,
      {
        resizeEnabled: false,
        width: null,
        height: null,
        lockAspectRatio: true,
        preventUpscale: true,
      },
      1440
    ),
    { width: 800, height: 600 }
  );
  assert.deepEqual(
    computeTargetDimensions(
      2880,
      1440,
      {
        resizeEnabled: false,
        width: null,
        height: null,
        lockAspectRatio: true,
        preventUpscale: true,
      },
      1440
    ),
    { width: 1440, height: 720 }
  );

  // 10. Zero-dependency ZIP structure
  const zipBlob = await createZipBlob([
    { name: 'photo.avif', blob: new Blob([new Uint8Array([1, 2, 3])]) },
    { name: 'photo.avif', blob: new Blob([new Uint8Array([4, 5])]) },
  ]);
  const zipBytes = new Uint8Array(await zipBlob.arrayBuffer());
  const view = new DataView(zipBytes.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50);
  const text = new TextDecoder().decode(zipBytes);
  assert.ok(text.includes('photo.avif') && text.includes('photo-2.avif'));
  assert.equal(view.getUint32(zipBytes.length - 22, true), 0x06054b50);

  // 11. Archive v2 helpers: blob keys, storage calculation, quota evaluation, cursor pagination, filename fallback
  assert.equal(makeBlobKey('hist-1', 'compressed'), 'hist-1:compressed');
  assert.equal(makeBlobKey('hist-1', 'original'), 'hist-1:original');

  const dummyEntries = [
    { id: 'a', createdAt: 1000, compressedBlobSize: 200, originalBlobSize: 300 },
    { id: 'b', createdAt: 2000, compressedBlobSize: 150, originalBlobSize: 250 },
    { id: 'c', createdAt: 2000, compressedBlobSize: 100, originalBlobSize: 100 },
    { id: 'd', createdAt: 3000, storedBytes: 400 },
  ];
  assert.equal(computeScopeStorageBytes(dummyEntries), 1500);

  // Cursor pagination keeps newest-first order and handles identical timestamps cleanly
  const page1 = paginateHistoryList(dummyEntries, 2, null);
  assert.deepEqual(
    page1.items.map((e) => e.id),
    ['d', 'c']
  );
  assert.equal(page1.hasMore, true);
  const page2 = paginateHistoryList(dummyEntries, 2, page1.nextCursor);
  assert.deepEqual(
    page2.items.map((e) => e.id),
    ['b', 'a']
  );
  assert.equal(page2.hasMore, false);
  assert.equal(page2.nextCursor, null);

  // Quota evaluation triggers nearLimit at >= 80% used or < 25 MB free
  assert.equal(evaluateStorageNearLimit(50, 1000).nearLimit, true); // < 25 MB free
  assert.equal(
    evaluateStorageNearLimit(400 * 1024 * 1024, 500 * 1024 * 1024).nearLimit,
    true
  ); // 80%
  assert.equal(
    evaluateStorageNearLimit(100 * 1024 * 1024, 500 * 1024 * 1024).nearLimit,
    false
  ); // 20%, 400 MB free
  assert.equal(evaluateStorageNearLimit(null, null).nearLimit, false);

  // Quota error detection
  const quotaErr = new Error('Storage limit exceeded');
  quotaErr.name = 'QuotaExceededError';
  assert.equal(isQuotaExceededError(quotaErr), true);
  assert.equal(isQuotaExceededError(new Error('Network down')), false);

  assert.equal(
    getHistoryEntryDownloadName({
      id: 'h1',
      scopeKey: 'guest',
      createdAt: 1,
      originalName: 'my photo.png',
      outputMime: 'image/webp',
      originalMime: 'image/png',
      originalSize: 100,
      compressedSize: 50,
      savedBytes: 50,
      savedPercent: 50,
      originalWidth: 10,
      originalHeight: 10,
      outputWidth: 10,
      outputHeight: 10,
      compressionLevel: 50,
      keptOriginal: false,
    }),
    'my photo-compressed.webp'
  );

  console.log('ALL SMART ENGINE, AUTH, ACCOUNT, ARCHIVE V2 & UTILITY TESTS PASSED');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
