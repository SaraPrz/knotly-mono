# Knotly — Friendship Bracelet Designer & Generator

Offline-first PWA: import an image → convert to a Flat Alpha pattern → edit → customise the bracelet → get the thread list, printable PDF and a knot-by-knot weaving assistant. English + Persian (فارسی, RTL).

## Run locally

Build the app, then serve `dist/` over HTTP (service workers do not run from `file://`):

```bash
cd knotly
npm ci
npm run build
node scripts/serve.mjs dist 5173      # or: npx serve dist   /   python3 -m http.server -d dist 5173
```

Open http://localhost:5173. On Android, deploy `dist/` to any HTTPS static host (GitHub Pages, Netlify, Cloudflare Pages…), open it in Chrome and choose **Install app / Add to Home screen**. After the first load it works fully offline.

## Build from source

```bash
npm ci
npm test          # engine tests (node:test), validates >10,000 knots across modes
npm run typecheck # strict type check of src/core and the full app
npm run build     # -> dist/ (bundle, index.html, versioned sw.js precache)
npm run serve
npm run benchmark # -> .test/bench/results.json + comparison.html (needs .browser-tools Playwright)
node scripts/strategy-benchmark.mjs # -> 5–20 string Closest/Simplified/Easy report in .test/strategy-bench/
node scripts/holdout.mjs # -> independent licensed holdout report in .test/holdout/
node scripts/test-coach-continuous.mjs # coach continuous Next/Back after jumps (Standard + Flat Alpha + fast)
node scripts/record-coach-video.mjs    # writes docs/coach/continuous-navigation.webm
node scripts/test-voice-removed.mjs    # legacy voice flag stripped; no speech synthesis/voice controls
node scripts/test-usability.mjs        # full beginner journey + mobile layout checks
node scripts/test-instructional.mjs    # Projects A/B/C, setup, live views, switches, modes, finishing, RTL/dark, offline
node scripts/capture-instructional-evidence.mjs # before/after screenshots + evidence (docs/instructional/)
node scripts/record-instructional-videos.mjs    # short demonstration videos (docs/instructional/)
```

Requires Node 18+. Bumping `version` in `package.json` changes the service-worker cache name; installed apps show an "update ready" bar.

## Architecture

```
src/core/        framework-free TypeScript (reusable in an Android/Capacitor shell)
  types.ts       data model shared by everything
  imageproc.ts   framing (crop/rotate/zoom/pan), brightness/contrast/saturation, border-flood
                 background removal, unsharp mask, k-means++ in OKLab, saliency-weighted
                 per-knot sampling, threshold mode, despeckle, outline, thread-colour snapping
  source-profile.ts bounded source inspection: transparency, dominant contrast background,
                 foreground colour-count estimate (ignores anti-aliased edge blends)
  source-details.ts independent source-only hole/mark detection and uncertainty; never reads
                 a generated pattern, so width counts cannot be circular
  topology.ts    source-supported holes, interior marks and thin protrusions; feature-locked
                 candidate grids with enclosure checks
  narrow-strategies.ts Closest/Simplified/Easy narrow-width strategies, feature
                 protection and explicit conflict reporting
  detail-check.ts width detail comparison and recommendation; feature/silhouette metrics
  candidates.ts  candidate generation, topology/feature ranking and fallbacks to the old engine
  compose.ts     motif (art space) -> full weaving grid (orientation, centred / repeating, length)
  bracelet-spec.ts one physical specification: width, length, motif/background, closure, threads
  wrist-geometry.ts superellipse wrist section, circumference solve, ease, closure fit states
  wrist-scene.ts camera/projection maths and the 2D measured-section reference
  hand-view.ts  pure 3D reference-hand camera framing (wrist + zoom only)
  assets/hand-mesh.json reduced MakeHuman CC0 hm08 hand/forearm mesh (see HAND_MESH_LICENSE.md)
  ui/WristScene3D.tsx lazy Three.js PBR anatomical hand + mesh-profiled band (WebGL, offline chunk)
  engine.ts      deterministic Flat Alpha engine + independent validator
  calc.ts        dimensions, thread lengths, difficulty, time, sample calibration
  instructions.ts one-physical-action-at-a-time steps (EN/FA), row summaries
  render.ts      procedural knot renderer (front/back, flat/wrist, braided ends, closures)
  exports.ts     PNG pattern sheet, A4 PDF (pdf-lib, pages rasterised so Persian renders), JSON
  gridops.ts     editor operations;  storage.ts IndexedDB;  library.ts built-in patterns
src/ui/          React UI (home, create, editor, project, weaving assistant, library, settings)
src/learn/       seven-category learning academy, independent 7-module Alpha course
                 (AlphaCourse.tsx), lessons + SVG/animated diagrams
```

The physical model, dimension definitions, 1:1/print assumptions and colour-switch technique mapping are documented in `docs/fit-and-dimensions.md`. The product information architecture, before/after UX audit, five-step creation journey and usability measurements are documented in `docs/ux-redesign.md` with screenshots in `docs/ux/`. The accuracy/usability refinement passes, the follow-up anatomical wrist-offset profile/dark-mode tokens/simulator refinement, the guided craft implementation (Concept A journey, project stages, direct/custom width selection, simulator width comparison with source/manual-edit preservation) and the focused premium refinement pass (immutable edited-master resizing, visual hierarchy, compact setup/materials/review, interactive SwitchLab lessons and larger coach demonstration) are documented in `docs/refinement-pass.md`; the shared hand geometry and simulator contract are in `docs/hand-simulator.md`. The shape-aware narrow-width generation, hard physical width constraint, four same-width interpretations, sizing/materials planner and calibrated-sample guidance are documented in `docs/narrow-width-and-sizing.md`. The follow-up quality pass (subject-focused palette recovery, enclosed pale-fill preservation, symmetric eye relocation, outline-retention gate, editor repair/symmetry tools and plan-derived navigable weaving coach with Weaving vs Preview modes), plus the coach continuous-navigation regression fix, video evidence and evidence-based narrow-width symmetry/palette follow-up are documented in `docs/narrow-width-quality-and-coach.md`, with same-width before/after images in `docs/narrow-width/` and the navigation recording in `docs/coach/continuous-navigation.webm`. The next pass — voice narration removal, smarter subject cropping/orientation/placement, quality-ranked recommendations without forced distinctiveness, editor reference overlays, and beginner usability simplification (Design/Size/Review/Prepare/Start, visual setup guide, action-first coach with Next colour) — is documented in `docs/simplification-and-conversion-pass.md`, with mobile before/after screenshots in `docs/usability/` and baseline comparisons in `docs/narrow-width/compare-dd7f2cb-*.png`. The interactive weaving experience and learning redesign (project-specific 4-step preparation, always-visible full-pattern overview and local bracelet view, physically phased knot/row/colour-switch visuals with front/back, Beginner and Compact coach levels, closure-specific finishing guide, shared neutral-paper instructional system across the Academy, contextual project return links) is documented in `docs/interactive-weaving-experience.md`, with baseline `ada21cd` and after screenshots plus demonstration videos in `docs/instructional/`.

### Weaving model (engine.ts)

* Base strings hang straight; base string 1 is the leftmost as you face the work. Row 1 is at the top.
* Odd rows travel → with forward knots (F), even rows ← with backward knots (B). Every knot is tied by the leading string of that pixel's colour, so the colour shows.
* Straight edges (Flat Alpha): BF on the leftmost and FB on the rightmost base string; at every row turn the edge knot is tied twice in a row on the same base string.
* The engine tracks the gap each leading string sits in and simulates each half-hitch (a forward half-hitch needs the string on the left and leaves it on the right; backward is the mirror). The validator re-derives all rules independently: W knots per row, each base string once, correct direction and knot type, colour = pixel, physical continuity, turns.
* Inactive strings: **carry inside** (held with the base string, enclosed by each knot; clean back) or **float behind** (hang at the back, brought across when needed; float lengths reported).

## Android APK later

`src/core` has no DOM-framework dependency. Two straightforward paths:
1. **Trusted Web Activity** (Bubblewrap / PWABuilder) wrapping the hosted PWA.
2. **Capacitor**: `npm i @capacitor/core @capacitor/cli @capacitor/android`, `npx cap init Knotly app.knotly --web-dir=dist`, `npx cap add android`, `npm run build && npx cap sync && npx cap open android`.

## What is verified vs. not

Verified automatically: engine rules on 60 random grids × 8 modes and all built-in patterns; image pipeline on 5 images (JPEG, transparent PNG, WebP, text PNG, high-detail PNG) × 2 orientations × 4 widths × 4 colour counts (160 cases); the same conversion benchmark in `docs/conversion-benchmark.md` with committed synthetic fixtures and before/after PNGs; an independent, licensed five-image holdout (`tests/holdout/`, run with `node scripts/holdout.mjs`) that was not used for tuning; source-only width detail counts and width-preview/result signature equality; interactive wrist width cards that regenerate the real pattern at each width, keep the wrist fixed, and separate temporary preview from an explicit apply; one physical bracelet specification shared by Size, Review, materials, PDF and the simulator; wrist-section geometry at 14/16/18/20/22/24 cm with honest short/ok/long fit states; camera and projected-wrist invariance across 1.5–4.8 cm bands; pure 3D hand-framing invariance and a lazy-loaded Three.js PBR preview using a CC0 MakeHuman anatomical hand/forearm mesh with a smooth radial-offset anatomical wrist profile (hand/finger lengths, pose and camera unchanged; wrist thickness and forearm/palm taper adapt so the deformed wrist hull perimeter matches the requested circumference), with a mesh-profiled band verified against hidden-hand/band clipping, front/side/underside views, drag/zoom, skin tones, closure ties, optional technical disclosure for the measured cross-section, semantic light/dark fit-state tokens with audited contrast across EN/FA and ok/short/long, bidi-isolated measurements in RTL, pixel-level hand invariance across width changes, and a functional Canvas2D anatomical fallback when WebGL fails (verified with WebGL disabled); three genuinely different narrow-width strategies (Closest to original, Simplified, Easy to weave), click-to-mark feature protection with explicit conflict reporting, saved conversion provenance (params, strategy, protected points, edited master) and a 5–20-string benchmark including holdout images (`docs/narrow-width-strategies.md`); a seven-category academy with difficulty/prerequisites/progress, recommended next, an independent seven-module Alpha beginner course, replayable knot/switch illustrations and a real executable course bracelet with saved weaving progress; 1:1 screen calibration and an A4 actual-size print template with a verification ruler; renderer pixels match the pattern colour of every knot; project save/restore of weaving progress; editor drawing and unsaved-session reload recovery; PDF/PNG/JSON export and JSON import; Persian RTL layout with LTR grids/diagrams; offline reload + offline image conversion after service-worker install; dark theme; draft reload; width detail comparisons; Knot school, First Alpha and two-colour switch practice routes; hold/move and thread-state colour-switch coaching; adaptive automatic resizing (16→8→5→12→16 returns to the same pattern) and edited-master preservation; four-tab navigation (Home/Create/Projects/Learn), a three-action Home with continue/resume first, a five-step Create journey (Design, Size, Review, Materials, Weave) with one primary action per step, direct width cards (real previews, cm and base strings, narrower/recommended/wider plus custom width) that recalculate pattern, dimensions and materials, interactive simulator width cards in Create and saved projects with fixed hand/camera/wrist/view/zoom and explicit “Use width”, prepared-source blob preservation (`project-source:<id>`) separate from the original uploaded image, manual-edit preservation on resampled widths, confirmation before resetting weaving progress, Projects status tabs (All/Design/Prepare/Weave/Complete), project workspace stage rail/essentials and legacy project stage derivation/previews, lossless draft reload that reproduces the exact pattern signature, Home resume and Materials-step draft resume, corrected Standard Alpha edge-switch coaching (old thread behind work and out of the knot path; Flat Alpha interior tuck only), import → size → review → materials → first woven row at 320, 390 and 430 px; hard-width preservation across wrist/thread/calibration changes and image upload; four genuinely different narrow-width candidates on the same grid across 11 fixtures × 5 physical widths (55 rows, all four distinct and palette-budget-safe, with visual contact sheets inspected); a pre-import/post-import sizing planner built from the composed weaving plan with 14 cm wrist scenario, automatic vs known length, closure/fit allowance, practical pieces and join overlap separated from estimated consumption; cross-surface sync across Size, Review, Materials, Projects, PDF and simulator; and a visual calibration sample with density guidance/caveat; subject-focused palette recovery and enclosed pale-fill classification (transparent character eyes restored at 3.0 cm; low-contrast flat illustration pale house/details recovered at 3.6 cm), symmetric eye relocation with ≥95% silhouette-symmetry audit checks and exact occupancy symmetry for symmetric fixture characters at every tested width, synthetic-background palette contrast (transparent character dark shoulders map to a visible grey instead of disappearing), symmetric twin-eye repair (`small_eyes` 1.8 cm details 1→2), outline retention in Easy mode, pattern-editor mirror/quick-repair/show-edits tools with undo, reference-image overlay with opacity in both editors, automatic subject-margin cropping with fixed physical width and source preservation, quality-ranked strongest-result recommendation without forced four-way distinctness, a coarse-grid limitation note in width details, and a plan-derived weaving coach with previous/next row/knot/colour-switch navigation, interactive pattern-map tap jumping, row/knot jump, filterable event list (first, row turn, new/reuse colour, interior/edge switch, finishing), explicit Weaving vs Preview/Practice modes, progress-safe demo stepping, confirmed “Set my progress here”, exact reload/return restoration, Standard vs Flat Alpha switch distinction, and continuous preview Next/Back across half-hitches, actions, knots, rows and the finishing preview including fast mode (verified with real three-colour Standard and Flat projects, 63/100-step continuous runs after late colour-switch jumps, 320/390 px layouts, and video evidence in `docs/coach/continuous-navigation.webm`); voice narration fully removed with legacy saved preference stripping and zero-speech-call browser test; full beginner Design→Size→Review→Prepare→Start→Coach journey with visual setup diagram, compact size summary and placement control, action-first/larger coach demonstration, prominent Next colour control, and mobile before/after screenshots in `docs/usability/`; and the instructional redesign verified with Projects A (2-colour Standard Alpha), B (multicolour Flat Alpha with interior tuck and ordinary edge), C (manually edited pattern with no old-source fallback) and contrast threads: project-specific materials/arrange/secure/ready guide, always-visible pattern overview and local bracelet view, row-transition demo, Standard/Flat/edge phase players with front/back views, Beginner/Compact switching preserving exact knot/action/half-hitch phase, closure-specific finishing guide, Persian RTL dark mode with identical physical plan/phase and fixed neutral diagram paper/ink, responsive 320/390/430/desktop layouts and offline reload (`scripts/test-instructional.mjs`, screenshots and six videos in `docs/instructional/`).

**Not physically tested:** no bracelet has been woven from these instructions. Knot sizes (0.30 × 0.25 cm for 6-strand floss), row heights, fit allowance, closure gaps/ties, total laid-flat length, thread consumption, join overlap allowance, practical cut lengths and times are estimates — calibrate after a sample. Thinner thread does not automatically guarantee a smaller knot or a more recognizable pattern; tension, material and technique also matter. Mechanics follow BraceletBook's alpha, straight-edges and colour-switch tutorial 106: ordinary/edge switches move the old working thread behind the work and out of the knot path to the side, while the engine's Flat Alpha setting traps the old thread between the new thread's half-hitches only at interior switches (edges stay ordinary). This is the original tucked-switch interpretation, not the "Flat Alpha 2.0" sandwich switch. The wrist model uses the MakeHuman Community CC0 `hm08` base mesh (reduced right hand/forearm extraction; wrist circumference applies a smooth radial tissue offset at the wrist, tapering into the forearm and partially into the palm while hand and finger lengths, pose, wrist position and camera stay fixed). It is a generic reference anatomical model, not a scan of the user's hand and not a clinical or anatomical validation; hand/finger proportions are estimated from the reference mesh. Skin deformation, band pressure and fabric bending are not simulated. WebGL2 gives the smooth PBR preview; when WebGL fails, the Three.js chunk cannot load, context is lost or rendering does not start within 5 seconds, a functional Canvas2D fallback renders the same mesh, band and woven pattern (with drag, views, wrist size, zoom and tone still working) and labels itself as 2D. The lazy Three.js chunk is roughly 501 KB minified and is precached for offline use. Narrow-width strategies trade recognizability for weaveability at 5–6 strings; the benchmark metrics are geometric and do not prove recognizability. The optional photo overlay cannot recover perspective or full wrist geometry. The printed template must be checked on the actual printer at 100%. Instructional diagrams, phase players and finishing guides are derived from the engine and craft references; no real-thread sample has been woven to validate them physically, and dark-mode/Persian screenshots establish layout/contrast only, not beginner comprehension. Installation was checked via manifest + service worker in desktop Chrome, not on a physical Android phone. The independent holdout also shows the current limits honestly: fine line art (The Great Wave), a heavily compressed painting and pixel-art interior detail are not reliably recognizable at 16 base strings, and a thin logo needs the full 4.8 cm.

## Publish on GitHub Pages

The repo includes `.github/workflows/pages.yml`. After pushing to `main`, open **Settings → Pages** in the repository and set **Source: GitHub Actions**. Every push runs the tests, builds the app and publishes it at `https://<user>.github.io/<repo>/`. That HTTPS address can be installed as an app from Chrome on Android.
