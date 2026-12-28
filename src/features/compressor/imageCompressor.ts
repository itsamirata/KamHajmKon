import type {
  CompressedResult,
  CompressionOptions,
  ImageProfile,
  OutputImageMime,
  QualityMetrics,
  SupportedImageMime,
} from '../../types/compressor.ts';
import {
  calculateSavings,
  mimeToExtension,
  mimeToShortLabel,
  sanitizeDownloadName,
} from '../../utils/fileSize.ts';
import {
  estimateConservativeQuality,
  evaluateSampleQuality,
} from './qualityMetrics.ts';
import {
  ALPHA_TRANSPARENCY_THRESHOLD,
  buildCompressionPlan,
  classifySampledPixels,
  hasAlphaInRgba,
  selectBestCandidate,
  verifyBlobHeaderBytes,
  type EncoderCapabilities,
  type EvaluatedCandidate,
} from './smartEngine.ts';

export const ACCEPTED_MIMES = new Set<SupportedImageMime>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB guard per image
export const MAX_CANVAS_SIDE = 8192; // Safe mobile WebView canvas side cap
const ANALYSIS_SAMPLE_MAX = 128; // Bounded buffer for classification & SSIM/PSNR
const ALPHA_STRIP_HEIGHT = 256; // Bounded strip height for full-res alpha check

export interface ExplicitFormatDescriptor {
  mime: OutputImageMime;
  label: string;
  description: string;
  supportsAlpha: boolean;
}

export const EXPLICIT_FORMAT_CATALOG: ExplicitFormatDescriptor[] = [
  {
    mime: 'image/jpeg',
    label: 'JPEG',
    description: 'سازگارترین فرمت برای عکس‌های طبیعی و بدون شفافیت.',
    supportsAlpha: false,
  },
  {
    mime: 'image/png',
    label: 'PNG',
    description: 'بدون افت کیفیت؛ مناسب لوگو، متن و تصاویر شفاف.',
    supportsAlpha: true,
  },
  {
    mime: 'image/webp',
    label: 'WebP',
    description: 'فشرده‌سازی مدرن و متعادل؛ فقط با انتخاب صریح شما.',
    supportsAlpha: true,
  },
  {
    mime: 'image/avif',
    label: 'AVIF',
    description: 'فشرده‌سازی نسل جدید با راندمان بالا در محیط‌های پشتیبان.',
    supportsAlpha: true,
  },
];

export function getSupportedExplicitFormats(
  capabilities: EncoderCapabilities
): ExplicitFormatDescriptor[] {
  return EXPLICIT_FORMAT_CATALOG.filter((item) => {
    if (item.mime === 'image/jpeg') return capabilities.jpeg;
    if (item.mime === 'image/png') return capabilities.png;
    if (item.mime === 'image/webp') return capabilities.webp;
    return capabilities.avif;
  });
}

export function detectImageMime(file: File): SupportedImageMime | null {
  if (ACCEPTED_MIMES.has(file.type as SupportedImageMime)) {
    return file.type as SupportedImageMime;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.avif')) return 'image/avif';
  return null;
}

export function validateImageFile(file: File):
  | { ok: true; mime: SupportedImageMime }
  | { ok: false; error: string } {
  const mime = detectImageMime(file);
  if (!mime) {
    return {
      ok: false,
      error: `فرمت فایل «${file.name}» پشتیبانی نمی‌شود. فرمت‌های مجاز: JPEG، PNG، WebP و AVIF.`,
    };
  }
  if (file.size === 0) {
    return {
      ok: false,
      error: `فایل «${file.name}» خالی است.`,
    };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      error: `حجم فایل «${file.name}» بیش از ۵۰ مگابایت است.`,
    };
  }
  return { ok: true, mime };
}

export interface TargetDimensions {
  width: number;
  height: number;
}

/**
 * Computes safe output dimensions honoring resize controls, optional gentle auto-cap,
 * aspect ratio preservation, upscale prevention, and mobile canvas limits.
 */
export function computeTargetDimensions(
  naturalWidth: number,
  naturalHeight: number,
  options: Pick<
    CompressionOptions,
    'resizeEnabled' | 'width' | 'height' | 'lockAspectRatio' | 'preventUpscale'
  >,
  autoMaxLongSide: number | null = null
): TargetDimensions {
  let targetW = naturalWidth;
  let targetH = naturalHeight;

  if (options.resizeEnabled) {
    const reqW =
      options.width !== null && Number.isFinite(options.width) && options.width > 0
        ? Math.round(options.width)
        : null;
    const reqH =
      options.height !== null && Number.isFinite(options.height) && options.height > 0
        ? Math.round(options.height)
        : null;

    if (reqW !== null && reqH !== null) {
      if (options.lockAspectRatio) {
        const scale = Math.min(reqW / naturalWidth, reqH / naturalHeight);
        targetW = Math.round(naturalWidth * scale);
        targetH = Math.round(naturalHeight * scale);
      } else {
        targetW = reqW;
        targetH = reqH;
      }
    } else if (reqW !== null) {
      targetW = reqW;
      targetH = options.lockAspectRatio
        ? Math.round((reqW / naturalWidth) * naturalHeight)
        : naturalHeight;
    } else if (reqH !== null) {
      targetH = reqH;
      targetW = options.lockAspectRatio
        ? Math.round((reqH / naturalHeight) * naturalWidth)
        : naturalWidth;
    }

    if (options.preventUpscale) {
      if (options.lockAspectRatio) {
        const downScale = Math.min(1, naturalWidth / targetW, naturalHeight / targetH);
        targetW = Math.round(targetW * downScale);
        targetH = Math.round(targetH * downScale);
      } else {
        targetW = Math.min(targetW, naturalWidth);
        targetH = Math.min(targetH, naturalHeight);
      }
    }
  } else if (autoMaxLongSide !== null && autoMaxLongSide > 0) {
    const longSide = Math.max(naturalWidth, naturalHeight);
    if (longSide > autoMaxLongSide) {
      const capScale = autoMaxLongSide / longSide;
      targetW = Math.round(naturalWidth * capScale);
      targetH = Math.round(naturalHeight * capScale);
    }
  }

  const maxSide = Math.max(targetW, targetH);
  if (maxSide > MAX_CANVAS_SIDE) {
    const capScale = MAX_CANVAS_SIDE / maxSide;
    targetW = Math.round(targetW * capScale);
    targetH = Math.round(targetH * capScale);
  }

  return {
    width: Math.max(1, targetW),
    height: Math.max(1, targetH),
  };
}

let cachedCapabilities: EncoderCapabilities | null = null;
let probingCapabilities: Promise<EncoderCapabilities> | null = null;

async function readHeaderBytes(blob: Blob, count = 32): Promise<Uint8Array> {
  const slice = blob.slice(0, count);
  return new Uint8Array(await slice.arrayBuffer());
}

function canvasSupportsMimeVerified(mime: OutputImageMime): Promise<boolean> {
  if (typeof document === 'undefined') return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 4;
      canvas.height = 4;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(false);
        return;
      }
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(0, 0, 4, 4);
      canvas.toBlob(
        (blob) => {
          canvas.width = 0;
          canvas.height = 0;
          if (!blob || blob.size === 0 || blob.type !== mime) {
            resolve(false);
            return;
          }
          void readHeaderBytes(blob)
            .then((bytes) => resolve(verifyBlobHeaderBytes(bytes, mime)))
            .catch(() => resolve(false));
        },
        mime,
        mime === 'image/png' ? undefined : 0.75
      );
    } catch {
      resolve(false);
    }
  });
}

/**
 * Probes real runtime Canvas encoder output (MIME type + magic bytes) for all 4 formats.
 * Cached so subsequent opens of FormatPickerModal and compress runs are instantaneous.
 */
export async function detectEncoderCapabilities(): Promise<EncoderCapabilities> {
  if (cachedCapabilities) return cachedCapabilities;
  if (probingCapabilities) return probingCapabilities;

  probingCapabilities = Promise.all([
    canvasSupportsMimeVerified('image/jpeg'),
    canvasSupportsMimeVerified('image/png'),
    canvasSupportsMimeVerified('image/webp'),
    canvasSupportsMimeVerified('image/avif'),
  ])
    .then(([jpeg, png, webp, avif]) => {
      cachedCapabilities = { jpeg, png, webp, avif };
      return cachedCapabilities;
    })
    .finally(() => {
      probingCapabilities = null;
    });

  return probingCapabilities;
}

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

async function decodeImageFromBlob(blob: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob, {
        imageOrientation: 'from-image',
      });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement if createImageBitmap options are unsupported
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.decoding = 'async';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('تصویر قابل خواندن یا رمزگشایی نیست.'));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export async function readImageDimensions(file: File): Promise<{
  width: number;
  height: number;
}> {
  const decoded = await decodeImageFromBlob(file);
  try {
    return { width: decoded.width, height: decoded.height };
  } finally {
    decoded.cleanup();
  }
}

/**
 * Bounded-memory exact alpha detection using horizontal strips (max 256 rows per read).
 * Early-exits on the very first transparent/semi-transparent pixel so even 1-pixel alpha is caught.
 * Returns alphaCertain: false if scanning fails so callers stay conservative and preserve alpha.
 */
function detectAlphaPrecisely(
  decoded: DecodedImage,
  mime: SupportedImageMime
): { hasAlpha: boolean; alphaCertain: boolean } {
  if (mime === 'image/jpeg') {
    return { hasAlpha: false, alphaCertain: true };
  }

  // Clamp scan canvas safely for huge images while still checking full native coverage
  const scanScale = Math.min(1, 2048 / Math.max(decoded.width, decoded.height));
  const fullCheck = scanScale === 1;
  const w = Math.max(1, Math.round(decoded.width * scanScale));
  const h = Math.max(1, Math.round(decoded.height * scanScale));

  const stripCanvas = document.createElement('canvas');
  stripCanvas.width = w;

  try {
    for (let y = 0; y < h; y += ALPHA_STRIP_HEIGHT) {
      const sh = Math.min(ALPHA_STRIP_HEIGHT, h - y);
      stripCanvas.height = sh;
      const ctx = stripCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        return { hasAlpha: true, alphaCertain: false };
      }
      ctx.clearRect(0, 0, w, sh);
      const srcY = (y / h) * decoded.height;
      const srcH = (sh / h) * decoded.height;
      ctx.drawImage(decoded.source, 0, srcY, decoded.width, srcH, 0, 0, w, sh);
      const data = ctx.getImageData(0, 0, w, sh).data;
      const res = hasAlphaInRgba(data, ALPHA_TRANSPARENCY_THRESHOLD);
      if (res.hasAlpha) {
        return { hasAlpha: true, alphaCertain: true };
      }
    }

    // If image exceeded 2048px and was downsampled for the alpha sweep, mark certainty accordingly
    return { hasAlpha: false, alphaCertain: fullCheck };
  } catch {
    return { hasAlpha: true, alphaCertain: false };
  } finally {
    stripCanvas.width = 0;
    stripCanvas.height = 0;
  }
}

interface SampleBuffer {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
}

function captureSampleBuffer(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  targetW?: number,
  targetH?: number
): SampleBuffer | null {
  const scale = Math.min(1, ANALYSIS_SAMPLE_MAX / Math.max(srcWidth, srcHeight));
  const sw = targetW ?? Math.max(1, Math.round(srcWidth * scale));
  const sh = targetH ?? Math.max(1, Math.round(srcHeight * scale));
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = sw;
  sampleCanvas.height = sh;

  try {
    const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, sw, sh);
    ctx.drawImage(source, 0, 0, sw, sh);
    const rgba = ctx.getImageData(0, 0, sw, sh).data;
    return { rgba: new Uint8ClampedArray(rgba), width: sw, height: sh };
  } catch {
    return null;
  } finally {
    sampleCanvas.width = 0;
    sampleCanvas.height = 0;
  }
}

/**
 * Analyzes transparency (strip scan) and image content type (multi-region pixel analysis).
 */
function analyzeDecodedImage(
  decoded: DecodedImage,
  fileSize: number,
  mime: SupportedImageMime
): { profile: ImageProfile; originalSample: SampleBuffer | null } {
  const alphaCheck = detectAlphaPrecisely(decoded, mime);
  const originalSample = captureSampleBuffer(decoded.source, decoded.width, decoded.height);

  if (originalSample) {
    const classified = classifySampledPixels(
      originalSample.rgba,
      originalSample.width,
      originalSample.height
    );
    const hasAlpha =
      mime === 'image/jpeg' ? false : alphaCheck.hasAlpha || classified.hasAlpha;
    const alphaCertain =
      mime === 'image/jpeg' ? true : alphaCheck.hasAlpha ? true : alphaCheck.alphaCertain;

    return {
      profile: {
        width: decoded.width,
        height: decoded.height,
        fileSize,
        mime,
        hasAlpha,
        alphaCertain,
        alphaPixelRatio: classified.alphaPixelRatio,
        kind: classified.kind,
        classificationConfidence: classified.classificationConfidence,
        bytesPerPixel: fileSize / Math.max(1, decoded.width * decoded.height),
      },
      originalSample,
    };
  }

  // Conservative fallback when pixel sampling fails (e.g. restricted Canvas)
  return {
    profile: {
      width: decoded.width,
      height: decoded.height,
      fileSize,
      mime,
      hasAlpha: mime === 'image/jpeg' ? false : true,
      alphaCertain: mime === 'image/jpeg',
      kind: mime === 'image/png' ? 'graphic' : 'mixed',
      classificationConfidence: 0.25,
      bytesPerPixel: fileSize / Math.max(1, decoded.width * decoded.height),
    },
    originalSample: null,
  };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: OutputImageMime,
  quality?: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

async function measureCandidateQuality(
  blob: Blob,
  mimeType: OutputImageMime,
  width: number,
  height: number,
  originalWidth: number,
  originalHeight: number,
  originalSample: SampleBuffer | null,
  level: number,
  kind: ImageProfile['kind']
): Promise<{ metrics: QualityMetrics; alphaMismatchRatio: number }> {
  // Lossless PNG at matching dimensions preserves exact pixel values
  if (mimeType === 'image/png' && width === originalWidth && height === originalHeight) {
    return {
      metrics: { ssim: 1, psnr: 100, method: 'lossless' },
      alphaMismatchRatio: 0,
    };
  }

  if (!originalSample) {
    return {
      metrics: estimateConservativeQuality(level, mimeType, kind),
      alphaMismatchRatio: 0,
    };
  }

  let decodedCandidate: DecodedImage | null = null;
  try {
    decodedCandidate = await decodeImageFromBlob(blob);
    const candSample = captureSampleBuffer(
      decodedCandidate.source,
      decodedCandidate.width,
      decodedCandidate.height,
      originalSample.width,
      originalSample.height
    );
    if (!candSample) {
      return {
        metrics: estimateConservativeQuality(level, mimeType, kind),
        alphaMismatchRatio: 0,
      };
    }
    return evaluateSampleQuality(
      originalSample.rgba,
      candSample.rgba,
      originalSample.width,
      originalSample.height
    );
  } catch {
    return {
      metrics: estimateConservativeQuality(level, mimeType, kind),
      alphaMismatchRatio: 0,
    };
  } finally {
    decodedCandidate?.cleanup();
  }
}

/**
 * 8-stage client-side smart image compression pipeline:
 * 1. Validate input file (caller/entry)
 * 2. Analyze content type & precise transparency
 * 3. Detect real browser encoder capabilities (MIME + magic bytes)
 * 4. Build candidate plan (strict Auto JPEG/PNG policy or strict explicit format)
 * 5. Trial encode controlled candidates (reusing canvas pixels when possible)
 * 6. Measure lightweight SSIM/PSNR quality & alpha preservation
 * 7. Select optimal output balancing quality, size, and compatibility
 * 8. Verify output MIME, magic bytes, extension, and metadata before returning
 */
export async function compressImageFile(
  file: File,
  originalMime: SupportedImageMime,
  options: CompressionOptions
): Promise<CompressedResult> {
  const [decoded, capabilities] = await Promise.all([
    decodeImageFromBlob(file),
    detectEncoderCapabilities(),
  ]);

  const canvas = document.createElement('canvas');

  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('موتور پردازش تصویر (Canvas) در دسترس نیست.');
    }

    // Stage 2: analyze content & transparency
    const { profile, originalSample } = analyzeDecodedImage(decoded, file.size, originalMime);

    // Block unsafe explicit JPEG conversion when transparency is present or uncertain
    if (options.format === 'image/jpeg' && originalMime !== 'image/jpeg') {
      if (profile.hasAlpha) {
        throw new Error(
          'این تصویر دارای شفافیت است و فرمت JPEG از شفافیت پشتیبانی نمی‌کند. برای حفظ شفافیت، از حالت «هوشمند»، «PNG» یا «WebP» استفاده کنید.'
        );
      }
      if (!profile.alphaCertain) {
        throw new Error(
          'به‌دلیل اطمینان نداشتن از نبود شفافیت در این تصویر بزرگ، تبدیل مستقیم به JPEG متوقف شد تا شفافیت ناخواسته حذف نشود.'
        );
      }
    }

    // Stage 4: build candidate plan
    const plan = buildCompressionPlan(profile, options, capabilities);

    if (plan.candidates.length === 0) {
      const requestedMime =
        options.format === 'original' ? originalMime : options.format;
      const requestedLabel =
        requestedMime === 'auto' ? 'هوشمند' : mimeToShortLabel(requestedMime);
      throw new Error(
        `مرورگر یا دستگاه فعلی امکان تولید خروجی معتبر با فرمت ${requestedLabel} را ندارد.`
      );
    }

    // Stages 5 & 6: trial encode & evaluate quality
    const evaluated: Array<EvaluatedCandidate<Blob>> = [];
    let lastRenderedSize: { width: number; height: number } | null = null;
    let lastHadWhiteBg = false;

    for (const candidate of plan.candidates) {
      const { width, height } = computeTargetDimensions(
        decoded.width,
        decoded.height,
        options,
        candidate.autoMaxLongSide
      );
      const needsWhiteBg = candidate.mimeType === 'image/jpeg';

      if (
        !lastRenderedSize ||
        lastRenderedSize.width !== width ||
        lastRenderedSize.height !== height ||
        lastHadWhiteBg !== needsWhiteBg
      ) {
        canvas.width = width;
        canvas.height = height;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.clearRect(0, 0, width, height);
        if (needsWhiteBg) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
        }
        ctx.drawImage(decoded.source, 0, 0, width, height);
        lastRenderedSize = { width, height };
        lastHadWhiteBg = needsWhiteBg;
      }

      const blob = await canvasToBlob(canvas, candidate.mimeType, candidate.quality);
      if (!blob || blob.size === 0) continue;

      // Verify returned MIME and actual magic bytes match requested candidate format
      if (blob.type !== candidate.mimeType) {
        if (plan.strictFormat) {
          throw new Error(
            `تبدیل به فرمت ${mimeToShortLabel(candidate.mimeType)} در این مرورگر با فرمت واقعی متفاوت برگشت و متوقف شد.`
          );
        }
        continue;
      }

      const headerBytes = await readHeaderBytes(blob);
      if (!verifyBlobHeaderBytes(headerBytes, candidate.mimeType)) {
        if (plan.strictFormat) {
          throw new Error(
            `خروجی تولیدشده با ساختار معتبر ${mimeToShortLabel(candidate.mimeType)} مطابقت نداشت.`
          );
        }
        continue;
      }

      const { metrics, alphaMismatchRatio } = await measureCandidateQuality(
        blob,
        candidate.mimeType,
        width,
        height,
        decoded.width,
        decoded.height,
        originalSample,
        plan.level,
        profile.kind
      );

      evaluated.push({
        mimeType: candidate.mimeType,
        blob,
        size: blob.size,
        width,
        height,
        quality: candidate.quality,
        reason: candidate.reason,
        metrics,
        alphaMismatchRatio,
      });
    }

    if (evaluated.length === 0) {
      if (plan.strictFormat) {
        const reqMime = options.format === 'original' ? originalMime : options.format;
        const reqLabel = reqMime === 'auto' ? '' : mimeToShortLabel(reqMime);
        throw new Error(`تولید خروجی معتبر ${reqLabel} در این مرورگر انجام نشد.`);
      }
      // Safe fallback in Auto mode: keep original file intact
      const ext = mimeToExtension(originalMime);
      return {
        blob: file,
        url: URL.createObjectURL(file),
        size: file.size,
        width: decoded.width,
        height: decoded.height,
        mimeType: originalMime,
        fileName: sanitizeDownloadName(file.name, ext),
        savedBytes: 0,
        savedPercent: 0,
        keptOriginal: true,
        strategyNote:
          'تولید خروجی جایگزین ممکن نبود؛ فایل اصلی بدون تغییر حفظ شد.',
      };
    }

    const resizedByUser =
      options.resizeEnabled &&
      evaluated.some((c) => c.width !== decoded.width || c.height !== decoded.height);

    // Stage 7: balanced quality + size + compatibility selection
    const decision = selectBestCandidate(evaluated, {
      originalSize: file.size,
      profile,
      plan,
      keepOriginalIfLarger: options.keepOriginalIfLarger,
      resizedByUser,
    });

    if (decision.shouldKeepOriginal || !decision.winner) {
      const ext = mimeToExtension(originalMime);
      return {
        blob: file,
        url: URL.createObjectURL(file),
        size: file.size,
        width: decoded.width,
        height: decoded.height,
        mimeType: originalMime,
        fileName: sanitizeDownloadName(file.name, ext),
        savedBytes: 0,
        savedPercent: 0,
        keptOriginal: true,
        strategyNote:
          decision.rejectionReason ??
          'فایل اصلی از قبل بهینه است؛ برای حفظ کیفیت و جلوگیری از افزایش حجم، نسخه اصلی نگه داشته شد.',
      };
    }

    // Stage 8: final MIME & extension alignment
    const best = decision.winner;
    const { savedBytes, savedPercent } = calculateSavings(file.size, best.size);
    const ext = mimeToExtension(best.mimeType);
    const fileName = sanitizeDownloadName(file.name, ext);
    const didConvertFormat = best.mimeType !== originalMime;

    let note = best.reason;
    if (options.format === 'auto' && didConvertFormat && best.width === decoded.width) {
      note = `تبدیل هوشمند به ${mimeToShortLabel(best.mimeType)} با حفظ تعادل کیفیت و حجم (${plan.tierLabel})`;
    } else if (options.format === 'auto' && best.width < decoded.width) {
      note = `بهینه‌سازی با ${mimeToShortLabel(best.mimeType)} و تنظیم ملایم ابعاد (${plan.tierLabel})`;
    }

    return {
      blob: best.blob,
      url: URL.createObjectURL(best.blob),
      size: best.size,
      width: best.width,
      height: best.height,
      mimeType: best.mimeType,
      fileName,
      savedBytes,
      savedPercent,
      keptOriginal: false,
      strategyNote: note,
      qualityMetrics: best.metrics,
    };
  } finally {
    decoded.cleanup();
    canvas.width = 0;
    canvas.height = 0;
  }
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
