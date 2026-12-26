// Visual narrow-width pattern audit. Renders source + four candidate roles at
// physical widths 1.5, 1.8, 2.4, 3.0 and 3.6 cm using standard calibration.
import * as ip from '../src/core/imageproc';
import { generateCandidates } from '../src/core/candidates';
import { profileSource, focusSubject } from '../src/core/source-profile';
import { dimsForStrings } from '../src/core/detail-check';
import { analyzeDetail, countEnclosedDetails } from '../src/core/gridops';
import { analyzeSourceDetails } from '../src/core/source-details';
import { countFeatureMatches } from '../src/core/detail-check';
import { DEFAULT_CALIBRATION, defaultBracelet, effectiveCal } from '../src/core/compose';
import type { Motif } from '../src/core/types';

const out: any = { rows: [], sources: {} };
(window as any).__patternAudit = null;

const cal = effectiveCal(DEFAULT_CALIBRATION.standard, 'normal');
const ASPECT = cal.rowH / cal.knotW;
const WIDTHS = [1.5, 1.8, 2.4, 3.0, 3.6];
const SOURCES = [
  { dir: 'images', name: 'silhouette_cat.png', category: 'silhouette' },
  { dir: 'images', name: 'small_eyes.png', category: 'face / eyes' },
  { dir: 'images', name: 'mushroom_flat.png', category: 'flat illustration' },
  { dir: 'images', name: 'character.png', category: 'character' },
  { dir: 'images', name: 'char_transparent.png', category: 'transparent character' },
  { dir: 'images', name: 'logo_ring.png', category: 'logo / negative space' },
  { dir: 'images', name: 'text.png', category: 'lettering' },
  { dir: 'images', name: 'heart_transparent.png', category: 'symbol' },
  { dir: 'images', name: 'landscape.jpg', category: 'detailed photo' },
  { dir: 'holdout', name: 'holdout_illustration.png', category: 'holdout illustration' },
  { dir: 'holdout', name: 'holdout_logo.png', category: 'holdout logo' },
];

function drawMotif(canvas: HTMLCanvasElement, m: Motif, cell = 16) {
  const cw = cell * (m.w > m.h ? 1 : 1) * Math.max(0.55, Math.min(1.5, ASPECT));
  const ch = cell;
  canvas.width = Math.max(1, Math.round(m.w * cw));
  canvas.height = Math.max(1, Math.round(m.h * ch));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    ctx.fillStyle = m.palette[m.cells[y * m.w + x]];
    ctx.fillRect(Math.round(x * cw), Math.round(y * ch), Math.ceil(cw), Math.ceil(ch));
  }
}

async function run() {
  const board = document.createElement('canvas');
  const bctx = board.getContext('2d')!;
  const pad = 16;
  for (const fixture of SOURCES) {
    const key = fixture.name.replace(/\.[a-z0-9]+$/i, '');
    const raw = await ip.loadImage(await (await fetch('/tests/' + fixture.dir + '/' + fixture.name)).blob());
    const focused = focusSubject(raw) ?? raw;
    const profile = profileSource(raw);
    const thumb = document.createElement('canvas');
    const ts = 300 / Math.max(raw.width, raw.height);
    thumb.width = Math.max(1, Math.round(raw.width * ts));
    thumb.height = Math.max(1, Math.round(raw.height * ts));
    const tc = thumb.getContext('2d')!;
    tc.clearRect(0, 0, thumb.width, thumb.height);
    tc.drawImage(raw, 0, 0, thumb.width, thumb.height);
    out.sources[key] = { category: fixture.category, thumb: thumb.toDataURL(), profile };
    for (const widthCm of WIDTHS) {
      const strings = Math.max(4, Math.min(40, Math.round(widthCm / cal.knotW)));
      const p0 = { ...ip.defaultParams(24, 16, ASPECT), colors: profile.suggestedColors, bgColor: profile.bgColor ?? '#f3ead8', explicitBackground: profile.transparent };
      const dims = dimsForStrings(focused, p0, 'horizontal', strings, ASPECT);
      const p = { ...p0, ...dims };
      try {
        const details = analyzeSourceDetails(focused, p, profile);
        const set: any = generateCandidates(focused, p, 'horizontal');
        const roles: [string, string][] = [
          ['recommended', 'Recommended'],
          ['minimalist', 'Minimalist'],
          ['closest', 'Closest to original'],
          ['easy', 'Easiest to weave'],
        ];
        const raw = (id: string) => set.all.find((x: any) => x.id === id);
        const candidates = roles.map(([role, label]) => {
          const c = role === 'recommended' ? set.recommended
            : role === 'minimalist' ? (raw('narrow-minimalist') ?? set.simplified)
            : role === 'closest' ? (raw('narrow-closest') ?? set.closest)
            : (raw('narrow-easy') ?? set.easyWeave ?? set.easy);
          if (!c) return { role, label, error: 'missing' };
          const m: Motif = c.motif;
          const d = analyzeDetail(m, 'horizontal');
          return {
            role, label, id: c.id, w: m.w, h: m.h,
            palette: m.palette, colors: m.palette.length,
            changes: +d.changesPerRow.toFixed(2), isolated: d.isolated,
            details: countEnclosedDetails(m),
            featureRecall: details.features.length ? +(countFeatureMatches(m, details.features) / details.features.length).toFixed(2) : null,
            silhouetteLoss: c.silhouetteLoss === undefined ? null : +c.silhouetteLoss.toFixed(3),
            featureLoss: c.featureLoss === undefined ? null : +c.featureLoss.toFixed(3),
            qualityScore: c.qualityScore ?? null,
            error: c.error, edgeError: c.edgeError, complexity: c.complexity,
            maskUsed: !!c.maskUsed, symmetry: +(c.symmetry ?? 0).toFixed(2), symmetryApplied: !!c.symmetryApplied, debug: c.debug ?? null,
            cells: m.cells.join(','),
          };
        });
        const distinct = new Set(candidates.map((c) => c.cells ?? c.error)).size;
        // Draw a compact row image: source + four candidate renders.
        const cell = 14;
        const boxes = candidates.map((c) => {
          if (!c.cells) return { ...c, canvas: null };
          const cm: Motif = { w: p.w, h: p.h, palette: c.palette, cells: c.cells.split(',').map(Number), bg: 0 };
          const cv = document.createElement('canvas');
          drawMotif(cv, cm, cell);
          return { ...c, canvas: cv };
        });
        const rowH = 230;
        const slotW = 240;
        board.width = pad + slotW * 5 + pad;
        board.height = rowH;
        bctx.fillStyle = '#f5f0e9';
        bctx.fillRect(0, 0, board.width, board.height);
        bctx.drawImage(thumb, pad, pad + 16, Math.min(slotW - 20, thumb.width), Math.min(150, thumb.height));
        bctx.fillStyle = '#29221b';
        bctx.font = '600 13px sans-serif';
        bctx.fillText('Source', pad, 16);
        boxes.forEach((c, i) => {
          const x = pad + slotW * (i + 1);
          bctx.fillStyle = '#29221b';
          bctx.font = '600 12px sans-serif';
          bctx.fillText(c.label, x, 16);
          if (c.canvas) {
            const r = Math.min((slotW - 28) / c.canvas.width, 150 / c.canvas.height, 1);
            bctx.drawImage(c.canvas, x, pad + 16, c.canvas.width * r, c.canvas.height * r);
          }
          bctx.fillStyle = '#6b5a4c';
          bctx.font = '11px sans-serif';
          if (c.cells) {
            bctx.fillText(`${p.w}×${p.h} cells · ${c.colors} col · ${c.changes} ch/row`, x, rowH - 52);
            bctx.fillText(`details ${c.details} · feat ${c.featureRecall ?? '—'} · loss ${c.silhouetteLoss ?? '—'}`, x, rowH - 36);
            bctx.fillText(`isolated ${c.isolated} · mask ${c.maskUsed ? 'shape' : 'color'} · sym ${c.symmetry}`, x, rowH - 20);
            bctx.fillText(`featureLoss ${c.featureLoss ?? '—'}`, x, rowH - 4);
          }
        });
        const rowImage = board.toDataURL('image/png');
        out.rows.push({
          source: key, category: fixture.category, widthCm, strings, w: p.w, h: p.h,
          sourceDetails: details.features.length, distinct,
          candidates,
          allRoles: set.all.filter((c: any) => String(c.id).startsWith('narrow-')).map((c: any) => ({
            id: c.id, q: c.qualityScore ?? null, error: c.error, edgeError: c.edgeError, complexity: c.complexity,
            featureLoss: c.featureLoss ?? null, silhouetteLoss: c.silhouetteLoss ?? null,
            featureTotal: c.featureTotal ?? null, featureKept: c.featureKept ?? null,
            colors: c.motif.palette.length, palette: c.motif.palette,
          })),
          rowImage,
        });
      } catch (e: any) {
        out.rows.push({ source: key, widthCm, strings, error: String(e) });
      }
    }
  }
  (window as any).__patternAudit = out;
}
void run();
export {};
