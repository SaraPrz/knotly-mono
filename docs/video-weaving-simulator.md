# Video-like interactive weaving simulator

Baseline for this pass: `405f360` (previous instructional redesign), branch `feat/v2-redesign`. `main` remains untouched at `d3982a2ea35293c92143c61080c29eec0e2e64e0`.

This pass replaces the coach's abstract diagram/phase-card presentation with a project-specific, continuous Canvas 2D workbench and a video-like player. Every state is sampled from the compiled `Plan` through one shared film model; the same renderer is reused by the project coach, Knot School, Alpha course, SwitchLab and lesson demos.

## 1. Approach audit and prototype comparison

Four rendering approaches were evaluated against the brief:

| Approach | Strengths | Problems for this task |
| --- | --- | --- |
| A. High-quality 2D continuous curves / depth / occlusion | Direct control of every thread segment and over/under layer; crisp detail on mobile; deterministic and testable; no 3D pipeline | Needs deliberate authoring of depth order, curves and fibre texture; cannot rely on real-time physics |
| B. Lightweight 2.5D threads / shadows / perspective | Same benefits as A plus believable lighting/contact shadows and soft camera feel at low cost | Still authored geometry; too much perspective can hurt top-down instructional readability |
| C. Procedural Three.js scene | Real 3D tubes, lights, shadows, DepthTest occlusion, camera depth | Measurably slower on the target mobile viewport, heavier bundle/GPU cost, tube-segment joins/overlap controls are harder to guarantee, and the wrist simulator already carries a lazy Three chunk for a different job |
| D. Hybrid workbench + close-up | Whole-workbench context plus a close-up of the same physical state; closest to a craft tutorial video | Requires one state model and camera transform shared by both scales |

Two standalone prototypes were built and compared before changing production code:

- `docs/simulator-prototypes/prototype-canvas2d.html` — Canvas 2D/2.5D overhead board with continuous forward half-hitch morph, multi-stroke cotton threads, fibre dashes, halos and contact shadows.
- `docs/simulator-prototypes/prototype-three.html` — Three.js orthographic table, procedural `TubeGeometry` base/working threads and shadow-mapped lights; the working tube is regenerated each frame.
- Fixed-phase captures: `docs/simulator-prototypes/{canvas2d,three}-frame-{1,2,3}.png` (t = 0.22, 0.48, 0.88).
- Measurements: `docs/simulator-prototypes/metrics.json`.

Prototype rAF loop over 2 s in headless Chromium at 430×900:

| Prototype | FPS | Median frame | p95 frame |
| --- | ---: | ---: | ---: |
| Canvas 2D/2.5D | 60.5 | 16.7 ms | 16.7 ms |
| Three.js procedural tubes | 23.0 | 50.0 ms | 50.1 ms |

Production simulator measurement (`scripts/test-simulator.mjs`, headless Chromium 390×844, 2× demo playback): **59.9 FPS**, median **16.7 ms**, p95 **16.7 ms** (132 frames over >2 s). The simulator adds no Three.js dependency or network work; the existing lazy Three.js wrist chunk (≈501 KB minified) is untouched.

**Selected: Canvas 2D/2.5D continuous curves with soft depth/shadows + hybrid workbench/close-up camera.** It gives the best combination of fibre/knot detail, deterministic layering for over/under/through, direct parametric loop control, 60 FPS mobile performance, small initial cost and offline reliability. It beats the previous diagram system because the working thread is one continuous drawn material that moves, loops, passes behind the base and tightens across a scrubbable timeline, instead of swapping between static phase pictures or arrows.

## 2. Continuous thread-state model

`src/core/weaving-sim.ts` is the single source of truth:

- `buildKnotFilm(plan, ki, lang)` compiles one knot into a normalized 0..1 timeline: `row` (when starting a later row), `approach`, `move-old`/`lift-old` (switch), `new-thread`, `prepare`, `h1-loop/through/tighten`, optional `tuck`, `h2-loop/through/tighten`, `settle`, `retire`. Durations are normalized so each half-hitch gets realistic screen time (≈6.2 s per full knot at 1×).
- `hitchDirs(type)` preserves `F/B/FB/BF` half-hitch order from the engine.
- `sampleSim(plan, ki, t, lang)` is pure and deterministic. It returns the active colour, base colour/number, previous/tuck colours, row/position/column, active hitch/motion/progress, independent first/second reveal and tighten values, knot settling progress, and start/end working-thread side. End side is checked against the compiled plan's `gapAfter` in `tests/engine.test.ts`.
- `filmTimeForStep`, `filmActionRange`, `phaseMarkersForStep` map the existing coach actions/half-hitch sub-phases onto the same film, so Next/Back, guided playback, Replay action, timeline markers and scrubbing always agree.
- `filmCaption` supplies the short synchronized phase label in English/Persian.

The model is **authored state-driven educational animation**, not a cloth/rope physics simulation. Thread identity, base number/colour, half-hitch order, tuck layer, row transition and final side come from the compiled plan; loops use explicit front/back control points and layer ordering rather than physical simulation. This is an honest limitation, not a hidden claim of physical validation.

## 3. Workbench renderer

`src/ui/sim/renderWorkbench.ts` draws the overhead workbench, with a cached static layer keyed by knot/view/size/DPR/palette/plan hash/all-done/camera:

- Neutral warm table with subtle grid, cutting board/clipboard and masking tape across the tops of all base strings.
- All base strings from the real plan, numbered tags, active-base highlight.
- Completed woven section growing from the current row's top; only `ki`-completed knots are shown (`allDone` only for final wearable views). Future knots never appear finished.
- The actual working thread(s): active colour, previous working thread moved behind/out or lifted for a Flat Alpha tuck, newly introduced tail/float path, inactive/trapped/carried threads, loose tail and the current row-turn connector. Thread identity/colour comes from the plan palette.
- Cotton/embroidery rendering: thick halo underlay for light/contrast threads, base stroke, sheen/fibre dash strokes, soft offset contact shadow; satin knot beads with wrap ridges and highlights.
- One continuous variable-geometry half-hitch path anchored to the active base: the loop grows from the entry tail, wraps over the base (front), passes behind the base and through the loop, then tightens; the second half-hitch repeats and settles as a bead. Front/back path flags let the base occlude the back portion.
- Back view flips the workbench to the reverse side (carried/floating threads, back of completed knots, trapped tails, base ends) while preserving the same knot, row, column, film time and phase.

`src/ui/WeavingSimulator.tsx` wraps the renderer with ResizeObserver, DPR capped at 1.6, camera smoothing (snaps for `prefers-reduced-motion`), pointer drag pan, and controls for **Benches/Close-up**, zoom ±, reset, and **Front/Back**. The camera is deterministic: close-up focuses the active base/knot; workbench fits the whole plan; zoom/pan are user-controlled and never auto-jump.

## 4. Coach theater and playback

`src/ui/Weave.tsx` now orders the main screen as:

1. compact location line (`Row · Knot · direction · base · colour`, knot type/orientation),
2. large simulator with caption, full-knot timeline scrub slider, meaningful markers (Approach, Loop, Through, Tighten, optional Tuck, Loop 2, Tighten 2, Settle), transport and half-hitch action phase chips,
3. one short synchronized instruction (`coach-action`) plus compact HOLD/MOVE reference,
4. compact result/next summary, explicit `Back` / `Done, next step` controls,
5. secondary controls and switch card/overview/jump/troubleshooting details below.

Playback:

- **Weaving mode**: Play plays the current action and pauses at its checkpoint; Replay action replays that action; Replay knot plays the whole knot; Pause freezes the exact film position and Play resumes from it. Playback never advances or saves real weaving progress.
- **Preview / Practice mode**: Play runs a continuous demonstration through knots (full pattern or **Demo: this row**), auto-advancing preview state only (never saved progress). Jumping/scrubbing reconstructs the requested knot state directly without simulating prior knots one by one.
- Speeds: `0.25× / 0.5× / 1× / 1.5× / 2×`; changing speed changes the actual film rate (tested).
- Timeline scrubbing: dragging or clicking markers backwards/forwards samples the same pure film model; scrubbed state is isolated from saved progress, and leaving preview/returning/reloading restores the exact saved knot/action/half-hitch state (tested).
- Navigation: existing row/knot/Next colour/event-map jumps, continuous Next/Back through actions and half-hitches, compact/fast level, and finishing preview remain intact.

## 5. Colour changes, row transitions and finishing

- **Standard Alpha**: old working thread moves behind the work and out of the new knot path; the new/returning thread approaches, then ties both half-hitches. No tuck segment or marker exists on Standard switches.
- **Flat Alpha interior**: old thread is lifted toward the top, first half-hitch is tied with the new thread, old thread is laid across the first half-hitch (tuck segment), second half-hitch traps it behind; back view shows the trapped old thread. Segment order is asserted in unit tests and maps to the SwitchLab phase buttons.
- **Flat Alpha edge** and **ordinary edge**: same ordinary move-old/outside path; never tucks. This follows the existing BraceletBook tutorial 106 mapping (Flat Alpha 2.0 / tutorial 170's different sandwich sequence is not implemented).
- **Reuse-existing colour**: old working thread is moved behind/out; the already-active colour ties the knot without a new tail.
- **Row transitions**: the first knot of a later row includes a `move-to-row` segment; captions/instruction describe bringing the working thread to the start base, while the workbench keeps the completed rows and flips the row direction rather than resetting the scene.
- **Finishing player** (`src/ui/FinishingPlayer.tsx`, embedded in `FinishingGuide`): continues from the actual woven band (plan/grid colours, base ends, working tails), covers last-knot settle, snugging edge knots without cutting, hiding working tails under 3–4 knots at the back, closure creation for braids / loop+tie / sliding knot with closure-specific tie length, trimming only loose closure/excess tails (never premature cutting of needed threads), and a finished wearable check highlight. Play runs the whole finishing film; selecting a stage replays that stage continuously; scrub is available.

## 6. Preparation and Academy reuse

- `PreparationPlayer` (`src/ui/PreparationPlayer.tsx`) replaces the static setup slideshow with continuous Canvas phases: real material bundles/lengths from `Measurements`, measuring, cutting, arranging/numbering base strings with base 1 on the physical left, closure allowance, taping all base strings, introducing the first working thread with tail, and the first half-hitch settling into knot 1. It is wired into `PreparationGuide` (project Prepare stage and Alpha course module 2 steps) and the Academy `prep` lesson.
- Shared simulator reuse:
  - Knot School uses `TechniqueDemo` with a practice plan compiled by the same engine; selecting a half-hitch/motion/view replays the corresponding film segment.
  - Alpha course first-row step uses `TechniqueDemo` on the real course plan; row-direction step uses a real 8-row practice plan with a `move-to-row` segment.
  - `diagrams.tsx` `KnotDemo` uses the same simulator (F/B/FB/BF).
  - SwitchLab (`src/learn/SwitchLab.tsx`) renders `WeavingSimulator` on the shared real lab plan; Flat interior phase 0–3 map to lift-old / first-hitch / tuck / finished checkpoints on the continuous timeline; Play/Replay/scrub/front/back are available; Standard/edge modes use the same workbench and explain why they do not tuck.
  - Finishing lesson practice uses `FinishingGuide` + `FinishingPlayer`.
  - Lesson practice plans are in `src/learn/simPlans.ts` (compiled via `buildBracelet`, never hand-drawn).

## 7. Visual acceptance evidence (actual app)

All 12 recordings are viewport screen recordings of the production build (`dist`) at 430×932 with real saved project documents compiled by the app engine: Project A (Standard Alpha two-colour), Project B (multicolour Flat Alpha with interior tuck and ordinary edge), plus manually edited Project C in the automated test. Recordings were reviewed through 6-frame contact sheets (`docs/simulator/review-sheets/`) and inspected for navigation errors, blank states, wrong colours/directions and clipped UI.

| # | Recording | What it shows |
| --- | --- | --- |
| 1 | [01-thread-preparation-setup.webm](videos/01-thread-preparation-setup.webm) | Full preparation film (materials → measure → cut → arrange → allowance → tape → introduce → first knot) transitioning to the coach |
| 2 | [02-first-knot-continuous.webm](videos/02-first-knot-continuous.webm) | Complete first knot, one continuous film from approach through both half-hitches to settle/ready |
| 3 | [03-several-consecutive-knots.webm](videos/03-several-consecutive-knots.webm) | Preview demonstration playing continuously into following knots |
| 4 | [04-complete-first-row.webm](videos/04-complete-first-row.webm) | 2× demonstration completing row 1, advancing into row 2, finishing on workbench view |
| 5 | [05-row-reversal.webm](videos/05-row-reversal.webm) | Row 2 start: workbench continues, working thread carried to start base with row-turn caption |
| 6 | [06-standard-alpha-colour-change.webm](videos/06-standard-alpha-colour-change.webm) | Standard Alpha ordinary switch on real event: old thread moved behind/out, new thread ties both hitches |
| 7 | [07-flat-alpha-interior-colour-change.webm](videos/07-flat-alpha-interior-colour-change.webm) | Flat Alpha interior switch, including lift → h1 → tuck → h2 and back-view trapped old thread |
| 8 | [08-flat-alpha-edge-colour-change.webm](videos/08-flat-alpha-edge-colour-change.webm) | Flat Alpha edge switch stays ordinary (no tuck) |
| 9 | [09-reusing-existing-colour.webm](videos/09-reusing-existing-colour.webm) | Reuse existing working colour; old thread moved behind/out without new tail |
| 10 | [10-scrubbing-backwards-and-replay.webm](videos/10-scrubbing-backwards-and-replay.webm) | Scrubbing timeline markers backwards then replaying an action movement |
| 11 | [11-jump-later-and-continue.webm](videos/11-jump-later-and-continue.webm) | Jump to row 5 knot 2, then Play continues into the next knot |
| 12 | [12-finishing-bracelet.webm](videos/12-finishing-bracelet.webm) | Full loop-closure finishing film: last knot, edge secure, tail hiding, closure braid, trim check, finished wearable |

Before/after still comparisons:

- [Before (405f360): static diagram + cards](instructional/after-coach-first-knot.png) vs [After: Canvas workbench + timeline](stills/coach-initial.png)
- [Before: fixed switch diagram frames](instructional/after-switch-standard.png) vs [After: continuous switch knot](stills/standard-switch.png)
- Side-by-side montages: `stills/before-after-first-knot.png`, `stills/before-after-switch.png`.
- Previous demonstration videos remain in `docs/instructional/` (baseline 405f360).
- Additional stills: `stills/coach-back.png`, `stills/coach-workbench.png`, `stills/row-reversal.png`, `stills/flat-tuck-back.png`, `stills/setup-arrange.png`, `stills/finishing-loop.png`, `stills/manual-edited.png`, `stills/fa-dark.png`, `stills/responsive-{320,390,430,1024}.png`, `stills/lesson-{knot-school,switch-lab}.png`.

### Learn-by-watching (text-hidden inspection)

To check that text supports rather than compensates for the animation, UI/text was temporarily hidden and frames were captured across the full knot film for (a) a contrasting red working thread on Standard Alpha and (b) a Flat Alpha interior switch viewed from the back: `docs/simulator/text-hidden/std-red-sheet.png` and `flat-tuck-sheet.png`.

Observed: for a contrasting thread the sequence reads as thread approaching, forming a loop over/around the base, pulling tight, repeating, settling, and the tail dropping to the final side; the Flat Alpha back view shows the old thread laid across and trapped between the two half-hitches. For same-colour working/base threads, the loop geometry, sheen and halo keep the thread visible but comprehension is noticeably weaker without text or colour contrast — this remains a limitation, and text/audio-free communication of every micro-motion is not claimed. No beginner comprehension study was run; this is a frame-level visual inspection and structural check only.

## 8. Testing

Added `scripts/test-simulator.mjs` (browser, production build) and a unit test in `tests/engine.test.ts`. Covered:

- pure film continuity, segment ordering, tuck ordering, thread identity, start/end side against the plan, reveal/tighten monotonicity, action range validity — for every knot of two Standard/Flat fixtures;
- real Canvas pixels non-empty/Palette-accurate, workbench/close-up/back consistency, camera/zoom/reset state preservation;
- timeline marker/range scrubbing forward and backwards reconstructs identical state; saved progress untouched;
- Play/Pause/resume, Replay action/knot, all five speeds and measurable rate difference, guided playback stopping at checkpoint with no auto progress;
- preview demo advancing continuously across knots, row scope toggle, jumping later and continuing, row-start `move-to-row`, exact restore on return/reload;
- Standard switch (no tuck), Flat interior tuck + back view, Flat edge ordinary, reuse colour, closing events;
- preparation phase mapping/play/scrub/stage reset and finishing 6 phases/closure-specific player/Replay;
- Academy reuse of Canvas simulator, SwitchLab phase mapping, prep and finishing players;
- manually edited pattern colour fidelity;
- Persian RTL dark mode identical physical row/column/phase/film time and neutral surface;
- reduced motion still renders/scrubs;
- 320/390/430/1024 layouts without horizontal clipping, animation occupying a large share of mobile viewport;
- production performance measurement and offline service-worker reload rendering;
- existing regression suites updated for the new hierarchy while preserving navigation, progress isolation, RTL, dark, offline, creation/editor/voice-removal coverage.

## 9. Known limitations

- No real bracelet was woven from these instructions during this pass; physical knot size/tension/thread behaviour and beginner followability are not physically validated.
- The animation is authored parametric geometry sampled from the compiled plan, not a full rope/cloth simulation. Extreme patterns/very small pixel art still depend on the engine and renderer scale; 320 px close-up may crop distant rows (workbench camera exists for context).
- Same-colour base/working threads on the background rows are visible mainly through outline/shadow/sheen; text and timeline still carry part of the micro-motion guidance.
- Canvas 2D output is resolution-capped at DPR 1.6 for mobile memory/battery; occasional frame drops under heavy CPU load are possible. Measured headless desktop Chromium performance is reported above; low-end phone battery/memory was not profiled on physical hardware.
- Finishing animations show closure methods schematically; exact braid appearance depends on real thread and tension.
