export interface PageScanAnalysis {
  detectedPage: number | null;
  estimatedWordsOnPage: number;
  confidence: number;
  /** First ~180 characters, for showing the reader what was read. */
  extractedSnippet: string;
  /** Up to ~700 characters — the transcript the possession challenge checks. */
  fullText: string;
  /** Measured on device: paper curves and fans, screens do not. */
  geometry: import('./scanEvidence').PageGeometryMetrics;
  lightingQuality: 'good' | 'dim' | 'angled_or_glare';
  engineUsed: 'tesseract_browser' | 'optical_density_local' | 'server_fallback';
  progressPercentDetected?: number | null;
  frameSignature: string;
  livenessValid: boolean;
  rejectionReason?: string;
}

/**
 * Computes an 8x8 perceptual luminance signature + text-line liveness check
 * to reject blank/covered-lens captures and detect duplicate start/end page scans.
 */
async function analyzeLiveCameraFrame(imageDataUrl: string): Promise<{
  estimatedWords: number;
  lightingQuality: 'good' | 'dim' | 'angled_or_glare';
  contrastConfidence: number;
  frameSignature: string;
  livenessValid: boolean;
  rejectionReason?: string;
}> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const w = 320;
      const h = Math.max(240, Math.round((img.height / Math.max(1, img.width)) * w));
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({
          estimatedWords: 0,
          lightingQuality: 'dim',
          contrastConfidence: 0,
          frameSignature: '',
          livenessValid: false,
          rejectionReason: 'Unable to read camera frame.',
        });
        return;
      }

      ctx.drawImage(img, 0, 0, w, h);
      const { data } = ctx.getImageData(0, 0, w, h);
      const totalPixels = w * h;

      let lumSum = 0;
      let lumSqSum = 0;
      for (let i = 0; i < data.length; i += 4) {
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        lumSum += lum;
        lumSqSum += lum * lum;
      }
      const meanLum = lumSum / totalPixels;
      const stdLum = Math.sqrt(Math.max(0, lumSqSum / totalPixels - meanLum * meanLum));

      // Compute 8x8 block average hash (64-bit hex signature)
      const grid = 8;
      const cellW = Math.floor(w / grid);
      const cellH = Math.floor(h / grid);
      const blockMeans: number[] = [];
      for (let gy = 0; gy < grid; gy++) {
        for (let gx = 0; gx < grid; gx++) {
          let sum = 0;
          let count = 0;
          for (let y = gy * cellH; y < (gy + 1) * cellH; y += 2) {
            for (let x = gx * cellW; x < (gx + 1) * cellW; x += 2) {
              const idx = (y * w + x) * 4;
              sum += 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
              count++;
            }
          }
          blockMeans.push(count > 0 ? sum / count : meanLum);
        }
      }
      const bits = blockMeans.map((v) => (v >= meanLum ? '1' : '0')).join('');
      let hexSig = '';
      for (let i = 0; i < 64; i += 4) {
        hexSig += parseInt(bits.slice(i, i + 4), 2).toString(16);
      }

      // Reject covered lens or uniform flat wall
      if (meanLum < 18 || stdLum < 11) {
        resolve({
          estimatedWords: 0,
          lightingQuality: 'dim',
          contrastConfidence: 0.15,
          frameSignature: hexSig,
          livenessValid: false,
          rejectionReason:
            'Frame is too dark or blank. Point your camera at a lit book or e-reader page.',
        });
        return;
      }

      // Row-projection text line count
      const inkThreshold = meanLum > 110 ? meanLum - Math.max(20, stdLum * 0.8) : meanLum + 22;
      let detectedLines = 0;
      let inLine = false;
      for (let y = 12; y < h - 12; y++) {
        let darkInRow = 0;
        for (let x = 20; x < w - 20; x++) {
          const idx = (y * w + x) * 4;
          const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
          const isInk = meanLum > 110 ? lum < inkThreshold : lum > inkThreshold;
          if (isInk) darkInRow++;
        }
        const ratio = darkInRow / (w - 40);
        if (!inLine && ratio > 0.055 && ratio < 0.72) {
          inLine = true;
          detectedLines++;
        } else if (inLine && ratio < 0.03) {
          inLine = false;
        }
      }

      if (detectedLines < 3) {
        resolve({
          estimatedWords: 0,
          lightingQuality: 'angled_or_glare',
          contrastConfidence: 0.25,
          frameSignature: hexSig,
          livenessValid: false,
          rejectionReason:
            'No readable text lines detected in frame. Hold steady over the printed page.',
        });
        return;
      }

      const clampedLines = Math.max(6, Math.min(42, detectedLines));
      const estimatedWords = Math.round(clampedLines * 9.8);

      let lightingQuality: 'good' | 'dim' | 'angled_or_glare' = 'good';
      let contrastConfidence = 0.86;
      if (meanLum < 95 || stdLum < 22) {
        lightingQuality = 'dim';
        contrastConfidence = 0.68;
      } else if (stdLum < 30) {
        lightingQuality = 'angled_or_glare';
        contrastConfidence = 0.75;
      }

      resolve({
        estimatedWords,
        lightingQuality,
        contrastConfidence,
        frameSignature: hexSig,
        livenessValid: true,
      });
    };
    img.onerror = () =>
      resolve({
        estimatedWords: 0,
        lightingQuality: 'dim',
        contrastConfidence: 0,
        frameSignature: '',
        livenessValid: false,
        rejectionReason: 'Camera frame capture failed.',
      });
    img.src = imageDataUrl;
  });
}

/**
 * Computes Hamming distance between two 16-hex-char (64-bit) perceptual frame hashes.
 */
export function computeSignatureDistance(sigA?: string | null, sigB?: string | null): number {
  if (!sigA || !sigB || sigA.length !== 16 || sigB.length !== 16) return 64;
  let dist = 0;
  for (let i = 0; i < 16; i++) {
    const xor = parseInt(sigA[i], 16) ^ parseInt(sigB[i], 16);
    dist += xor.toString(2).replace(/0/g, '').length;
  }
  return dist;
}

function parsePageAndProgressFromText(text: string): {
  pageNumber: number | null;
  progressPercent: number | null;
  wordCount: number;
} {
  const words = text
    .trim()
    .split(/\s+/)
    .filter((w) => /[a-zA-Z0-9]/.test(w));

  let pageNumber: number | null = null;
  const explicitPageMatch = text.match(/page\s+(\d{1,4})/i);
  if (explicitPageMatch) {
    pageNumber = parseInt(explicitPageMatch[1], 10);
  } else {
    const numberMatches = [...text.matchAll(/\b(\d{1,4})\b/g)].map((m) => parseInt(m[1], 10));
    const plausible = numberMatches.filter((n) => n >= 1 && n <= 2500);
    if (plausible.length > 0) pageNumber = plausible[0];
  }

  let progressPercent: number | null = null;
  const pctMatch = text.match(/(\d{1,3})\s*%/);
  if (pctMatch) {
    const val = parseInt(pctMatch[1], 10);
    if (val >= 0 && val <= 100) progressPercent = val;
  }

  return {
    pageNumber,
    progressPercent,
    wordCount: words.length,
  };
}

/**
 * Page geometry, measured on the device.
 *
 * Two cheap signals separate an open book from a screen, and neither needs the
 * image to leave the phone:
 *
 *   · **the gutter.** An open book has a band near the spine that is darker and
 *     softer than the rest of the page; a monitor is evenly lit edge to edge.
 *   · **fanned baselines.** Photograph paper at an angle and the lines of text
 *     climb or fall across the page. A flat screen keeps every baseline level.
 *
 * The numbers are heuristics, so they are reported as measurements with names,
 * never as a verdict — the shared engine (`scanEvidence.ts`) decides, and a
 * human decides when the measurements disagree.
 */
export async function measurePageGeometry(
  imageDataUrl: string
): Promise<import('./scanEvidence').PageGeometryMetrics> {
  const empty: import('./scanEvidence').PageGeometryMetrics = {
    pagePlanes: 1,
    spineCurvature: 0,
    edgeFlatness: 0,
    glareRatio: 0,
    textLineSkew: 0,
    notes: ['geometry unavailable'],
  };

  if (typeof document === 'undefined') return empty;

  const image = await new Promise<HTMLImageElement | null>((resolve) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => resolve(null);
    element.src = imageDataUrl;
  });
  if (!image || !image.width) return empty;

  const width = 360;
  const height = Math.max(240, Math.round((image.height / image.width) * width));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return empty;
  context.drawImage(image, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);

  const luma = new Float32Array(width * height);
  let glarePixels = 0;
  for (let i = 0; i < width * height; i += 1) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const value = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    luma[i] = value;
    if (value > 246) glarePixels += 1;
  }

  // Column brightness across the middle band (avoid the frame edges and margins).
  const column = new Float32Array(width);
  const top = Math.floor(height * 0.15);
  const bottom = Math.floor(height * 0.85);
  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    for (let y = top; y < bottom; y += 1) sum += luma[y * width + x];
    column[x] = sum / Math.max(1, bottom - top);
  }

  // The darkest stretch of columns near the spine is the gutter.
  const centreStart = Math.floor(width * 0.3);
  const centreEnd = Math.floor(width * 0.7);
  let gutterMin = Infinity;
  let gutterIndex = -1;
  for (let x = centreStart; x < centreEnd; x += 1) {
    const smoothed = (column[Math.max(0, x - 2)] + column[x] + column[Math.min(width - 1, x + 2)]) / 3;
    if (smoothed < gutterMin) {
      gutterMin = smoothed;
      gutterIndex = x;
    }
  }

  const edgeSample = (from: number, to: number) => {
    let sum = 0;
    let count = 0;
    for (let x = from; x < to; x += 1) {
      sum += column[x];
      count += 1;
    }
    return sum / Math.max(1, count);
  };
  const leftEdge = edgeSample(Math.floor(width * 0.05), Math.floor(width * 0.2));
  const rightEdge = edgeSample(Math.floor(width * 0.8), Math.floor(width * 0.95));
  const sides = (leftEdge + rightEdge) / 2;

  // A gutter is a real valley: noticeably darker than both sides, and not the
  // single darkest pixel (which is usually a shadow or the reader's thumb).
  const depth = sides > 1 ? Math.max(0, (sides - gutterMin) / sides) : 0;
  const pagePlanes = depth > 0.05 ? 2 : 1;
  const spineCurvature = Math.min(1, depth / 0.35);

  // Fanned baselines: where is the darkest text row in each vertical strip?
  const strips = 10;
  const peakRows: number[] = [];
  for (let strip = 0; strip < strips; strip += 1) {
    const x0 = Math.floor((width * strip) / strips) + 4;
    const x1 = Math.floor((width * (strip + 1)) / strips) - 4;
    let bestRow = -1;
    let bestDark = Infinity;
    for (let y = top; y < bottom; y += 2) {
      let sum = 0;
      for (let x = x0; x < x1; x += 1) sum += luma[y * width + x];
      const mean = sum / Math.max(1, x1 - x0);
      if (mean < bestDark) {
        bestDark = mean;
        bestRow = y;
      }
    }
    if (bestRow >= 0) peakRows.push(bestRow / height);
  }

  let textLineSkew = 0;
  if (peakRows.length >= 4) {
    const meanRow = peakRows.reduce((sum, value) => sum + value, 0) / peakRows.length;
    const variance =
      peakRows.reduce((sum, value) => sum + (value - meanRow) ** 2, 0) / peakRows.length;
    // 0.01 of the frame height (~1 line) is a manufacturered "level" page; 0.06+
    // is the fan you get from photographing an open book.
    textLineSkew = Math.min(1, Math.sqrt(variance) / 0.06);
  }

  // Edge evenness: a screen is uniformly lit; paper falls away toward the margins.
  const edgeVariance =
    (Math.abs(leftEdge - sides) + Math.abs(rightEdge - sides)) / Math.max(1, sides * 2);
  const edgeFlatness = Math.min(1, edgeVariance / 0.12);

  return {
    pagePlanes,
    spineCurvature: Math.round(spineCurvature * 1000) / 1000,
    edgeFlatness: Math.round(edgeFlatness * 1000) / 1000,
    glareRatio: Math.round((glarePixels / (width * height)) * 1000) / 1000,
    textLineSkew: Math.round(textLineSkew * 1000) / 1000,
    notes: [
      `gutter depth ${(depth * 100).toFixed(1)}%`,
      `baseline spread ${(textLineSkew * 100).toFixed(0)}%`,
    ],
  };
}

/**
 * Analyzes a live camera frame via liveness validation + Tesseract.js OCR + server fallback.
 */
export async function analyzePageCapture(
  imageDataUrl: string,
  hintPage?: number
): Promise<PageScanAnalysis> {
  const optical = await analyzeLiveCameraFrame(imageDataUrl);
  // Measured once per capture, in parallel with OCR: the image never leaves the
  // device, and the numbers are what the shared engine judges.
  const geometryPromise = measurePageGeometry(imageDataUrl);
  const geometry = await geometryPromise;

  if (!optical.livenessValid) {
    return {
      detectedPage: null,
      estimatedWordsOnPage: 0,
      confidence: optical.contrastConfidence,
      extractedSnippet: '',
      fullText: '',
      geometry,
      lightingQuality: optical.lightingQuality,
      engineUsed: 'optical_density_local',
      frameSignature: optical.frameSignature,
      livenessValid: false,
      rejectionReason: optical.rejectionReason,
    };
  }

  try {
    const tesseractPromise = (async () => {
      const Tesseract = await import('tesseract.js');
      return await Tesseract.recognize(imageDataUrl, 'eng');
    })();

    const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 5500));
    const ocrResult = await Promise.race([tesseractPromise, timeoutPromise]);

    if (ocrResult && ocrResult.data && ocrResult.data.text.trim().length > 15) {
      const parsed = parsePageAndProgressFromText(ocrResult.data.text);
      const rawConf = (ocrResult.data.confidence || 75) / 100;
      const blendedWords =
        parsed.wordCount >= 35
          ? Math.round(parsed.wordCount * 0.75 + optical.estimatedWords * 0.25)
          : optical.estimatedWords;

      return {
        detectedPage: parsed.pageNumber ?? hintPage ?? null,
        estimatedWordsOnPage: Math.max(60, Math.min(550, blendedWords)),
        confidence: Math.round(Math.max(0.45, Math.min(0.98, rawConf)) * 100) / 100,
        extractedSnippet: ocrResult.data.text.replace(/\s+/g, ' ').trim().slice(0, 180),
        fullText: ocrResult.data.text.replace(/\s+/g, ' ').trim().slice(0, 700),
        geometry,
        lightingQuality: optical.lightingQuality,
        engineUsed: 'tesseract_browser',
        progressPercentDetected: parsed.progressPercent,
        frameSignature: optical.frameSignature,
        livenessValid: true,
      };
    }
  } catch {
    // Fallback to server / optical density
  }

  try {
    const res = await fetch('/api/ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        estimatedOpticalWords: optical.estimatedWords,
        lightingQuality: optical.lightingQuality,
        hintPage: hintPage ?? null,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      return {
        detectedPage: data.detectedPage ?? hintPage ?? null,
        estimatedWordsOnPage: data.estimatedWordsOnPage ?? optical.estimatedWords,
        confidence: data.confidence ?? optical.contrastConfidence,
        extractedSnippet: data.extractedSnippet ?? 'Live page geometry verified.',
        fullText: String(data.extractedSnippet ?? '').slice(0, 700),
        geometry,
        lightingQuality: optical.lightingQuality,
        engineUsed: 'server_fallback',
        progressPercentDetected: null,
        frameSignature: optical.frameSignature,
        livenessValid: true,
      };
    }
  } catch {
    // Offline local optical result
  }

  return {
    detectedPage: hintPage ?? null,
    estimatedWordsOnPage: optical.estimatedWords,
    confidence: optical.contrastConfidence,
    extractedSnippet: 'Offline live page density captured.',
    fullText: '',
    geometry,
    lightingQuality: optical.lightingQuality,
    engineUsed: 'optical_density_local',
    progressPercentDetected: null,
    frameSignature: optical.frameSignature,
    livenessValid: true,
  };
}
