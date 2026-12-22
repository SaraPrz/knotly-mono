# Physical fit, dimensions and colour-switch guidance

This document records the physical assumptions behind the wrist preview, the
finished-size specification, the 1:1 template and the colour-switch coach. All
lengths are centimetres unless stated otherwise.

## What was rejected and why

Two earlier wrist previews were removed:

1. A flat "wrist strip" that wrapped a rescaled bracelet texture around a
   painted oval. It did not show the band as a physical surface and its
   proportions changed with the picture, not the bracelet.
2. A procedural hand with palm, four fingers and a thumb. The hand geometry was
   invented, the band's width and circumference were not derived from one
   measured section, and the model implied anatomical accuracy it did not have.
   The product owner rejected it as misleading.

The new preview keeps the honest part of the second attempt — a parametric
surface with a real texture — and removes the fabricated hand. It is a
**forearm/wrist section model**, labelled as such in the UI.

## Geometry

- Cross-section: a superellipse `x = a·sign(cos θ)|cos θ|^(2/n)`,
  `z = b·sign(sin θ)|sin θ|^(2/n)`. `n = 2` is an ellipse; the shape control
  raises `n` up to 3.2 for flatter sides.
- The section is solved from the user's wrist circumference by binary search on
  the numerically integrated perimeter. The thickness/width ratio defaults to
  0.72 and can be set from optional measured wrist width and thickness. The
  measured ratio changes the section shape; the circumference remains the
  primary fit input.
- The bracelet's **inner** circumference is `wrist + ease`, default ease 1 cm.
  The outer section has `inner perimeter + 2π·thickness`, with band thickness
  0.16 cm. The band's axial width is the achievable woven width
  (`base strings × knot width`).
- The woven length is mapped around the inner section with an equal-arc-length
  table, so one centimetre of woven rows covers one centimetre of the section.
  The texture is generated from the actual `WeaveGrid` and `Plan`, not a generic
  stripe.
- The closure opening is at the back/underside. Coverage is
  `min(1, woven / wearable)`. A positive difference is an open closure gap; a
  negative difference is an overlap and is rendered as a raised end rather than
  squeezed into the wrist.
- The arm is a smooth swept surface of the same section with a subtle distal
  fullness, wrist crease and asymmetric soft-tissue volume. It has no hand,
  fingers or palm. Skin deformation, band pressure and fabric bending are not
  simulated.
- **Camera independence:** `wristCamera()` uses only the wrist section, viewport
  size and explicit zoom/angles. Bracelet width/length never affect camera
  position, projection or scale. The same wrist at 1.5, 2.4, 3.6 and 4.8 cm has
  identical projected wrist landmarks; only the band changes.

The renderer is a local Three.js WebGL scene, lazy-loaded only when the optional
wrist preview is opened. Three.js was evaluated against the previous canvas
renderer; it was adopted for smooth normals, physically based lighting, real
depth and UV-mapped fabric. The lazy chunk is about 492 KB minified and is
precached by the service worker, so offline use still works. If WebGL is
unavailable, the panel states that the 3D preview is unavailable and keeps the
accurate measured cross-section below; no misleading fallback model is shown.

The renderer uses a warm key/fill/rim rig plus a camera-relative fill, a
subtle skin bump texture, fabric roughness, band thickness, a contact shadow on
the arm and closure ties. The forearm extends beyond the framed area so no cut
cylinder caps show. Skin tone, section shape and zoom are adjustable.

![Wrist preview](fit/wrist-preview.png)

![Measured cross-section](fit/wrist-section.png)

![Side view](fit/wrist-side.png)

![Underside with closure](fit/wrist-under.png)

![Wide wrist, 20 cm](fit/wrist-20.png)

Same camera and wrist, 1.5 cm vs 4.8 cm band:

![1.5 cm band, unchanged wrist and camera](fit/same-scale-1_5.png)

![4.8 cm band, unchanged wrist and camera](fit/same-scale-4_8.png)

## Interactive width comparison

Width is directly selectable in both Create and the accepted 3D wrist
simulator.

**Create Size step.** Three real width cards are shown around the recommendation
(nearest narrower, recommended or fallback anchor, nearest wider) with a
generated pattern thumbnail, physical width in centimetres, base-string count
and detail count. A custom-width card opens and focuses the centimetre and
base-string controls. Choosing a width recalculates the pattern, dimensions,
Review summary and thread materials from the same composed plan. The
recommendation floor is 2.4 cm; the practical ceiling remains 4.8 cm.

**Wrist simulator width cards.** The cards are real radio controls, not static
decoration. Each card is generated at that base-string count from the source
prepared for the project using the same `widthOption` path as Create:

- In Create, choices come from the current width comparison and include
  details/recommendation labels.
- In a saved project, the project stores the prepared conversion canvas in the
  independent `mono-knotly` KV store under `project-source:<id>` (the imported
  image library entry remains the untouched original upload). Width cards are
  precomputed from that source using the saved frame and conversion parameters.
  Older projects without a source blob fall back to the imported image, then to
  resampling their saved motif. Manually edited projects (`manualEdited`) are
  never regenerated from the photo. They derive every width from an immutable
  edited master (`sourceConversion.editedMaster`, or `editMaster` for patterns
  edited outside the conversion flow), never from the latest resized motif, so
  repeated narrow→wide→original changes return the exact same pattern. Editing
  in the full editor snapshots a new immutable master explicitly.

Selecting a card:

- calculates base strings from the calibrated knot width;
- builds a new composition and plan at that width;
- updates the woven texture, band width, motif length, fit, coverage and
  cross-section;
- keeps wrist circumference, hand geometry, camera framing, selected view and
  zoom unchanged.

The preview is temporary. Closing the simulator or choosing “Keep current
width” leaves the project or draft untouched. An explicit “Use this width”
action is required. In Create, applying sets the base-string count and resets
the candidate choice to the new width's recommendation. In a saved project,
applying replaces the motif and sets the requested width; if weaving progress
exists it asks with a confirmation dialog before resetting progress, and
cancelling leaves the pattern and progress unchanged. Manually edited projects
stay marked `manualEdited` after a resampled width change.

## Sizing hierarchy

The Size step starts with the two measurements and keeps the finished-bracelet
summary directly above them:

1. **Choose width.** Three direct width cards (narrower, recommended, wider)
   with real generated previews, centimetres, base-string count and detail
   count. A custom-width card opens the centimetre and base-string inputs;
   presets, slider, full comparison and technical fit details are available in
   the same disclosure. Changing width recalculates dimensions, pattern and
   materials consistently.
2. **Wrist circumference.** Wrist circumference with a small wrist/bracelet
   diagram; automatic length is the default, custom length is optional.
3. **Your finished bracelet and materials.** The summary bar and Review step
   show width × woven length, base strings, working colours and time estimate.
   Thread cutting quantities live in the dedicated Materials step, merged with
   the preparation checklist.

Additional measurements (requested/achievable width, background before/after,
repeats, closure gap, laid-flat length, thread total) are behind progressive
disclosure. The recommendation floor is 2.4 cm so a technically detail-safe but
unusably narrow strip is not suggested; the detail-safe width is still shown.

![Redesigned Size stage](fit/size-stage.png)

## Adaptive resizing

Automatic patterns are regenerated from the original processed source at the
target grid size; an already-reduced pattern is never used as the next input.
A candidate chosen at one grid size is not carried into another width: the
candidate selection resets to that width's recommendation. Repeated sequences
(16 → 8 → 5 → 12 → 16) therefore return to the same 16-string pattern, which the
browser regression asserts by signature.

Manually edited patterns keep the original `editedMaster`. Every width uses
`resampleEdited(master, targetW, targetH)`, never the previous downscale, so
increasing the width again restores the master's detail. Where a correction
cannot survive the target grid, the width screen says details are lost and the
user can review or repair the pattern. The original source image and the master
are never overwritten by a preview.

The candidate set still provides meaningful alternatives (recommended, easier,
more faithful, original engine, topology); redundant signatures are removed.
The practical recommendation ceiling remains 4.8 cm and the floor is 2.4 cm.

Fit states:

| Condition | Meaning |
| --- | --- |
| `short` | The open gap is larger than the closure can reasonably bridge (braids 5 cm, loop/sliding 3.5 cm). |
| `ok` | The woven length leaves a gap the chosen closure can bridge. |
| `long` | The woven length exceeds the wearable circumference; the end overlaps. |

The UI states the condition instead of forcing the band to fit. The optional
photo mode overlays a scaled rectangle on a user-supplied wrist photo after a
two-point reference measurement. It is explicitly approximate: one photograph
does not establish perspective or full wrist geometry. The photo is processed
locally with an object URL and is never uploaded.

## One physical specification

`src/core/bracelet-spec.ts` builds the composition, plan, measurements and the
finished specification together. The Size screen, Review screen, saved project,
materials list, PDF and weaving coach use that same result.

| Field | Source |
| --- | --- |
| Wrist circumference | user setting |
| Wearable circumference | wrist + 1 cm ease |
| Requested width | user's centimetre request before rounding |
| Achievable width | `plan.cols × knotW` |
| Base strings | `plan.cols` |
| Requested woven length | `wovenLength(bracelet)` |
| Minimum motif length | `motifRows × rowH` |
| Actual woven length | `plan.rows × rowH` (rows are rounded to whole knots) |
| Motif width/length | motif columns/rows × calibrated knot size |
| Background before/after | motif offsets × row height |
| Repeat count | composed motif copies |
| Closure gap | wearable − actual woven length (negative = overlap) |
| Loose ties | estimated finished tails by closure type; not thread-cutting length |
| Total laid-flat length | woven + open gap + loose ties |
| Rows/knots | plan |
| Thread lengths | `measure()`: per-string cutting lengths with safety margin |

The screen distinguishes three things that were previously conflated:

- **Wearable circumference**: the wrist plus ease.
- **Woven portion**: the actual rows, which can differ from the requested
  length after whole-knot rounding.
- **Loose closure ties**: estimated finished tails. Thread cutting lengths are
  much longer and are listed separately under materials.

## Calibration

The calibration sheet guides the user to weave a small sample with the actual
thread, measure the width of 10 knots and the length of 10 rows, and optionally
measure thread used for 20 knots. It previews the resulting knot size before
saving. Until a custom sample is saved, dimensions are labelled as estimates.
Tension (loose/normal/tight) scales the calibrated knot size; the project
settings expose thread thickness and tension.

## Actual size

- Screen: the user matches a 5 cm on-screen line to a real ruler. The resulting
  `px/cm` is stored locally. The bracelet is then drawn at that exact CSS size
  with a note that browser zoom must remain 100%.
- Paper: `buildActualSizePDF` draws A4 pages at 200 dpi with 1 cm mapped to
  exactly 200/2.54 pixels. It contains the complete motif, width and length
  dimension lines, a motif bracket, a 10 cm verification ruler and a 5 × 5 cm
  calibration square. Printing at 100% preserves physical size. Long bracelets
  are split across pages by rows.

![Actual-size screen preview](fit/actual-size.png)

## Colour switches

The coach derives a `ColorSwitchInfo` from the plan's actual thread state:

- previous and new colour, base string, row direction, edge vs interior;
- whether this is the first use, a reuse, or the old thread's last use;
- old/new positions (gaps) and whether the new thread was floating;
- the exact old-thread placement (beside the base, trapped between
  half-hitches, or left at the back);
- the movement sequence and the expected front/back arrangement.

Technique mapping:

The corrected rules follow BraceletBook tutorial 106 (“How To Make Color
Switches In An Alpha”): an **ordinary colour switch** moves the old working
thread behind the work and out of the knot path to the side (under the work and
right for a forward knot, left for a backward knot); the new thread ties both
half-hitches over the base. **Flat Alpha** uses that ordinary switch at row
edges and at the first/last positions, and differs only at **interior** colour
switches.

- **Standard Alpha** (`carry: inside`, regular switch): the new thread ties both
  half-hitches. At an **edge** switch the old thread moves behind the work and
  to the side, outside the knot path; it is never tucked inside the edge knot.
  At interior positions the engine's carry-inside model lays idle carried
  threads alongside the base as the generated plan specifies; it does not trap
  the old thread between half-hitches.
- **Flat Alpha** in this engine (`carry: float`, `colorSwitch: flat`): at an
  **interior** switch the old thread is trapped between the new thread's two
  half-hitches; at a **row edge** the switch is ordinary, with the old thread
  behind the work and out of the knot path. This is the original tucked-switch
  interpretation, not the “Flat Alpha 2.0” method.

The Flat Alpha 2.0 tutorial on BraceletBook was cross-checked for the 2.0
sequence: the old thread makes an upside-down half-knot under the base, is
pulled tight and put behind, then the new thread completes its knot. Knotly does
**not** claim to implement that 2.0 sequence; the coach text says “Flat Alpha”
and describes the tuck that the engine actually generates. The two-colour
practice page and the interactive `SwitchLab` in the Alpha/Flat Alpha lessons
let the learner compare Standard and Flat Alpha, edge and interior, and step
through the four Flat Alpha interior actions on a diagram generated from the
real plan. This clarifies the audited Standard Alpha edge-switch contradiction;
no physical sample has been woven to validate the wording.

The `Two-colour switch practice` route creates a real 6-base-string project with
an edge switch and interior switches. It does not cut threads prematurely: a
last-use warning says the old tail is no longer needed in the pattern but must
stay at the back until the coach reaches the retirement step.

![Standard Alpha edge switch](fit/switch-standard.png)

![Flat Alpha interior switch](fit/switch-flat.png)

## Design system and workflow audit

The redesign keeps the existing cream/linen and deep-green palette but uses it
with a clearer hierarchy: serif headings only for page-level titles, sans-serif
for controls and data, one primary action per stage, quieter secondary actions,
and disclosure for technical settings. Cards are used for grouped decisions,
not for every paragraph. The bottom navigation, sheets and dialogs keep their
existing safe-area and RTL behaviour.

Specific problems fixed:

- **Design:** the original photo and generated grid are the focus; “Fine-tune
  individual knots” is secondary; background, cleanup, colour count and pattern
  alternatives live under one “Adjust image & style” disclosure.
- **Size (guided follow-up):** width comes first as three direct selectable
  cards with real previews (narrower/recommended/wider), centimetres and base
  strings, plus a custom-width card; wrist circumference follows; Fine-tune
  knots remains available below. Width selection is reflected in the summary,
  dimensions, pattern and materials.
- **Review:** the finished width/length, base strings, working colours, fit and
  difficulty are shown before the large preview. Pattern strategy, feature
  protection, manual knot editing and advanced options are preserved inside a
  collapsed optional disclosure whose open state survives conversion updates.
- **Materials:** the duplicate checklist and thread list are merged into one
  step: thread cards are the checklist, followed by tools/setup and calibration.
  Long working threads explain how to join and quantities derive from the same
  plan.
- **Project workspace:** a four-stage rail (Design, Prepare, Weave, Complete)
  with immediately visible size, base strings, wrist and time estimate, preview
  tools (wrist simulator width comparison, actual size, full editor) and one
  stage card. Advanced settings, pattern sheet and exports remain behind
  explicit disclosure.
- **Weaving coach:** the current physical action and its diagram come before the
  secondary thread card; at switches the compact switch card sits above the
  action and live animation so both stay near the first mobile viewport. The
  confirmation button remains fixed and progress restoration is unchanged.
- **Mobile:** the project CTA row no longer squeezes four buttons into vertical
  letters; primary actions span the row and secondary actions wrap. Essential
  measurements wrap without overflow at 320 px in Persian RTL/dark mode.
- **Wrist:** camera/wrist geometry is decoupled from bracelet width; the model is
  a smooth PBR forearm/wrist surface with skin tones, fabric edges, contact
  shadow and closure ties. Simulator width previews keep the selected view, zoom,
  wrist circumference, hand geometry and camera fixed.

![Design stage](fit/design-stage.png)

![Review stage](fit/review-stage.png)

![Materials stage](fit/materials-stage.png)

![Weaving coach](fit/coach-stage.png)

## Validation and limits

- Node tests (30) cover the section perimeter at 14/16/18/20 cm, short/ok/long
  fit states, camera/projected-wrist invariance across bracelet widths, the
  single specification, standard/flat edge/interior switches including the
  corrected edge wording in EN/FA, edited-master resampling round trips and
  `deriveProjectStage` legacy compatibility.
- Browser tests cover direct width cards and custom width in Create, width
  preview/result signature equality, dimension and materials recalculation,
  the 16 → 8 → 5 → 12 → 16 automatic round trip, clickable simulator width
  cards in Create and saved projects, fixed hand/camera/view/zoom/wrist, saved
  prepared-source and original-image digests, explicit apply with cancel/accept
  progress confirmation, manual-edit preservation, legacy seeded projects for
  all four stages and Projects filters, short/ok states, the measured
  cross-section, 1:1 screen calibration, a generated A4 PDF, the two-colour
  practice, standard and Flat Alpha switch text, progress restoration,
  Persian/dark/offline and mobile layouts (183 conversion-matrix cases plus
  UI assertions, exit 0).
- Screenshots at 14/16/18/20 cm, narrow/wide bands, front/side/underside, skin
  tones, short/long bracelets and guided desktop/mobile screens were inspected
  before deployment.
- No physical bracelet has been woven for this milestone. Thread tension, real
  skin deformation, the exact closure behaviour and the printed template’s
  behaviour on every printer still need real-world checks. The geometric model
  is a fit aid, not a guarantee. No security-audit claim is made.
