import type {
  ImageContentKind,
  OutputImageMime,
  QualityMetrics,
} from '../../types/compressor.ts';

/**
 * Lightweight, zero-dependency perceptual quality metrics (SSIM + PSNR)
 * designed to run on small downsampled RGBA buffers (<= 128px long side)
 * so evaluation completes in a few milliseconds without blocking the UI.
 */

const SSIM_C1 = (0.01 * 255) ** 2; // 6.5025
const SSIM_C2 = (0.03 * 255) ** 2; // 58.5225
const ALPHA_MISMATCH_DELTA = 12;

export function rgbaToLuminance(rgba: Uint8ClampedArray): Float32Array {
  const pixelCount = Math.floor(rgba.length / 4);
  const luma = new Float32Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    // BT.601 perceptual luminance
    luma[i] = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
  }
  return luma;
}

/**
 * Returns the fraction of pixels whose alpha channel shifted noticeably
 * between the original and encoded image buffers.
 */
export function computeAlphaMismatchRatio(
  originalRgba: Uint8ClampedArray,
  candidateRgba: Uint8ClampedArray
): number {
  const pixelCount = Math.min(
    Math.floor(originalRgba.length / 4),
    Math.floor(candidateRgba.length / 4)
  );
  if (pixelCount === 0) return 0;

  let mismatched = 0;
  for (let i = 0; i < pixelCount; i++) {
    const alphaIdx = i * 4 + 3;
    if (Math.abs(originalRgba[alphaIdx] - candidateRgba[alphaIdx]) > ALPHA_MISMATCH_DELTA) {
      mismatched++;
    }
  }
  return mismatched / pixelCount;
}

/**
 * Computes PSNR in dB between two equal-length luminance buffers (0..255).
 * Returns 100 when images are mathematically identical (MSE === 0).
 */
export function computePsnr(
  originalLuma: Float32Array,
  candidateLuma: Float32Array
): number {
  const len = Math.min(originalLuma.length, candidateLuma.length);
  if (len === 0) return 0;

  let mseSum = 0;
  for (let i = 0; i < len; i++) {
    const diff = originalLuma[i] - candidateLuma[i];
    mseSum += diff * diff;
  }
  const mse = mseSum / len;
  if (mse <= 1e-6) return 100;
  return Math.min(100, Math.round(10 * Math.log10((255 * 255) / mse) * 100) / 100);
}

function ssimWindow(
  a: Float32Array,
  b: Float32Array,
  width: number,
  x0: number,
  y0: number,
  w: number,
  h: number
): number {
  const n = w * h;
  if (n <= 1) return 1;

  let sumA = 0;
  let sumB = 0;
  for (let y = y0; y < y0 + h; y++) {
    const row = y * width;
    for (let x = x0; x < x0 + w; x++) {
      const i = row + x;
      sumA += a[i];
      sumB += b[i];
    }
  }
  const meanA = sumA / n;
  const meanB = sumB / n;

  let varA = 0;
  let varB = 0;
  let covAB = 0;
  for (let y = y0; y < y0 + h; y++) {
    const row = y * width;
    for (let x = x0; x < x0 + w; x++) {
      const i = row + x;
      const da = a[i] - meanA;
      const db = b[i] - meanB;
      varA += da * da;
      varB += db * db;
      covAB += da * db;
    }
  }

  varA /= n - 1;
  varB /= n - 1;
  covAB /= n - 1;

  const numerator = (2 * meanA * meanB + SSIM_C1) * (2 * covAB + SSIM_C2);
  const denominator = (meanA * meanA + meanB * meanB + SSIM_C1) * (varA + varB + SSIM_C2);
  if (denominator <= 0) return 1;
  return Math.max(0, Math.min(1, numerator / denominator));
}

/**
 * Computes mean block-based SSIM (8×8 non-overlapping blocks) over luminance.
 * Falls back to a single full-frame window for tiny images (< 8px).
 */
export function computeSsim(
  originalLuma: Float32Array,
  candidateLuma: Float32Array,
  width: number,
  height: number
): number {
  if (width <= 0 || height <= 0) return 0;
  const expected = width * height;
  if (originalLuma.length < expected || candidateLuma.length < expected) return 0;

  const block = 8;
  if (width < block || height < block) {
    return Math.round(ssimWindow(originalLuma, candidateLuma, width, 0, 0, width, height) * 10000) / 10000;
  }

  let total = 0;
  let count = 0;
  for (let y = 0; y <= height - block; y += block) {
    for (let x = 0; x <= width - block; x += block) {
      total += ssimWindow(originalLuma, candidateLuma, width, x, y, block, block);
      count++;
    }
  }
  if (count === 0) return 0;
  return Math.round((total / count) * 10000) / 10000;
}

/**
 * Measures SSIM & PSNR between two same-sized RGBA sample buffers.
 */
export function evaluateSampleQuality(
  originalRgba: Uint8ClampedArray,
  candidateRgba: Uint8ClampedArray,
  width: number,
  height: number
): { metrics: QualityMetrics; alphaMismatchRatio: number } {
  const expected = width * height * 4;
  if (width <= 0 || height <= 0 || originalRgba.length < expected || candidateRgba.length < expected) {
    return {
      metrics: { ssim: null, psnr: null, method: 'estimated' },
      alphaMismatchRatio: 0,
    };
  }

  const origLuma = rgbaToLuminance(originalRgba);
  const candLuma = rgbaToLuminance(candidateRgba);
  const ssim = computeSsim(origLuma, candLuma, width, height);
  const psnr = computePsnr(origLuma, candLuma);
  const alphaMismatchRatio = computeAlphaMismatchRatio(originalRgba, candidateRgba);

  return {
    metrics: { ssim, psnr, method: 'measured' },
    alphaMismatchRatio,
  };
}

/**
 * Conservative fallback estimate used ONLY when browser pixel measurement is unavailable.
 * Clearly tagged with method: 'estimated' so callers never claim exact measurement.
 */
export function estimateConservativeQuality(
  level: number,
  mimeType: OutputImageMime,
  kind: ImageContentKind
): QualityMetrics {
  if (mimeType === 'image/png') {
    return { ssim: 1, psnr: 100, method: 'lossless' };
  }
  const safeLevel = Math.min(100, Math.max(0, Math.round(Number.isFinite(level) ? level : 50)));
  const penalty = safeLevel / 100;
  const baseSsim = kind === 'graphic' ? 0.995 : 0.99;
  const dropSsim = kind === 'graphic' ? 0.055 : 0.075;
  const ssim = Math.round(Math.max(0.86, baseSsim - penalty * dropSsim) * 10000) / 10000;
  const psnr = Math.round((46 - penalty * 14) * 100) / 100;
  return { ssim, psnr, method: 'estimated' };
}
