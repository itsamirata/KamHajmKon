import type {
  CompressionOptions,
  ImageContentKind,
  ImageProfile,
  OutputFormatOption,
  OutputImageMime,
} from '../../types/compressor.ts';

export interface EncoderCapabilities {
  webp: boolean;
  avif: boolean;
}

export interface EncodingCandidate {
  mimeType: OutputImageMime;
  /** Canvas encoder quality (0..1), undefined for lossless PNG */
  quality?: number;
  /** Optional max long-side dimension cap for aggressive auto-compression */
  autoMaxLongSide: number | null;
  reason: string;
}

export interface CompressionPlan {
  level: number;
  tierLabel: 'ملایم' | 'متعادل' | 'قوی' | 'حداکثر';
  candidates: EncodingCandidate[];
  /** Whether to prefer smaller modern formats before sacrificing perceptual quality */
  prefersFormatOptimization: boolean;
}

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
 * Non-linear perceptual quality curve mapped from compression level (0 = preserve, 100 = max reduction).
 * Uses slight easing so 0% stays very crisp, 50% hits the perceptual sweet spot, and 70-100% pushes harder.
 */
export function mapLevelToCodecQuality(
  level: number,
  mimeType: OutputImageMime,
  kind: ImageContentKind
): number | undefined {
  if (mimeType === 'image/png') return undefined;

  const t = clampCompressionLevel(level) / 100;
  // Slightly gentler curve for graphics/text so edges stay readable longer
  const eased = Math.pow(t, kind === 'graphic' ? 1.12 : 0.92);

  let maxQ: number;
  let minQ: number;

  if (mimeType === 'image/avif') {
    maxQ = kind === 'graphic' ? 0.95 : 0.9;
    minQ = kind === 'graphic' ? 0.34 : 0.26;
  } else if (mimeType === 'image/webp') {
    maxQ = kind === 'graphic' ? 0.98 : 0.95;
    minQ = kind === 'graphic' ? 0.38 : 0.28;
  } else {
    // image/jpeg
    maxQ = 0.96;
    minQ = 0.3;
  }

  const raw = maxQ - eased * (maxQ - minQ);
  return Math.round(Math.min(maxQ, Math.max(minQ, raw)) * 100) / 100;
}

/**
 * Computes optional conservative dimension cap ONLY for high-compression auto mode
 * when user did not manually specify resize dimensions. Never upscales.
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

  // Protect small/graphic text screenshots from aggressive downscaling
  if (profile.kind === 'graphic' && safe < 92) return null;

  if (safe >= 95 && longSide > 1440) return 1440;
  if (safe >= 85 && longSide > 1920) return 1920;
  if (safe >= 70 && longSide > 2560) return 2560;
  return null;
}

/**
 * Pure content-aware classification helper from raw RGBA pixel sample data.
 * Detects transparency and distinguishes photos from flat UI/text/graphic images.
 */
export function classifySampledPixels(
  rgba: Uint8ClampedArray,
  sampleWidth: number,
  sampleHeight: number
): { hasAlpha: boolean; kind: ImageContentKind } {
  let hasAlpha = false;
  let flatPairs = 0;
  let sharpEdges = 0;
  let totalPairs = 0;
  let sumDiff = 0;

  const pixelCount = sampleWidth * sampleHeight;
  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    if (rgba[idx + 3] < 250) {
      hasAlpha = true;
    }

    const x = i % sampleWidth;
    if (x < sampleWidth - 1) {
      const nIdx = idx + 4;
      const diff =
        Math.abs(rgba[idx] - rgba[nIdx]) +
        Math.abs(rgba[idx + 1] - rgba[nIdx + 1]) +
        Math.abs(rgba[idx + 2] - rgba[nIdx + 2]);
      totalPairs++;
      sumDiff += diff;
      if (diff <= 6) flatPairs++;
      if (diff >= 110) sharpEdges++;
    }
  }

  if (totalPairs === 0) {
    return { hasAlpha, kind: 'mixed' };
  }

  const flatRatio = flatPairs / totalPairs;
  const edgeRatio = sharpEdges / totalPairs;
  const avgDiff = sumDiff / totalPairs;

  // High flat-color area (screenshots, logos, UI diagrams, text)
  if (flatRatio >= 0.62 || (flatRatio >= 0.48 && edgeRatio >= 0.06)) {
    return { hasAlpha, kind: 'graphic' };
  }
  // Rich continuous tonal variation (camera photos, portraits, scenes)
  if (flatRatio <= 0.35 && avgDiff >= 14) {
    return { hasAlpha, kind: 'photo' };
  }
  return { hasAlpha, kind: 'mixed' };
}

/**
 * Central intelligent compression planner.
 * Converts user's desired compressionLevel (0..100), image profile, and browser encoder support
 * into a prioritized list of candidate encoding strategies.
 */
export function buildCompressionPlan(
  profile: ImageProfile,
  options: CompressionOptions,
  capabilities: EncoderCapabilities
): CompressionPlan {
  const level = clampCompressionLevel(options.compressionLevel);
  const tierLabel = getCompressionLevelLabel(level);
  const requested: OutputFormatOption = options.format;
  const autoMaxLongSide = getAutoDimensionCap(profile, level, options);
  const candidates: EncodingCandidate[] = [];

  const pushUnique = (candidate: EncodingCandidate) => {
    const exists = candidates.some(
      (c) =>
        c.mimeType === candidate.mimeType &&
        c.quality === candidate.quality &&
        c.autoMaxLongSide === candidate.autoMaxLongSide
    );
    if (!exists) candidates.push(candidate);
  };

  const resolveExplicitFormat = (fmt: OutputImageMime): OutputImageMime => {
    if (fmt === 'image/avif' && !capabilities.avif) {
      return capabilities.webp ? 'image/webp' : profile.hasAlpha ? 'image/png' : 'image/jpeg';
    }
    if (fmt === 'image/webp' && !capabilities.webp) {
      return profile.hasAlpha ? 'image/png' : 'image/jpeg';
    }
    return fmt;
  };

  if (requested === 'auto') {
    const prefersFormatOptimization = level < 35 || profile.kind === 'graphic';

    // Gentle mode: prefer format efficiency (modern codecs at high quality) before dropping detail
    if (capabilities.avif) {
      pushUnique({
        mimeType: 'image/avif',
        quality: mapLevelToCodecQuality(level, 'image/avif', profile.kind),
        autoMaxLongSide,
        reason: profile.hasAlpha
          ? 'تبدیل هوشمند به AVIF با حفظ شفافیت'
          : 'تبدیل هوشمند به فرمت بهینه AVIF',
      });
    }

    if (capabilities.webp) {
      // At very low compression on graphics/PNG, try near-lossless WebP first
      const webpQ =
        profile.kind === 'graphic' && level <= 15
          ? 0.99
          : mapLevelToCodecQuality(level, 'image/webp', profile.kind);
      pushUnique({
        mimeType: 'image/webp',
        quality: webpQ,
        autoMaxLongSide,
        reason: profile.hasAlpha
          ? 'تبدیل هوشمند به WebP با حفظ شفافیت'
          : 'تبدیل هوشمند به فرمت بهینه WebP',
      });
    }

    if (!profile.hasAlpha) {
      // JPEG is still very competitive for some noisy photos and universal fallback
      pushUnique({
        mimeType: 'image/jpeg',
        quality: mapLevelToCodecQuality(level, 'image/jpeg', profile.kind),
        autoMaxLongSide,
        reason: 'بهینه‌سازی با JPEG متناسب با محتوای تصویر',
      });
    } else if (profile.kind === 'graphic' || level <= 20) {
      pushUnique({
        mimeType: 'image/png',
        quality: undefined,
        autoMaxLongSide,
        reason: 'حفظ شفافیت و وضوح بدون افت با PNG',
      });
    }

    // At very high compression effort (>= 85%), also consider a slightly tighter second pass
    // for the primary modern codec to guarantee maximum real-world reduction
    if (level >= 85 && (capabilities.avif || capabilities.webp)) {
      const targetMime: OutputImageMime = capabilities.avif ? 'image/avif' : 'image/webp';
      const baseQ = mapLevelToCodecQuality(level, targetMime, profile.kind) ?? 0.35;
      pushUnique({
        mimeType: targetMime,
        quality: Math.max(0.22, Math.round((baseQ - 0.06) * 100) / 100),
        autoMaxLongSide,
        reason:
          autoMaxLongSide !== null
            ? 'فشرده‌سازی قوی همراه با تنظیم ابعاد بهینه'
            : 'فشرده‌سازی قوی با فرمت مدرن',
      });
    }

    return {
      level,
      tierLabel,
      candidates,
      prefersFormatOptimization,
    };
  }

  // Explicit format ('original' or specific codec)
  const targetMime: OutputImageMime =
    requested === 'original'
      ? profile.mime
      : resolveExplicitFormat(requested);

  const fallbackNote =
    requested !== 'original' && requested !== targetMime
      ? `مرورگر از ${requested === 'image/avif' ? 'AVIF' : 'WebP'} پشتیبانی نکرد؛ خروجی به فرمت سازگار تبدیل شد`
      : targetMime === 'image/png'
      ? 'خروجی PNG بدون افت کیفیت است؛ کاهش بیشتر از طریق تغییر اندازه یا حالت هوشمند انجام می‌شود'
      : `بهینه‌سازی با ${targetMime === 'image/avif' ? 'AVIF' : targetMime === 'image/webp' ? 'WebP' : 'JPEG'} (سطح ${tierLabel})`;

  pushUnique({
    mimeType: targetMime,
    quality: mapLevelToCodecQuality(level, targetMime, profile.kind),
    autoMaxLongSide: null,
    reason: fallbackNote,
  });

  return {
    level,
    tierLabel,
    candidates,
    prefersFormatOptimization: false,
  };
}
