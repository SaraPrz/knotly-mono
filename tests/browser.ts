// In-browser test matrix for the image pipeline + engine + renderer consistency.
import * as ip from '../src/core/imageproc';
import { generateCandidates } from '../src/core/candidates';
import { composeBracelet, defaultBracelet, DEFAULT_CALIBRATION } from '../src/core/compose';
import { buildPlan, validatePlan } from '../src/core/engine';
import { measure } from '../src/core/calc';
import { renderStrip } from '../src/core/render';
import { hexToRgb } from '../src/core/color';
import { stepsForKnot } from '../src/core/instructions';

const out: any = { cases: 0, failures: [] as string[], details: [] as any[] };
(window as any).__results = null;

async function run() {
  const canvas = document.createElement('canvas');
  canvas.width = 120; canvas.height = 60;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000000'; ctx.fillRect(0,0,120,60);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(45,10,30,40);
  const base = { ...ip.defaultParams(12,12,1), frame: { ...ip.defaultFrame(), fit: 'cover' as const }, colors: 2, bgMode: 'none' as const, detail: 0 };
  const original = ip.convert(canvas, base).motif;
  if (original.palette[original.bg] !== '#000000') out.failures.push('opaque source background was not preserved');
  const rejected = ip.convert(canvas, { ...base, bgMode: 'auto', bgTolerance: 0 }).motif;
  if (rejected.palette.length > 2) out.failures.push('unexpected palette size');
  const framed = ip.drawFramed(canvas, ip.defaultFrame(), 120,120);
  if (framed.getContext('2d')!.getImageData(0,0,1,1).data[3] !== 0) out.failures.push('contain fit clipped/padded incorrectly');
  const dark = ip.convert(canvas, { ...base, bgColor: '#ffffff', threshold: 128, sampling: 'smooth', despeckle: 0 }).motif;
  const light = ip.convert(canvas, { ...base, bgColor: '#000000', threshold: 128, invert: true, sampling: 'smooth', despeckle: 0 }).motif;
  if (dark.cells[0] === dark.bg || light.cells[0] !== light.bg) out.failures.push('binary polarity ignored');
  out.cases += 5;
  out.comparisons=[];
  const imgs = ['landscape.jpg', 'heart_transparent.png', 'cat.webp', 'text.png', 'busy.png'];
  const cal = DEFAULT_CALIBRATION.standard;
  for (const name of imgs) {
    const blob = await (await fetch('./images/' + name)).blob();
    const src = await ip.loadImage(blob);
    for (const orientation of ['horizontal', 'vertical'] as const)
      for (const strings of [8, 12, 16, 24])
        for (const colors of [2, 3, 5, 8]) {
          const cellAspect = orientation === 'horizontal' ? cal.rowH / cal.knotW : cal.knotW / cal.rowH;
          const A = src.width / src.height;
          const w = orientation === 'horizontal' ? Math.max(4, Math.round((A * strings) / cellAspect)) : strings;
          const h = orientation === 'horizontal' ? strings : Math.max(4, Math.round((strings / A) * cellAspect));
          const p = { ...ip.defaultParams(w, h, cellAspect), colors, sampling: (colors % 2 ? 'sharp' : 'smooth') as any, threshold: colors === 2 && name === 'text.png' ? 140 : null };
          const tag = `${name} ${orientation} s${strings} c${colors}`;
          try {
            const r = ip.convert(src, p);
            if(strings===12 && (colors===2||colors===5) && orientation==='vertical'){
              const cs=generateCandidates(src,p,orientation);
              for(const c of [cs.recommended,...cs.all,cs.baseline]){
                if(c.motif.w!==w||c.motif.h!==h||c.motif.palette.length>colors||!Number.isFinite(c.error)||!Number.isFinite(c.edgeError))out.failures.push(tag+': invalid candidate '+c.id);
              }
              out.comparisons.push({tag,baseline:{error:cs.baseline.error,edgeError:cs.baseline.edgeError,complexity:cs.baseline.complexity},recommended:{id:cs.recommended.id,error:cs.recommended.error,edgeError:cs.recommended.edgeError,complexity:cs.recommended.complexity},candidates:cs.all.map(c=>({id:c.id,error:c.error,edgeError:c.edgeError,complexity:c.complexity}))});
            }
            const m = r.motif;
            out.cases++;
            if (m.w !== w || m.h !== h) out.failures.push(`${tag}: size ${m.w}x${m.h}`);
            if (m.palette.length > colors) out.failures.push(`${tag}: palette ${m.palette.length} > ${colors}`);
            if (m.cells.some((v) => v < 0 || v >= m.palette.length)) out.failures.push(`${tag}: bad cell`);
            if (name === 'heart_transparent.png') {
              if (m.cells[0] !== m.bg) out.failures.push(`${tag}: transparent corner not background`);
              if (m.palette[m.bg].toLowerCase() !== p.bgColor.toLowerCase()) out.failures.push(`${tag}: bg colour not applied`);
              if (!m.cells.some((v) => v !== m.bg)) out.failures.push(`${tag}: heart vanished`);
            }
            const s = { ...defaultBracelet(), orientation, layout: (strings % 16 ? 'repeat' : 'single') as any, baseColor: m.bg };
            const comp = composeBracelet(m, s, cal);
            for (const carry of ['inside', 'float'] as const) {
              const plan = buildPlan(comp.grid, { straightEdges: true, carry, introduceWhenNeeded: true, baseColor: m.bg });
              const issues = validatePlan(plan, comp.grid);
              if (issues.length) out.failures.push(`${tag} ${carry}: ${issues.length} issues: ${issues[0].msg}`);
              if (comp.grid.cols !== strings) out.failures.push(`${tag}: cols ${comp.grid.cols}`);
              const meas = measure(plan, s, cal);
              if (!(meas.threads.every((t) => t.lengthCm > 0 && Number.isFinite(t.lengthCm)))) out.failures.push(`${tag}: thread length`);
              // every knot has instructions
              for (const k of [plan.knots[0], plan.knots[plan.knots.length - 1], plan.knots[Math.floor(plan.knots.length / 2)]]) {
                const st = stepsForKnot(plan, k, 'fa');
                if (st.filter((x) => x.kind === 'hitch').length !== 2) out.failures.push(`${tag}: steps`);
              }
              // renderer consistency: simple mode -> pixel at each knot centre equals its colour
              if (carry === 'inside') {
                const px = 6;
                const c = renderStrip(comp.grid, plan, { px, aspect: 1, view: 'front', shape: 'flat', closure: 'braids', ends: false, baseColor: '#000000', simple: true });
                const ctx = c.getContext('2d')!;
                const data = ctx.getImageData(0, 0, c.width, c.height).data;
                let bad = 0;
                for (const k of plan.knots) {
                  const x = Math.floor((k.col - 0.5) * px), y = Math.floor((k.row - 0.5) * px);
                  const i = (y * c.width + x) * 4;
                  const [r, g, b] = hexToRgb(plan.palette[k.color]);
                  if (Math.abs(data[i] - r) > 2 || Math.abs(data[i + 1] - g) > 2 || Math.abs(data[i + 2] - b) > 2) bad++;
                }
                if (bad) out.failures.push(`${tag}: renderer mismatch ${bad}`);
                // back view mirrors columns
                const cb = renderStrip(comp.grid, plan, { px, aspect: 1, view: 'back', shape: 'flat', closure: 'braids', ends: false, baseColor: '#000000', simple: true });
                const db = cb.getContext('2d')!.getImageData(0, 0, cb.width, cb.height).data;
                const k0 = plan.knots[0];
                const xb = Math.floor((plan.cols - k0.col + 0.5) * px), yb = Math.floor((k0.row - 0.5) * px);
                const ib = (yb * cb.width + xb) * 4;
                const [r0, g0, b0] = hexToRgb(plan.palette[k0.color]);
                if (Math.abs(db[ib] - r0) > 2 || Math.abs(db[ib + 1] - g0) > 2 || Math.abs(db[ib + 2] - b0) > 2) out.failures.push(`${tag}: back view not mirrored`);
              }
              if (carry === 'inside' && strings === 12 && colors === 3) out.details.push({ tag, knots: plan.knots.length, rows: plan.rows, changes: plan.colorChanges, palette: m.palette, difficulty: meas.difficulty, totalM: meas.totalThreadM });
            }
          } catch (e: any) {
            out.failures.push(`${tag}: EXCEPTION ${e?.message ?? e}`);
          }
        }
  }
  (window as any).__results = out;
}
run().catch((e) => ((window as any).__results = { error: String(e) }));
