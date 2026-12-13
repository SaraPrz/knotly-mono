// Reproducible conversion benchmark. Every source is converted at the same
// widths, aspect and colour budget. The report includes every candidate and
// every output, including cases where the new ranking is worse.
import * as ip from '../src/core/imageproc';
import { generateCandidates } from '../src/core/candidates';
import { profileSource } from '../src/core/source-profile';
import { countEnclosedDetails } from '../src/core/gridops';
import { analyzeSourceDetails } from '../src/core/source-details';
import { hexToLab, labDist, rgbToOklab, rgbToHex, hexDist } from '../src/core/color';
import type { Motif } from '../src/core/types';

const out: any = { rows: [], sources: {} };
(window as any).__bench = null;
const ASPECT = 0.25 / 0.3;
const NAMES = ['character.png', 'char_transparent.png', 'char_dark.png', 'silhouette_cat.png', 'logo_ring.png', 'small_eyes.png', 'mushroom_flat.png'];
const PROBES: Record<string, { x: number; y: number; label: string }[]> = {
  'character.png': [
    { x: 264, y: 322, label: 'left eye' }, { x: 376, y: 322, label: 'right eye' },
    { x: 130, y: 120, label: 'left horn' }, { x: 510, y: 120, label: 'right horn' },
    { x: 320, y: 430, label: 'mask' }, { x: 60, y: 60, label: 'background' },
  ],
  'char_transparent.png': [
    { x: 285, y: 342, label: 'left eye' }, { x: 355, y: 342, label: 'right eye' },
    { x: 145, y: 120, label: 'left horn' }, { x: 495, y: 120, label: 'right horn' },
    { x: 320, y: 420, label: 'mask' }, { x: 320, y: 590, label: 'cloak' }, { x: 80, y: 80, label: 'outside' },
  ],
  'char_dark.png': [
    { x: 285, y: 342, label: 'left eye' }, { x: 355, y: 342, label: 'right eye' },
    { x: 145, y: 120, label: 'left horn' }, { x: 495, y: 120, label: 'right horn' },
    { x: 320, y: 420, label: 'mask' }, { x: 80, y: 80, label: 'background' },
  ],
  'silhouette_cat.png': [
    { x: 230, y: 150, label: 'left ear' }, { x: 410, y: 150, label: 'right ear' },
    { x: 320, y: 380, label: 'head' }, { x: 545, y: 400, label: 'tail' },
    { x: 140, y: 420, label: 'whisker' }, { x: 80, y: 80, label: 'outside' },
  ],
  'logo_ring.png': [
    { x: 320, y: 130, label: 'ring top' }, { x: 130, y: 320, label: 'ring left' },
    { x: 250, y: 320, label: 'hole' }, { x: 320, y: 320, label: 'star' },
    { x: 320, y: 100, label: 'accent' }, { x: 80, y: 80, label: 'outside' },
  ],
  'small_eyes.png': [
    { x: 275, y: 340, label: 'left eye' }, { x: 365, y: 340, label: 'right eye' },
    { x: 190, y: 85, label: 'left antenna' }, { x: 450, y: 85, label: 'right antenna' },
    { x: 320, y: 400, label: 'face' }, { x: 80, y: 80, label: 'background' },
  ],
  'mushroom_flat.png': [
    { x: 320, y: 220, label: 'cap' }, { x: 320, y: 500, label: 'stem' },
    { x: 292, y: 387, label: 'window' }, { x: 100, y: 580, label: 'grass' },
    { x: 60, y: 60, label: 'background' },
  ],
};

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
  const cellMask = Uint8Array.from(low, (n) => n / (S * S) >= 0.5 ? 0 : 1);
  return { cellMask, framed: c };
}
function iouCells(m: Motif, mask: Uint8Array): number {
  let inter = 0, uni = 0;
  for (let i = 0; i < m.cells.length; i++) {
    const a = m.cells[i] !== m.bg ? 1 : 0, b = mask[i] ?? 0;
    if (a || b) uni++;
    if (a && b) inter++;
  }
  return uni ? inter / uni : 1;
}
function sampleFramedColor(framed: HTMLCanvasElement, x: number, y: number, fallback: string): string {
  const fx = Math.max(0, Math.min(framed.width - 1, Math.round(x * framed.width)));
  const fy = Math.max(0, Math.min(framed.height - 1, Math.round(y * framed.height)));
  const d = framed.getContext('2d', { willReadFrequently: true })!.getImageData(Math.max(0, fx - 2), Math.max(0, fy - 2), 5, 5).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  return n ? rgbToHex([Math.round(r / n), Math.round(g / n), Math.round(b / n)]) : fallback;
}

async function run() {
  for (const name of NAMES) {
    const src = await ip.loadImage(await (await fetch('/tests/images/' + name)).blob());
    const profile = profileSource(src);
    const probes = PROBES[name].map((pr) => ({ ...pr, nx: pr.x / src.width, ny: pr.y / src.height }));
    const thumb = document.createElement('canvas'); thumb.width = 260; thumb.height = 260;
    thumb.getContext('2d')!.drawImage(src, 0, 0, 260, 260);
    out.sources[name] = { thumb: thumb.toDataURL(), profile, probes, details: analyzeSourceDetails(src, { ...ip.defaultParams(24, 16, 1), frame: ip.defaultFrame() }, profile) };
    for (const strings of [5, 8, 12, 16]) {
      const h = strings;
      const w = Math.max(4, Math.round(((src.width / src.height) * h) / ASPECT));
      const p = { ...ip.defaultParams(w, h, ASPECT), colors: profile.suggestedColors, bgColor: profile.bgColor ?? '#f3ead8', explicitBackground: profile.transparent };
      try {
        const board = framedBoard(src, p, w, h, profile.transparent, profile.bgColor);
        const probeColors = probes.map((pr) => ({ ...pr, color: sampleFramedColor(board.framed, pr.nx, pr.ny, profile.bgColor ?? '#f3ead8') }));
        const set = generateCandidates(src, p, 'horizontal');
        const candidates: any[] = [];
        for (const c of set.all) {
          const m = c.motif;
          let hits = 0;
          for (const pr of probeColors) {
            const X = Math.max(0, Math.min(m.w - 1, Math.floor(pr.nx * m.w)));
            const Y = Math.max(0, Math.min(m.h - 1, Math.floor(pr.ny * m.h)));
            if (hexDist(m.palette[m.cells[Y * m.w + X]], pr.color) < 0.16) hits++;
          }
          candidates.push({
            id: c.id, error: +c.error.toFixed(4), edge: +c.edgeError.toFixed(4), complexity: +c.complexity.toFixed(3),
            details: countEnclosedDetails(m), iou: +iouCells(m, board.cellMask).toFixed(3), probes: `${hits}/${probeColors.length}`,
            featureLoss: c.featureLoss === undefined ? undefined : +c.featureLoss.toFixed(3), silhouetteLoss: c.silhouetteLoss === undefined ? undefined : +c.silhouetteLoss.toFixed(3),
            w: m.w, h: m.h, palette: m.palette, preview: m,
          });
        }
        out.rows.push({
          name, strings, w, h, profile,
          recommendedId: set.recommended.id, previousId: set.previous.id, baselineId: set.baseline.id, topologyId: set.topology?.id,
          baseline: candidates.find((c) => c.id === set.baseline.id),
          previous: candidates.find((c) => c.id === set.previous.id),
          recommended: candidates.find((c) => c.id === set.recommended.id),
          topology: candidates.find((c) => c.id === set.topology?.id),
          rec: candidates.find((c) => c.id === set.recommended.id),
          prev: candidates.find((c) => c.id === set.previous.id),
          base: candidates.find((c) => c.id === set.baseline.id),
          topo: candidates.find((c) => c.id === set.topology?.id),
          candidates,
        });
      } catch (e: any) { out.rows.push({ name, strings, error: String(e) }); }
    }
  }
  (window as any).__bench = out;
}
void run();
export {};
