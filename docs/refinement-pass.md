# Accuracy, usability & visual refinement pass (baseline 79120e7)

This pass keeps the accepted anatomical 3D hand renderer and general UX
direction, and focuses on accuracy and reducing friction.

## 1. Wrist circumference vs bracelet width

**Cause found:** the mesh and band were physically correct (band axial rows
always spanned the physical `widthCm`), but `handView()` computed camera
distance from `viewHeight = (hand span at this wrist)`, so the camera zoomed
out as wrist circumference grew. The hand stayed roughly the same screen size
while the physically unchanged bracelet appeared to shrink. The default Size
screen also auto-selected a narrower width after import, which could look like
wrist changes were altering width.

**Fix:** `handView()` now uses one fixed physical viewport/target derived from a
fixed 24 cm reference frame, independent of the current wrist. At the same
explicit zoom, a 14 cm wrist renders a smaller hand and a 20 cm wrist a larger
hand, while the physical bracelet keeps its screen width. Wrist circumference
scales only the mesh/band cross-section; physical width, knot width and base
strings stay fixed; auto-fit changes woven length only. Changing bracelet
width still never touches the hand geometry or camera.

Validated both in geometry (Node tests with 2.4/3.6/4.8 cm × 14/16/18/20 cm
wrists) and in rendered WebGL screenshots:
- at 3.6 cm width, hand pixel width grows across 14→20 cm wrists while band
  pixel height stays ~24–26 px (pattern/dark threshold noise);
- at 16 cm wrist, band pixel height grows 18 → 25 → 31 px for 2.4 → 3.6 →
  4.8 cm widths while the hand region is unchanged.
Screenshots: `docs/ux/refine-wrist-{14,16,18,20}-w36.png`.

## 2. Simpler Size screen

- Immediately visible summary: **2.4 cm wide × 14.5 cm woven length · 8 base
  strings · 3 working colors** (updates with wrist/size).
- Wrist circumference control and automatic fit diagram.
- Three recommended width cards with real previews (2.4, 3.6, 4.8 cm for the
  default fixture); recommended one is marked and automatically selected once
  for a newly imported image. Restored drafts and manual width edits are never
  overridden.
- Custom width, all-width comparison, technical fit details and orientation
  are collapsed under "Custom width, full comparison & technical fit" and
  "Length & advanced fit".
- Changing wrist from 14 → 20 cm kept width at 2.4 cm / 8 strings while woven
  length adapted 12.5 → 18.5 cm; after manually choosing 3.6 cm / 12 strings,
  changing wrist to 20 cm kept 3.6 cm / 12 strings.
- Width previews no longer flash a spinner when only the selected width
  changes.

Screenshots: `docs/ux/refine-size-390.png`, `refine-size-320-fa-dark.png`,
`refine-size-430.png`.

## 3. Materials

- Each colour separates **estimated need** (includes 15% safety margin) from
  **practical starting lengths**.
- Long working threads are split into manageable pieces (max ~2 m per piece);
  e.g. estimated 705 cm → practical start 4 × 180 cm with guidance: join at
  the back when ~15 cm remains, 6 cm overlap, small back knot, hide tails
  under next knots, don't cut the old tail early.
- Checklist uses the same practical start lengths and stays persisted in the
  draft/project.
- Same distinction added to Project page materials and PDF thread list.

Screenshot: `docs/ux/refine-materials-390.png`.

## 4. Learn

- Landing page is now a compact overview: recommended-next hero plus seven
  categorized learning-path cards with progress; no full lesson list inline.
- Each category opens its own path page.
- Alpha has a dedicated seven-module path with unique names: Understanding
  Alpha, Preparing your threads, First row, Changing direction, Colour
  switches, Flat Alpha, Completing a bracelet. Each module opens the matching
  Alpha course module. Practice links are separate; duplicate legacy lesson
  titles are no longer listed in the path.
- Legacy lesson routes remain available.

Screenshots: `docs/ux/refine-learn-390.png`,
`docs/ux/refine-learn-alpha-390.png`.

## 5. Weaving coach

- Reordered hierarchy: row/knot location → current thread & knot badge →
  "Do this now" + HOLD/MOVE → large knot animation and phase controls
  (1 Over / 2 Through loop / 3 Tighten, replay/play/speed) → finished-knot
  result and next step.
- Knot animation now appears for row/hold actions too, so the first screen
  shows the current action and movement, not only a text instruction.
- Colour-switch card, troubleshooting, detailed action list, pattern and live
  progress remain available on demand; redundant switch hold/move duplicate
  hidden.
- Mobile: global navigation is hidden during focused Create/Edit/Weave flows
  so only one action bar is shown; at 320 px the hold/move block remains above
  the fold.

Screenshots: `docs/ux/refine-coach-390.png`, `refine-coach-320.png`.

## Follow-up: localized anatomical wrist deformation (supersedes uniform scaling)

The fixed camera alone still made changing wrist circumference look like
zooming the whole hand in/out, because the entire mesh was uniformly scaled.
The mesh deformation is now localized in `src/core/hand-geometry.ts`:

- Radial-only scaling around the wrist axis; full through ±1.1 cm, smoothstep
  blend into palm (+1.1 → +4.2 cm) and forearm (−1.1 → −6.0 cm).
- Axial coordinates untouched: hand length, finger lengths, pose and wrist
  position are identical for every wrist circumference; vertices beyond the
  blend regions are unchanged.
- Measured deformation at 14/16/18/20 cm: wrist hull perimeter = 14.00 / 16.00 /
  18.00 / 20.00 cm; wrist ring width × depth = 4.04×4.74 / 4.61×5.42 /
  5.19×6.10 / 5.77×6.78 cm; hand height stays 12.81 cm and fingertips at
  17.03 cm for all four.
- Camera frame fixed at base-hand cm, independent of wrist and bracelet;
  explicit zoom is the only thing that changes camera distance.
- Bracelet band profiles sample the deformed mesh row-by-row and adapt curvature;
  physical band width stays fixed, and every deformed vertex near the band is
  covered by the band ellipse for 2.4/3.6/4.8 cm widths (no-clipping test).
- WebGL and Canvas2D both use the same deformed mesh and band profiles; 2D
  normals are recomputed from the deformed positions.
- Rendered verification with a 3.6 cm bracelet, identical camera/zoom:
  top-of-hand/finger region diff between 14 cm and 20 cm is 0 pixels; palm row
  width is 75 px for all four; fingertips stay at y = 90 px; band width grows
  66 → 71 px as the wrist widens. Contact sheet:
  `docs/ux/localized-wrist-matrix.png`; per-size renders:
  `docs/ux/localized-{3d,2d}-wrist{14,16,18,20}.png`.

## Validation

- `npm run typecheck` passed.
- `npm test` — 27/27 passed (new tests for fixed camera scale, wrist/width
  coupling, band axial width, auto-fit length, practical thread pieces).
- Full Playwright browser suite passed, including 14/16/18/20 cm 3D wrists,
  width invariance pixel hash, 2D fallback with WebGL disabled, auto-selected
  recommended width, wrist changes preserving width, compact Learn overview,
  Alpha module deep link, Materials/Weave coach flow, academy and offline/dark/RTL
  checks.
- Live before/after screenshots inspected at 320, 390, 430 and desktop.

## Remaining limitations

- At this refinement pass the anatomical hand still used a radial scale; it
  was replaced by the smooth radial-offset profile documented below.
- Thread lengths are estimates from default/sample calibration; joining
  guidance is instructional and not physically validated.
- Legacy lesson body screens are still text + SVG; landing/path structure is
  new, lesson bodies themselves were not rewritten.
- No security-audit or physical-weaving validation claim is made.

## Follow-up: smooth anatomical wrist-offset profile, dark-mode tokens and simulator refinement

The narrow-plateau radial scale above produced a visible localized bulge at
22 cm. It is replaced in `src/core/hand-geometry.ts` by a smooth radial tissue
**offset** solved against the reference mesh:

- `axialWristWeight(y)`: full offset at the wrist, gradual forearm taper over
  20 cm with 42% residual thickness, palm share up to 52% between +4.6 and
  +7.2 cm, zero before the fingers. Vertices move only radially in X/Z; local
  mesh bumps keep absolute size; axial Y is untouched.
- `wristOffsetCm()` bisects one offset until the deformed wrist-ring hull
  perimeter equals the requested circumference. Exact hulls at 14/16/18/20/22/24 cm
  are 14.000/16.000/18.000/20.000/22.000/24.000 cm; offsets 0.360–1.982 cm;
  ring width × depth 4.09×4.71 → 7.21×7.93 cm. Hand/finger lengths, pose, wrist
  position and camera framing stay fixed; fingers/distal palm are byte-identical.
- Bracelet profiles still sample the deformed mesh row-by-row with coverage
  correction; no clipping for 2.4/3.6/4.8 cm bands across 14–24 cm wrists.
- Semantic tokens (`--wrist-stage-*`, `--wrist-ok-*`, `--wrist-warn-*`,
  `--wrist-error-*` + existing `--card/--bg2/--ink/--ink2/--line/--accent`)
  theme the entire simulator for light/dark, including warning/success/error
  fit cards, technical disclosures, inputs, sliders, tabs, compare cards and
  fallback notes. Contrast audit over 12 combinations (light/dark × EN/FA ×
  ok/short/long): fit text ≥9.12:1, secondary copy ≥5.55:1, all audited
  controls ≥4.5:1.
- Bidi isolation (`dir="ltr"`, `<bdi>`, LRI/PDI in canvas) keeps measurements
  like `22.0 cm` and badges in correct order in Persian RTL; mobile tabs wrap
  so all controls stay visible.
- Simulator page refined with a sticky compact header, grouped controls card,
  prominent stage, optional technical disclosure and consistent hierarchy,
  without redirecting unrelated screens.
- Also fixed an intermittent Create transition where the automatic width
  recommendation could disable Review mid-click and drop the tap; Next remains
  disabled until width comparison/recommendation settles.

Before/after screenshots: `docs/ux/wrist-before-22-fa-dark.png`,
`wrist-after-22-fa-dark.png`, `wrist-before-22-lump.png`,
`wrist-after-22-lump.png`, `wrist-before-dark-warning.png`,
`wrist-after-dark-warning-fa.png`, `wrist-after-dark-warning-en.png`,
`wrist-after-22-light-en.png`, `wrist-after-section-fa.png`. Full 14–24 cm
front/side/underside matrices for WebGL and Canvas2D:
`wrist-offset-3d-matrix.png`, `wrist-offset-2d-matrix.png`.

Validation: `npm run typecheck`; `npm test` — 29/29 passed (new smooth-profile,
exact perimeters 14–24 cm, untouched fingers, axial bounds, band curvature and
no-clipping tests); full Playwright suite exit 0 (183 compare cases, no
failures) including 2D fallback with WebGL disabled, 3D wrist views, drafts,
projects, academy, dark/RTL and offline; contrast audit 12/12; real mobile and
desktop screenshots inspected in light/dark and EN/FA RTL.

Remaining limitations: generic reference mesh, not a scan; no anatomical,
clinical or physical-weaving validation; real skin compression, fabric bending
and pressure are not simulated; no security-audit claim.

## Guided craft implementation (Concept A journey + project stages)

Following prototype review, Concept A (Guided craft) became the production
direction while retaining the strongest project management and optional
advanced editing from Concept B.

- **Shell and navigation:** `src/guided.css` layers the guided visual system
  over existing tokens/components; four primary tabs remain Home, Create,
  Projects, Learn. Home puts Continue/Open first when work exists. Projects
  filters All / Design / Prepare / Weave / Complete; a draft stays visible
  under All/Design.
- **Project workspace:** a stage rail (Design, Prepare, Weave, Complete), an
  always-visible essentials strip (width × length, base strings, wrist, time
  estimate), preview tools (wrist simulator, actual size, full editor) and one
  stage card. Advanced settings, spec, pattern/exports stay behind
  disclosure. `Project.stage` is optional; `deriveProjectStage` maps legacy
  status/progress/sourceConversion records without migration and seeded legacy
  Design/Weave/Complete records are covered in browser tests.
- **Width in Create:** Size begins with three real preview cards
  (narrower/recommended/wider, cm + base strings + detail count) and a custom
  width card that opens/focuses the cm/base-string inputs. Width changes
  recalculate pattern, dimensions, summary, review and materials. The
  recommendation floor 2.4 cm and practical ceiling 4.8 cm remain.
- **Simulator width comparison in projects:** six cards are precomputed from
  the prepared conversion source saved under KV `project-source:<id>`, falling
  back to the imported image then motif resampling, while the image-library
  upload stays untouched. Selecting cards previews only; wrist circumference,
  hand geometry, camera, chosen view and zoom stay fixed. “Use width” is
  explicit, asks before resetting weaving progress, and manual edits are
  resampled (`manualEdited` preserved), never silently regenerated.
- **Coach and instructions:** the switch card is compact above the action and
  animation on mobile. Standard Alpha edge switches now consistently say the
  old thread moves behind the work and out of the knot path; interior
  carry-inside wording is distinct and Flat Alpha interior traps between the
  two half-hitches. This follows BraceletBook tutorial 106; no physical sample
  was woven.
- **Preserved functionality:** full pattern editor, calibration, actual-size
  screen/PDF, adaptive conversion, feature protection, saved progress,
  approved anatomical simulator + 2D fallback, Persian/English RTL, dark mode,
  offline PWA and lossless drafts remain present.
- **Validation:** `npm run typecheck`; `npm test` 30/30; full Playwright suite
  exit 0 (183 conversion-matrix cases plus guided UI assertions for direct and
  custom widths, Create/Project simulator previews with fixed view/wrist/zoom/
  camera, explicit apply with confirmation cancel/accept, source/image digests,
  manual-edit preservation, bidi/FA edge wording, legacy projects and Projects
  filters, draft resume, 320/390/430 and desktop screenshots, dark/RTL/offline,
  2D fallback). Mobile and desktop screenshots inspected before deployment.
- **Limits:** no physical weaving validation, no anatomical/clinical claim and
  no security audit. Legacy projects without a source blob and manually edited
  projects use motif resampling for width previews.

## Focused premium refinement pass (no architecture change)

Screenshots at mobile 390/320 and desktop 1280 were reviewed first; the changes
address observed issues without starting a new redesign:

- **Saved-pattern regression fixed:** manually edited saved projects now always
  derive width previews from an immutable edited master
  (`sourceConversion.editedMaster`, falling back to `editMaster` and snapshotting
  a legacy master once on first apply). Repeated width changes never resample
  the previously resized motif. The full editor snapshots each explicit edit as
  the new immutable master. Unit tests cover narrow→wide→original direct
  resampling; browser tests cycle a saved manual-edit project through
  8→5→16→8 and assert the final pattern and master are byte-identical.
- **Visual identity & hierarchy:** defined the missing `--font-display` token
  (Gelasio/Vazirmatn), widened desktop worksheets modestly, refined warm
  paper/sage surfaces, card radii/shadows, typographic scale, focus/hover/press
  micro-interactions, and consistent segmented/pill controls. Bracelet
  thumbnails on project cards now contain the full pattern instead of cropping
  it; Library cards use larger contained previews and equal-height titles.
- **Less reading, clearer purpose:** Home resume copy and CTA now match the
  project's real stage (e.g. Weave + zero progress → “Start weaving”);
  Projects has one unified empty state with Create/Browse actions, no duplicate
  empty messages, and a compact stage-empty state; Setup reduced to three
  visual steps with an inline summary strip and non-wrapping final actions;
  Materials measurement cards now lead with the actual value and label; Review
  strategy choices are compact visual cards with a single selected explanation;
  the Alpha course module strip is a compact 1–7 numbered rail; step changes
  scroll back to the top.
- **Coach demonstration:** thicker 14px working/base threads, larger animated
  knot stage (272px on mobile, 340px desktop), stronger phase arrows/labels,
  larger base label, subtle stitch guide, colour-dot HOLD/MOVE labels, compact
  location/switch/instruction chrome so the demonstration fits the first mobile
  viewport. All coach test ids, saved action and hitch-phase restoration remain.
- **Interactive Alpha / Flat Alpha:** new `SwitchLab` renders real-plan
  diagrams from the engine: Standard/Flat and Edge/Inside row toggles plus a
  four-step Flat Alpha tuck phase player with a custom SVG thread diagram. It is
  embedded in the Flat Alpha and switching lessons, Alpha course colour-switch
  and Flat Alpha modules, and two-colour practice steps.
- **Recommendations:** recommendations remain suggestions: automatic width
  selection still runs once for a newly imported picture, explicit width/custom
  width cancels auto selection, explicit strategy/candidate choices are kept
  where valid, simulator width cards only preview until “Use width”, and project
  stages derive from actual state.
- **Preserved:** accepted 3D wrist simulator + 2D fallback and width controls,
  full editor, calibration, PDF/actual size, protection, drafts, saved progress,
  legacy stage derivation, RTL/EN/dark/offline PWA.
- **Validation:** `npm run typecheck`; `npm test` 31/31; full Playwright suite
  exit 0 (183 conversion-matrix cases plus all guided/refinement assertions,
  including the 8→5→16→8 immutable-master round trip and interactive SwitchLab);
  mobile 320/390/430 + desktop screenshots inspected in light and FA/dark.
  No physical-weaving, anatomical/clinical or security-audit claim is made.
