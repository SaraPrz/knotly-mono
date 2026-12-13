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
- The arm is a tapered sweep of the same section. It has flat cut ends, no hand,
  no fingers and no palm. Skin deformation, band pressure and fabric bending are
  not simulated.

The renderer is a dependency-free canvas software renderer. Three.js was
evaluated but rejected for this milestone: it adds a large runtime and WebGL
context/offline complexity for a single band on a simple section, while the
software renderer keeps the app bundle and offline cache unchanged. The renderer
supports front, side and underside presets, drag rotation, wheel/pinch zoom and
a separate measured cross-section drawing.

![Wrist preview](fit/wrist-preview.png)

![Measured cross-section](fit/wrist-section.png)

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

- **Standard Alpha** (`carry: inside`, regular switch): the new thread ties both
  half-hitches; the old thread is laid along the base or dropped behind. It is
  not trapped between half-hitches.
- **Flat Alpha** in this engine (`carry: float`, `colorSwitch: flat`): at an
  **interior** switch the old thread is trapped between the new thread's two
  half-hitches; at a **row edge** the switch is ordinary. This is the original
  tucked-switch interpretation, not the “Flat Alpha 2.0” method.

The Flat Alpha 2.0 tutorial on BraceletBook was cross-checked for the 2.0
sequence: the old thread makes an upside-down half-knot under the base, is
pulled tight and put behind, then the new thread completes its knot. Knotly does
**not** claim to implement that 2.0 sequence; the coach text says “Flat Alpha”
and describes the tuck that the engine actually generates. The two-colour
practice page explicitly lets the learner compare Standard and Flat Alpha and
states the difference.

The `Two-colour switch practice` route creates a real 6-base-string project with
an edge switch and interior switches. It does not cut threads prematurely: a
last-use warning says the old tail is no longer needed in the pattern but must
stay at the back until the coach reaches the retirement step.

![Standard Alpha edge switch](fit/switch-standard.png)

![Flat Alpha interior switch](fit/switch-flat.png)

## Validation and limits

- Node tests cover the section perimeter at 14/16/18/20 cm, short/ok/long fit
  states, width comparison, the single specification, and the standard/flat
  edge/interior switch sequences.
- Browser tests cover the optional fit preview, short/ok states, the measured
  cross-section, 1:1 screen calibration, a generated A4 PDF, the two-colour
  practice, standard and Flat Alpha switches, progress restoration and mobile
  layouts.
- No physical bracelet has been woven for this milestone. Thread tension, real
  skin deformation, the exact closure behaviour and the printed template’s
  behaviour on every printer still need real-world checks. The geometric model
  is a fit aid, not a guarantee.
