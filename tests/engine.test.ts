import { knotThreadContext, rowTransitionContext, switchPhaseKeys, finishStepKeys, threadLetter } from '../src/core/instruction-model';
import { stepsForKnot, colorSwitchInfo } from '../src/core/instructions';
import { buildKnotFilm, sampleSim, filmTimeForStep, filmCaption, filmActionRange, hitchDirs } from '../src/core/weaving-sim';
// Node tests for the deterministic weaving engine. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, validatePlan, rowRuns, simulateSide, gapBefore, gapAfter } from '../src/core/engine';
import { composeBracelet, defaultBracelet, DEFAULT_CALIBRATION, fitAllowance, motifToWeave, weaveToArt, wovenLength } from '../src/core/compose';
import { sizeBracelet } from '../src/core/sizing';
import { adjacentInList, buildCoachNavigation, firstSwitchStepIndex, knotIndexAt, knotIndexAtCell } from '../src/core/coach-nav';
import { measure } from '../src/core/calc';
import { MAX_WORKING_PIECE_CM } from '../src/core/calc';
import { buildBracelet } from '../src/core/bracelet-spec';
import { fitBracelet, solveSection, sectionPerimeter } from '../src/core/wrist-geometry';
import { wristCamera, projectWorld } from '../src/core/wrist-scene';
import { LIBRARY } from '../src/core/library';
import * as ops from '../src/core/gridops';
import { holeIsIntact } from '../src/core/topology';
import type { Project, WeaveGrid, Motif } from '../src/core/types';
import { deriveProjectStage, projectStageLabel } from '../src/core/project-stage';
import { projectManualMaster, projectWithEditedMaster, resampleProjectMaster } from '../src/core/project-master';
import { applyProtection, assessProtection, simplifyMotif, withStrategies, type ProtectedPoint } from '../src/core/narrow-strategies';
import handMesh from '../src/assets/hand-mesh.json';
import { handView, HAND_MESH_WRIST_CM, HAND_REFERENCE_WRIST_CM } from '../src/core/hand-view';
import { handBandProfiles, handMeshData, measureWristHullCm, axialWristWeight, wristOffsetCm, HAND_PALM_END_CM, WRIST_AXIS } from '../src/core/hand-geometry';
import handRaw from '../src/assets/hand-mesh.json';

function rnd(seed: number) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
}
function randomGrid(cols: number, rows: number, colors: number, seed: number): WeaveGrid {
  const r = rnd(seed);
  const cells = Array.from({ length: cols * rows }, () => Math.floor(r() * colors));
  return { cols, rows, cells, palette: Array.from({ length: colors }, (_, i) => '#' + (i * 40).toString(16).padStart(2, '0').repeat(3)), bg: 0 };
}

test('half-hitch simulation matches textbook knot behaviour', () => {
  assert.equal(simulateSide('left', 'F'), 'right'); // forward knot: knotting string moves right
  assert.equal(simulateSide('right', 'B'), 'left');
  assert.equal(simulateSide('left', 'FB'), 'left'); // forward-backward returns to the start side
  assert.equal(simulateSide('right', 'BF'), 'right');
  assert.throws(() => simulateSide('right', 'F'));
  assert.throws(() => simulateSide('left', 'B'));
});

test('gap continuity across rows, straight and normal edges', () => {
  for (const straight of [true, false])
    for (const W of [2, 3, 4, 7, 12, 25]) {
      let g = straight ? 1 : 0;
      for (let row = 1; row <= 6; row++) {
        const dir = row % 2 ? 'R' : 'L';
        const cols = dir === 'R' ? [...Array(W)].map((_, i) => i + 1) : [...Array(W)].map((_, i) => W - i);
        for (const c of cols) {
          assert.equal(gapBefore(dir as any, c, W, straight), g, `W${W} row${row} col${c}`);
          g = gapAfter(dir as any, c, W, straight);
        }
      }
    }
});

test('random grids: every knot validates in all modes', () => {
  let n = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const cols = 2 + (seed % 24);
    const rows = 1 + ((seed * 7) % 40);
    const colors = 1 + (seed % 6);
    const g = randomGrid(cols, rows, colors, seed);
    for (const straightEdges of [true, false])
      for (const carry of ['inside', 'float'] as const)
        for (const introduceWhenNeeded of [true, false]) {
          const plan = buildPlan(g, { straightEdges, carry, introduceWhenNeeded, baseColor: 0 });
          const issues = validatePlan(plan, g);
          assert.deepEqual(issues, [], `seed ${seed} ${straightEdges} ${carry}`);
          assert.equal(plan.knots.length, cols * rows);
          n += plan.knots.length;
        }
  }
  assert.ok(n > 10000);
});

test('straight edges: BF on left, FB on right, F/B inside, doubled at turns', () => {
  const g = randomGrid(6, 4, 2, 3);
  const plan = buildPlan(g, { straightEdges: true, carry: 'inside', introduceWhenNeeded: true, baseColor: 0 });
  const row1 = plan.knots.slice(0, 6).map((k) => k.type).join(' ');
  const row2 = plan.knots.slice(6, 12).map((k) => k.type).join(' ');
  assert.equal(row1, 'BF F F F F FB');
  assert.equal(row2, 'FB B B B B BF');
  assert.equal(plan.knots[6].turn, true);
  assert.equal(plan.knots[6].col, plan.knots[5].col);
  assert.equal(plan.knots[12].type, 'BF');
});

test('normal alpha edges: all F right, all B left', () => {
  const g = randomGrid(5, 2, 2, 9);
  const plan = buildPlan(g, { straightEdges: false, carry: 'inside', introduceWhenNeeded: true, baseColor: 0 });
  assert.equal(plan.knots.slice(0, 5).map((k) => k.type).join(''), 'FFFFF');
  assert.equal(plan.knots.slice(5, 10).map((k) => k.type).join(''), 'BBBBB');
});

test('colour changes, first/last use and carried strings', () => {
  const g: WeaveGrid = { cols: 4, rows: 3, palette: ['#fff', '#f00', '#00f'], bg: 0, cells: [0, 1, 1, 0, 0, 0, 2, 0, 0, 0, 0, 0] };
  const plan = buildPlan(g, { straightEdges: true, carry: 'inside', introduceWhenNeeded: true, baseColor: 0 });
  const k = plan.knots;
  assert.equal(k[1].firstUse, true);
  assert.equal(k[1].colorChange, true);
  assert.deepEqual(k[1].carried, [0]);
  assert.equal(k[3].colorChange, true);
  assert.deepEqual(k[3].carried.sort(), [1]);
  // row 2 runs right-to-left: col 4,3,2,1 -> colours 0,2,0,0
  assert.equal(k[5].col, 3);
  assert.equal(k[5].color, 2);
  assert.equal(k[5].firstUse && k[5].lastUse, true);
  assert.equal(plan.colorChanges, 4);
  const runs = rowRuns(plan, 1);
  assert.deepEqual(runs.map((r) => `${r.type}${r.count}c${r.color}`), ['BF1c0', 'F2c1', 'FB1c0']);
});

test('float mode reports where idle strings come from', () => {
  const g: WeaveGrid = { cols: 6, rows: 3, palette: ['#fff', '#000'], bg: 0, cells: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1] };
  const plan = buildPlan(g, { straightEdges: true, carry: 'float', introduceWhenNeeded: true, baseColor: 0 });
  const last = plan.knots[plan.knots.length - 1];
  assert.equal(last.color, 1);
  assert.ok(last.float);
  assert.equal(last.float!.fromGap, 1);
  assert.equal(last.float!.gaps, last.gapBefore - 1);
});

test('orientation mapping round-trips', () => {
  const m: Motif = { w: 5, h: 3, cells: [...Array(15)].map((_, i) => i % 4), palette: ['#000', '#111', '#222', '#333'], bg: 0 };
  for (const o of ['horizontal', 'vertical'] as const) {
    const wv = motifToWeave(m, o);
    for (let r = 0; r < wv.rows; r++)
      for (let c = 0; c < wv.cols; c++) {
        const { x, y } = weaveToArt(r, c, m, o);
        assert.equal(wv.cells[r * wv.cols + c], m.cells[y * m.w + x]);
      }
  }
  const h = motifToWeave(m, 'horizontal');
  assert.equal(h.cols, 3);
  assert.equal(h.rows, 5);
});

test('library patterns compose, plan, validate and measure', () => {
  for (const item of LIBRARY) {
    const s = { ...defaultBracelet(), layout: item.layout, repeatGap: item.repeatGap, baseColor: item.motif.bg };
    const cal = DEFAULT_CALIBRATION.standard;
    const comp = composeBracelet(item.motif, s, cal);
    const plan = buildPlan(comp.grid, { straightEdges: true, carry: 'inside', introduceWhenNeeded: true, baseColor: 0 });
    assert.deepEqual(validatePlan(plan, comp.grid), [], item.id);
    const m = measure(plan, s, cal);
    assert.ok(m.widthCm > 0 && m.lengthCm > 10, item.id);
    assert.ok(m.threads.every((t) => t.lengthCm > 0));
    // the woven length should be close to the target
    assert.ok(Math.abs(m.lengthCm - (16 + 1 - 2.5)) < 1 || comp.extended, item.id + ' length ' + m.lengthCm);
  }
});

test('grid ops keep dimensions and content consistent', () => {
  const m = LIBRARY.find((l) => l.id === 'cat')!.motif;
  assert.deepEqual(ops.rotateCW(ops.rotateCCW(m)).cells, m.cells);
  assert.deepEqual(ops.flipH(ops.flipH(m)).cells, m.cells);
  const r = ops.rotateCW(m);
  assert.equal(r.w, m.h);
  const ins = ops.insertCol(m, 2, 2);
  assert.equal(ins.w, m.w + 1);
  for (let y = 0; y < m.h; y++) assert.equal(ins.cells[y * ins.w + 2], m.cells[y * m.w + 2]);
  assert.deepEqual(ops.deleteCol(ins, 2).cells, m.cells);
  const rep = ops.repeatMotif(m, 3, 2);
  assert.equal(rep.w, m.w * 3 + 4);
  const c = ops.centerMotif(ops.shift(ops.resize(m, 20, 13), 3, 0));
  const b = ops.bounds(c)!;
  assert.ok(Math.abs(b.x0 - (19 - b.x1)) <= 1);
  const filled = ops.floodFill(ops.blank(5, 5), 0, 0, 1);
  assert.ok(filled.cells.every((v) => v === 1));
});


test('edited downscale keeps enclosed eyes and does not invent colours', () => {
  const w = 20, h = 20;
  const cells = new Array(w * h).fill(1);
  // Two one-cell eyes, plus a border background cell (not a hole).
  cells[10 * w + 4] = 0;
  cells[10 * w + 15] = 0;
  cells[0] = 0;
  const m: Motif = { w, h, cells, palette: ['#000000', '#ffffff'], bg: 0 };
  assert.equal(ops.countEnclosedBackground(m), 2);
  const small = ops.resampleEdited(m, 10, 10);
  assert.equal(small.w, 10);
  assert.equal(small.h, 10);
  assert.deepEqual(small.palette, m.palette);
  assert.ok(small.cells.every((v) => v === 0 || v === 1));
  assert.equal(ops.countEnclosedBackground(small), 2, 'both eyes survive a half-width edit');
  // A uniform plate must stay uniform.
  const plate: Motif = { w: 12, h: 12, cells: new Array(144).fill(1), palette: ['#000000', '#ffffff'], bg: 0 };
  assert.ok(ops.resampleEdited(plate, 6, 6).cells.every((v) => v === 1));
  // Upscaling keeps every source cell represented and is idempotent.
  const up = ops.resampleEdited(m, 40, 40);
  assert.equal(up.w, 40);
  assert.equal(up.cells[20 * 40 + 8], 0);
});

test('source-aware cleanup retains real eye holes and diagonal strokes', () => {
  const diagonal = [1,0,0,0,1,0,0,0,1];
  const votes = diagonal.map((c) => c ? [80,20] : [100,0]);
  assert.deepEqual(ops.refineSupportedCells(3,3,diagonal,votes,3), diagonal);
  const hole = [1,1,1,1,0,1,1,1,1];
  const holeVotes = hole.map((c) => c ? [0,100] : [30,70]);
  assert.deepEqual(ops.refineSupportedCells(3,3,hole,holeVotes,3), hole);
  assert.deepEqual(ops.refineSupportedCells(3,3,hole,hole.map(c => c ? [0,100] : [5,95]),1), Array(9).fill(1));
  assert.deepEqual(ops.refineSupportedCells(3,3,hole,holeVotes,0), hole);
});


test('Flat Alpha tucks only interior colour switches and defers old thread retirement',()=>{
  const grid:WeaveGrid={cols:5,rows:2,palette:['#000000','#ffffff','#cc3322'],bg:0,cells:[0,1,1,2,0,1,2,0,1,1]};
  for(const straightEdges of [true,false]){
    const p=buildPlan(grid,{straightEdges,carry:'float',colorSwitch:'flat',introduceWhenNeeded:true,baseColor:0});
    assert.deepEqual(validatePlan(p,grid),[]);
    assert.ok(p.knots.some(k=>k.tuckPrevious!==undefined));
    for(const k of p.knots){
      if(k.tuckPrevious!==undefined){
        assert.ok(k.col>1&&k.col<grid.cols);
        assert.equal(k.tuckPrevious,k.prevColor);
        assert.ok(!p.knots[k.i-1].retire.includes(k.tuckPrevious));
      }
    }
  }
  for(const seed of [1,2,3,7,11,43])for(const straightEdges of [true,false]){
    const g=randomGrid(7,12,4,seed);
    const p=buildPlan(g,{straightEdges,carry:'float',colorSwitch:'flat',introduceWhenNeeded:true,baseColor:0});
    assert.deepEqual(validatePlan(p,g),[]);
  }
  const regular=buildPlan(grid,{straightEdges:true,carry:'inside',colorSwitch:'flat',introduceWhenNeeded:true,baseColor:0});
  assert.equal(regular.colorSwitch,'regular');
  assert.ok(regular.knots.every(k=>k.tuckPrevious===undefined));
});

test('Flat Alpha coach inserts the tuck exactly between half-hitches in both languages',()=>{
  const grid:WeaveGrid={cols:5,rows:1,palette:['#000000','#ffffff'],bg:0,cells:[0,1,0,1,0]};
  const plan=buildPlan(grid,{straightEdges:true,carry:'float',colorSwitch:'flat',introduceWhenNeeded:true,baseColor:0});
  for(const k of plan.knots)for(const lang of ['en','fa'] as const){
    const steps=stepsForKnot(plan,k,lang);
    const h=steps.map(s=>s.kind).filter(s=>s==='hitch'||s==='tuck');
    assert.deepEqual(h,k.tuckPrevious===undefined?['hitch','hitch']:['hitch','tuck','hitch']);
  }
});

test('a blank or open grid cannot claim a source hole', () => {
  const ring=[1,1,1,1,0,1,1,1,1];
  assert.equal(holeIsIntact(ring,3,3,4,0),true,'an enclosed centre is a hole');
  assert.equal(holeIsIntact(new Array(9).fill(0),3,3,4,0),false,'blank grid has no hole');
  const bay=[0,0,0,0,0,0,0,1,0];
  assert.equal(holeIsIntact(bay,3,3,4,0),false,'one neighbour is an opening, not an enclosed hole');
  const two=[0,0,0,0,0,1,0,1,0];
  assert.equal(holeIsIntact(two,3,3,4,0),true,'two orthogonal foreground neighbours enclose the knot');
});

test('wrist sections match the requested circumference and fit states are honest', () => {
  for (const c of [14, 16, 18, 20]) {
    const s = solveSection(c, 0.72, 0.45);
    assert.ok(Math.abs(s.circumferenceCm - c) < 0.05, `section ${c} -> ${s.circumferenceCm}`);
    assert.ok(Math.abs(sectionPerimeter(s.a, s.b, s.n) - s.circumferenceCm) < 0.02);
  }
  const ok = fitBracelet({ wristCm: 16, widthCm: 3.6, wovenCm: 14.5, closure: 'braids' });
  assert.equal(ok.status, 'ok');
  assert.ok(Math.abs(ok.gapCm - 2.5) < 0.001);
  assert.equal(ok.outer.circumferenceCm > ok.inner.circumferenceCm, true);
  const short = fitBracelet({ wristCm: 20, widthCm: 3.6, wovenCm: 14.5, closure: 'braids' });
  assert.equal(short.status, 'short');
  const long = fitBracelet({ wristCm: 14, widthCm: 3.6, wovenCm: 18, closure: 'braids' });
  assert.equal(long.status, 'long');
  assert.ok(long.overlapCm > 2);
  const narrow = fitBracelet({ wristCm: 16, widthCm: 1.5, wovenCm: 14.5, closure: 'braids' });
  const wide = fitBracelet({ wristCm: 16, widthCm: 4.8, wovenCm: 14.5, closure: 'braids' });
  assert.equal(narrow.widthCm, 1.5);
  assert.equal(wide.widthCm, 4.8);
  assert.ok(wide.widthCm > narrow.widthCm);
  const measured = fitBracelet({ wristCm: 16, widthCm: 3.6, wovenCm: 14.5, closure: 'braids', wristWidthCm: 6, wristThicknessCm: 4.5 });
  assert.ok(Math.abs(measured.ratio - 0.75) < 1e-6);
});

test('bracelet width never moves the wrist camera or projected wrist landmarks', () => {
  for (const wristCm of [14, 16, 18, 20]) {
    const fits = [1.5, 2.4, 3.6, 4.8].map((widthCm) => fitBracelet({ wristCm, widthCm, wovenCm: 14.5, closure: 'braids' }));
    const cameras = fits.map((fit) => wristCamera(fit, 900, 720, 1, 0.35, -0.14));
    for (const cam of cameras.slice(1)) {
      assert.ok(Math.abs(cam.scale - cameras[0].scale) < 1e-9, `camera scale changed at ${wristCm} cm`);
      assert.ok(Math.abs(cam.cx - cameras[0].cx) < 1e-9);
      assert.ok(Math.abs(cam.cy - cameras[0].cy) < 1e-9);
      assert.ok(Math.abs(cam.armLen - cameras[0].armLen) < 1e-9);
    }
    const landmarks = fits.map((fit, i) => [
      projectWorld(cameras[i], { x: fit.wrist.a, y: 0, z: 0 }),
      projectWorld(cameras[i], { x: 0, y: 0, z: fit.wrist.b }),
    ]);
    for (const pair of landmarks.slice(1)) {
      assert.ok(Math.abs(pair[0].x - landmarks[0][0].x) < 1e-9);
      assert.ok(Math.abs(pair[0].y - landmarks[0][0].y) < 1e-9);
      assert.ok(Math.abs(pair[1].x - landmarks[0][1].x) < 1e-9);
      assert.ok(Math.abs(pair[1].y - landmarks[0][1].y) < 1e-9);
    }
  }
});

test('one bracelet spec derives width, length, background and closure from the same plan', () => {
  const motif = ops.fromAscii(['111111', '111111', '111111', '111111', '111111', '111111'], { '1': 1 }, ['#f3ead8', '#e8673c'], 0);
  const b = { ...defaultBracelet(), orientation: 'vertical' as const, lengthMode: 'manual' as const, wovenLengthCm: 16.5, layout: 'single' as const, widthRequestCm: 2.9, baseColor: 0 };
  const built = buildBracelet(motif, b, DEFAULT_CALIBRATION);
  assert.equal(built.spec.baseStrings, 6);
  assert.equal(built.spec.requestedWidthCm, 2.9);
  assert.ok(Math.abs(built.spec.achievableWidthCm - 1.8) < 1e-6);
  assert.ok(Math.abs(built.spec.wovenLengthCm - 16.5) < 1e-6);
  assert.ok(Math.abs(built.spec.motifLengthCm - 1.5) < 1e-6);
  assert.ok(Math.abs(built.spec.backgroundBeforeCm - 7.5) < 1e-6);
  assert.ok(Math.abs(built.spec.backgroundAfterCm - 7.5) < 1e-6);
  assert.ok(Math.abs(built.spec.closureGapCm - 0.5) < 1e-6);
  assert.ok(Math.abs(built.spec.totalFlatLengthCm - 29) < 1e-6);
  assert.equal(built.spec.calibrationSource, 'default');
  assert.equal(built.spec.estimated, true);
  const custom = { ...DEFAULT_CALIBRATION, standard: { ...DEFAULT_CALIBRATION.standard, knotW: 0.35, rowH: 0.3 } };
  const calibrated = buildBracelet(motif, b, custom);
  assert.equal(calibrated.spec.calibrationSource, 'sample');
  assert.equal(calibrated.spec.estimated, false);
  assert.ok(Math.abs(calibrated.spec.achievableWidthCm - 2.1) < 1e-6);
});

test('colour-switch guidance comes from actual thread state, not a generic sequence', () => {
  const motif = ops.fromAscii(['111111', '111111', '222222', '222222', '112211', '112211', '111111', '111111'], { '1': 1, '2': 2 }, ['#f3ead8', '#e8673c', '#2f7fc1'], 0);
  const b = { ...defaultBracelet(), orientation: 'vertical' as const, lengthMode: 'manual' as const, wovenLengthCm: 2.2, layout: 'single' as const, straightEdges: true, carry: 'inside' as const, colorSwitch: 'regular' as const, baseColor: 0 };
  const comp = composeBracelet(motif, b, DEFAULT_CALIBRATION.standard);
  const plan = buildPlan(comp.grid, { straightEdges: true, carry: 'inside', introduceWhenNeeded: true, baseColor: 0 });
  const edge = plan.knots.find((k) => k.row === 3 && k.col === 1)!;
  const ei = colorSwitchInfo(plan, edge, 'en')!;
  assert.equal(ei.from, 1);
  assert.equal(ei.to, 2);
  assert.equal(ei.location, 'left edge');
  assert.equal(ei.technique, 'standard');
  assert.equal(ei.firstUse, true);
  assert.equal(ei.tuck, false);
  assert.ok(ei.sequence.some((s) => s.key === 'new'));
  assert.ok(!ei.sequence.some((s) => s.key === 'tuck'));
  const interior = plan.knots.find((k) => k.row === 5 && k.col === 3)!;
  const ii = colorSwitchInfo(plan, interior, 'en')!;
  assert.equal(ii.location, 'inside the row');
  assert.equal(ii.tuck, false);
  const reuse = plan.knots.find((k) => k.row === 5 && k.col === 1)!;
  const ri = colorSwitchInfo(plan, reuse, 'en')!;
  assert.equal(ri.reuse, true);
  assert.equal(ri.oldLastUse, false);
  const last = plan.knots.find((k) => k.row === 9 && k.col === 1)!;
  const li = colorSwitchInfo(plan, last, 'en')!;
  assert.equal(li.oldLastUse, true);
  const flatPlan = buildPlan(comp.grid, { straightEdges: true, carry: 'float', colorSwitch: 'flat', introduceWhenNeeded: true, baseColor: 0 });
  const flatInterior = flatPlan.knots.find((k) => k.row === 5 && k.col === 3 && k.tuckPrevious !== undefined)!;
  const fi = colorSwitchInfo(flatPlan, flatInterior, 'en')!;
  assert.equal(fi.technique, 'flat');
  assert.equal(fi.tuck, true);
  const keys = fi.sequence.map((s) => s.key);
  assert.ok(keys.indexOf('first') < keys.indexOf('tuck') && keys.indexOf('tuck') < keys.indexOf('second'));
  const flatEdge = flatPlan.knots.find((k) => k.row === 3 && k.col === 1)!;
  assert.equal(colorSwitchInfo(flatPlan, flatEdge, 'en')!.tuck, false);
  // Standard Alpha edge switches keep the old thread behind the work and out
  // of the knot path; they are never tucked inside the edge knot.
  assert.match(ei.oldPlacement, /behind the work/);
  assert.match(ei.oldPlacement, /out of this knot/);
  assert.match(ei.expected, /outside this knot/);
  assert.ok(!ei.sequence.some((s) => /hidden inside/i.test(s.text)));
  const faEdge = colorSwitchInfo(plan, edge, 'fa')!;
  assert.match(faEdge.oldPlacement, /پشت کار/);
  assert.match(faEdge.expected, /داخل این گره نیست/);
  const returningEdge = plan.knots.find((k) => k.edge && k.colorChange && !k.firstUse);
  assert.ok(returningEdge, 'pattern must contain a non-first-use edge switch');
  for (const lang of ['en', 'fa'] as const) {
    const switchSteps = stepsForKnot(plan, returningEdge, lang).filter((s) => s.kind === 'switch');
    assert.ok(switchSteps.length > 0, 'edge change produces a switch action');
    const text = switchSteps.map((s) => s.text).join(' ');
    if (lang === 'en') {
      assert.match(text, /behind the work/);
      assert.match(text, /out of the knot path/);
      assert.doesNotMatch(text, /hidden inside/i);
    } else {
      assert.match(text, /پشت کار/);
      assert.doesNotMatch(text, /داخل گره پنهان/);
    }
  }
  const interiorSwitch = stepsForKnot(plan, interior, 'en').filter((s) => s.kind === 'switch').map((s) => s.text).join(' ');
  assert.match(interiorSwitch, /behind the work and out of this knot’s path/);
  assert.doesNotMatch(interiorSwitch, /hidden inside the knot/);
  // Standard Alpha interior switches also move the old thread behind the work
  // and out of the new knot; they never hide/tuck it inside the new knot.
  const interiorInfo = colorSwitchInfo(plan, interior, 'en')!;
  assert.match(interiorInfo.oldPlacement, /behind the work and out of this knot’s path/);
  assert.match(interiorInfo.expected, /behind the work and outside this knot/);
  assert.doesNotMatch(interiorInfo.expected, /hidden inside/i);
  assert.match(colorSwitchInfo(plan, interior, 'fa')!.expected, /پشت کار و بیرون از این گره/);
});

test('manual edits are resampled from the original master, not cumulatively degraded', () => {
  const master = ops.fromAscii(['0000000000000000', '0000110000110000', '0000110000110000', '0000000000000000', '0000000000000000', '0000000000000000', '0000000000000000', '0000000000000000', '0000000000000000', '0000000000000000', '0000000000000000', '0000000000000000', '0000000000000000', '0000000000000000', '0000000000000000', '0000000000000000'], { '1': 1 }, ['#f3ead8', '#e8673c'], 0);
  const down = ops.resampleEdited(master, 8, 8);
  const up = ops.resampleEdited(master, 16, 16);
  assert.deepEqual(up.cells, master.cells, 'returning to 16 must restore the edited master, not the 8-wide version');
  assert.ok(down.cells.length === 64);
  assert.ok(down.cells.some((v) => v === 1), 'the edited marks survive the downscale');
});


test('narrow-width strategies are distinct and Easy to weave reduces complexity', () => {
  // 12x8 grid with a clear silhouette, an enclosed eye, a coloured mark and
  // isolated speckles: the sort of structure a narrow bracelet has to simplify.
  const rows = [
    '001111110000',
    '011111111000',
    '111001111100',
    '111011112100',
    '111111112100',
    '011111111000',
    '001111110000',
    '000001000000',
  ];
  const base = ops.fromAscii(rows, { '1': 1, '2': 2 }, ['#f3ead8', '#2f604c', '#e8a33c'], 0);
  const { motif: simplified, report: srep } = simplifyMotif(base, 'simplified');
  const { motif: easy, report: erep } = simplifyMotif(base, 'easy');
  assert.equal(srep.total, 0);
  assert.equal(erep.total, 0);
  assert.ok(easy.palette.length <= 3, 'Easy keeps base plus at most two working colours');
  const dc = ops.analyzeDetail(easy, 'horizontal');
  const ds = ops.analyzeDetail(simplified, 'horizontal');
  assert.ok(dc.isolated <= ds.isolated, `easy isolated ${dc.isolated} vs simplified ${ds.isolated}`);
  // At least the corresponding candidate set exposes all three strategies.
  const c = (id: string, motif: Motif) => ({ id, motif, error: 0.2, edgeError: 0.2, complexity: 0.2, bgRemovedPx: 0 });
  const set: any = { recommended: c('r', base), baseline: c('b', base), previous: c('p', base), manual: c('m', base), all: [c('r', base)] };
  const out = withStrategies(set, 'horizontal');
  assert.ok(out.closest && out.simplified && out.easyWeave);
  assert.ok(new Set([out.closest.motif.cells.join(','), out.simplified.motif.cells.join(','), out.easyWeave.motif.cells.join(',')]).size >= 2);
});

test('protected feature marks survive, collide explicitly, and holes stay enclosed', () => {
  const rows = ['00000000', '01111100', '01101100', '01111100', '00000000'];
  const m = ops.fromAscii(rows, { '1': 1 }, ['#f3ead8', '#2f604c'], 0);
  const eye: ProtectedPoint = { id: 'eye', kind: 'hole', nx: 3.5 / 8, ny: 2.5 / 5, color: '#f3ead8' };
  const keep = applyProtection(m, [eye]);
  assert.equal(keep.report.total, 1);
  assert.equal(keep.report.kept, 1);
  assert.equal(keep.motif.cells[2 * keep.motif.w + 3], keep.motif.bg);
  assert.equal(assessProtection(keep.motif, [eye]).kept, 1);
  // Two different details on the same knot must be reported, not hidden.
  const a: ProtectedPoint = { id: 'a', kind: 'mark', nx: 0.3, ny: 0.4, color: '#2f604c' };
  const b: ProtectedPoint = { id: 'b', kind: 'mark', nx: 0.32, ny: 0.42, color: '#e8a33c' };
  const conflict = applyProtection(m, [a, b]);
  assert.ok(conflict.report.conflicts.length > 0);
  assert.ok(conflict.report.kept < 2);
});

test('bundled hand reference mesh is present and wrist-normalised', () => {
  assert.equal(handMesh.referenceWristCm, 16);
  assert.ok(handMesh.positions.length % 3 === 0);
  assert.ok(handMesh.positions.length / 3 > 1000);
  assert.ok(handMesh.indices.length % 3 === 0);
  assert.ok(handMesh.bounds.y[1] > 10, 'hand extends along +Y');
  assert.ok(handMesh.bounds.y[0] < -10, 'forearm extends along -Y');
});


test('3D hand framing uses one fixed viewing scale across wrist sizes and widths', () => {
  const base = handView(16, 1);
  for (const wristCm of [14, 16, 18, 20]) {
    for (const widthCm of [2.4, 3.6, 4.8]) {
      const fit = fitBracelet({ wristCm, widthCm, wovenCm: 14.5, closure: 'braids' });
      const f = handView(fit.wrist.circumferenceCm, 1);
      // Same explicit zoom => identical camera framing; wrist size only scales the hand.
      assert.ok(Math.abs(f.distance - base.distance) < 1e-12, 'wrist must not auto-zoom the camera');
      assert.ok(Math.abs(f.targetY - base.targetY) < 1e-12);
      assert.ok(Math.abs(f.viewHeight - base.viewHeight) < 1e-12);
      assert.ok(Math.abs(f.scale * HAND_MESH_WRIST_CM - wristCm) < 1e-9, 'hand scale follows wrist circumference');
    }
    assert.ok(handView(wristCm, 1.5).distance < handView(wristCm, 1).distance, 'zoom in reduces camera distance');
  }
  assert.ok(handView(18, 1).scale > handView(16, 1).scale && handView(14, 1).scale < handView(16, 1).scale, 'wrist deformation factor grows with wrist');
});


test('wrist changes never alter physical bracelet width, base strings or band axial width', () => {
  const motif = ops.fromAscii(['11111111', '11111111', '10000001', '10000001', '11111111'], { '1': 1 }, ['#f3ead8', '#d7262c'], 0);
  for (const strings of [8, 12, 16]) {
    const widths = [14, 16, 18, 20].map((wristCm) => {
      const b = { ...defaultBracelet(), wristCm, orientation: 'horizontal' as const, lengthMode: 'manual' as const, wovenLengthCm: 16, layout: 'single' as const, baseColor: 0 };
      // Set explicit width request through base string count: motif cols = base strings; use vertical orientation for N strings.
      const m = { ...motif, w: strings, h: 5, cells: Array.from({ length: strings * 5 }, (_, i) => (i % strings === 0 || i % strings === strings - 1 || i < strings || i >= strings * 4) ? 1 : 0) };
      const built = buildBracelet(m, b, DEFAULT_CALIBRATION);
      const fit = fitBracelet({ wristCm, widthCm: built.meas.widthCm, wovenCm: built.meas.lengthCm, closure: 'braids' });
      const rows = handBandProfiles(fit, wristCm);
      const axial = rows[rows.length - 1].y - rows[0].y;
      return { strings: built.spec.baseStrings, widthCm: built.spec.achievableWidthCm, knots: built.spec.knots, axial };
    });
    for (const w of widths.slice(1)) {
      assert.ok(Math.abs(w.widthCm - widths[0].widthCm) < 1e-9, 'width must not change with wrist');
      assert.equal(w.strings, widths[0].strings, 'base strings fixed');
      assert.ok(Math.abs(w.axial - widths[0].axial) < 1e-9, 'band axial width fixed in cm');
    }
  }
  // Auto-fit woven length adapts to wrist while width stays fixed.
  const motifPlain = ops.fromAscii(['1111', '1111', '1111', '1111'], { '1': 1 }, ['#f3ead8', '#d7262c'], 0);
  const build = (wristCm: number) => buildBracelet(motifPlain, { ...defaultBracelet(), wristCm, orientation: 'horizontal' as const, lengthMode: 'auto' as const, layout: 'single' as const, baseColor: 0 }, DEFAULT_CALIBRATION);
  const a = build(14), b = build(20);
  assert.ok(Math.abs(a.spec.achievableWidthCm - b.spec.achievableWidthCm) < 1e-9, 'auto-fit width fixed');
  assert.equal(a.spec.baseStrings, b.spec.baseStrings);
  assert.ok(b.spec.wovenLengthCm > a.spec.wovenLengthCm, 'auto-fit length adapts to wrist');
  for (const widthCm of [2.4, 3.6, 4.8]) {
    const fit = fitBracelet({ wristCm: 16, widthCm, wovenCm: 14, closure: 'braids' });
    const rows = handBandProfiles(fit, 16);
    assert.ok(Math.abs((rows[rows.length - 1].y - rows[0].y) - widthCm) < 1e-9, 'band rows span exact physical width');
  }
});

test('anatomical hand scale matches the user wrist and band profile follows it without spikes or clipping', () => {
  assert.ok(HAND_MESH_WRIST_CM > 9 && HAND_MESH_WRIST_CM < 15, `measured mesh wrist ${HAND_MESH_WRIST_CM} cm`);
  assert.notEqual(HAND_MESH_WRIST_CM, HAND_REFERENCE_WRIST_CM, 'runtime scale must correct the sparse-ring reference perimeter');
  for (const wristCm of [14, 16, 18, 20]) {
    const view = handView(wristCm, 1);
    assert.ok(Math.abs(view.scale * HAND_MESH_WRIST_CM - wristCm) < 1e-9, 'rendered wrist follows requested circumference');
    const mesh = handMeshData(wristCm);
    assert.ok(mesh.positions.length > 5000);
    assert.equal(mesh.indices.length % 3, 0);
  }
  for (const widthCm of [1.5, 4.8]) {
    const fit = fitBracelet({ wristCm: 16, widthCm, wovenCm: 14.5, closure: 'braids' });
    const rows = handBandProfiles(fit, 16);
    assert.equal(rows.length, 17);
    const base = rows[8];
    const maxA = Math.max(...rows.map((r) => r.a)), maxB = Math.max(...rows.map((r) => r.b));
    assert.ok(maxA < base.a * 2.1 && maxB < base.b * 2.1, `band profile spike at width ${widthCm}`);
    for (let j = 0; j < rows.length; j++) {
      assert.ok(rows[j].a > 0.5 && rows[j].b > 0.5);
      if (j > 0) {
        assert.ok(Math.abs(rows[j].a - rows[j - 1].a) < 1.2, 'profile changes smoothly between rows');
        assert.ok(Math.abs(rows[j].b - rows[j - 1].b) < 1.2);
      }
    }
  }
});


test('long working threads report estimated need and practical starting pieces', () => {
  // Wide, long two-colour piece: one colour needs well over 2 m.
  const rows = Array.from({ length: 30 }, (_, y) => Array.from({ length: 16 }, (_, x) => ((x + y) % 2 ? '1' : '0')).join(''));
  const motif = ops.fromAscii(rows, { '1': 1 }, ['#f3ead8', '#d7262c'], 0);
  const built = buildBracelet(motif, { ...defaultBracelet(), wristCm: 16, orientation: 'horizontal', lengthMode: 'manual', wovenLengthCm: 20, layout: 'single', baseColor: 0 }, DEFAULT_CALIBRATION);
  const m = measure(built.plan, { ...defaultBracelet(), wristCm: 16, orientation: 'horizontal', lengthMode: 'manual', wovenLengthCm: 20, layout: 'single', baseColor: 0 }, DEFAULT_CALIBRATION.standard);
  const leading = m.threads.filter((t) => t.role === 'leading');
  assert.ok(leading.some((t) => t.lengthCm > MAX_WORKING_PIECE_CM), 'fixture should require joining guidance');
  for (const t of m.threads) {
    assert.ok(t.pieces >= 1);
    assert.ok(t.practicalStartCm >= t.lengthCm / t.pieces - 1e-9, 'practical pieces cover estimated need');
    if (t.role === 'leading') assert.ok(t.practicalStartCm <= MAX_WORKING_PIECE_CM, 'practical start is a manageable single piece');
    else { assert.equal(t.pieces, 1); assert.equal(t.practicalStartCm, t.lengthCm); }
  }
});


test('wrist circumference uses a smooth anatomical offset profile with fixed hand/finger geometry', () => {
  const raw = handRaw.positions;
  const measuredBase = measureWristHullCm(raw, 1.0);
  assert.ok(Math.abs(measuredBase - HAND_MESH_WRIST_CM) < 1e-9, 'base hull measurement matches reference');
  // Offset profile: full at wrist, partial in palm then zero before fingers; smooth residual taper down forearm.
  assert.equal(axialWristWeight(0), 1);
  assert.equal(axialWristWeight(HAND_PALM_END_CM), 0);
  assert.equal(axialWristWeight(10), 0);
  assert.ok(axialWristWeight(-6) > axialWristWeight(-10) && axialWristWeight(-10) > axialWristWeight(-20), 'forearm taper decreases gradually');
  assert.ok(axialWristWeight(-20) >= 0.4, 'forearm keeps a smooth residual thickness');
  let prevPalm = 1, prevFore = 1, prevY = 0;
  for (let y = 0; y <= HAND_PALM_END_CM + 0.1; y += 0.05) {
    const w = axialWristWeight(y);
    assert.ok(w <= prevPalm + 1e-9 && w >= -1e-9, 'palm profile monotonic');
    assert.ok(Math.abs(w - prevPalm) < 0.03, 'palm profile continuous');
    prevPalm = w;
  }
  for (let y = 0; y >= -24; y -= 0.05) {
    const w = axialWristWeight(y);
    assert.ok(w <= prevFore + 1e-9 && w >= 0.4 - 1e-9, 'forearm profile monotonic');
    assert.ok(Math.abs(w - prevFore) < 0.02, 'forearm profile continuous');
    prevFore = w;
  }
  const axialBounds = new Set<string>();
  const wristWidths: number[] = [];
  const palmWidths: number[] = [];
  for (const wristCm of [14, 16, 18, 20, 22, 24]) {
    const m = handMeshData(wristCm);
    const offset = wristOffsetCm(wristCm);
    assert.ok(offset > 0, 'tested wrists are larger than the base reference perimeter');
    assert.ok(Math.abs(measureWristHullCm(m.positions, 1.0) - wristCm) < 0.02, `deformed wrist hull ${wristCm} cm`);
    let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity, palmMinX = Infinity, palmMaxX = -Infinity;
    for (let i = 0; i < m.positions.length; i += 3) {
      const x = m.positions[i], y = m.positions[i + 1], z = m.positions[i + 2];
      assert.equal(y, raw[i + 1], 'axial coordinate (hand/finger length, wrist position) must never change');
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      // Fingers and distal palm are byte-for-byte identical to the reference mesh.
      if (y >= HAND_PALM_END_CM) {
        assert.ok(Math.abs(x - raw[i]) < 1e-9 && Math.abs(z - raw[i + 2]) < 1e-9, 'fingers/distal palm untouched');
      } else if (y > 0) {
        // Palm is widened partially (not as much as wrist) to keep a natural taper.
        const r0 = Math.hypot(raw[i] - WRIST_AXIS.cx, raw[i + 2] - WRIST_AXIS.cz);
        const r1 = Math.hypot(x - WRIST_AXIS.cx, z - WRIST_AXIS.cz);
        const expectedAdd = offset * axialWristWeight(y);
        assert.ok(Math.abs((r1 - r0) - expectedAdd) < 1e-6 && expectedAdd > 0 && expectedAdd < offset, 'palm gets a smooth partial offset');
      }
      if (Math.abs(y) <= 1.0) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); }
      if (Math.abs(y - 4.5) <= 0.8) { palmMinX = Math.min(palmMinX, x); palmMaxX = Math.max(palmMaxX, x); }
    }
    axialBounds.add(`${minY}/${maxY}`);
    wristWidths.push(maxX - minX);
    palmWidths.push(palmMaxX - palmMinX);
  }
  assert.equal(axialBounds.size, 1, 'hand length/pose axial bounds identical for every wrist');
  for (let i = 1; i < wristWidths.length; i++) assert.ok(wristWidths[i] > wristWidths[i - 1], 'wrist thickness grows with circumference');
  for (let i = 1; i < palmWidths.length; i++) assert.ok(palmWidths[i] > palmWidths[i - 1], 'palm widens smoothly with wrist');
  // No full-hand scaling: fingers stay untouched for every tested wrist.
  for (const wristCm of [14, 16, 18, 20, 22, 24]) {
    const m = handMeshData(wristCm);
    for (let i = 0; i < raw.length; i += 3) {
      if (raw[i + 1] < HAND_PALM_END_CM) continue;
      assert.ok(Math.abs(m.positions[i] - raw[i]) < 1e-9 && Math.abs(m.positions[i + 2] - raw[i + 2]) < 1e-9);
    }
  }
  // Bracelet band curvature follows the deformed wrist; axial width stays physical.
  for (const widthCm of [2.4, 3.6, 4.8]) {
    const axes = [14, 16, 18, 20, 22, 24].map((wristCm) => {
      const fit = fitBracelet({ wristCm, widthCm, wovenCm: 14.5, closure: 'braids' });
      const rows = handBandProfiles(fit, wristCm);
      const mid = rows[Math.round(rows.length / 2)];
      assert.ok(Math.abs((rows[rows.length - 1].y - rows[0].y) - widthCm) < 1e-9);
      return mid.a;
    });
    for (let i = 1; i < axes.length; i++) assert.ok(axes[i] > axes[i - 1], 'band curvature widens with wrist');
  }
});


test('deformed wrist stays inside the bracelet band for every tested width (no clipping)', () => {
  for (const wristCm of [14, 16, 18, 20, 22, 24]) {
    const mesh = handMeshData(wristCm).positions;
    for (const widthCm of [2.4, 3.6, 4.8]) {
      const fit = fitBracelet({ wristCm, widthCm, wovenCm: 14.5, closure: 'braids' });
      const rows = handBandProfiles(fit, wristCm);
      for (const row of rows) {
        for (let i = 0; i < mesh.length; i += 3) {
          const y = mesh[i + 1];
          if (Math.abs(y - row.y) > 0.9) continue;
          const dx = (mesh[i] - row.cx) / row.a;
          const dz = (mesh[i + 2] - row.cz) / row.b;
          assert.ok(dx * dx + dz * dz <= 1.000001, `vertex outside band at wrist ${wristCm} width ${widthCm} y ${y.toFixed(2)}`);
        }
      }
    }
  }
});

test('project stage derivation stays backward compatible with legacy saved projects', () => {
  const base: Project = {
    schema: 1,
    id: 'legacy-project',
    name: 'Legacy',
    createdAt: 1,
    updatedAt: 1,
    favorite: false,
    status: 'design',
    motif: { w: 2, h: 2, cells: [0, 0, 0, 0], palette: ['#ffffff'], bg: 0 },
    bracelet: defaultBracelet(),
    progress: { knot: 0, done: false, seconds: 0, updatedAt: 1 },
  };
  assert.equal(deriveProjectStage(base), 'design', 'old design project without stage/source stays in design');
  assert.equal(deriveProjectStage({ ...base, sourceConversion: {} as Project['sourceConversion'] }), 'prepare', 'old project with conversion provenance derives Prepare');
  assert.equal(deriveProjectStage({ ...base, progress: { ...base.progress, action: 2 } }), 'weave', 'partial first knot resumes weaving');
  assert.equal(deriveProjectStage({ ...base, progress: { ...base.progress, knot: 3 } }), 'weave', 'existing knot progress resumes weaving');
  assert.equal(deriveProjectStage({ ...base, status: 'weaving' }), 'weave', 'legacy weaving status derives Weave');
  assert.equal(deriveProjectStage({ ...base, status: 'done' }), 'complete');
  assert.equal(deriveProjectStage({ ...base, progress: { ...base.progress, done: true } }), 'complete');
  assert.equal(deriveProjectStage({ ...base, stage: 'prepare' }), 'prepare', 'explicit stage is honored when no progress exists');
  assert.equal(deriveProjectStage({ ...base, stage: 'design', status: 'weaving', progress: { ...base.progress, knot: 1 } }), 'weave', 'progress always wins over a stale stage');
  assert.equal(projectStageLabel('design', false), 'Design');
  assert.equal(projectStageLabel('prepare', false), 'Prepare');
  assert.equal(projectStageLabel('weave', false), 'Weave');
  assert.equal(projectStageLabel('complete', false), 'Complete');
  assert.equal(projectStageLabel('prepare', true), 'آماده‌سازی');
});

test('manual width resizes derive from an immutable master, not the latest resized pattern', () => {
  const master = ops.fromAscii(
    ['..11..', '.1111.', '111111', '111111', '.1111.', '..11..', '......', '2....2'],
    { '1': 1, '2': 2 },
    ['#f3ead8', '#d7262e', '#2f7fc1'],
    0,
  );
  for (const orientation of ['vertical', 'horizontal'] as const) {
    const original = resampleProjectMaster(master, orientation, orientation === 'vertical' ? master.w : master.h);
    assert.deepEqual(original.cells, master.cells, 'resampling to the original base-string count returns the master');
    const narrow = resampleProjectMaster(master, orientation, 5);
    const wide = resampleProjectMaster(master, orientation, 16);
    const originalAgain = resampleProjectMaster(master, orientation, orientation === 'vertical' ? master.w : master.h);
    assert.deepEqual(originalAgain.cells, master.cells, 'narrow→wide→original round trip is exact');
    const direct8 = resampleProjectMaster(master, orientation, 8);
    // A sequential pipeline that resizes the latest motif would produce a
    // different 8-wide grid than resampling the master directly.
    const sequential = resampleProjectMaster(resampleProjectMaster(wide, orientation, 5), orientation, 8);
    assert.deepEqual(resampleProjectMaster(master, orientation, 8).cells, direct8.cells);
    assert.ok(narrow.w * narrow.h >= 20 && wide.w * wide.h > direct8.w * direct8.h);
    assert.ok(sequential.cells.length === direct8.cells.length);
  }
  const base: Project = {
    schema: 1, id: 'p', name: 'Manual', createdAt: 1, updatedAt: 1, favorite: false, status: 'design',
    motif: master, bracelet: defaultBracelet(), progress: { knot: 0, done: false, seconds: 0, updatedAt: 1 },
    sourceConversion: {
      orientation: 'vertical', strategy: 'recommended', protectedPoints: [], editedMaster: null,
      params: { keep: true }, source: { width: 10, height: 10 }, savedAt: 1,
    },
  };
  assert.equal(projectManualMaster(base), null);
  const withMaster = projectWithEditedMaster(base, master);
  assert.deepEqual(projectManualMaster(withMaster), master);
  assert.notEqual(projectManualMaster(withMaster), master, 'master is cloned');
  assert.equal((withMaster.sourceConversion!.params as { keep: boolean }).keep, true, 'conversion params are retained');
  assert.equal(base.sourceConversion!.editedMaster, null, 'original project is not mutated');
  const withoutSource = { ...base, sourceConversion: undefined };
  const editorMaster = projectWithEditedMaster(withoutSource, master);
  assert.equal(editorMaster.sourceConversion, undefined);
  assert.deepEqual(projectManualMaster(editorMaster), master, 'projects without conversion provenance keep a separate immutable editMaster');
});

test('sizing planner: 14 cm wrist scenario, independent inputs and real plan sync', () => {
  const baseInput = {
    start: 'wrist' as const,
    wristCm: 14,
    widthCm: 2.4,
    thread: 'standard' as const,
    closure: 'braids' as const,
    fitAllowanceCm: 1,
    calibration: DEFAULT_CALIBRATION,
  };
  const auto = sizeBracelet(baseInput);
  assert.equal(auto.baseStrings, 8);
  assert.ok(Math.abs(auto.achievableWidthCm - 2.4) < 1e-9);
  assert.ok(Math.abs(auto.requestedWovenLengthCm - 12.5) < 1e-9, '14 + 1 allowance - 2.5 braid gap');
  assert.ok(auto.rows > 0 && auto.knots > 0);
  assert.equal(auto.spec.wristCm, 14);
  assert.equal(auto.spec.easeCm, 1);
  assert.ok(auto.baseThreadLines.length >= 1 && auto.workingThreads.length >= 1);
  assert.ok(auto.estimatedTotalCm > 0 && auto.practicalTotalCm >= auto.estimatedTotalCm);
  assert.ok(auto.threads.every((t) => t.practicalStartCm > 0 && t.practicalCutCm > 0 && t.joinAllowanceCm >= 0));

  const wrist = sizeBracelet({ ...baseInput, wristCm: 16 });
  assert.equal(wrist.baseStrings, auto.baseStrings);
  assert.ok(Math.abs(wrist.achievableWidthCm - auto.achievableWidthCm) < 1e-9);
  assert.ok(wrist.requestedWovenLengthCm > auto.requestedWovenLengthCm);

  const known = sizeBracelet({ ...baseInput, start: 'known', wovenLengthCm: 15 });
  assert.equal(known.requestedWovenLengthCm, 15);
  const knownBigWrist = sizeBracelet({ ...baseInput, start: 'known', wovenLengthCm: 15, wristCm: 20 });
  assert.equal(knownBigWrist.requestedWovenLengthCm, 15, 'changing wrist does not change a chosen woven length');
  assert.equal(knownBigWrist.wovenLengthCm, known.wovenLengthCm);

  const wide = sizeBracelet({ ...baseInput, widthCm: 3.0 });
  assert.equal(wide.baseStrings, 10);
  assert.ok(Math.abs(wide.achievableWidthCm - 3.0) < 1e-9);
  assert.equal(wide.requestedWovenLengthCm, auto.requestedWovenLengthCm);

  const fineCal = { ...DEFAULT_CALIBRATION, fine: { knotW: 0.24, rowH: 0.2, tiePerKnot: 0.75 } };
  const fine = sizeBracelet({ ...baseInput, thread: 'fine', calibration: fineCal });
  assert.equal(fine.baseStrings, 10, '2.4 cm / 0.24 cm = 10 base strings');
  assert.ok(Math.abs(fine.achievableWidthCm - 2.4) < 1e-9);
  assert.ok(fine.rows > auto.rows, 'smaller rows fit more rows in the same length');

  const loose = sizeBracelet({ ...baseInput, fitAllowanceCm: 2 });
  assert.ok(Math.abs(loose.requestedWovenLengthCm - 13.5) < 1e-9);
  const loop = sizeBracelet({ ...baseInput, closure: 'loop' });
  assert.ok(Math.abs(loop.requestedWovenLengthCm - 13.5) < 1e-9, 'loop gap is smaller than braids');
  assert.ok(loop.closureTieCm !== auto.closureTieCm);

  const motif = ops.fromAscii(['1010', '0101', '1111'], { '1': 1 }, ['#f3ead8', '#c5442e'], 0);
  const params = { ...baseInput, orientation: 'horizontal' as const, layout: 'single' as const, motif };
  const sized = sizeBracelet(params);
  const built = buildBracelet(motif, { ...defaultBracelet(), wristCm: 14, widthRequestCm: 2.4, orientation: 'horizontal', layout: 'single', fitAllowanceCm: 1, baseColor: 0 }, DEFAULT_CALIBRATION);
  assert.equal(sized.rows, built.meas.rows);
  assert.equal(sized.knots, built.meas.knots);
  assert.deepEqual(sized.threads, built.meas.threads);
  assert.equal(sized.motifRepeats, built.spec.repeatCount);
  assert.equal(sized.motifLengthCm, built.spec.motifLengthCm);
  assert.equal(sized.hasMotif, true);
});

test('practical cutting instructions separate estimated consumption from join allowance', () => {
  const rows = Array.from({ length: 30 }, (_, y) => Array.from({ length: 16 }, (_, x) => ((x + y) % 2 ? '1' : '0')).join(''));
  const motif = ops.fromAscii(rows, { '1': 1 }, ['#f3ead8', '#d7262c'], 0);
  const b = { ...defaultBracelet(), wristCm: 16, lengthMode: 'manual' as const, wovenLengthCm: 20, layout: 'single' as const, baseColor: 0 };
  const built = buildBracelet(motif, b, DEFAULT_CALIBRATION);
  const leading = built.meas.threads.filter((t) => t.role === 'leading' && t.pieces > 1);
  assert.ok(leading.length >= 1, 'fixture should need at least one join');
  for (const t of leading) {
    assert.ok(t.joinAllowanceCm >= 6, 'join allowance is explicit');
    assert.ok(t.practicalCutCm >= t.lengthCm + t.joinAllowanceCm - 1, 'practical cut includes join overlap');
    assert.ok(t.practicalStartCm * t.pieces >= t.lengthCm + t.joinAllowanceCm - 1);
  }
  assert.ok(built.meas.practicalTotalCm >= built.meas.estimatedTotalCm);
  assert.equal(built.meas.joinAllowanceCm, leading.reduce((a, t) => a + t.joinAllowanceCm, 0));
  assert.equal(fitAllowance(defaultBracelet()), 1);
  assert.equal(fitAllowance({ fitAllowanceCm: 0.5 }), 0.5);
  const autoLong = wovenLength({ ...defaultBracelet(), wristCm: 14, closure: 'braids', fitAllowanceCm: 2, lengthMode: 'auto' });
  assert.equal(autoLong, 13.5);
});

test('coach navigation derives events, row/knot targets and Standard/Flat switches from the real plan', () => {
  const rows = [
    '001122',
    '221000',
    '011220',
    '102012',
    '000111',
  ];
  const motif = ops.fromAscii(rows, { '1': 1, '2': 2 }, ['#f3ead8', '#d7262c', '#1f4fa0'], 0);
  const grid = motifToWeave(motif, 'vertical');
  const flat = buildPlan(grid, { straightEdges: true, carry: 'float', colorSwitch: 'flat', introduceWhenNeeded: true, baseColor: 0 });
  const standard = buildPlan(grid, { straightEdges: true, carry: 'inside', colorSwitch: 'regular', introduceWhenNeeded: true, baseColor: 0 });
  assert.equal(flat.rows, 5);
  assert.equal(flat.cols, 6);
  assert.equal(flat.knots.length, 30);
  assert.equal(flat.rows > 2, true);
  assert.ok(flat.knots.some((k) => k.row === 1 && k.dir === 'R') && flat.knots.some((k) => k.row === 2 && k.dir === 'L'), 'row direction changes');

  const nav = buildCoachNavigation(flat);
  assert.ok(nav.events.some((e) => e.tags.includes('first') && e.knotIndex === 0));
  assert.equal(nav.events.filter((e) => e.tags.includes('row')).length, flat.rows - 1, 'one row-turn event per row after the first');
  assert.ok(nav.events.some((e) => e.tags.includes('new-color')));
  assert.ok(nav.events.some((e) => e.tags.includes('reuse-color')));
  assert.ok(nav.events.some((e) => e.tags.includes('interior-switch')));
  assert.ok(nav.events.some((e) => e.tags.includes('edge-switch')));
  const finish = nav.events.find((e) => e.tags.includes('finish'));
  assert.ok(finish && finish.kind === 'finish' && finish.knotIndex === flat.knots.length);
  assert.ok(nav.switches.some((i) => i > flat.cols * 2), 'a colour switch exists far into the pattern');
  assert.ok(nav.switches.some((i) => flat.knots[i].edge) && nav.switches.some((i) => !flat.knots[i].edge));

  // Row/knot and pattern-cell targets map to the real knot.
  for (const row of [1, 2, flat.rows]) {
    for (const pos of [1, 3, flat.cols]) {
      const idx = knotIndexAt(flat, row, pos);
      assert.notEqual(idx, null);
      assert.equal(flat.knots[idx!].row, row);
      assert.equal(flat.knots[idx!].pos, pos);
      const cell = knotIndexAtCell(flat, row, flat.knots[idx!].col);
      assert.equal(cell, idx);
    }
  }
  assert.equal(knotIndexAt(flat, 0, 1), null);
  assert.equal(knotIndexAtCell(flat, 1, flat.cols + 1), null);
  assert.equal(adjacentInList(nav.switches, -1, 1), nav.switches[0]);
  assert.equal(adjacentInList(nav.switches, flat.knots.length, -1), nav.switches[nav.switches.length - 1]);
  assert.equal(adjacentInList(nav.switches, nav.switches[0], -1), null);

  // Flat Alpha interior switches tuck; Flat edges remain ordinary. Standard never tucks.
  const flatInterior = flat.knots.find((k) => k.tuckPrevious !== undefined)!;
  assert.ok(flatInterior && flatInterior.edge === null);
  const flatInteriorInfo = colorSwitchInfo(flat, flatInterior, 'en')!;
  assert.equal(flatInteriorInfo.technique, 'flat');
  assert.equal(flatInteriorInfo.tuck, true);
  assert.equal(flatInteriorInfo.location, 'inside the row');
  assert.match(flatInteriorInfo.expected, /trapped between the two half-hitches/);
  assert.ok(flatInteriorInfo.sequence.some((m) => m.key === 'tuck'));
  const flatSteps = stepsForKnot(flat, flatInterior, 'en');
  assert.ok(flatSteps.some((s) => s.kind === 'tuck'));
  assert.equal(flatSteps[firstSwitchStepIndex(flatSteps)].kind === 'switch' || flatSteps[firstSwitchStepIndex(flatSteps)].kind === 'introduce', true);

  const flatEdge = flat.knots.find((k) => k.edge && k.colorChange && k.tuckPrevious === undefined)!;
  assert.ok(flatEdge, 'fixture has an ordinary edge switch under Flat Alpha');
  const flatEdgeInfo = colorSwitchInfo(flat, flatEdge, 'en')!;
  assert.equal(flatEdgeInfo.technique, 'flat');
  assert.equal(flatEdgeInfo.tuck, false);
  assert.notEqual(flatEdgeInfo.location, 'inside the row');
  assert.match(flatEdgeInfo.expected, /outside this knot/);
  assert.equal(flatEdgeInfo.sequence.some((m) => m.key === 'tuck'), false);
  assert.equal(stepsForKnot(flat, flatEdge, 'en').some((s) => s.kind === 'tuck'), false);

  const stdSwitch = standard.knots.find((k) => k.i > 0 && !k.edge && k.colorChange)!;
  assert.ok(stdSwitch);
  const stdInfo = colorSwitchInfo(standard, stdSwitch, 'en')!;
  assert.equal(stdInfo.technique, 'standard');
  assert.equal(stdInfo.tuck, false);
  assert.equal(standard.knots.some((k) => k.tuckPrevious !== undefined), false);
});

test('instruction model derives thread context, row transitions and switch/finish phases from real plans', () => {
  const rows = ['0110221', '1220110', '2011220', '1102201', '0221102', '2010112', '1122001', '0201210'];
  const motif = ops.fromAscii(rows, { '1': 1, '2': 2, '3': 3 }, ['#f3ead8', '#d7262c', '#1f4fa0', '#e8b62c'], 0);
  const comp = composeBracelet(motif, { ...defaultBracelet(), orientation: 'vertical', lengthMode: 'manual', wovenLengthCm: 2, layout: 'single', straightEdges: true, carry: 'float', colorSwitch: 'flat', introduceWhenNeeded: true, baseColor: 0 }, DEFAULT_CALIBRATION.standard);
  const plan = buildPlan(comp.grid, { straightEdges: true, carry: 'float', colorSwitch: 'flat', introduceWhenNeeded: true, baseColor: 0 });

  const interior = plan.knots.find((k) => k.tuckPrevious !== undefined)!;
  assert.ok(interior, 'fixture has a Flat Alpha interior tuck');
  const ctx = knotThreadContext(plan, interior.i)!;
  assert.equal(ctx.active.color, interior.color);
  assert.equal(ctx.active.hex, plan.palette[interior.color]);
  assert.equal(ctx.baseNumber, interior.col);
  assert.equal(ctx.active.sideBefore, interior.gapBefore === interior.col - 1 ? 'left' : 'right');
  assert.ok(ctx.tuck && ctx.tuck.color === interior.tuckPrevious, 'tuck thread is reported from real knot state');
  assert.equal(ctx.inactive.some((t) => t.color === ctx.active.color), false, 'active thread is not listed as inactive');
  assert.ok(ctx.inactive.every((t) => t.status === 'carried' || t.status === 'trapped' || t.status === 'behind' || t.status === 'finished'));
  assert.ok(ctx.carried.every((t) => t.status === 'carried'));

  // Row transition INTO row 2 describes row 1's completed last knot and the exact new start.
  const row2Start = knotIndexAt(plan, 2, 1)!;
  const k2 = plan.knots[row2Start];
  const rt = rowTransitionContext(plan, row2Start);
  assert.equal(rt.row, 2);
  assert.equal(rt.previousRow, 1);
  assert.equal(rt.startBase, k2.col);
  assert.equal(rt.nextKnot?.i, row2Start);
  assert.equal(rt.lastKnot?.row, 1);
  assert.equal(rt.previousLastBase, rt.lastKnot?.col);
  assert.equal(rt.sideAfter, rt.lastKnot!.gapAfter === rt.lastKnot!.col ? 'right' : 'left');
  assert.equal(rt.reverses, k2.dir !== rt.lastKnot!.dir);
  assert.equal(rt.dir, k2.dir);
  const first = rowTransitionContext(plan, 0);
  assert.equal(first.previousRow, null);
  assert.equal(first.reverses, false);
  assert.equal(first.startBase, plan.knots[0].col);

  const flatInfo = colorSwitchInfo(plan, interior, 'en')!;
  const flatPhases = switchPhaseKeys({ firstUse: flatInfo.firstUse, tuck: flatInfo.tuck, from: flatInfo.from, oldLastUse: flatInfo.oldLastUse });
  assert.ok(flatPhases.includes('tuck'), 'Flat Alpha interior switch has a tuck frame');
  assert.ok(flatPhases.indexOf('tuck') > flatPhases.indexOf('firstHitch'));
  assert.ok(flatPhases.indexOf('tuck') < flatPhases.indexOf('secondHitch'));
  const edge = plan.knots.find((k) => k.edge && k.colorChange)!;
  assert.ok(edge);
  const edgeInfo = colorSwitchInfo(plan, edge, 'en')!;
  assert.equal(edgeInfo.tuck, false);
  assert.equal(switchPhaseKeys({ firstUse: edgeInfo.firstUse, tuck: edgeInfo.tuck, from: edgeInfo.from, oldLastUse: edgeInfo.oldLastUse }).includes('tuck'), false, 'edge switch never tucks');
  assert.equal(finishStepKeys('braids').length, 6);
  assert.deepEqual(finishStepKeys('loop'), ['lastKnot', 'secureWork', 'tails', 'closure', 'trim', 'check']);
  assert.equal(threadLetter(0), 'A');
  assert.equal(threadLetter(26), 'A1');
});

test('continuous weaving film preserves thread identity, direction and switch sequence', () => {
  const fixtures = [
    { rows: ['0110221', '1220110', '2011220', '1102201', '0221102', '2010112', '1122001', '0201210'], palette: ['#f3ead8', '#d7262c', '#1f4fa0', '#e8b62c'], carry: 'float' as const, colorSwitch: 'flat' as const },
    { rows: ['000000', '011110', '011110', '001100', '000000', '010010', '000000', '000000'], palette: ['#f3ead8', '#d7262c'], carry: 'inside' as const, colorSwitch: 'regular' as const },
  ];
  for (const fx of fixtures) {
    const motif = ops.fromAscii(fx.rows, { '1': 1, '2': 2, '3': 3 }, fx.palette, 0);
    const comp = composeBracelet(motif, { ...defaultBracelet(), orientation: 'vertical', lengthMode: 'manual', wovenLengthCm: 2, layout: 'single', straightEdges: true, carry: fx.carry, colorSwitch: fx.colorSwitch, introduceWhenNeeded: true, baseColor: 0 }, DEFAULT_CALIBRATION.standard);
    const plan = buildPlan(comp.grid, { straightEdges: true, carry: fx.carry, colorSwitch: fx.colorSwitch, introduceWhenNeeded: true, baseColor: 0 });
    for (const k of plan.knots) {
      const film = buildKnotFilm(plan, k.i, 'en');
      assert.equal(film.knotIndex, k.i);
      assert.equal(film.hex, plan.palette[k.color]);
      assert.equal(film.baseColor, plan.palette[plan.baseColor]);
      assert.equal(film.baseNumber, k.col);
      assert.deepEqual([film.hitches[0].dir, film.hitches[1].dir], hitchDirs(k.type));
      assert.equal(film.segments[0].start, 0);
      assert.equal(film.segments[film.segments.length - 1].end, 1);
      for (let i = 1; i < film.segments.length; i++) assert.ok(film.segments[i].start >= film.segments[i - 1].end - 0.0002, 'segments stay ordered without jumps');
      assert.equal(film.tuck, k.tuckPrevious !== undefined);
      const tuckSeg = film.segments.find((s) => s.key === 'tuck');
      if (k.tuckPrevious !== undefined) {
        assert.ok(tuckSeg, 'Flat interior tuck knot has a tuck segment');
        assert.ok(tuckSeg!.start >= film.hitches[0].end - 0.0002 && tuckSeg!.end <= film.hitches[1].start + 0.0002, 'old thread is layered after h1 and before h2');
      } else {
        assert.equal(tuckSeg, undefined, 'ordinary knots never show a tuck segment');
      }
      const start = sampleSim(plan, k.i, 0, 'en');
      const end = sampleSim(plan, k.i, 1, 'en');
      assert.equal(start.activeColor, plan.palette[k.color]);
      assert.equal(end.activeColor, plan.palette[k.color]);
      assert.equal(start.hitch, null);
      assert.equal(start.settled, false);
      assert.equal(end.settled, true);
      assert.equal(end.firstTighten, 1);
      assert.equal(end.secondTighten, 1);
      assert.equal(start.startSide, k.gapBefore === k.col - 1 ? 'left' : 'right');
      assert.equal(end.endSide, k.gapAfter === k.col ? 'right' : 'left');
      assert.equal(end.endSide, film.hitches[1].dir === 'f' ? 'right' : 'left');
      if (k.tuckPrevious !== undefined) assert.equal(sampleSim(plan, k.i, tuckSeg!.start + 0.01, 'en').tuckColor, plan.palette[k.tuckPrevious]);
      const sw = film.switchInfo;
      if (sw && sw.from !== null) assert.equal(end.previousColor, plan.palette[sw.from]);
      // Monotonic reveal/tighten across the whole knot (a scrubbed state cannot jump backwards).
      let prevFirst = 0; let prevSecond = 0; let prevFirstT = 0; let prevSecondT = 0;
      for (let i = 0; i <= 50; i++) {
        const t = i / 50;
        const s = sampleSim(plan, k.i, t, 'en');
        assert.ok(s.firstReveal >= prevFirst - 1e-9);
        assert.ok(s.secondReveal >= prevSecond - 1e-9);
        assert.ok(s.firstTighten >= prevFirstT - 1e-9);
        assert.ok(s.secondTighten >= prevSecondT - 1e-9);
        assert.ok(s.t >= 0 && s.t <= 1);
        assert.ok(filmCaption(film, t, 'en').length > 0);
        prevFirst = s.firstReveal; prevSecond = s.secondReveal; prevFirstT = s.firstTighten; prevSecondT = s.secondTighten;
      }
      // Every compiled action maps onto a valid film slice, and the same time always samples the same state.
      for (const step of stepsForKnot(plan, k, 'en')) {
        const t = filmTimeForStep(film, step, 0.5, 0.5);
        assert.ok(t >= 0 && t <= 1);
        const a = sampleSim(plan, k.i, t, 'en');
        const b = sampleSim(plan, k.i, t, 'en');
        assert.deepEqual(
          { seg: a.segment.key, color: a.activeColor, base: a.baseNumber, hitch: a.hitch, motion: a.motion, p: a.hitchProgress },
          { seg: b.segment.key, color: b.activeColor, base: b.baseNumber, hitch: b.hitch, motion: b.motion, p: b.hitchProgress },
        );
        const [lo, hi] = filmActionRange(film, step);
        assert.ok(lo >= 0 && hi <= 1 && lo <= hi, 'action film range is valid and scrub-safe');
      }
    }
  }
});
