# Narrow-width pattern generation, hard width selection, sizing calculator and calibration

This pass keeps the Guided Craft flow and the accepted 3D wrist simulator. It treats the chosen physical width as a constraint, generates four different interpretations at that exact width, and adds a sizing/materials planner built on the actual composed weaving plan.

## 1. Width is a hard constraint

* A manually chosen width is stored as `widthRequestCm` and is never replaced by a wider recommendation. The automatic recommendation only runs once for a freshly imported image when the user has not pinned a width; importing an image after using the pre-import planner keeps the planner width.
* Base strings are calculated from calibrated knot dimensions: `stringsForWidth(requestedWidthCm, effectiveKnotW)` (rounded to whole knots, clamped 4–40). The UI shows both requested and achievable width when whole-knot rounding differs.
* Changing wrist circumference never changes width/base strings. Changing thread thickness or calibration keeps the requested physical width and recomputes the number of whole knots that fit (for example 2.4 cm at 0.30 cm knots = 8 base strings; at calibrated 0.24 cm knots = 10 base strings).
* Wider widths remain optional cards/links. Detail-loss notes state what survives at the chosen width, and the note explicitly says the chosen width stays fixed and wider widths are optional alternatives.

## 2. Four narrow-width candidates at the same requested grid

All four roles are generated on the exact requested grid (`w × h`), never on a wider bracelet:

| Role | UI label | Implementation |
| --- | --- | --- |
| `narrow-recognizable` | Most recognizable | Shape-aware silhouette mask from the framed source/immutable master: exterior/alpha foreground mask, small enclosed holes counted as silhouette mass, area-preserving selection with symmetry pairing, local coherence refinement, feature locks, controlled palette reduction and local colour-label optimization |
| `narrow-minimalist` | Minimalist | Cleaner silhouette/less concave detail with fewer colours and stronger transition penalty |
| `narrow-closest` | Closest to original | Existing direct colour conversion retained as the faithful reference |
| `narrow-easy` | Easiest to weave | Simplified shape/colour runs with lowest colour-switch count |

Approaches investigated and combined:

* **Silhouette preservation:** foreground mask from transparent alpha or border-connected exterior background; interior enclosed openings are separated from exterior background. Small interior holes (eyes) stay in the silhouette mass before carving so the face/head outline is not eaten away. Thin outline art (rings/logos) is detected by footprint-vs-mass ratio and allowed to close at a minimum one-knot stroke without widening the bracelet.
* **Negative-space preservation:** enclosed background components are detected on the reduced grid; topology features are merged with reduced-grid detections (deduplicated by overlap ratio). Holes are only carved when they can be enclosed; missing surrounding cells must have real source support. If two eye-like holes land on touching knots, mirror-symmetric alternative source-supported cells are tried first (both eyes move together for symmetric artwork); if that is impossible, both locks are dropped and the silhouette is kept intact instead of showing one merged notch.
* **Important features / controlled colour reduction:** highlights and other minority foreground colours are treated as source marks (all majority cells of the accent colour are locked), kept in the reduced palette within the requested colour budget, protected from symmetry smoothing and restored after simplification. Protected user points are also honoured.
* **Symmetry:** near-symmetry is measured from both occupancy and colour agreement across the vertical mirror line (colour agreement prevents accidental mirroring of detailed asymmetric photos). Strong symmetric artwork uses mirrored cell selection; the distinctness guard changes mirror pairs together so candidate variations do not break symmetry.
* **Aspect ratio and placement:** the motif grid is derived from calibrated knot width/row height and source aspect; local coherence iterations reward neighbouring silhouette cells (important for connected rings/lettering), while solid shapes get a bounded footprint margin so partial edge cells (heart lobes, ear tips) are not discarded in favour of filling every interior cell.
* **No cumulative resampling:** image candidates are generated from the original prepared source each time; manual edits are derived from the immutable edited master, never from a previously resampled pattern.

### Audit fixtures and observed limits

The visual audit (`tests/pattern-audit.ts`, `node scripts/pattern-audit.mjs`) renders source + four candidates at approximately 1.5, 1.8, 2.4, 3.0 and 3.6 cm (0.30 cm knot): silhouette cat, small-eyed face, flat illustration, opaque/transparent characters, ring logo with negative space, lettering, transparent heart, detailed landscape photo, and two held-out illustrations/logos. Output row images and `comparison.html` are written under `.test/pattern-audit/`.

The audit asserts every one of the 55 rows has four visually distinct candidates on the same grid with no palette-budget overflow, and checks representative features (heart highlight, both small-face eyes at 2.4 cm, character eyes at 3.0 cm, ring/star feature). Visual inspection confirms:

* 1.5 cm (5 base strings) cannot reliably express faces, multi-cell logos or detailed illustrations; candidates remain distinct but should be treated honestly as narrow interpretations. The UI reports detail loss and does not force a wider bracelet.
* Small-eyed face at 2.4 cm preserves both eyes; at 3.0 cm eyes are separated symmetrically and antennae appear. Character eyes at 2.4 cm land on adjacent cells; the generator relocates or omits merged holes so the face silhouette stays readable, and both eyes separate clearly at 3.0 cm.
* Lettering (`KNOT`) becomes clearly legible by 3.6 cm. A very low-contrast flat illustration can still lose pale wall/spot regions because the converter's background removal/palette does not separate colours close to the background; it is included in the audit as an honest limitation rather than solved with a wider grid.
* Pixel metrics in the audit are geometric aids only; visual inspection of rendered rows is required and was performed. No automated metric is claimed as proof of recognizability.

## 3. Sizing and materials planner (`src/core/sizing.ts`)

The planner is available before an image is imported and is embedded in the Size step after import. Primary inputs are wrist circumference, desired width and desired woven length (or automatic fit); closure, fit allowance and thread/calibration are in an optional disclosure.

Starting points:

* **Help me choose for my wrist:** automatic length = `wrist + fitAllowance − closureGap` (default allowance 1 cm; closure gaps braids 2.5, loop 1.5, sliding 2 cm; minimum 4 cm).
* **I know my bracelet size:** desired woven length is manual and is independent of wrist changes; wrist is still shown against the wearable circumference (`wrist + fitAllowance`) for fit/overlap.

Calculated values come from `composeBracelet → buildPlan → measure` (or `buildBracelet` when a motif exists), not a separate formula:

* requested/achievable width, effective knot width/row height, base strings, rows and knots;
* motif dimensions, repeat count and repeat gap;
* closure gap/overlap, loose tie tail estimate, total laid-flat length (woven + open gap + ties);
* base-thread quantity and cut length per string;
* estimated working-thread need per colour (includes 15% safety, closure tails, carry/float/tie consumption);
* practical starting pieces (≤200 cm each), with an explicit 6 cm overlap allowance per join and rounding to 5 cm; practical cutting total includes this allowance and is shown separately from estimated consumption;
* total estimated consumption (metres) and total practical cutting length (metres), plus total join allowance.

Before an image exists, the planner uses a blank single-colour motif at the exact requested grid so base strings, rows, knots, base-thread cuts and the plain-band working-thread baseline still come from the real engine. The UI labels this as a plain-band preview and notes that working colours update after an image is imported; the core plan exposes `hasMotif` to distinguish them.

Fit allowance is stored as optional `BraceletSettings.fitAllowanceCm` (default 1 cm for older projects). The same `buildBracelet` spec/measure objects feed Create, Review, Materials, saved Projects, PDF export and the 3D simulator (which receives `easeCm`). `calc.ts` exposes `estimatedTotalCm`, `practicalTotalCm`, `joinAllowanceCm`, and per-thread `joinAllowanceCm`/`practicalCutCm` while preserving existing `lengthCm`/`pieces`/`practicalStartCm` fields.

A verified 14 cm wrist scenario (tests): 2.4 cm width / 0.30 cm standard knot → 8 base strings, braids + 1 cm allowance → 12.5 cm automatic woven length; independent checks confirm width changes affect base strings/length only as expected, wrist changes do not change width, known length is unaffected by wrist, fine 0.24 cm calibrated knots at 2.4 cm fit 10 base strings, and allowance/closure independently change automatic length.

## 4. Calibration sample

`CalibrationSheet` now includes:

* a visual 6-row woven sample diagram with width/length dimension arrows and live knot dimensions;
* a target-width density note comparing base strings before/after the entered sample (e.g. 1.8 cm: 6 → 8 base strings when calibrated knot width goes 3.0 mm → 2.4 mm at 10 knots);
* an explicit caveat that thinner thread does not automatically guarantee a smaller knot or better recognizability — tension, material and technique matter;
* thread-thickness selection inside the sheet; saving updates the selected thread's calibration and returns to planner/Create/Project with synchronized measurements.

## 5. Validation and limits

Automated checks added/run:

* `npm run typecheck`
* `npm test` (unit tests including 14 cm sizing independence, actual-plan sync, practical/join allowance separation, existing engine/simulator/regressions)
* `node scripts/test-browser.mjs` (existing conversion matrix + full guided UI regression, including offline/PWA, dark, Persian RTL, simulator, saved data/progress/manual-edit round trips)
* `node scripts/test-features.mjs` (pre-import planner 14 cm + known/auto modes; closure/allowance; calibration visual/sample update/reset; pinned width preserved through upload, wrist/thread/calibration changes; four distinct style signatures at same width; materials/project/PDF sync; RTL dark layout)
* `node scripts/pattern-audit.mjs` (55 rows, same-grid four distinct candidates + quality assertions)

**Physical estimates remain estimates.** No bracelet has been physically woven/measured for this pass; knot dimensions, row heights, fit allowance, closure gaps, loose ties, total laid-flat length, thread consumption, join allowance and practical cut lengths must be checked against a real woven sample and the user's own thread/tension. The app labels default calibration as estimated and recommends calibration; none of this claims clinical/anatomical validation or a security audit.
