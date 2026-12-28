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
import worker, {
  handleWorkerRequest,
  parseAllowedOrigins,
} from '../worker/src/index.ts';
import {
  computeNextReminderDelaySeconds,
  computeRetryBackoffSeconds,
  MAX_REMINDER_INTERVAL_SEC,
  MIN_REMINDER_INTERVAL_SEC,
  type EitaaUserRow,
} from '../worker/src/db.ts';
import {
  classifyEitaaSendError,
  sanitizeRecipientName,
  sendEitaaDirectMessage,
} from '../worker/src/eitaaMessaging.ts';
import {
  formatReminderMessage,
  formatWelcomeMessage,
} from '../worker/src/messages/index.ts';
import { processScheduledMessages } from '../worker/src/reminders.ts';
import type { D1Database, D1PreparedStatement, D1Result } from '../worker/src/types.ts';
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
  assert.deepEqual(await healthOk.json(), {
    ok: true,
    eitaaAuthConfigured: true,
    messagingConfigured: false,
  });

  const healthUnconf = await worker.fetch(
    new Request('https://api.example.workers.dev/api/health'),
    { ALLOWED_ORIGINS: 'https://user.github.io' }
  );
  assert.deepEqual(await healthUnconf.json(), {
    ok: true,
    eitaaAuthConfigured: false,
    messagingConfigured: false,
  });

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

  // 13. Eitaa messaging templates, sanitization, timing, error classification, and D1 flows
  // 13a. allows_write_to_pm extraction in verifyEitaaInitDataWebCrypto
  const initWithWriteTrue = await signEitaaInitDataWebCrypto(
    {
      auth_date: String(nowReal - 5),
      user: JSON.stringify({ id: 444555, first_name: 'مریم', allows_write_to_pm: true }),
    },
    botToken
  );
  const parsedTrue = await verifyEitaaInitDataWebCrypto(initWithWriteTrue, botToken, {
    nowUnixSeconds: nowReal,
  });
  assert.equal(parsedTrue.isValid, true);
  if (parsedTrue.isValid) {
    assert.equal(parsedTrue.user.allowsWriteToPm, true);
  }

  const initWithWriteFalse = await signEitaaInitDataWebCrypto(
    {
      auth_date: String(nowReal - 5),
      user: JSON.stringify({ id: 444555, first_name: 'مریم', allows_write_to_pm: false }),
    },
    botToken
  );
  const parsedFalse = await verifyEitaaInitDataWebCrypto(initWithWriteFalse, botToken, {
    nowUnixSeconds: nowReal,
  });
  assert.equal(parsedFalse.isValid, true);
  if (parsedFalse.isValid) {
    assert.equal(parsedFalse.user.allowsWriteToPm, false);
  }

  // 13b. Sanitization & centralized templates
  assert.equal(sanitizeRecipientName('  علی\n**مدیر** `[test]`  '), 'علی مدیر test');
  assert.ok(formatWelcomeMessage('علی').includes('علی'));
  assert.ok(!formatWelcomeMessage('').includes('undefined'));
  assert.ok(formatReminderMessage(1, 'سارا').includes('سارا'));
  assert.notEqual(formatReminderMessage(1, 'سارا'), formatReminderMessage(2, 'سارا'));
  assert.notEqual(formatReminderMessage(2, 'سارا'), formatReminderMessage(3, 'سارا'));

  // 13c. Variable 48-72h interval bounds and exponential backoff
  assert.equal(computeNextReminderDelaySeconds(() => 0), MIN_REMINDER_INTERVAL_SEC);
  assert.equal(computeNextReminderDelaySeconds(() => 1), MAX_REMINDER_INTERVAL_SEC);
  const midDelay = computeNextReminderDelaySeconds(() => 0.5);
  assert.ok(midDelay > MIN_REMINDER_INTERVAL_SEC && midDelay < MAX_REMINDER_INTERVAL_SEC);
  assert.ok(computeRetryBackoffSeconds(2, 'transient') > computeRetryBackoffSeconds(1, 'transient'));
  assert.equal(computeRetryBackoffSeconds(10, 'rate_or_credit'), 24 * 3600);

  // 13d. Error classification & SSRF endpoint allowlist
  assert.equal(classifyEitaaSendError(403, 'bot was blocked by the user').kind, 'permanent_permission');
  assert.equal(classifyEitaaSendError(429, 'too many requests').kind, 'retryable_rate_or_credit');
  assert.equal(classifyEitaaSendError(200, 'اعتبار کافی نیست').kind, 'retryable_rate_or_credit');
  assert.equal(classifyEitaaSendError(500, 'server error').kind, 'retryable_transient');
  const blockedUrlRes = await sendEitaaDirectMessage({
    botToken,
    chatId: '12345',
    text: 'hello',
    endpointUrl: 'https://evil.example.com/api/app/sendMessage',
  });
  assert.equal(blockedUrlRes.ok, false);
  if (!blockedUrlRes.ok) assert.equal(blockedUrlRes.errorCode, 'invalid_endpoint');

  const invalidChatRes = await sendEitaaDirectMessage({
    botToken,
    chatId: 'abc-123',
    text: 'hello',
  });
  assert.equal(invalidChatRes.ok, false);
  if (!invalidChatRes.ok) assert.equal(invalidChatRes.errorCode, 'invalid_chat_id');

  // 13e. In-memory D1 mock verifying real SQL flows, atomic claims, welcome once, 48-72h cadence, activity reset, max 3 cap, and revocation
  function createMockD1() {
    const users = new Map<string, EitaaUserRow>();
    const events = new Map<string, Record<string, unknown>>();

    function makeStmt(query: string, boundValues: unknown[] = []): D1PreparedStatement {
      const normalized = query.replace(/\s+/g, ' ').trim();
      return {
        bind(...values: unknown[]) {
          return makeStmt(query, values);
        },
        async first<T>() {
          const res = await this.all<T>();
          return res.results[0] ?? null;
        },
        async all<T>(): Promise<D1Result<T>> {
          if (normalized.startsWith('SELECT * FROM eitaa_users WHERE eitaa_user_id = ? AND welcome_claim_token = ?')) {
            const row = users.get(String(boundValues[0]));
            return {
              success: true,
              meta: {},
              results: row && row.welcome_claim_token === boundValues[1] ? ([{ ...row }] as T[]) : [],
            };
          }
          if (normalized.startsWith('SELECT * FROM eitaa_users WHERE eitaa_user_id = ? AND reminder_claim_token = ?')) {
            const row = users.get(String(boundValues[0]));
            return {
              success: true,
              meta: {},
              results: row && row.reminder_claim_token === boundValues[1] ? ([{ ...row }] as T[]) : [],
            };
          }
          if (normalized.startsWith('SELECT * FROM eitaa_users WHERE eitaa_user_id = ?') || normalized.startsWith('SELECT eitaa_user_id FROM eitaa_users WHERE eitaa_user_id = ?')) {
            const row = users.get(String(boundValues[0]));
            return {
              success: true,
              meta: {},
              results: row ? ([{ ...row }] as T[]) : [],
            };
          }
          if (normalized.includes('FROM eitaa_users WHERE write_access_status = \'granted\' AND welcome_sent_at IS NULL')) {
            const [maxAttempts, now] = boundValues as [number, number];
            const out = Array.from(users.values())
              .filter(
                (u) =>
                  u.write_access_status === 'granted' &&
                  u.welcome_sent_at === null &&
                  u.welcome_attempts < maxAttempts &&
                  (u.welcome_status === 'pending' ||
                    u.welcome_status === 'failed' ||
                    (u.welcome_status === 'sending' &&
                      (u.welcome_claim_until === null || u.welcome_claim_until < now)))
              )
              .map((u) => ({ eitaa_user_id: u.eitaa_user_id }));
            return { success: true, meta: {}, results: out as T[] };
          }
          if (normalized.includes('FROM eitaa_users WHERE reminders_enabled = 1 AND write_access_status = \'granted\'')) {
            const [maxCount, now, minInactiveBefore, , , maxAttempts] = boundValues as number[];
            const out = Array.from(users.values())
              .filter(
                (u) =>
                  u.reminders_enabled === 1 &&
                  u.write_access_status === 'granted' &&
                  u.reminder_count < maxCount &&
                  u.next_reminder_at !== null &&
                  u.next_reminder_at <= now &&
                  u.last_activity_at <= minInactiveBefore &&
                  (u.reminder_next_retry_at === null || u.reminder_next_retry_at <= now) &&
                  (u.reminder_claim_until === null || u.reminder_claim_until < now) &&
                  u.reminder_attempts < maxAttempts
              )
              .map((u) => ({ eitaa_user_id: u.eitaa_user_id }));
            return { success: true, meta: {}, results: out as T[] };
          }
          throw new Error(`Unhandled SELECT in mock D1: ${normalized}`);
        },
        async run<T>(): Promise<D1Result<T>> {
          if (normalized.startsWith('INSERT INTO eitaa_users')) {
            const [
              userId, firstName, lastName, username, languageCode,
              writeAccessStatus, writeAccessSource, writeAccessUpdatedAt,
              lastActivityAt, nextReminderAt, createdAt, updatedAt,
            ] = boundValues;
            const id = String(userId);
            if (users.has(id)) return { success: true, meta: { changes: 0 }, results: [] };
            users.set(id, {
              eitaa_user_id: id,
              first_name: String(firstName),
              last_name: lastName as string | null,
              username: username as string | null,
              language_code: languageCode as string | null,
              write_access_status: writeAccessStatus as EitaaUserRow['write_access_status'],
              write_access_source: String(writeAccessSource),
              write_access_updated_at: writeAccessUpdatedAt as number | null,
              reminders_enabled: 1,
              welcome_status: 'pending',
              welcome_sent_at: null,
              welcome_attempts: 0,
              welcome_claim_token: null,
              welcome_claim_until: null,
              welcome_last_error: null,
              last_activity_at: Number(lastActivityAt),
              activity_source: 'open',
              reminder_count: 0,
              next_reminder_at: nextReminderAt as number | null,
              last_reminder_sent_at: null,
              reminder_claim_token: null,
              reminder_claim_until: null,
              reminder_attempts: 0,
              reminder_last_error: null,
              reminder_next_retry_at: null,
              created_at: Number(createdAt),
              updated_at: Number(updatedAt),
            });
            return { success: true, meta: { changes: 1 }, results: [] };
          }
          if (normalized.startsWith('INSERT INTO messaging_events')) {
            const [userId, eventType, idempotencyKey, status, errorCode, attemptNumber, createdAt] =
              boundValues;
            events.set(String(idempotencyKey), {
              eitaa_user_id: userId,
              event_type: eventType,
              idempotency_key: idempotencyKey,
              status,
              error_code: errorCode,
              attempt_number: attemptNumber,
              created_at: createdAt,
            });
            return { success: true, meta: { changes: 1 }, results: [] };
          }
          if (normalized.startsWith("UPDATE eitaa_users SET welcome_status = 'sending'")) {
            const [claimToken, claimUntil, now, userId, maxAttempts] = boundValues as [
              string, number, number, string, number
            ];
            const row = users.get(userId);
            if (
              !row ||
              row.write_access_status !== 'granted' ||
              row.welcome_sent_at !== null ||
              row.welcome_attempts >= maxAttempts ||
              !(
                row.welcome_status === 'pending' ||
                row.welcome_status === 'failed' ||
                (row.welcome_status === 'sending' &&
                  (row.welcome_claim_until === null || row.welcome_claim_until < now))
              )
            ) {
              return { success: true, meta: { changes: 0 }, results: [] };
            }
            row.welcome_status = 'sending';
            row.welcome_claim_token = claimToken;
            row.welcome_claim_until = claimUntil;
            row.welcome_attempts += 1;
            row.updated_at = now;
            return { success: true, meta: { changes: 1 }, results: [] };
          }
          if (normalized.startsWith("UPDATE eitaa_users SET welcome_status = 'sent'")) {
            const [now, , userId, claimToken] = boundValues as [number, number, string, string];
            const row = users.get(userId);
            if (!row || row.welcome_claim_token !== claimToken) {
              return { success: true, meta: { changes: 0 }, results: [] };
            }
            row.welcome_status = 'sent';
            row.welcome_sent_at = now;
            row.welcome_claim_token = null;
            row.welcome_claim_until = null;
            row.welcome_last_error = null;
            row.updated_at = now;
            return { success: true, meta: { changes: 1 }, results: [] };
          }
          if (normalized.startsWith("UPDATE eitaa_users SET welcome_status = 'failed'")) {
            const [errCode, revoke, , now, , , userId, claimToken] = boundValues as [
              string, number, number, number, number, number, string, string
            ];
            const row = users.get(userId);
            if (!row || row.welcome_claim_token !== claimToken) {
              return { success: true, meta: { changes: 0 }, results: [] };
            }
            row.welcome_status = 'failed';
            row.welcome_claim_token = null;
            row.welcome_claim_until = null;
            row.welcome_last_error = errCode;
            if (revoke === 1) {
              row.write_access_status = 'revoked';
              row.write_access_updated_at = now;
              row.next_reminder_at = null;
            }
            row.updated_at = now;
            return { success: true, meta: { changes: 1 }, results: [] };
          }
          if (normalized.startsWith('UPDATE eitaa_users SET reminder_claim_token = ?')) {
            const [claimToken, claimUntil, now, userId, maxCount, , minInactiveBefore, , , maxAttempts] =
              boundValues as [string, number, number, string, number, number, number, number, number, number];
            const row = users.get(userId);
            if (
              !row ||
              row.reminders_enabled !== 1 ||
              row.write_access_status !== 'granted' ||
              row.reminder_count >= maxCount ||
              row.next_reminder_at === null ||
              row.next_reminder_at > now ||
              row.last_activity_at > minInactiveBefore ||
              (row.reminder_next_retry_at !== null && row.reminder_next_retry_at > now) ||
              (row.reminder_claim_until !== null && row.reminder_claim_until >= now) ||
              row.reminder_attempts >= maxAttempts
            ) {
              return { success: true, meta: { changes: 0 }, results: [] };
            }
            row.reminder_claim_token = claimToken;
            row.reminder_claim_until = claimUntil;
            row.reminder_attempts += 1;
            row.updated_at = now;
            return { success: true, meta: { changes: 1 }, results: [] };
          }
          if (normalized.startsWith('UPDATE eitaa_users SET reminder_count = ?')) {
            const [newCount, now, nextReminderAt, , userId, claimToken] = boundValues as [
              number, number, number | null, number, string, string
            ];
            const row = users.get(userId);
            if (!row || row.reminder_claim_token !== claimToken) {
              return { success: true, meta: { changes: 0 }, results: [] };
            }
            row.reminder_count = newCount;
            row.last_reminder_sent_at = now;
            row.next_reminder_at = nextReminderAt;
            row.reminder_attempts = 0;
            row.reminder_last_error = null;
            row.reminder_next_retry_at = null;
            row.reminder_claim_token = null;
            row.reminder_claim_until = null;
            row.updated_at = now;
            return { success: true, meta: { changes: 1 }, results: [] };
          }
          if (normalized.startsWith('UPDATE eitaa_users SET reminder_last_error = ?')) {
            const [errCode, nextRetryAt, revoke, , now, , , userId, claimToken] = boundValues as [
              string, number | null, number, number, number, number, number, string, string
            ];
            const row = users.get(userId);
            if (!row || row.reminder_claim_token !== claimToken) {
              return { success: true, meta: { changes: 0 }, results: [] };
            }
            row.reminder_last_error = errCode;
            row.reminder_next_retry_at = nextRetryAt;
            row.reminder_claim_token = null;
            row.reminder_claim_until = null;
            if (revoke === 1) {
              row.write_access_status = 'revoked';
              row.write_access_updated_at = now;
              row.next_reminder_at = null;
            }
            row.updated_at = now;
            return { success: true, meta: { changes: 1 }, results: [] };
          }
          if (normalized.startsWith('UPDATE eitaa_users SET first_name = ?')) {
            const [firstName, lastName, username, languageCode, promote, , , now, , nextReminderAt, , userId] =
              boundValues as [string, string | null, string | null, string | null, number, number, number, number, number, number, number, string];
            const row = users.get(userId);
            if (!row) return { success: true, meta: { changes: 0 }, results: [] };
            row.first_name = firstName;
            row.last_name = lastName;
            row.username = username;
            row.language_code = languageCode;
            if (promote === 1) {
              row.write_access_status = 'granted';
              row.write_access_source = 'init_data';
              row.write_access_updated_at = now;
            }
            row.last_activity_at = now;
            row.activity_source = 'open';
            row.reminder_count = 0;
            row.reminder_attempts = 0;
            row.reminder_last_error = null;
            row.reminder_next_retry_at = null;
            row.reminder_claim_token = null;
            row.reminder_claim_until = null;
            row.next_reminder_at = row.reminders_enabled === 1 ? nextReminderAt : null;
            row.updated_at = now;
            return { success: true, meta: { changes: 1 }, results: [] };
          }
          if (normalized.startsWith('UPDATE eitaa_users SET write_access_status = ?')) {
            const [nextStatus, now, , nextReminderAt, , , , , userId] = boundValues as [
              EitaaUserRow['write_access_status'], number, string, number | null, string, string, string, number, string
            ];
            const row = users.get(userId);
            if (!row) return { success: true, meta: { changes: 0 }, results: [] };
            row.write_access_status = nextStatus;
            row.write_access_source = 'sdk_callback';
            row.write_access_updated_at = now;
            if (nextStatus === 'granted') {
              if (row.reminders_enabled === 1 && row.next_reminder_at === null) {
                row.next_reminder_at = nextReminderAt;
              }
            } else {
              row.next_reminder_at = null;
              row.reminder_claim_token = null;
              row.reminder_claim_until = null;
            }
            row.updated_at = now;
            return { success: true, meta: { changes: 1 }, results: [] };
          }
          if (normalized.startsWith('UPDATE eitaa_users SET last_activity_at = ?')) {
            const [now, source, nextReminderAt, , userId] = boundValues as [
              number, string, number, number, string
            ];
            const row = users.get(userId);
            if (!row) return { success: true, meta: { changes: 0 }, results: [] };
            row.last_activity_at = now;
            row.activity_source = source;
            row.reminder_count = 0;
            row.reminder_attempts = 0;
            row.reminder_last_error = null;
            row.reminder_next_retry_at = null;
            row.reminder_claim_token = null;
            row.reminder_claim_until = null;
            row.next_reminder_at = row.reminders_enabled === 1 ? nextReminderAt : null;
            row.updated_at = now;
            return { success: true, meta: { changes: 1 }, results: [] };
          }
          if (normalized.startsWith('UPDATE eitaa_users SET reminders_enabled = ?')) {
            const [enabled, , , nextReminderAt, now, userId] = boundValues as [
              number, number, number, number | null, number, string
            ];
            const row = users.get(userId);
            if (!row) return { success: true, meta: { changes: 0 }, results: [] };
            row.reminders_enabled = enabled;
            if (enabled === 1) {
              row.reminder_count = 0;
              row.next_reminder_at = nextReminderAt;
            } else {
              row.next_reminder_at = null;
            }
            row.reminder_attempts = 0;
            row.reminder_last_error = null;
            row.reminder_next_retry_at = null;
            row.reminder_claim_token = null;
            row.reminder_claim_until = null;
            row.updated_at = now;
            return { success: true, meta: { changes: 1 }, results: [] };
          }
          throw new Error(`Unhandled RUN in mock D1: ${normalized}`);
        },
      };
    }

    const db: D1Database = {
      prepare: (query: string) => makeStmt(query),
      batch: async () => [],
      exec: async () => ({ count: 0, duration: 0 }),
    };
    return { db, users, events };
  }

  const sentPayloads: Array<{ chat_id: unknown; text: string }> = [];
  let nextSendMode: 'ok' | 'blocked' = 'ok';
  const mockFetch: typeof fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as {
      token?: string;
      chat_id?: unknown;
      text?: string;
    };
    assert.equal(body.token, botToken);
    if (nextSendMode === 'blocked') {
      return new Response(
        JSON.stringify({ ok: false, description: 'Forbidden: bot was blocked by the user' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }
    sentPayloads.push({ chat_id: body.chat_id, text: String(body.text ?? '') });
    return new Response(JSON.stringify({ ok: true, result: 'success' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const mockD1 = createMockD1();
  const msgEnv = { ...workerEnv, DB: mockD1.db };
  const t0 = nowReal;

  // Health reports messagingConfigured: true when DB + token are present
  const healthMsg = await handleWorkerRequest(
    new Request('https://api.example.workers.dev/api/health'),
    msgEnv,
    { nowUnix: t0, fetchImpl: mockFetch, randomFn: () => 0 }
  );
  assert.deepEqual(await healthMsg.json(), {
    ok: true,
    eitaaAuthConfigured: true,
    messagingConfigured: true,
  });

  // Unconfigured DB returns 503 for messaging mutation endpoints
  const noDbWrite = await handleWorkerRequest(
    new Request('https://api.example.workers.dev/api/eitaa/write-access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: initWithWriteFalse, granted: true }),
    }),
    workerEnv,
    { nowUnix: t0, fetchImpl: mockFetch }
  );
  assert.equal(noDbWrite.status, 503);

  // Invalid grant flag returns 400
  const badGrant = await handleWorkerRequest(
    new Request('https://api.example.workers.dev/api/eitaa/write-access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: initWithWriteFalse, granted: 'yes' }),
    }),
    msgEnv,
    { nowUnix: t0, fetchImpl: mockFetch }
  );
  assert.equal(badGrant.status, 400);

  // Step 1: Initial auth with allows_write_to_pm=false does NOT send welcome
  const firstAuth = await handleWorkerRequest(
    new Request('https://api.example.workers.dev/api/eitaa/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: initWithWriteFalse }),
    }),
    msgEnv,
    { nowUnix: t0, fetchImpl: mockFetch, randomFn: () => 0 }
  );
  assert.equal(firstAuth.status, 200);
  const firstAuthJson = (await firstAuth.json()) as {
    messaging: { writeAccessStatus: string; welcomeStatus: string; configured: boolean };
  };
  assert.equal(firstAuthJson.messaging.writeAccessStatus, 'unknown');
  assert.equal(firstAuthJson.messaging.configured, true);
  assert.equal(sentPayloads.length, 0);

  // Step 2: Granting shared write access sends ONE personalized welcome message
  const grantRes = await handleWorkerRequest(
    new Request('https://api.example.workers.dev/api/eitaa/write-access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: initWithWriteFalse, granted: true }),
    }),
    msgEnv,
    { nowUnix: t0 + 10, fetchImpl: mockFetch, randomFn: () => 0 }
  );
  assert.equal(grantRes.status, 200);
  const grantJson = (await grantRes.json()) as {
    welcomeSentNow: boolean;
    messaging: { writeAccessStatus: string; welcomeStatus: string };
  };
  assert.equal(grantJson.welcomeSentNow, true);
  assert.equal(grantJson.messaging.writeAccessStatus, 'granted');
  assert.equal(grantJson.messaging.welcomeStatus, 'sent');
  assert.equal(sentPayloads.length, 1);
  assert.ok(sentPayloads[0].text.includes('مریم'));

  // Step 3: Repeated auth & write-access & cron NEVER send duplicate welcome
  await handleWorkerRequest(
    new Request('https://api.example.workers.dev/api/eitaa/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: initWithWriteFalse }),
    }),
    msgEnv,
    { nowUnix: t0 + 20, fetchImpl: mockFetch, randomFn: () => 0 }
  );
  await handleWorkerRequest(
    new Request('https://api.example.workers.dev/api/eitaa/write-access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: initWithWriteFalse, granted: true }),
    }),
    msgEnv,
    { nowUnix: t0 + 30, fetchImpl: mockFetch, randomFn: () => 0 }
  );
  assert.equal(sentPayloads.length, 1);

  // Step 4: Reminder cadence (too early at +24h, due at +48h+)
  const cronEarly = await processScheduledMessages(msgEnv, {
    nowUnix: t0 + 24 * 3600,
    fetchImpl: mockFetch,
    randomFn: () => 0,
  });
  assert.equal(cronEarly.welcomeSent, 0);
  assert.equal(cronEarly.remindersSent, 0);

  const tR1 = t0 + 20 + 48 * 3600 + 60;
  const cronR1 = await processScheduledMessages(msgEnv, {
    nowUnix: tR1,
    fetchImpl: mockFetch,
    randomFn: () => 0,
  });
  assert.equal(cronR1.remindersSent, 1);
  assert.equal(sentPayloads.length, 2);

  // Step 5: Real compression activity resets reminder cycle back to 0
  const freshInit = await signEitaaInitDataWebCrypto(
    {
      auth_date: String(tR1 + 100),
      user: JSON.stringify({ id: 444555, first_name: 'مریم', allows_write_to_pm: false }),
    },
    botToken
  );
  const actRes = await handleWorkerRequest(
    new Request('https://api.example.workers.dev/api/eitaa/activity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: freshInit, kind: 'compression' }),
    }),
    msgEnv,
    { nowUnix: tR1 + 100, fetchImpl: mockFetch, randomFn: () => 0 }
  );
  assert.equal(actRes.status, 200);
  assert.equal(mockD1.users.get('444555')?.reminder_count, 0);
  // Stale initData with allows_write_to_pm: false must NOT overwrite granted status!
  assert.equal(mockD1.users.get('444555')?.write_access_status, 'granted');

  // Step 6: Deliver max 3 reminders in one inactivity period, 4th run sends 0
  let cursor = tR1 + 100;
  for (let i = 1; i <= 3; i++) {
    cursor += 48 * 3600 + 60;
    const stepCron = await processScheduledMessages(msgEnv, {
      nowUnix: cursor,
      fetchImpl: mockFetch,
      randomFn: () => 0,
    });
    assert.equal(stepCron.remindersSent, 1, `Expected reminder #${i} to be sent`);
  }
  const cronCap = await processScheduledMessages(msgEnv, {
    nowUnix: cursor + 96 * 3600,
    fetchImpl: mockFetch,
    randomFn: () => 0,
  });
  assert.equal(cronCap.remindersSent, 0);
  assert.equal(sentPayloads.length, 5); // 1 welcome + 1 pre-reset reminder + 3 post-reset reminders

  // Step 7: Toggling reminders off disables scheduling
  const freshInit2 = await signEitaaInitDataWebCrypto(
    {
      auth_date: String(cursor),
      user: JSON.stringify({ id: 444555, first_name: 'مریم' }),
    },
    botToken
  );
  const prefOff = await handleWorkerRequest(
    new Request('https://api.example.workers.dev/api/eitaa/preferences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: freshInit2, remindersEnabled: false }),
    }),
    msgEnv,
    { nowUnix: cursor, fetchImpl: mockFetch, randomFn: () => 0 }
  );
  assert.equal(prefOff.status, 200);
  assert.equal(mockD1.users.get('444555')?.reminders_enabled, 0);
  assert.equal(mockD1.users.get('444555')?.next_reminder_at, null);

  // Step 8: Permanent permission error revokes write_access_status automatically
  await handleWorkerRequest(
    new Request('https://api.example.workers.dev/api/eitaa/preferences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: freshInit2, remindersEnabled: true }),
    }),
    msgEnv,
    { nowUnix: cursor, fetchImpl: mockFetch, randomFn: () => 0 }
  );
  nextSendMode = 'blocked';
  const revokedRun = await processScheduledMessages(msgEnv, {
    nowUnix: cursor + 48 * 3600 + 60,
    fetchImpl: mockFetch,
    randomFn: () => 0,
  });
  assert.equal(revokedRun.remindersFailed, 1);
  assert.equal(mockD1.users.get('444555')?.write_access_status, 'revoked');

  console.log('ALL SMART ENGINE, AUTH, ACCOUNT, ARCHIVE V2, WORKER, MESSAGING & UTILITY TESTS PASSED');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
