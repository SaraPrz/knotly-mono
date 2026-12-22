# Narrow-width quality pass, editor repair tools and navigable weaving coach

Baseline for this pass: `30c5f9d` on `feat/v2-redesign`. The existing Guided Craft flow, accepted 3D wrist simulator, sizing planner, saved data and immutable edited-master behavior are preserved.

## 1. Narrow-width conversion quality

### Evaluation note

The request asked to use the user's actual problematic source image, generated result and manually corrected pattern when provided. No such files were present in the workspace for this pass, so evaluation used the repository's real fixture set (transparent/opaque characters, small-eyed face, flat low-contrast mushroom-house illustration, heart, ring logo with negative space, lettering, landscape, held-out illustration/logo) at 1.5, 1.8, 2.4, 3.0 and 3.6 cm. Side-by-side before/after rows at identical widths are stored under `docs/narrow-width/`:
- `char_transparent-3cm.png`
- `mushroom_flat-3.6cm.png`
- `character-2.4cm.png`

### Distortions found in baseline `30c5f9d`

1. **Adjacent eye holes lost entirely (`char_transparent` at 3.0 cm)**
   - The two source eyes landed on adjacent primary cells. The baseline merged-hole guard correctly avoided one wide notch, but its relocation step required a minimum hole-pixel sample count in the alternate cells and therefore found no alternative pair, cancelling both eyes. Result: faces with no eyes (`details 0`).
2. **Enclosed pale fills mistaken for background holes (`mushroom_flat`)**
   - The cream house wall is enclosed by a dark outline but is close in colour to the cream background. The coarse palette classified it as background and the enclosed-negative-space rule marked it background/hole. The global k-means palette also merged the pale wall into the background, so the house disappeared and the image became a red block/stem.
3. **Palette budget discarded useful flat colours**
   - The recognizable role capped foreground colours at three even when the requested colour budget allowed more, so a recovered pale fill/detail colour could be dropped and cells fell back to an unrelated kept colour.
4. **Generic simplification eroded thin outlines (`Easiest to weave` ring)**
   - `simplifyMotif('easy')` could remove most of a one-knot-thick ring outline, leaving disconnected top/bottom arcs that no longer read as the source symbol.

### General fixes (no image-specific rules or hardcoded exceptions)

* **Subject-focused palette recovery** (`buildSubjectPalette` in `src/core/shape-reduce.ts`): keeps the active foreground palette, adds frequent exact quantised flat-fill colours from foreground samples, adds source feature colours, then fills remaining budget slots from foreground-only OKLab k-means. Background remains index 0; total colours stay within the user's budget.
* **Enclosed pale-fill classification**: before palette reduction, enclosed background-like components are found from raw colour distance. Small openings (eyes) or exact-background counters remain negative-space holes; large enclosed regions that differ measurably from the background stay foreground (walls/light fills). Small eyes therefore remain holes, while a pale enclosed wall survives.
* **Eye separation with symmetry**: merged hole locks under symmetric artwork are relocated as a mirrored pair to other source-supported feature cells without requiring a high reduced-grid sample count; if no non-touching pair exists, the silhouette is kept clean rather than merged. All three symmetric evaluation silhouettes (`small_eyes` 2.4 cm, `character` 3.0 cm, `char_transparent` 3.0 cm) pass an automated ≥95% silhouette-symmetry check.
* **Recognizable palette budget**: the recognizable role now keeps up to the requested palette budget (background plus foreground slots) instead of an arbitrary three-foreground cap; Minimalist/Easy still reduce to fewer colours.
* **Outline retention gate**: the Easy role only applies generic simplification when at least 75% of the foreground knots remain, so thin rings/lettering stay recognizable.
* **Unchanged guarantees**: requested physical width is never widened; source image and immutable edited master are never mutated; all four roles still use the same grid and palette budget; cumulative resampling remains forbidden.

### Measured changes at identical widths

| Fixture / width | Baseline `30c5f9d` | Improved |
| --- | --- | --- |
| `char_transparent` 3.0 cm | Recognizable/Minimalist/Easy keep 0/2 eyes | Recognizable/Minimalist/Easy keep 2/2 eyes; symmetric face silhouette (100%) |
| `mushroom_flat` 3.6 cm | 3 colours, pale house merged with background, recognizability dominated by red block/stem | 5 colours; pale wall + dark/brown details + red cap restored; enclosed opening detail retained; house/roof silhouette recovered |
| `mushroom_flat` 3.0 cm | 3–4 colours, no pale house fill | 5 colours including pale fill; cap+house structure visible |
| `logo_ring` 2.4 / 3.6 cm | Easy could split ring into two disconnected arcs | Outline-retention gate keeps ring outline in Easy; four distinct same-grid interpretations remain |
| `character` 2.4 cm | Easy had 0 enclosed details | Easy keeps 2/2 eyes; recognizable/minimalist symmetric |
| Audit matrix (11 sources × 5 widths) | 4 distinct candidates required per row | 55/55 rows, 0 rows with fewer than four distinct same-grid candidates, palette budgets respected |

### Honest remaining limits

* At 1.5 cm (5 base strings) faces, logos and detailed illustrations still cannot be reliably recognizable; candidates are distinct narrow interpretations and the UI reports detail loss instead of forcing a wider bracelet.
* `char_transparent` at 2.4 cm has a face only about four knots wide; adjacent eye cells have no non-touching source-supported pair, so the clean silhouette is kept without inventing eye positions.
* A detailed illustration (independent Great Wave holdout) remains abstract at 2.4 cm; silhouette/mass posterisation is still not semantic recognition.
* Very small 2.4 cm conversion of the low-contrast flat illustration still has less palette resolution than 3.0/3.6 cm.
* All colour/detail checks are geometric/automated aids plus visual inspection; they are not a claim of universal recognizability.

## 2. Pattern editor repair tools

`DraftPatternEditor` keeps all existing drawing/erase/fill/pick/pan, undo/redo, zoom, palette/add-colour, lossless session recovery and apply/cancel behavior, and adds:

* **Mirror drawing toggles** (`Mirror ↔`, `Mirror ↕`, both combinable): draw/erase/fill strokes mirror across the centre axis; dashed guides show active axes.
* **Remove stray knots**: removes isolated foreground knots with no orthogonal foreground neighbour; button shows how many are detected.
* **Fill single-knot gaps**: fills background knots enclosed on four sides with the dominant neighbour colour.
* **Copy left half → right**: one-click symmetry repair for asymmetric low-resolution output.
* **Show edits**: orange outlines mark every cell changed from the generated motif, and a status counter reports edited knots.
* **Coordinates + changed-cell status** and undoable quick actions; every quick repair goes through the normal history stack.

Verified in `scripts/test-editor.mjs`: mirror X/Y drawing and mirrored pixels, undo restoration, copy-left symmetry, stray removal, four-neighbour gap fill, edit overlay toggle, zoom/fit, apply edits, no horizontal overflow at 390 px.

## 3. Navigable weaving coach and Weaving vs Preview modes

### Plan-derived navigation (`src/core/coach-nav.ts`)

* Event model built only from the real `Plan`: first knot, row turns/direction changes, new colours, reused colours, interior switches, edge switches and finishing; colour switches are also indexed for previous/next navigation.
* Row/knot and pattern-cell mapping target the actual knot index/order (`knotIndexAt`, `knotIndexAtCell`).
* Standard Alpha and Flat Alpha are derived from `plan.colorSwitch` and the knot's actual `tuckPrevious` state: Flat Alpha interior switches show the tuck move between half-hitches; Flat Alpha edge switches are marked ordinary and never include a tuck; Standard Alpha never shows a tuck.
* Unit test (`tests/engine.test.ts`: `coach navigation derives events...`) builds a real three-colour bracelet with row-direction changes, edge/interior switches, reused/new colours and both Standard and Flat plans, and verifies event tags, targets, switch order and tuck/ordinary behavior.

### Coach UI (`src/ui/Weave.tsx`)

* **Two explicit modes**
  * **Weaving mode**: cursor follows real saved progress; `Next knot`/step actions persist exact knot, action and half-hitch phase automatically; the saved progress location is shown in the mode bar.
  * **Preview / Practice mode**: direct navigation opens this mode without writing project progress. It shows a prominent banner with the saved real position, a primary **Return to my weaving** action and a **Set my progress here** action when the cursor differs from saved weaving.
* **Direct navigation controls** (compact jump bar under the location strip): previous/next row, previous/next knot, previous/next colour switch, and **Jump…**; all navigation preserves progress and enters Preview mode.
* **Jump panel**
  * Jump to a specific row and knot-in-row.
  * Interactive **Pattern preview** map of every knot cell; tapping any cell opens that exact knot in Preview mode.
  * Compact filterable **Important events** list (First knot, Row turn, New color, Reused color, Interior switch, Edge switch, Finishing).
  * Jumping to a switch opens the full thread-state card and its complete step-by-step movement list; Flat Alpha interior vs ordinary edge wording is explicit.
* **Weaving-mode progress rules**: demo stepping in Preview never persists; visibility changes in Preview persist only the saved real snapshot; reloading a page while Previewing returns to the exact saved weaving knot/action/hitch phase. **Set my progress here** always requires confirmation, explains whether earlier knots will be marked complete and that skipped knots are not verified (or that later knots will not count until woven again), and only then updates saved progress and returns to Weaving mode. Progress is never silently advanced by jumping.

### Validation

* `node scripts/test-coach.mjs`: seeds a real three-colour 8×7 bracelet for Standard Alpha and Flat Alpha. Verifies next/previous switch jumps, pattern-map tap, row/knot jump, event filters/counts, finishing preview, exact restoration of saved action on return, reload during preview, confirmation cancel/accept for **Set my progress here** (forward and backward), no progress writes during preview/demo stepping, Flat Alpha interior tuck vs ordinary edge switch, Standard Alpha no tuck, 320/390 layout without overflow, and zero page errors.
* Existing full browser regression suite (`node scripts/test-browser.mjs`) passes, including the existing coach persistence/switch checks, offline PWA, dark mode, Persian RTL, saved projects, manual-edit round trips and the accepted simulator.
* `node scripts/test-features.mjs`, `node scripts/test-editor.mjs`, `node scripts/pattern-audit.mjs`, `npm test` (34 tests) and `npm run typecheck` pass.

## Verified vs not

All physical dimensions and thread consumption remain estimates until physically checked with a woven sample. No physical weaving validation, clinical/anatomical validation or security audit is claimed; Mimosa's pre-commit scan remained incomplete.
