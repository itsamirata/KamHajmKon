import assert from 'node:assert/strict';
import {
  signEitaaInitDataForTest,
  verifyEitaaInitData,
} from '../server/eitaaAuth.ts';
import {
  constantTimeEqual,
  signEitaaInitDataWebCrypto,
  verifyEitaaInitDataWebCrypto,
} from '../worker/src/eitaaAuth.ts';
import worker, { parseAllowedOrigins } from '../worker/src/index.ts';
import {
  computeTargetDimensions,
  getSupportedExplicitFormats,
} from '../src/features/compressor/imageCompressor.ts';
import {
  computePsnr,
  computeSsim,
  estimateConservativeQuality,
  evaluateSampleQuality,
  rgbaToLuminance,
} from '../src/features/compressor/qualityMetrics.ts';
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
  getQualityThresholds,
  hasAlphaInRgba,
  mapLevelToCodecQuality,
  selectBestCandidate,
  verifyBlobHeaderBytes,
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

  // 5. Strict Auto policy: JPEG/PNG only (NEVER WebP or AVIF automatically!)
  const allCaps = { jpeg: true, png: true, webp: true, avif: true };
  const noWebpCaps = { jpeg: true, png: true, webp: false, avif: false };

  const photoProfile: ImageProfile = {
    width: 3200,
    height: 2400,
    fileSize: 3_000_000,
    mime: 'image/jpeg',
    hasAlpha: false,
    alphaCertain: true,
    kind: 'photo',
    classificationConfidence: 0.9,
    bytesPerPixel: 0.39,
  };
  const transparentGraphic: ImageProfile = {
    width: 1200,
    height: 800,
    fileSize: 450_000,
    mime: 'image/png',
    hasAlpha: true,
    alphaCertain: true,
    kind: 'graphic',
    classificationConfidence: 0.92,
    bytesPerPixel: 0.47,
  };
  const opaqueGraphic: ImageProfile = {
    width: 1200,
    height: 800,
    fileSize: 420_000,
    mime: 'image/png',
    hasAlpha: false,
    alphaCertain: true,
    kind: 'graphic',
    classificationConfidence: 0.9,
    bytesPerPixel: 0.44,
  };
  const mixedOpaque: ImageProfile = {
    width: 1800,
    height: 1200,
    fileSize: 900_000,
    mime: 'image/png',
    hasAlpha: false,
    alphaCertain: true,
    kind: 'mixed',
    classificationConfidence: 0.8,
    bytesPerPixel: 0.42,
  };
  const uncertainAlphaProfile: ImageProfile = {
    width: 3000,
    height: 2000,
    fileSize: 2_500_000,
    mime: 'image/png',
    hasAlpha: false,
    alphaCertain: false,
    kind: 'photo',
    classificationConfidence: 0.85,
    bytesPerPixel: 0.42,
  };

  const baseOpts = {
    format: 'auto' as const,
    compressionLevel: 50,
    resizeEnabled: false,
    width: null,
    height: null,
    lockAspectRatio: true,
    preventUpscale: true,
    keepOriginalIfLarger: true,
  };

  // Ordinary opaque JPEG photo -> JPEG only (NO WebP/AVIF!)
  const photoPlan50 = buildCompressionPlan(photoProfile, baseOpts, allCaps);
  assert.ok(photoPlan50.candidates.length > 0);
  assert.ok(photoPlan50.candidates.every((c) => c.mimeType === 'image/jpeg'));
  assert.ok(!photoPlan50.candidates.some((c) => c.mimeType === 'image/webp' || c.mimeType === 'image/avif'));
  assert.equal(photoPlan50.candidates[0].autoMaxLongSide, null); // 50% does not auto-downscale

  // Extreme compression (95%) on large photo applies gentle dimension cap (1920)
  const photoPlan95 = buildCompressionPlan(
    photoProfile,
    { ...baseOpts, compressionLevel: 95 },
    allCaps
  );
  assert.equal(photoPlan95.candidates[0].autoMaxLongSide, 1920);
  assert.ok(!photoPlan95.candidates.some((c) => c.mimeType === 'image/webp' || c.mimeType === 'image/avif'));

  // Transparent graphic -> PNG ONLY (never JPEG, never WebP/AVIF in Auto)
  const alphaPlan = buildCompressionPlan(transparentGraphic, baseOpts, allCaps);
  assert.equal(alphaPlan.candidates.length, 1);
  assert.equal(alphaPlan.candidates[0].mimeType, 'image/png');

  // Uncertain alpha -> conservatively PNG ONLY (never JPEG!)
  const uncertainPlan = buildCompressionPlan(uncertainAlphaProfile, baseOpts, allCaps);
  assert.equal(uncertainPlan.candidates.length, 1);
  assert.equal(uncertainPlan.candidates[0].mimeType, 'image/png');

  // Opaque graphic -> PNG first; high-quality JPEG allowed only at level >= 35
  const opaqueGraphicLow = buildCompressionPlan(
    opaqueGraphic,
    { ...baseOpts, compressionLevel: 20 },
    allCaps
  );
  assert.deepEqual(
    opaqueGraphicLow.candidates.map((c) => c.mimeType),
    ['image/png']
  );
  const opaqueGraphicMid = buildCompressionPlan(
    opaqueGraphic,
    { ...baseOpts, compressionLevel: 50 },
    allCaps
  );
  assert.equal(opaqueGraphicMid.candidates[0].mimeType, 'image/png');
  assert.ok(opaqueGraphicMid.candidates.some((c) => c.mimeType === 'image/jpeg'));
  assert.ok(!opaqueGraphicMid.candidates.some((c) => c.mimeType === 'image/webp' || c.mimeType === 'image/avif'));

  // Mixed opaque -> JPEG + PNG (never WebP/AVIF in Auto)
  const mixedPlan = buildCompressionPlan(mixedOpaque, baseOpts, allCaps);
  assert.ok(mixedPlan.candidates.some((c) => c.mimeType === 'image/jpeg'));
  assert.ok(mixedPlan.candidates.some((c) => c.mimeType === 'image/png'));
  assert.ok(!mixedPlan.candidates.some((c) => c.mimeType === 'image/webp' || c.mimeType === 'image/avif'));

  // Graphic auto dimension cap protects text readability even at 90%
  assert.equal(
    getAutoDimensionCap(transparentGraphic, 90, { ...baseOpts, compressionLevel: 90 }),
    null
  );

  // Explicit 'original' preserves input format (including WebP & AVIF when supported!)
  const origWebpPlan = buildCompressionPlan(
    { ...photoProfile, mime: 'image/webp' },
    { ...baseOpts, format: 'original' },
    allCaps
  );
  assert.equal(origWebpPlan.strictFormat, true);
  assert.deepEqual(origWebpPlan.candidates.map((c) => c.mimeType), ['image/webp']);

  const origAvifPlan = buildCompressionPlan(
    { ...photoProfile, mime: 'image/avif' },
    { ...baseOpts, format: 'original' },
    allCaps
  );
  assert.equal(origAvifPlan.strictFormat, true);
  assert.deepEqual(origAvifPlan.candidates.map((c) => c.mimeType), ['image/avif']);

  // Unsupported explicit WebP returns empty candidate list (NO silent fallback!)
  const unsupportedWebp = buildCompressionPlan(
    photoProfile,
    { ...baseOpts, format: 'image/webp' },
    noWebpCaps
  );
  assert.equal(unsupportedWebp.strictFormat, true);
  assert.equal(unsupportedWebp.candidates.length, 0);

  // Explicit supported format list filters unsupported formats out completely
  assert.deepEqual(
    getSupportedExplicitFormats(noWebpCaps).map((f) => f.mime),
    ['image/jpeg', 'image/png']
  );
  assert.deepEqual(
    getSupportedExplicitFormats(allCaps).map((f) => f.mime),
    ['image/jpeg', 'image/png', 'image/webp', 'image/avif']
  );

  // 6. Pixel classification, 1-pixel alpha scan, SSIM/PSNR, balanced selection, and magic header bytes
  const flatRgba = new Uint8ClampedArray(16 * 4);
  for (let i = 0; i < 16; i++) {
    flatRgba[i * 4] = 255;
    flatRgba[i * 4 + 1] = 255;
    flatRgba[i * 4 + 2] = 255;
    flatRgba[i * 4 + 3] = i === 15 ? 240 : 255; // Single corner pixel transparency
  }
  assert.equal(hasAlphaInRgba(flatRgba).hasAlpha, true);
  assert.equal(hasAlphaInRgba(flatRgba).firstTransparentIndex, 15);
  const classified = classifySampledPixels(flatRgba, 4, 4);
  assert.equal(classified.hasAlpha, true);
  assert.equal(classified.kind, 'graphic');

  // Mixed multi-region image (left side flat graphic, right side textured photo)
  const mixedW = 12;
  const mixedH = 12;
  const mixedRgba = new Uint8ClampedArray(mixedW * mixedH * 4);
  for (let y = 0; y < mixedH; y++) {
    for (let x = 0; x < mixedW; x++) {
      const idx = (y * mixedW + x) * 4;
      if (x < 6) {
        mixedRgba[idx] = 240;
        mixedRgba[idx + 1] = 240;
        mixedRgba[idx + 2] = 240;
      } else {
        const v = (x * 47 + y * 83) % 255;
        mixedRgba[idx] = v;
        mixedRgba[idx + 1] = (v * 3) % 255;
        mixedRgba[idx + 2] = (v * 7) % 255;
      }
      mixedRgba[idx + 3] = 255;
    }
  }
  const mixedClass = classifySampledPixels(mixedRgba, mixedW, mixedH);
  assert.equal(mixedClass.hasAlpha, false);
  assert.equal(mixedClass.kind, 'mixed');

  // Quality metrics: identical -> SSIM 1, PSNR 100; heavily degraded -> low SSIM/PSNR
  const lumaOrig = rgbaToLuminance(mixedRgba);
  assert.equal(computeSsim(lumaOrig, lumaOrig, mixedW, mixedH), 1);
  assert.equal(computePsnr(lumaOrig, lumaOrig), 100);
  const degradedRgba = new Uint8ClampedArray(mixedRgba);
  for (let y = 0; y < mixedH; y++) {
    for (let x = 0; x < mixedW; x++) {
      const idx = (y * mixedW + x) * 4;
      const noise = ((x + y) % 2 === 0 ? 1 : -1) * 55;
      degradedRgba[idx] = Math.min(255, Math.max(0, degradedRgba[idx] + noise));
      degradedRgba[idx + 1] = Math.min(255, Math.max(0, degradedRgba[idx + 1] + noise));
      degradedRgba[idx + 2] = Math.min(255, Math.max(0, degradedRgba[idx + 2] + noise));
    }
  }
  const degradedEval = evaluateSampleQuality(mixedRgba, degradedRgba, mixedW, mixedH);
  assert.ok(degradedEval.metrics.method === 'measured');
  assert.ok(
    (degradedEval.metrics.ssim ?? 1) < 0.85,
    `Expected low SSIM on noisy degraded sample, got ${degradedEval.metrics.ssim}`
  );
  assert.ok(
    (degradedEval.metrics.psnr ?? 100) < 20,
    `Expected low PSNR on noisy degraded sample, got ${degradedEval.metrics.psnr}`
  );
  assert.equal(estimateConservativeQuality(50, 'image/png', 'graphic').method, 'lossless');
  assert.equal(estimateConservativeQuality(50, 'image/jpeg', 'photo').method, 'estimated');

  // Monotonic quality thresholds (0 -> 50 -> 100)
  for (const kind of ['photo', 'graphic', 'mixed'] as const) {
    const t0 = getQualityThresholds(0, kind);
    const t50 = getQualityThresholds(50, kind);
    const t100 = getQualityThresholds(100, kind);
    assert.ok(t0.minSsim > t50.minSsim && t50.minSsim > t100.minSsim);
    assert.ok(t0.minPsnr > t50.minPsnr && t50.minPsnr > t100.minPsnr);
  }

  // Explicit 'original' for JPEG and PNG preserves exact source format
  assert.deepEqual(
    buildCompressionPlan(photoProfile, { ...baseOpts, format: 'original' }, allCaps).candidates.map(
      (c) => c.mimeType
    ),
    ['image/jpeg']
  );
  assert.deepEqual(
    buildCompressionPlan(opaqueGraphic, { ...baseOpts, format: 'original' }, allCaps).candidates.map(
      (c) => c.mimeType
    ),
    ['image/png']
  );

  // Explicit JPEG/PNG/WebP/AVIF strictly emit only the chosen format
  for (const fmt of ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const) {
    const explicitPlan = buildCompressionPlan(photoProfile, { ...baseOpts, format: fmt }, allCaps);
    assert.equal(explicitPlan.strictFormat, true);
    assert.deepEqual(explicitPlan.candidates.map((c) => c.mimeType), [fmt]);
  }

  // Selector keeps original when output is larger than input (unless keepOriginalIfLarger=false)
  const inflatedDecision = selectBestCandidate(
    [
      {
        mimeType: 'image/jpeg',
        blob: 'larger',
        size: 1_200_000,
        width: 1000,
        height: 800,
        reason: 'larger',
        metrics: { ssim: 0.99, psnr: 44, method: 'measured' },
        alphaMismatchRatio: 0,
      },
    ],
    {
      originalSize: 1_000_000,
      profile: photoProfile,
      plan: photoPlan50,
      keepOriginalIfLarger: true,
      resizedByUser: false,
    }
  );
  assert.equal(inflatedDecision.shouldKeepOriginal, true);

  // Balanced selector rejects tiny low-quality candidate in favor of higher-quality candidate
  const thresholds = getQualityThresholds(50, 'photo');
  const decision = selectBestCandidate(
    [
      {
        mimeType: 'image/jpeg',
        blob: 'tiny-bad',
        size: 100_000,
        width: 1000,
        height: 800,
        reason: 'bad',
        metrics: { ssim: thresholds.minSsim - 0.1, psnr: 22, method: 'measured' },
        alphaMismatchRatio: 0,
      },
      {
        mimeType: 'image/jpeg',
        blob: 'good-balanced',
        size: 320_000,
        width: 1000,
        height: 800,
        reason: 'good',
        metrics: { ssim: 0.96, psnr: 37, method: 'measured' },
        alphaMismatchRatio: 0,
      },
    ],
    {
      originalSize: 1_000_000,
      profile: photoProfile,
      plan: photoPlan50,
      keepOriginalIfLarger: true,
      resizedByUser: false,
    }
  );
  assert.equal(decision.shouldKeepOriginal, false);
  assert.equal(decision.winner?.blob, 'good-balanced');

  // Selector keeps original when ALL candidates fail quality thresholds or inflate size
  const allBadDecision = selectBestCandidate(
    [
      {
        mimeType: 'image/jpeg',
        blob: 'too-bad',
        size: 50_000,
        width: 1000,
        height: 800,
        reason: 'too-bad',
        metrics: { ssim: 0.72, psnr: 18, method: 'measured' },
        alphaMismatchRatio: 0,
      },
    ],
    {
      originalSize: 1_000_000,
      profile: photoProfile,
      plan: photoPlan50,
      keepOriginalIfLarger: true,
      resizedByUser: false,
    }
  );
  assert.equal(allBadDecision.shouldKeepOriginal, true);

  // Alpha loss candidate is rejected in Auto mode
  const alphaLossDecision = selectBestCandidate(
    [
      {
        mimeType: 'image/jpeg',
        blob: 'stripped-alpha',
        size: 50_000,
        width: 1000,
        height: 800,
        reason: 'stripped',
        metrics: { ssim: 0.99, psnr: 45, method: 'measured' },
        alphaMismatchRatio: 0.15,
      },
    ],
    {
      originalSize: 500_000,
      profile: transparentGraphic,
      plan: alphaPlan,
      keepOriginalIfLarger: true,
      resizedByUser: false,
    }
  );
  assert.equal(alphaLossDecision.shouldKeepOriginal, true);

  // Magic header bytes verification
  assert.equal(
    verifyBlobHeaderBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]), 'image/jpeg'),
    true
  );
  assert.equal(
    verifyBlobHeaderBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]), 'image/png'),
    true
  );
  assert.equal(
    verifyBlobHeaderBytes(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]), 'image/webp'),
    true
  );
  assert.equal(
    verifyBlobHeaderBytes(new TextEncoder().encode('\0\0\0\x18ftypavif\0\0\0\0'), 'image/avif'),
    true
  );
  assert.equal(
    verifyBlobHeaderBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]), 'image/webp'),
    false
  );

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

  // 12. Standalone Cloudflare Worker (Web Crypto API, CORS, 32KB limit, status/error parity)
  assert.equal(constantTimeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3])), true);
  assert.equal(constantTimeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4])), false);
  assert.equal(constantTimeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2, 3])), false);

  // Cross-parity: Node-signed initData verifies on Web Crypto, and Web-Crypto-signed verifies on Node
  const nowReal = Math.floor(Date.now() / 1000);
  const crossNodeSigned = signEitaaInitDataForTest(
    {
      query_id: 'AAH999',
      auth_date: String(nowReal - 15),
      user: JSON.stringify({ id: 555666, first_name: 'سارا', last_name: 'کریمی' }),
    },
    botToken
  );
  const webCryptoRes = await verifyEitaaInitDataWebCrypto(crossNodeSigned, botToken, {
    nowUnixSeconds: nowReal,
  });
  assert.equal(webCryptoRes.isValid, true);
  if (webCryptoRes.isValid) {
    assert.equal(webCryptoRes.user.id, 555666);
    assert.equal(webCryptoRes.user.fullName, 'سارا کریمی');
  }

  const crossWebSigned = await signEitaaInitDataWebCrypto(
    {
      query_id: 'AAH777',
      auth_date: String(nowReal - 10),
      user: JSON.stringify({ id: 777888, first_name: 'رضا', username: 'reza_w' }),
    },
    botToken
  );
  const nodeCheck = verifyEitaaInitData(crossWebSigned, botToken, { nowUnixSeconds: nowReal });
  assert.equal(nodeCheck.isValid, true);

  // Wildcard & malformed origins are rejected by allowlist parser
  const parsedOrigins = parseAllowedOrigins(
    'https://user.github.io/, *, invalid-origin, http://localhost:3000 '
  );
  assert.equal(parsedOrigins.has('https://user.github.io'), true);
  assert.equal(parsedOrigins.has('http://localhost:3000'), true);
  assert.equal(parsedOrigins.has('*'), false);
  assert.equal(parsedOrigins.size, 2);

  const workerEnv = {
    EITAA_BOT_TOKEN: botToken,
    EITAA_INIT_DATA_MAX_AGE_SEC: '86400',
    ALLOWED_ORIGINS: 'https://user.github.io',
  };

  // GET /api/health
  const healthOk = await worker.fetch(
    new Request('https://api.example.workers.dev/api/health', {
      headers: { Origin: 'https://user.github.io' },
    }),
    workerEnv
  );
  assert.equal(healthOk.status, 200);
  assert.equal(healthOk.headers.get('Access-Control-Allow-Origin'), 'https://user.github.io');
  assert.deepEqual(await healthOk.json(), { ok: true, eitaaAuthConfigured: true });

  const healthUnconf = await worker.fetch(
    new Request('https://api.example.workers.dev/api/health'),
    { ALLOWED_ORIGINS: 'https://user.github.io' }
  );
  assert.deepEqual(await healthUnconf.json(), { ok: true, eitaaAuthConfigured: false });

  // OPTIONS preflight allowed vs disallowed
  const preflightOk = await worker.fetch(
    new Request('https://api.example.workers.dev/api/eitaa/auth', {
      method: 'OPTIONS',
      headers: { Origin: 'https://user.github.io' },
    }),
    workerEnv
  );
  assert.equal(preflightOk.status, 204);
  assert.equal(preflightOk.headers.get('Access-Control-Allow-Origin'), 'https://user.github.io');

  const preflightBlocked = await worker.fetch(
    new Request('https://api.example.workers.dev/api/eitaa/auth', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example.com' },
    }),
    workerEnv
  );
  assert.equal(preflightBlocked.status, 403);
  assert.equal(preflightBlocked.headers.get('Access-Control-Allow-Origin'), null);

  // POST /api/eitaa/auth success
  const authOk = await worker.fetch(
    new Request('https://api.example.workers.dev/api/eitaa/auth', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://user.github.io',
      },
      body: JSON.stringify({ initData: crossWebSigned }),
    }),
    workerEnv
  );
  assert.equal(authOk.status, 200);
  assert.equal(authOk.headers.get('Cache-Control'), 'no-store');
  assert.equal(authOk.headers.get('Access-Control-Allow-Origin'), 'https://user.github.io');
  const authOkBody = (await authOk.json()) as { ok: boolean; user: { id: number } };
  assert.equal(authOkBody.ok, true);
  assert.equal(authOkBody.user.id, 777888);

  // Missing bot token -> 503
  const authNoToken = await worker.fetch(
    new Request('https://api.example.workers.dev/api/eitaa/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: crossWebSigned }),
    }),
    {}
  );
  assert.equal(authNoToken.status, 503);
  assert.equal(((await authNoToken.json()) as { error: string }).error, 'missing_bot_token');

  // Tampered initData -> 401
  const authBad = await worker.fetch(
    new Request('https://api.example.workers.dev/api/eitaa/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: crossWebSigned.replace('777888', '777889') }),
    }),
    workerEnv
  );
  assert.equal(authBad.status, 401);

  // Malformed JSON -> 400 invalid_json
  const authMalformed = await worker.fetch(
    new Request('https://api.example.workers.dev/api/eitaa/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad json',
    }),
    workerEnv
  );
  assert.equal(authMalformed.status, 400);
  assert.equal(((await authMalformed.json()) as { error: string }).error, 'invalid_json');

  // Oversized body > 32KB (without Content-Length via stream) -> 413 payload_too_large
  const hugeStream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(`{"initData":"${'a'.repeat(33 * 1024)}"}`));
      controller.close();
    },
  });
  const authHuge = await worker.fetch(
    new Request('https://api.example.workers.dev/api/eitaa/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: hugeStream,
      // @ts-expect-error Node fetch requires duplex for streamed Request bodies
      duplex: 'half',
    }),
    workerEnv
  );
  assert.equal(authHuge.status, 413);
  assert.equal(((await authHuge.json()) as { error: string }).error, 'payload_too_large');

  // Wrong method -> 405 & unknown route -> 404
  const methodWrong = await worker.fetch(
    new Request('https://api.example.workers.dev/api/eitaa/auth', { method: 'GET' }),
    workerEnv
  );
  assert.equal(methodWrong.status, 405);
  const notFound = await worker.fetch(
    new Request('https://api.example.workers.dev/api/other'),
    workerEnv
  );
  assert.equal(notFound.status, 404);

  console.log('ALL SMART ENGINE, AUTH, ACCOUNT, ARCHIVE V2, WORKER & UTILITY TESTS PASSED');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
