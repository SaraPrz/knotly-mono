// Independent holdout evaluation. These images were not used for tuning.
// The report is diagnostic: nothing here feeds back into candidate ranking.
import * as ip from '../src/core/imageproc';
import { generateCandidates } from '../src/core/candidates';
import { profileSource } from '../src/core/source-profile';
import { countEnclosedDetails } from '../src/core/gridops';
import { analyzeSourceDetails } from '../src/core/source-details';
import { countFeatureMatches } from '../src/core/detail-check';
import { hexToLab, labDist, rgbToOklab } from '../src/core/color';
import type { Motif } from '../src/core/types';

const ASPECT = 0.25 / 0.3;
const NAMES = ['holdout_illustration.png', 'holdout_compressed.jpg', 'holdout_character.png', 'holdout_logo.png', 'holdout_pixel_art.png'];
const out: any = { rows: [], sources: {} };
(window as any).__holdout = null;

function framedBoard(src: HTMLCanvasElement, p: any, w: number, h: number, transparent: boolean, bgHex?: string) {
  const S = 8;
  const c = ip.drawFramed(src, p.frame, w * S, h * S, p.cellAspect);
  const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height);
  const bg = bgHex ? hexToLab(bgHex) : null;
  const low = new Uint8Array(w * h);
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const i = (y * c.width + x) * 4;
    const ci = Math.floor(y / S) * w + Math.floor(x / S);
    if (d.data[i + 3] < 128) { low[ci]++; continue; }
    if (!transparent && bg && labDist(rgbToOklab([d.data[i], d.data[i + 1], d.data[i + 2]]), bg) < 0.1) low[ci]++;
  }
  return Uint8Array.from(low, (n) => (n / (S * S) >= 0.5 ? 0 : 1));
}
function iou(m: Motif, mask: Uint8Array): number {
  let inter = 0, union = 0;
  for (let i = 0; i < m.cells.length; i++) {
    const a = m.cells[i] !== m.bg ? 1 : 0, b = mask[i] ?? 0;
    if (a || b) union++;
    if (a && b) inter++;
  }
  return union ? inter / union : 1;
}

async function run() {
  for (const name of NAMES) {
    const src = await ip.loadImage(await (await fetch('/tests/holdout/' + name)).blob());
    const profile = profileSource(src);
    const thumb = document.createElement('canvas');
    const s = 280 / Math.max(src.width, src.height);
    thumb.width = Math.max(1, Math.round(src.width * s));
    thumb.height = Math.max(1, Math.round(src.height * s));
    const tc = thumb.getContext('2d')!;
    tc.clearRect(0, 0, thumb.width, thumb.height);
    tc.drawImage(src, 0, 0, thumb.width, thumb.height);
    const details = analyzeSourceDetails(src, { ...ip.defaultParams(24, 16, 1), frame: ip.defaultFrame() }, profile);
    out.sources[name] = { thumb: thumb.toDataURL(), profile, details };
    for (const strings of [5, 8, 12, 16]) {
      const h = strings;
      const w = Math.max(4, Math.round(((src.width / src.height) * h) / ASPECT));
      const p = { ...ip.defaultParams(w, h, ASPECT), colors: profile.suggestedColors, bgColor: profile.bgColor ?? '#f3ead8', explicitBackground: profile.transparent };
      try {
        const mask = framedBoard(src, p, w, h, profile.transparent, profile.bgColor);
        const set = generateCandidates(src, p, 'horizontal');
        const candidates = set.all.map((c) => ({
          id: c.id,
          error: +c.error.toFixed(4),
          edge: +c.edgeError.toFixed(4),
          complexity: +c.complexity.toFixed(3),
          details: countEnclosedDetails(c.motif),
          iou: +iou(c.motif, mask).toFixed(3),
          featureRecall: details.features.length ? +countFeatureMatches(c.motif, details.features) / details.features.length : null,
          featureLoss: c.featureLoss === undefined ? undefined : +c.featureLoss.toFixed(3),
          silhouetteLoss: c.silhouetteLoss === undefined ? undefined : +c.silhouetteLoss.toFixed(3),
          w: c.motif.w,
          h: c.motif.h,
          palette: c.motif.palette,
          preview: c.motif,
        }));
        out.rows.push({
          name, strings, w, h, profile,
          sourceFeatures: details.features.length,
          sourceHoles: details.holes,
          sourceUncertain: details.uncertain,
          recommendedId: set.recommended.id,
          topologyId: set.topology?.id,
          recommended: candidates.find((c) => c.id === set.recommended.id),
          topology: candidates.find((c) => c.id === set.topology?.id),
          candidates,
        });
      } catch (e: any) {
        out.rows.push({ name, strings, error: String(e) });
      }
    }
  }
  (window as any).__holdout = out;
}
void run();
export {};
