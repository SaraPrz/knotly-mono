# Weaving simulator visual & motion polish

Accepted functional baseline: `bbd01cf` (`1.0.0-c29d666d49`) on `feat/v2-redesign`. This pass is a craftsmanship/visual refinement milestone only: the compiled plan engine, weaving mechanics, navigation, progress isolation, playback semantics, image conversion, width constraints, materials calculations, editor, 3D wrist simulator, saved projects, offline PWA and EN/FA support are unchanged.

## 1. Visual direction and renderer refinement

The Canvas 2D/2.5D workbench remains the renderer (no Three.js migration). The shared drawing code in `src/ui/sim/renderWorkbench.ts` was refined so the coach, preparation, finishing and Academy lessons all change together.

### Completed woven band
- Replaced isolated rounded "beads" with dense interlocking `drawWovenKnot` cells that fill the compiled grid pitch with slight overlap and a continuous woven substrate underneath. The band now reads as one cloth surface while preserving every knot's exact plan colour and the calibrated grid positions.
- Knots have soft matte cotton shading, restrained folds, fine parallel floss strands, twisted ply marks and deterministic per-knot fibre/tension variation instead of hard striped/glossy ridges.
- Outer columns receive subtle edge binding cords and the growing top/bottom band edges get soft binding seams; full-row bounds remain straight and consistent.
- Reverse view renders a distinct back surface: muted weave, cross-floats/carried threads, and visible base-string ends above/below the band instead of the front pattern overlaid with base strings.
- Active knot settlement blends into the same cell geometry/appearance used by the completed band (no bead-to-block pop when advancing to the next knot).
- Finished-bracelet view in `FinishingPlayer` uses the same wider continuous-band language (substrate, selvedge binding, muted backside with floats).

### Thread rendering
- Working, base, old/tucked and tail threads now use consistent physical weights (base ≈ 8.7, working ≈ 9.4–10 world units; prep base 8.2/working 7.8–8.9; finishing base/working comparable) instead of the old heavy working ropes.
- `strokePath` now draws matte embroidery cotton: soft canvas blur contact shadow, restrained contrast halo, matte body, low-contrast lower-edge shading, two dry twisted-ply/fibre dash passes and only a very soft top sheen (removed the glossy white/metallic rim).
- Loose tails use longer natural S-curves and a small resting curl; old threads moved aside stay thread-coloured (not grey), with softer shadow and no plastic edge.
- Colour fidelity comes from the project palette; shading is derived only from lightness/darkening, never hue substitution.

### Craft workbench
- Background moved from graph-paper grid to an oatmeal linen craft mat with subtle irregular weave, soft window daylight from upper-left and gentle vignette.
- Work board is warm beech/maple wood with organic long grain, soft cathedral arcs, fine speckle, bevel highlight/edge shadow.
- Anchoring: brushed-steel clip with screws/highlight and translucent washi/masking tape with torn ends, diagonal fibres and a top highlight.
- Preparation materials/measure/cut sit on a calm linen cutting mat with stitched border and fine ruler; arrange/secure/introduce use the same wood board, clip and tape.
- Base-number tags are refined paper/terracotta beads with consistent active styling; the active base string is brightened slightly and sits over a narrow warm highlight column instead of tinting a wide board band.

### Close-up camera and active-thread guidance
- Close-up reduced from ~5.7 columns × 4.15 rows to ~4.55 columns × 3.25 rows with a higher scale cap, so the loop and working end are noticeably larger on phones while 3+ neighbouring bases/rows still provide context.
- Active base string has a warm column highlight, a slightly brighter/thicker string, and a terracotta base-number pin above the loop in close-up; the active thread tip carries a subtle working-end dot.
- **Highlight working thread** (`sim-highlight`, default on): when working-thread and base colour distance is small (e.g., cream on cream background rows), active thread strokes receive a tasteful warm ivory glow. It can be toggled from the canvas tools; the button state is exposed as `data-highlight`/`aria-pressed`.
- Camera tools remain deterministic: Bench/Close-up, zoom ±, reset, Front/Back, plus Highlight and full-screen. Camera smoothing snaps under reduced motion.

## 2. Animation and motion refinement

The continuous film model in `src/core/weaving-sim.ts` is unchanged in semantics. Renderer improvements:

- **Approaching the next base**: the working-thread connector now grows from the previous knot to the new base during the `approach` segment with a moving working-end dot, instead of appearing fully formed at a new base. For loose tails (first use/switch/row start), the thread enters from just below the visible frame and rises to the base with its tip; the working tag appears once the tail reaches its rest spot, avoiding floating labels.
- **Form loop / pass through / tighten**: reveal/tightening use smoothstep easing for path growth and contraction; tightening is easier to follow at the larger close-up; front/back layering and base occlusion remain untouched.
- **Settling**: the active knot scales gently (0.90→1.0) into the exact completed-band cell instead of a separate bead pop.
- **Moving to next base / row reversal**: connectors grow continuously across the workbench; row-turn connectors route around the edge and into the first base of the new row. The camera glides to the next base with damping.
- **Colour switches**: old/outgoing thread placement is rendered as a real coloured thread (aside, or lifted/across/trapped in Flat Alpha) with the existing correct ordering relative to half-hitches; no new decorative motion was added.
- Added a short 16-frame motion review sheet across one full contrasting knot: `docs/simulator-polish/review-sheets/first-knot-16-frame-motion.jpg`.

## 3. Video-player-inspired UI

`src/ui/Weave.tsx` + `src/guided.css`:

- Larger player frame on mobile (38–40vh, ~319px at 390px wide; ~488px whole theater including console) and desktop (up to 540px); the active action remains visible in the first viewport, including 320×680 where the compact console keeps the synchronized sentence readable above the bottom bar.
- Refined single console deck: live phase caption with accent indicator, custom progress-filled timeline track + thumb, active phase pill, clearer marker row, circular replay/play controls with a larger terracotta Play/Pause button, pill chips, speed select grouped at the end, demo scope only in preview.
- **Full-screen / expanded view** (`sim-expand`, `⤢`): turns the theater into a full-viewport player with the workbench filling the screen and the same caption/timeline/playback console docked at the bottom; Esc or the toggle exits and restores page scrolling. Same physical film state is retained.
- Instruction card reduced to one synchronized sentence + a quiet inline HOLD/MOVE reference row (no nested boxes), synchronized action text de-duplicated (e.g., no more "Ready for the next base — Ready for the next base."). Result/next is a slim supporting strip; switch/troubleshoot/overview stay below as secondary detail.
- Tools are compact translucent craft pills; badge and tools no longer overlap at 390px; 320px wraps cleanly to two rows.
- Mobile hierarchy preserved: location line → visualization → player console → short instruction → explicit Back/Next → secondary controls. Advanced navigation, jump sheet, next colour, level toggle, pattern overview, switch card, troubleshooting and suggestions remain reachable.
- Shared lesson/switch-lab simulators inherit the new surfaces, close-up camera and Highlight tool; prep/finishing canvases get matching rounded frames, controls and custom scrubber track.

## 4. Preparation, finishing and Academy continuity

- **PreparationPlayer**: linen cutting mat + ruler under materials/measure/cut; wood board with clip/tape for arrange/allowance/secure/introduce/knot; consistent thread widths; fixed stray string artifact in the secure phase and moved labels below base number tags so all numbers stay readable; first knot uses the shared dense woven cell; soft active-thread glow for similar colours.
- **FinishingPlayer**: wider, denser woven band with selvedge binding, muted reverse side with travelling floats, more legible closure tie lengths/roots/loop/braid, and finished-wearable highlight sized to the wider band.
- **Academy**: Knot School, `KnotDemo`, Alpha course row demos, SwitchLab, prep lesson and finishing practice all reuse the same renderer/players; no separate visual system was introduced.

## 5. Visual acceptance evidence

All recordings are production-build viewport recordings of the real saved project patterns. The nine before/after pairs were recorded with matching viewports and interactions.

- Before recordings: `docs/simulator-polish/before/*.webm`
- After recordings: `docs/simulator-polish/after/*.webm`
- Paired 3-frame visual comparisons (before top / after bottom): `docs/simulator-polish/comparisons/*.jpg`
  1. `first-knot.jpg`
  2. `several-consecutive-knots.jpg`
  3. `completed-rows.jpg`
  4. `standard-alpha-colour-change.jpg`
  5. `flat-alpha-colour-change.jpg`
  6. `preparation.jpg`
  7. `finishing.jpg`
  8. `fa-dark-mode.jpg`
  9. `mobile-closeup.jpg`
- 6-frame review sheets across every recording: `docs/simulator-polish/review-sheets/*-{before,after}.jpg`
- After-only high-resolution stills: `docs/simulator-polish/after/stills/` (`coach-first-knot.png`, `coach-loop.png`, `coach-loop-canvas.png`, `dense-band-closeup.png`, `workbench-completed.png`, `expanded-player.png`, `flat-tuck-back.png`, `preparation-arrange.png`, `preparation-first-knot.png`, `finishing-closure.png`, `finishing-wearable.png`, `fa-dark.png`, `lesson-knot-school.png`, `lesson-switch-lab.png`).

Manual inspection of the recordings/frames (not only stills) confirmed:

- first knot: thread enters from below, rises to base, forms the loop around the highlighted base, tightens both half-hitches, settles into the same dense band cell and exits the tail naturally;
- consecutive knots/rows: no thread teleport at knot changes; connector grows from the previous knot; camera pans smoothly; dense row fills without base-string bleed;
- Standard/Flat/edge switches: old-thread placement stays readable; Flat interior back view shows the trapped old thread between half-hitches with distinct muted woven back/floats;
- preparation/finishing: real colour/count/length labels, all base numbers readable during setup, closure/tie-length context retained, only loose tails trimmed;
- Persian dark mode: warm craft canvas stays legible against dark player UI, RTL layout/controls mirror cleanly and physical base numbers/columns are unchanged;
- mobile 320/390/430 and desktop 1024: no horizontal overflow, tools/badge do not overlap, current action remains visible without scrolling past cards.

The animation remains the accepted authored parametric geometry driven by the compiled plan; no physical bracelet was woven and beginner comprehension is not claimed from automated tests.

## 6. Performance and bundle

- Production simulator (`scripts/test-simulator.mjs`, headless Chromium 390×844, 2× demo): **59.9 FPS**, median **16.7 ms**, p95 **16.7 ms** — unchanged from baseline despite denser band drawing (static layer caching absorbs band cost; 131 frames over >2 s).
- Prototype comparison numbers from the prior milestone remain recorded in `docs/simulator-prototypes/metrics.json` (Canvas 60.5 FPS / 16.7 ms vs Three.js 23 FPS / 50 ms).
- Build output: `dist` 3.1 MB; main JS 1,184,743 bytes vs 1,172,132 baseline (+12.6 KB, ~1.1%); CSS 223,359 bytes vs 210,569 (+12.8 KB). No new dependency or GPU/Three.js cost.
- Low-end physical-phone battery/memory profiling was not available; headless desktop timing only.

## 7. Regression tests

All run locally on the final build:

- `npm run typecheck` — pass
- `npm run build` — pass (`1.0.0-e5b1b63d46`)
- `npm test` — 36/36 pass
- `node scripts/pattern-audit.mjs` — 55/55 rows
- `test-browser.mjs` — pass
- `test-features.mjs` — pass
- `test-editor.mjs` — pass
- `test-usability.mjs` — pass
- `test-coach.mjs` — pass
- `test-coach-continuous.mjs` — pass (63 standard / 100 Flat steps)
- `test-voice-removed.mjs` — pass
- `test-instructional.mjs` — pass (Projects A/B/C/contrast, RTL dark, offline)
- `test-simulator.mjs` — pass, now also asserting the Highlight toggle visibly changes similar-colour thread rendering and that full-screen/expanded mode preserves film state, exposes timeline, locks page scroll and exits with Esc; manual-edited Project C colour check now jumps to knot 16 where green band cells are actually completed (the stable plan includes leading background rows).

## 8. Remaining limitations

- The woven band is an illustrated/stylised cotton surface, not a photoreal scan or cloth simulation; knot cells remain recognisably geometric at extreme close-up.
- Over/under relationships and tightening are authored from plan state; they are not physically simulated. No bracelet has been physically woven to validate appearance or tension.
- Same-colour working/base threads (e.g., background rows) still depend on outline, shading, the optional Highlight toggle and text/timeline; contrast remains lower than for contrasting colours.
- Expanded view covers the rest of the app until closed with the toggle/Esc (intentional video-player behaviour); no separate PiP or landscape lock was added.
- Dark mode keeps the workbench canvas light by design (neutral craft surface), with dark UI around it; verified by automated contrast/layout tests and manual screenshots, not by a formal accessibility audit.
- Finishing closures are schematics derived from the chosen closure method and spec; real braid/knot tightness depends on the maker's thread and tension.
