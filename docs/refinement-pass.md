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

- The anatomical hand remains a uniform mesh scaled by wrist circumference;
  it does not reshape finger length or wrist cross-section individually.
- Thread lengths are estimates from default/sample calibration; joining
  guidance is instructional and not physically validated.
- Legacy lesson body screens are still text + SVG; landing/path structure is
  new, lesson bodies themselves were not rewritten.
- No security-audit or physical-weaving validation claim is made.
