// Source-only feature analysis for width guidance. This never looks at a
// generated pattern: it classifies a fixed high-resolution view of the source,
// then reports enclosed holes and small interior marks in normalized
// coordinates. Generated motifs are compared against this fixed set.
import { drawFramed, kmeans, adjust, type ConvertParams } from './imageproc';
import { hexToLab, hexDist, labDist, rgbToHex, rgbToOklab, type Lab } from './color';

export interface SourceFeature {
  kind: 'hole' | 'mark';
  nx: number;
  ny: number;
  color: string;
  areaPx: number;
  contrast: number;
}
export interface SourceDetailReport {
  features: SourceFeature[];
  holes: number;
  marks: number;
  detected: boolean;
  uncertain: boolean;
  reason?: 'no-background' | 'no-colour' | 'ambiguous';
}

const S = 8;
const CELLS = 48;

export function analyzeSourceDetails(
  src: HTMLCanvasElement,
  p: ConvertParams,
  profile: { transparent: boolean; bgColor?: string; suggestedColors: number },
): SourceDetailReport {
  if (!profile.transparent && !profile.bgColor) return { features: [], holes: 0, marks: 0, detected: false, uncertain: false, reason: 'no-background' };
  const W = CELLS * S, H = CELLS * S;
  const framed = drawFramed(src, p.frame, W, H, 1);
  const ctx = framed.getContext('2d', { willReadFrequently: true })!;
  const img = ctx.getImageData(0, 0, W, H);
  adjust(img, p.brightness, p.contrast, p.saturation);
  const d = img.data;
  const bgHex = profile.bgColor ?? '#111111';
  const bgLab = hexToLab(bgHex);
  const opaquePoints: Lab[] = [];
  for (let i = 0; i < W * H; i++) {
    const j = i * 4;
    if (d[j + 3] < 128) continue;
    opaquePoints.push(rgbToOklab([d[j], d[j + 1], d[j + 2]]));
  }
  if (opaquePoints.length < 12) return { features: [], holes: 0, marks: 0, detected: false, uncertain: false, reason: 'no-colour' };

  // Build a small palette from the source only. The background is either
  // transparency or the detected border colour.
  let paletteHex: string[];
  let paletteLab: Lab[];
  if (profile.transparent) {
    const k = Math.max(2, Math.min(4, profile.suggestedColors - 1));
    const centers = kmeans(opaquePoints, opaquePoints.map(() => 1), k, 11, 10);
    paletteHex = [bgHex, ...centers.map((c) => rgbToHex(oklabToRgbLocal(c)))];
    paletteLab = paletteHex.map(hexToLab);
  } else {
    const fgPoints = opaquePoints.filter((a) => labDist(a, bgLab) > 0.12);
    if (fgPoints.length < 8) return { features: [], holes: 0, marks: 0, detected: false, uncertain: false, reason: 'no-colour' };
    const k = Math.max(1, Math.min(4, profile.suggestedColors - 1));
    const centers = kmeans(fgPoints, fgPoints.map(() => 1), k, 11, 10);
    paletteHex = [bgHex, ...centers.map((c) => rgbToHex(oklabToRgbLocal(c)))];
    paletteLab = paletteHex.map(hexToLab);
  }

  const cls = new Int16Array(W * H);
  const fg = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const j = i * 4;
    if (d[j + 3] < 128) { cls[i] = 0; continue; }
    const a = rgbToOklab([d[j], d[j + 1], d[j + 2]]);
    let bi = 0, bd = Infinity;
    for (let k = 0; k < paletteLab.length; k++) { const dd = labDist(a, paletteLab[k]); if (dd < bd) { bd = dd; bi = k; } }
    cls[i] = bi; fg[i] = bi === 0 ? 0 : 1;
  }

  const features: SourceFeature[] = [];
  const seen = new Uint8Array(W * H);
  const stack = new Int32Array(W * H);
  const addFeature = (kind: 'hole' | 'mark', pixels: number[], color: string, contrast: number) => {
    let sx = 0, sy = 0;
    for (const i of pixels) { sx += i % W; sy += (i / W) | 0; }
    features.push({ kind, nx: (sx / pixels.length) / W, ny: (sy / pixels.length) / H, color, areaPx: pixels.length, contrast });
  };

  // Enclosed background holes (opaque eyes/counters, transparent holes).
  for (let st = 0; st < W * H; st++) {
    if (seen[st] || fg[st]) continue;
    let top = 0, border = false, area = 0, minX = W, maxX = 0, minY = H, maxY = 0;
    const pixels: number[] = [];
    stack[top++] = st; seen[st] = 1;
    while (top) {
      const i = stack[--top], x = i % W, y = (i / W) | 0;
      pixels.push(i); area++; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      if (!x || !y || x === W - 1 || y === H - 1) border = true;
      for (const j of [x ? i - 1 : -1, x + 1 < W ? i + 1 : -1, y ? i - W : -1, y + 1 < H ? i + W : -1]) {
        if (j >= 0 && !seen[j] && !fg[j]) { seen[j] = 1; stack[top++] = j; }
      }
    }
    const bw = maxX - minX + 1, bh = maxY - minY + 1;
    if (!border && area >= S * S * 0.08 && area <= W * H * 0.25 && bw <= W * 0.6 && bh <= H * 0.6) addFeature('hole', pixels, paletteHex[0], 1);
  }

  // Small coherent foreground marks (opaque eyes, highlights, logo details,
  // windows). Require a single-colour surround and real contrast.
  for (let st = 0; st < W * H; st++) {
    if (seen[st] || !fg[st]) continue;
    let top = 0, border = false, area = 0, minX = W, maxX = 0, minY = H, maxY = 0;
    const pixels: number[] = [];
    const per = new Map<number, number>();
    stack[top++] = st; seen[st] = 1;
    while (top) {
      const i = stack[--top], x = i % W, y = (i / W) | 0;
      pixels.push(i); area++; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      if (!x || !y || x === W - 1 || y === H - 1) border = true;
      for (const j of [x ? i - 1 : -1, x + 1 < W ? i + 1 : -1, y ? i - W : -1, y + 1 < H ? i + W : -1, x && y ? i - W - 1 : -1, x + 1 < W && y ? i - W + 1 : -1, x && y + 1 < H ? i + W - 1 : -1, x + 1 < W && y + 1 < H ? i + W + 1 : -1]) {
        if (j < 0) continue;
        if (fg[j] && cls[j] === cls[st]) { if (!seen[j]) { seen[j] = 1; stack[top++] = j; } }
        else per.set(cls[j], (per.get(cls[j]) ?? 0) + 1);
      }
    }
    const bw = maxX - minX + 1, bh = maxY - minY + 1;
    if (border || area < S * S * 0.06 || area > W * H * 0.05 || bw > W * 0.25 || bh > H * 0.25) continue;
    if (per.size !== 1) continue;
    const surround = [...per.keys()][0];
    const contrast = hexDist(paletteHex[cls[st]], paletteHex[surround]);
    if (contrast < 0.12) continue;
    // Edge decorations (for example shoulder trim beside the bracelet
    // background) are not enclosed details. A central mark inside a background
    // hole (a logo star) is still counted.
    const margin = 2 * S;
    if (surround === 0 && (minX < margin || minY < margin || maxX > W - 1 - margin || maxY > H - 1 - margin)) continue;
    addFeature('mark', pixels, paletteHex[cls[st]], contrast);
  }

  let uncertain = false;
  for (const f of features) {
    if (f.areaPx < S * S * 0.12 || f.contrast < 0.16) uncertain = true;
  }
  if (features.length > 8) uncertain = true;
  if (profile.suggestedColors >= 5) uncertain = true;
  return {
    features,
    holes: features.filter((f) => f.kind === 'hole').length,
    marks: features.filter((f) => f.kind === 'mark').length,
    detected: true,
    uncertain,
  };
}

// Local OKLab -> sRGB to avoid importing the editor-side palette helpers.
function oklabToRgbLocal(c: Lab): [number, number, number] {
  const l = Math.pow(c[0] + 0.3963377774 * c[1] + 0.2158037573 * c[2], 3);
  const m = Math.pow(c[0] - 0.1055613458 * c[1] - 0.0638541728 * c[2], 3);
  const s = Math.pow(c[0] - 0.0894841775 * c[1] - 1.291485548 * c[2], 3);
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return lin.map((v) => {
    const x = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(v, 0), 1 / 2.4) - 0.055;
    return Math.max(0, Math.min(255, Math.round(x * 255)));
  }) as [number, number, number];
}
