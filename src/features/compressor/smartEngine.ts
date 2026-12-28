import type {
  CompressionOptions,
  ImageContentKind,
  ImageProfile,
  OutputFormatOption,
  OutputImageMime,
  QualityMetrics,
} from '../../types/compressor.ts';

export interface EncoderCapabilities {
  jpeg: boolean;
  png: boolean;
  webp: boolean;
  avif: boolean;
}

export interface EncodingCandidate {
  mimeType: OutputImageMime;
  /** Canvas encoder quality (0..1), undefined for lossless PNG */
  quality?: number;
  /** Optional gentle max long-side cap for high-compression auto mode */
  autoMaxLongSide: number | null;
  reason: string;
}

export interface QualityThresholds {
  minSsim: number;
  minPsnr: number;
}

export interface CompressionPlan {
  level: number;
  tierLabel: 'ملایم' | 'متعادل' | 'قوی' | 'حداکثر';
  candidates: EncodingCandidate[];
  qualityThresholds: QualityThresholds;
  /** True when user explicitly picked a format (no silent fallback allowed) */
  strictFormat: boolean;
}

export interface EvaluatedCandidate<TBlob = unknown> {
  mimeType: OutputImageMime;
  blob: TBlob;
  size: number;
  width: number;
  height: number;
  quality?: number;
  reason: string;
  metrics: QualityMetrics;
  alphaMismatchRatio: number;
}

export interface SelectionDecision<TBlob = unknown> {
  winner: EvaluatedCandidate<TBlob> | null;
  shouldKeepOriginal: boolean;
  rejectionReason?: string;
}

export const ALPHA_TRANSPARENCY_THRESHOLD = 252;
const MAX_ALLOWED_ALPHA_MISMATCH = 0.002;

export function clampCompressionLevel(level: number): number {
  if (!Number.isFinite(level)) return 50;
  return Math.min(100, Math.max(0, Math.round(level)));
}

export function getCompressionLevelLabel(
  level: number
): 'ملایم' | 'متعادل' | 'قوی' | 'حداکثر' {
  const safe = clampCompressionLevel(level);
  if (safe < 30) return 'ملایم';
  if (safe < 70) return 'متعادل';
  if (safe < 90) return 'قوی';
  return 'حداکثر';
}

/**
 * Minimum acceptable SSIM and PSNR thresholds balancing quality & reduction.
 * Compression level never disables quality floors — even at 100%, visibly ruined outputs are rejected.
 */
export function getQualityThresholds(
  level: number,
  kind: ImageContentKind
): QualityThresholds {
  const t = clampCompressionLevel(level) / 100;

  if (kind === 'graphic') {
    // Text, icons, diagrams & sharp edges require strict fidelity
    return {
      minSsim: Math.round((0.985 - t * 0.03) * 1000) / 1000, // 0.985 -> 0.955
      minPsnr: Math.round((39 - t * 5) * 10) / 10, // 39 dB -> 34 dB
    };
  }

  if (kind === 'mixed') {
    return {
      minSsim: Math.round((0.975 - t * 0.05) * 1000) / 1000, // 0.975 -> 0.925
      minPsnr: Math.round((36 - t * 5.5) * 10) / 10, // 36 dB -> 30.5 dB
    };
  }

  // Natural photos tolerate slightly lower SSIM before artifacts become noticeable
  return {
    minSsim: Math.round((0.96 - t * 0.07) * 1000) / 1000, // 0.96 -> 0.89
    minPsnr: Math.round((34 - t * 6) * 10) / 10, // 34 dB -> 28 dB
  };
}

/**
 * Non-linear monotonic mapping from user compressionLevel (0..100) to encoder quality parameter.
 * Note: compressionLevel is an intent slider, NOT a direct 1:1 quality percentage.
 */
export function mapLevelToCodecQuality(
  level: number,
  mimeType: OutputImageMime,
  kind: ImageContentKind
): number | undefined {
  if (mimeType === 'image/png') return undefined;

  const t = clampCompressionLevel(level) / 100;
  const eased = Math.pow(t, kind === 'graphic' ? 1.15 : 0.95);

  let maxQ: number;
  let minQ: number;

  if (mimeType === 'image/jpeg') {
    maxQ = kind === 'graphic' ? 0.96 : 0.95;
    minQ = kind === 'graphic' ? 0.62 : kind === 'mixed' ? 0.54 : 0.44;
  } else if (mimeType === 'image/webp') {
    maxQ = kind === 'graphic' ? 0.98 : 0.95;
    minQ = kind === 'graphic' ? 0.56 : kind === 'mixed' ? 0.46 : 0.36;
  } else {
    // image/avif
    maxQ = kind === 'graphic' ? 0.94 : 0.9;
    minQ = kind === 'graphic' ? 0.48 : kind === 'mixed' ? 0.4 : 0.32;
  }

  const raw = maxQ - eased * (maxQ - minQ);
  return Math.round(Math.min(maxQ, Math.max(minQ, raw)) * 100) / 100;
}

/**
 * Gentle auto dimension cap ONLY for high-compression Auto mode when user didn't enable manual resize.
 * Protects graphic/text images from sudden downscaling.
 */
export function getAutoDimensionCap(
  profile: ImageProfile,
  level: number,
  options: CompressionOptions
): number | null {
  if (options.resizeEnabled) return null;
  if (options.format !== 'auto') return null;

  const longSide = Math.max(profile.width, profile.height);
  const safe = clampCompressionLevel(level);

  // Never abruptly downscale text/UI graphics unless extreme reduction is asked on huge images
  if (profile.kind === 'graphic') {
    if (safe >= 98 && longSide > 2560) return 2560;
    return null;
  }

  if (profile.kind === 'mixed') {
    if (safe >= 95 && longSide > 2200) return 2200;
    return null;
  }

  // Natural photos: gradual cap only near the top end of the slider
  if (safe >= 95 && longSide > 1920) return 1920;
  if (safe >= 88 && longSide > 2560) return 2560;
  return null;
}

/**
 * Scans an RGBA buffer strictly to detect any visible/semi-transparent pixel.
 * Early-exits as soon as transparency is confirmed.
 */
export function hasAlphaInRgba(
  rgba: Uint8ClampedArray,
  threshold = ALPHA_TRANSPARENCY_THRESHOLD
): { hasAlpha: boolean; firstTransparentIndex: number } {
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i] < threshold) {
      return { hasAlpha: true, firstTransparentIndex: (i - 3) / 4 };
    }
  }
  return { hasAlpha: false, firstTransparentIndex: -1 };
}

/**
 * Multi-region pixel classifier combining horizontal & vertical edges, flat areas,
 * tonal variation, and regional consistency.
 * Falls back conservatively to 'mixed' when confidence is low.
 */
export function classifySampledPixels(
  rgba: Uint8ClampedArray,
  sampleWidth: number,
  sampleHeight: number
): {
  hasAlpha: boolean;
  alphaPixelRatio: number;
  kind: ImageContentKind;
  classificationConfidence: number;
} {
  const pixelCount = sampleWidth * sampleHeight;
  if (pixelCount <= 0 || rgba.length < pixelCount * 4) {
    return {
      hasAlpha: true,
      alphaPixelRatio: 0,
      kind: 'mixed',
      classificationConfidence: 0,
    };
  }

  let alphaPixels = 0;
  let flatPairs = 0;
  let sharpEdges = 0;
  let totalPairs = 0;
  let sumDiff = 0;

  // Multi-region counters (up to 3×3 grid)
  const cols = sampleWidth >= 9 ? 3 : 1;
  const rows = sampleHeight >= 9 ? 3 : 1;
  const regionCount = cols * rows;
  const regTotal = new Uint32Array(regionCount);
  const regFlat = new Uint32Array(regionCount);
  const regEdge = new Uint32Array(regionCount);
  const regDiff = new Float64Array(regionCount);

  for (let y = 0; y < sampleHeight; y++) {
    const ry = Math.min(rows - 1, Math.floor((y * rows) / sampleHeight));
    for (let x = 0; x < sampleWidth; x++) {
      const i = y * sampleWidth + x;
      const idx = i * 4;
      if (rgba[idx + 3] < ALPHA_TRANSPARENCY_THRESHOLD) {
        alphaPixels++;
      }

      const rx = Math.min(cols - 1, Math.floor((x * cols) / sampleWidth));
      const rIdx = ry * cols + rx;

      // Horizontal neighbor
      if (x < sampleWidth - 1) {
        const nIdx = idx + 4;
        const diff =
          Math.abs(rgba[idx] - rgba[nIdx]) +
          Math.abs(rgba[idx + 1] - rgba[nIdx + 1]) +
          Math.abs(rgba[idx + 2] - rgba[nIdx + 2]);
        totalPairs++;
        sumDiff += diff;
        regTotal[rIdx]++;
        regDiff[rIdx] += diff;
        if (diff <= 6) {
          flatPairs++;
          regFlat[rIdx]++;
        }
        if (diff >= 90) {
          sharpEdges++;
          regEdge[rIdx]++;
        }
      }

      // Vertical neighbor (catches horizontal rules, text strokes, UI borders)
      if (y < sampleHeight - 1) {
        const nIdx = idx + sampleWidth * 4;
        const diff =
          Math.abs(rgba[idx] - rgba[nIdx]) +
          Math.abs(rgba[idx + 1] - rgba[nIdx + 1]) +
          Math.abs(rgba[idx + 2] - rgba[nIdx + 2]);
        totalPairs++;
        sumDiff += diff;
        regTotal[rIdx]++;
        regDiff[rIdx] += diff;
        if (diff <= 6) {
          flatPairs++;
          regFlat[rIdx]++;
        }
        if (diff >= 90) {
          sharpEdges++;
          regEdge[rIdx]++;
        }
      }
    }
  }

  const alphaPixelRatio = alphaPixels / pixelCount;
  const hasAlpha = alphaPixels > 0;

  if (totalPairs === 0) {
    return {
      hasAlpha,
      alphaPixelRatio,
      kind: 'mixed',
      classificationConfidence: 0.25,
    };
  }

  const flatRatio = flatPairs / totalPairs;
  const edgeRatio = sharpEdges / totalPairs;
  const avgDiff = sumDiff / totalPairs;

  let graphicRegions = 0;
  let photoRegions = 0;
  let activeRegions = 0;

  for (let r = 0; r < regionCount; r++) {
    if (regTotal[r] === 0) continue;
    activeRegions++;
    const rf = regFlat[r] / regTotal[r];
    const re = regEdge[r] / regTotal[r];
    const rd = regDiff[r] / regTotal[r];

    if (rf >= 0.58 || (rf >= 0.44 && re >= 0.05)) {
      graphicRegions++;
    } else if (rf <= 0.36 && rd >= 13) {
      photoRegions++;
    }
  }

  const graphicShare = activeRegions > 0 ? graphicRegions / activeRegions : 0;
  const photoShare = activeRegions > 0 ? photoRegions / activeRegions : 0;

  // Mixed content: clear mix of photo regions and graphic/UI regions
  if (graphicShare >= 0.22 && photoShare >= 0.22) {
    return {
      hasAlpha,
      alphaPixelRatio,
      kind: 'mixed',
      classificationConfidence: 0.8,
    };
  }

  // Strong graphic signal (text, screenshots, logos, diagrams, flat illustrations)
  if (flatRatio >= 0.6 || (flatRatio >= 0.46 && edgeRatio >= 0.05) || graphicShare >= 0.67) {
    const confidence = Math.min(0.98, 0.58 + Math.max(flatRatio - 0.45, 0) * 0.75 + graphicShare * 0.15);
    return {
      hasAlpha,
      alphaPixelRatio,
      kind: 'graphic',
      classificationConfidence: Math.round(confidence * 100) / 100,
    };
  }

  // Strong natural photo signal
  if (flatRatio <= 0.36 && avgDiff >= 13 && graphicShare <= 0.22) {
    const confidence = Math.min(0.98, 0.58 + Math.max(0.4 - flatRatio, 0) * 0.6 + photoShare * 0.2);
    return {
      hasAlpha,
      alphaPixelRatio,
      kind: 'photo',
      classificationConfidence: Math.round(confidence * 100) / 100,
    };
  }

  // Conservative fallback for ambiguous textures/gradients
  return {
    hasAlpha,
    alphaPixelRatio,
    kind: 'mixed',
    classificationConfidence: 0.48,
  };
}

/**
 * Verifies real encoded file header magic bytes match the declared MIME type.
 */
export function verifyBlobHeaderBytes(
  bytes: Uint8Array,
  mimeType: OutputImageMime
): boolean {
  if (bytes.length < 12) return false;

  if (mimeType === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (mimeType === 'image/png') {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }

  if (mimeType === 'image/webp') {
    return (
      bytes[0] === 0x52 && // R
      bytes[1] === 0x49 && // I
      bytes[2] === 0x46 && // F
      bytes[3] === 0x46 && // F
      bytes[8] === 0x57 && // W
      bytes[9] === 0x45 && // E
      bytes[10] === 0x42 && // B
      bytes[11] === 0x50 // P
    );
  }

  if (mimeType === 'image/avif') {
    const isFtyp =
      bytes[4] === 0x66 && // f
      bytes[5] === 0x74 && // t
      bytes[6] === 0x79 && // y
      bytes[7] === 0x70; // p
    if (!isFtyp || bytes.length < 16) return false;
    const brandBytes = bytes.slice(8, Math.min(bytes.length, 32));
    const brandText = String.fromCharCode(...brandBytes);
    return (
      brandText.includes('avif') ||
      brandText.includes('avis') ||
      brandText.includes('mif1') ||
      brandText.includes('msf1')
    );
  }

  return false;
}

/**
 * Central intelligent compression planner.
 *
 * Auto Policy:
 * - Strictly JPEG or PNG ONLY (never WebP or AVIF automatically!).
 * - Any image with transparency OR uncertain alpha MUST stay PNG.
 * - Photos without alpha prioritize JPEG.
 * - Graphics prioritize PNG; non-transparent graphics may also evaluate high-quality JPEG
 *   when compressionLevel >= 35, subject to strict SSIM/PSNR acceptance.
 * - Mixed images prioritize JPEG only when guaranteed opaque, alongside PNG.
 *
 * Explicit Policy ('original' | 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif'):
 * - Honors the user's explicit selection with ZERO silent fallback to another format.
 */
export function buildCompressionPlan(
  profile: ImageProfile,
  options: CompressionOptions,
  capabilities: EncoderCapabilities
): CompressionPlan {
  const level = clampCompressionLevel(options.compressionLevel);
  const tierLabel = getCompressionLevelLabel(level);
  const requested: OutputFormatOption = options.format;
  const qualityThresholds = getQualityThresholds(level, profile.kind);
  const candidates: EncodingCandidate[] = [];

  const pushUnique = (candidate: EncodingCandidate) => {
    if (candidates.length >= 4) return;
    const exists = candidates.some(
      (c) =>
        c.mimeType === candidate.mimeType &&
        c.quality === candidate.quality &&
        c.autoMaxLongSide === candidate.autoMaxLongSide
    );
    if (!exists) candidates.push(candidate);
  };

  if (requested === 'auto') {
    const autoMaxLongSide = getAutoDimensionCap(profile, level, options);
    const safelyOpaque = profile.alphaCertain && !profile.hasAlpha;
    const baseKind: ImageContentKind =
      (profile.classificationConfidence ?? 1) < 0.55 ? 'mixed' : profile.kind;

    if (!safelyOpaque) {
      // Transparency detected OR alpha verification uncertain → PNG only (never JPEG!)
      pushUnique({
        mimeType: 'image/png',
        quality: undefined,
        autoMaxLongSide,
        reason: profile.hasAlpha
          ? 'حفظ شفافیت و وضوح با فرمت سازگار PNG'
          : 'انتخاب محافظه‌کارانه PNG برای اطمینان از حفظ شفافیت',
      });

      return {
        level,
        tierLabel,
        candidates,
        qualityThresholds,
        strictFormat: false,
      };
    }

    // Safely opaque images (alphaCertain === true && hasAlpha === false)
    if (baseKind === 'photo') {
      const targetQ = mapLevelToCodecQuality(level, 'image/jpeg', 'photo') ?? 0.72;
      if (capabilities.jpeg) {
        pushUnique({
          mimeType: 'image/jpeg',
          quality: targetQ,
          autoMaxLongSide,
          reason: `انتخاب هوشمند JPEG برای عکس طبیعی (سطح ${tierLabel})`,
        });

        // Provide a safer higher-quality fallback candidate when compressing strongly
        if (level >= 40) {
          const saferQ = Math.min(0.95, Math.round((targetQ + 0.1) * 100) / 100);
          pushUnique({
            mimeType: 'image/jpeg',
            quality: saferQ,
            autoMaxLongSide,
            reason: 'حفظ بهتر جزئیات عکس با JPEG',
          });
        }
      }

      // Include PNG as a fallback if browser JPEG encoder is unavailable or source is PNG
      if (!capabilities.jpeg || profile.mime === 'image/png') {
        pushUnique({
          mimeType: 'image/png',
          quality: undefined,
          autoMaxLongSide,
          reason: 'حفظ وضوح تصویر با PNG',
        });
      }
    } else if (baseKind === 'graphic') {
      // Graphics & text prefer PNG first for crisp edges
      if (capabilities.png) {
        pushUnique({
          mimeType: 'image/png',
          quality: undefined,
          autoMaxLongSide,
          reason: 'حفظ وضوح نوشته‌ها و لبه‌ها با PNG',
        });
      }

      // Only allow JPEG candidate on opaque graphics at moderate/high level, strictly gated by SSIM/PSNR
      if (capabilities.jpeg && level >= 35) {
        const graphicQ = Math.max(
          0.78,
          mapLevelToCodecQuality(level, 'image/jpeg', 'graphic') ?? 0.84
        );
        pushUnique({
          mimeType: 'image/jpeg',
          quality: graphicQ,
          autoMaxLongSide,
          reason: 'تبدیل به JPEG با حفظ وضوح تصویر گرافیکی',
        });
      }
    } else {
      // Mixed content (guaranteed opaque)
      if (capabilities.jpeg) {
        const mixedQ = mapLevelToCodecQuality(level, 'image/jpeg', 'mixed') ?? 0.78;
        pushUnique({
          mimeType: 'image/jpeg',
          quality: mixedQ,
          autoMaxLongSide,
          reason: 'بهینه‌سازی هوشمند تصویر ترکیبی با JPEG',
        });
        if (level >= 55) {
          pushUnique({
            mimeType: 'image/jpeg',
            quality: Math.min(0.94, Math.round((mixedQ + 0.08) * 100) / 100),
            autoMaxLongSide,
            reason: 'حفظ وضوح عناصر گرافیکی روی عکس با JPEG',
          });
        }
      }
      if (capabilities.png) {
        pushUnique({
          mimeType: 'image/png',
          quality: undefined,
          autoMaxLongSide,
          reason: 'حفظ بدون افت عناصر گرافیکی با PNG',
        });
      }
    }

    return {
      level,
      tierLabel,
      candidates,
      qualityThresholds,
      strictFormat: false,
    };
  }

  // Explicit format ('original' or specific chosen codec) — strict, NO silent substitution
  const targetMime: OutputImageMime =
    requested === 'original' ? profile.mime : requested;

  const isSupported =
    targetMime === 'image/jpeg'
      ? capabilities.jpeg
      : targetMime === 'image/png'
      ? capabilities.png
      : targetMime === 'image/webp'
      ? capabilities.webp
      : capabilities.avif;

  if (!isSupported) {
    return {
      level,
      tierLabel,
      candidates: [],
      qualityThresholds,
      strictFormat: true,
    };
  }

  const label =
    targetMime === 'image/jpeg'
      ? 'JPEG'
      : targetMime === 'image/png'
      ? 'PNG'
      : targetMime === 'image/webp'
      ? 'WebP'
      : 'AVIF';

  pushUnique({
    mimeType: targetMime,
    quality: mapLevelToCodecQuality(level, targetMime, profile.kind),
    autoMaxLongSide: null,
    reason:
      requested === 'original'
        ? targetMime === 'image/png'
          ? 'حفظ فرمت اصلی (PNG بدون افت کیفیت)'
          : `فشرده‌سازی با حفظ فرمت اصلی (${label} • سطح ${tierLabel})`
        : targetMime === 'image/png'
        ? 'خروجی PNG بدون افت کیفیت (کاهش بیشتر با تغییر اندازه انجام می‌شود)'
        : `خروجی در فرمت انتخابی ${label} (سطح ${tierLabel})`,
  });

  return {
    level,
    tierLabel,
    candidates,
    qualityThresholds,
    strictFormat: true,
  };
}

/**
 * Selects the best candidate balancing quality (SSIM/PSNR), file size, and compatibility.
 * Smallest byte size alone does NOT win:
 * - Candidates with alpha loss are rejected in Auto mode.
 * - Candidates failing minimum SSIM/PSNR thresholds are rejected.
 * - Surviving candidates are ranked by a composite cost combining size ratio, quality, and compatibility.
 */
export function selectBestCandidate<TBlob>(
  evaluated: Array<EvaluatedCandidate<TBlob>>,
  context: {
    originalSize: number;
    profile: ImageProfile;
    plan: CompressionPlan;
    keepOriginalIfLarger: boolean;
    resizedByUser: boolean;
  }
): SelectionDecision<TBlob> {
  if (evaluated.length === 0) {
    return {
      winner: null,
      shouldKeepOriginal: !context.plan.strictFormat,
      rejectionReason: 'هیچ خروجی معتبری توسط مرورگر تولید نشد.',
    };
  }

  const { minSsim, minPsnr } = context.plan.qualityThresholds;
  const requiresAlphaSafety =
    !context.plan.strictFormat && (context.profile.hasAlpha || !context.profile.alphaCertain);

  const acceptable = evaluated.filter((cand) => {
    // 1. Alpha integrity
    if (requiresAlphaSafety && cand.alphaMismatchRatio > MAX_ALLOWED_ALPHA_MISMATCH) {
      return false;
    }

    // 2. Hard quality floor for lossy outputs in Auto mode
    if (!context.plan.strictFormat && cand.metrics.method === 'measured') {
      if (cand.metrics.ssim !== null && cand.metrics.ssim < minSsim) return false;
      if (cand.metrics.psnr !== null && cand.metrics.psnr < minPsnr) return false;
    }

    return true;
  });

  if (acceptable.length === 0) {
    return {
      winner: null,
      shouldKeepOriginal: true,
      rejectionReason:
        'گزینه‌های فشرده‌سازی نتوانستند حداقل کیفیت قابل قبول را حفظ کنند؛ فایل اصلی دست‌نخورده نگه داشته شد.',
    };
  }

  // Score each acceptable candidate (lower score = better balance of size, quality, and compatibility)
  const scored = acceptable.map((cand) => {
    const sizeRatio = cand.size / Math.max(1, context.originalSize);
    const ssim = cand.metrics.ssim ?? 0.95;
    const qualityPenalty = (1 - ssim) * (context.profile.kind === 'graphic' ? 6.0 : 3.2);

    // Slight compatibility/content preference in Auto mode
    let formatBonus = 0;
    if (!context.plan.strictFormat) {
      if (context.profile.kind === 'graphic' && cand.mimeType === 'image/png') {
        formatBonus = -0.08;
      } else if (context.profile.kind === 'photo' && cand.mimeType === 'image/jpeg') {
        formatBonus = -0.04;
      } else if (context.profile.kind === 'mixed' && cand.mimeType === 'image/png') {
        formatBonus = -0.02;
      }
    }

    return {
      cand,
      score: sizeRatio + qualityPenalty + formatBonus,
    };
  });

  scored.sort((a, b) => a.score - b.score || a.cand.size - b.cand.size);
  const best = scored[0].cand;

  // Keep original if output didn't reduce size (unless user explicitly forced resize or format conversion)
  const formatForcedDifferent =
    context.plan.strictFormat && best.mimeType !== context.profile.mime;

  if (
    context.keepOriginalIfLarger &&
    best.size >= context.originalSize &&
    !context.resizedByUser &&
    !formatForcedDifferent
  ) {
    return {
      winner: best,
      shouldKeepOriginal: true,
      rejectionReason:
        'فایل اصلی از قبل بهینه است؛ برای حفظ کیفیت و جلوگیری از افزایش حجم، نسخه اصلی نگه داشته شد.',
    };
  }

  return {
    winner: best,
    shouldKeepOriginal: false,
  };
}
