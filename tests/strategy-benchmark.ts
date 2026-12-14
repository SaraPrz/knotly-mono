// Narrow-width strategy benchmark. Every strategy gets the same source,
// frame, target grid, colour budget and physical constraints. Results are
// diagnostic; numeric scores do not prove recognizability.
import * as ip from '../src/core/imageproc';
import { generateCandidates } from '../src/core/candidates';
import { profileSource } from '../src/core/source-profile';
import { countEnclosedDetails, analyzeDetail } from '../src/core/gridops';
import { analyzeSourceDetails } from '../src/core/source-details';
import { countFeatureMatches } from '../src/core/detail-check';
import { hexToLab, labDist, rgbToOklab } from '../src/core/color';
import type { Motif } from '../src/core/types';

const out: any = { rows: [], sources: {} };
(window as any).__strategyBench = null;
const ASPECT = 0.25 / 0.3;
const WIDTHS = [5, 6, 8, 10, 12, 16, 20];
const SETS: { dir: string; name: string; category: string }[] = [
  { dir: 'images', name: 'character.png', category: 'character' },
  { dir: 'images', name: 'char_transparent.png', category: 'transparent character' },
  { dir: 'images', name: 'silhouette_cat.png', category: 'silhouette' },
  { dir: 'images', name: 'logo_ring.png', category: 'logo / thin outline' },
  { dir: 'images', name: 'small_eyes.png', category: 'facial features' },
  { dir: 'images', name: 'mushroom_flat.png', category: 'flat pixel art' },
  { dir: 'images', name: 'text.png', category: 'thin outline / lettering' },
  { dir: 'holdout', name: 'holdout_character.png', category: 'holdout character' },
  { dir: 'holdout', name: 'holdout_compressed.jpg', category: 'holdout compressed photo' },
  { dir: 'holdout', name: 'holdout_illustration.png', category: 'holdout illustration' },
  { dir: 'holdout', name: 'holdout_logo.png', category: 'holdout logo' },
  { dir: 'holdout', name: 'holdout_pixel_art.png', category: 'holdout pixel art' },
];

function maskFor(src: HTMLCanvasElement, p: any, w: number, h: number, transparent: boolean, bgHex?: string) {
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
function motifDataUrl(m: Motif, cell = 10): string {
  const c = document.createElement('canvas');
  c.width = m.w * cell; c.height = m.h * cell;
  const x = c.getContext('2d')!;
  for (let y = 0; y < m.h; y++) for (let X = 0; X < m.w; X++) {
    x.fillStyle = m.palette[m.cells[y * m.w + X]];
    x.fillRect(X * cell, y * cell, cell, cell);
  }
  return c.toDataURL('image/png');
}

async function run() {
  for (const fixture of SETS) {
    const key = fixture.name.replace(/\.[a-z]+$/, '');
    const src = await ip.loadImage(await (await fetch('/tests/' + fixture.dir + '/' + fixture.name)).blob());
    const profile = profileSource(src);
    const thumb = document.createElement('canvas');
    const ts = 280 / Math.max(src.width, src.height);
    thumb.width = Math.max(1, Math.round(src.width * ts));
    thumb.height = Math.max(1, Math.round(src.height * ts));
    thumb.getContext('2d')!.drawImage(src, 0, 0, thumb.width, thumb.height);
    const detailParams = { ...ip.defaultParams(24, 16, 1), frame: ip.defaultFrame() };
    const details = analyzeSourceDetails(src, detailParams, profile);
    out.sources[key] = { category: fixture.category, thumb: thumb.toDataURL(), profile, features: details.features.length, detected: details.detected, uncertain: details.uncertain };
    for (const strings of WIDTHS) {
      const h = strings;
      const w = Math.max(4, Math.min(160, Math.round(((src.width / src.height) * h) / ASPECT)));
      const p = { ...ip.defaultParams(w, h, ASPECT), colors: profile.suggestedColors, bgColor: profile.bgColor ?? '#f3ead8', explicitBackground: profile.transparent };
      try {
        const mask = maskFor(src, p, w, h, profile.transparent, profile.bgColor);
        const set = generateCandidates(src, p, 'horizontal');
        const metrics = (label: string, keyName: string) => {
          const c = (set as any)[keyName];
          if (!c) return null;
          const m: Motif = c.motif;
          const d = analyzeDetail(m, 'horizontal');
          return {
            label, id: c.id,
            error: +c.error.toFixed(4), edge: +c.edgeError.toFixed(4),
            complexity: +d.changesPerRow.toFixed(2),
            isolated: d.isolated, colors: m.palette.length,
            details: countEnclosedDetails(m),
            iou: +iou(m, mask).toFixed(3),
            featureRecall: details.features.length ? +(countFeatureMatches(m, details.features) / details.features.length).toFixed(3) : null,
            preview: motifDataUrl(m),
          };
        };
        out.rows.push({
          source: key, category: fixture.category, name: fixture.name, strings, cm: +(strings * 0.3).toFixed(1), w, h,
          before: metrics('Original engine ranking', 'baseline'),
          recommended: metrics('Previous recommendation', 'recommended'),
          closest: metrics('Closest to original', 'closest'),
          simplified: metrics('Simplified', 'simplified'),
          easy: metrics('Easy to weave', 'easyWeave'),
        });
      } catch (e: any) {
        out.rows.push({ source: key, category: fixture.category, name: fixture.name, strings, error: String(e) });
      }
    }
  }
  (window as any).__strategyBench = out;
}
void run();
export {};
