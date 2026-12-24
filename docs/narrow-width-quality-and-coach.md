# Coach continuous-navigation fix and narrow-width quality follow-up

Baseline for this pass: `a323297` on `feat/v2-redesign`. The accepted Guided Craft flow, wrist simulator, sizing/materials planner, saved projects, immutable edited masters and Standard/Flat Alpha rules are preserved.

## 1. Weaving coach: continuous navigation after jumps

### Reproduced failure on `a323297`

Using a real three-colour bracelet project (`tests` fixture grid, 56 knots), jumping to a later colour switch on `a323297` showed:

- At the last action of the jumped knot (for example `4 / 4 actions`, half-hitch phase `3`), repeated clicks on **Next demo step** did nothing; the knot/action/phase stopped changing.
- The Back button was disabled at the first action of any later knot, so backward navigation from a new knot was blocked.

The failure was in `Weave.tsx` preview-mode `nextAction` / `prevAction`: they only walked steps inside the current knot, stopped at the knot boundary and did not move to the next/previous knot or the finishing preview.

### Fixed behavior

- **Guided Preview:** Next walks half-hitch phases (0→1→2), actions, then the next knot; after the last action of the last knot it opens the clear **Finishing preview**. Back reverses phases, actions and crosses to the previous knot's last action/phase.
- **Fast Preview:** Next advances one whole knot at a time (finishing preview at the end); Back crosses to the previous knot start, matching weaving-mode fast behavior. Button labels reflect Next knot / Finish preview.
- **Back availability:** enabled at action 0 of any later knot, disabled only at the start of the first knot.
- **Animation/state reset:** jumping, returning or changing progress stops playback, resets the half-hitch phase, closes switch-detail state when leaving a switch knot, and increments the animation replay key.
- **Ending:** reaching the end of the last knot opens `coach-finish-preview` with the finishing instruction/preview and **Return to my weaving**.
- **Progress isolation:** preview navigation and demo stepping never persist; returning restores the exact saved knot, action and half-hitch phase; visibility/reload during preview keeps the saved weaving snapshot. Confirmed **Set my progress here** behavior is unchanged.

### Regression test and video evidence

`node scripts/test-coach-continuous.mjs`:

- Standard Alpha: saved at knot 4 / action 2 / half-hitch phase 1. Jumps to a row-7 colour switch (knot index 48, overall knot 49) and clicks Next through all remaining actions, then calls Back/Next across the first new knot boundary and continues through knots 48–55 and rows 7–8 (63 forward clicks) to the finishing preview. Verifies action/half-hitch/knot-boundary Back, animation reset, progress unchanged, exact return restoration, and finish ending.
- Fast mode: exercises Back/Next across knots and reaches the finishing preview, then verifies return restores knot 4 / action 2 / phase 1.
- Flat Alpha: jumps to an interior-tuck switch at row 7 (knot index 45), continues through 100 forward clicks across 11 remaining knots to the finishing preview, with Back across a knot boundary, tuck sequence shown, switch details reset, and progress unchanged.

Result: `Continuous coach navigation checks passed` with `standardTargetKnot:48`, `standardForwardClicks:63`, `standardVisitedRows:[7,8]`, `standardSwitchKnots:[48,50,52,53,55]`, `fastClicks:8`, `flatTargetKnot:45`, `flatClicks:100`, `flatVisitedKnots:11`.

Video evidence (23.5 s, 700×1300): [docs/coach/continuous-navigation.webm](coach/continuous-navigation.webm). It records entering Preview via the jump panel, jumping to the row-7 edge colour switch (overall knot 49), stepping Next continuously through every remaining action, knot and row with a Back/Next knot-boundary check, and the finishing preview.

## 2. Narrow-width quality: evidence-based targeted fixes

### Missing user-provided assets

The workspace and recent user folders contain **no user-provided source image, generated result or manually corrected pattern** for this pass. No such file was supplied in the session and none was fabricated. The requested exact user-case comparison (original vs current vs user-corrected vs proposed) therefore cannot be completed until those files are added. All comparisons below use the repository's reproducible fixtures at identical requested widths.

### Specific failures established on `a323297`

1. **Symmetric artwork produced asymmetric ornaments.** `small_eyes` at 1.8 cm (5×6 grid) had one eye surrounded by a one-sided notch (`details 1`, `featureRecall 0`, occupancy symmetry 0.83). Hole placement and final label smoothing could modify one side only even with symmetry detected.
2. **Synthetic backgrounds swallowed dark foreground parts.** For transparent `char_transparent`, the auto contrast background was `#111111` while the dark shoulders were `#1a1e23` (nearly identical). Shoulders disappeared into the background. Palette setup also admitted anti-aliased edge colours before crisp flat fills, and kept a near-background foreground slot that could not be seen.
3. **Flat illustration symmetry.** At 2.4 cm, `mushroom_flat` had occupancy symmetry 0.75 and a cross-like asymmetric candidate; only 1 of 5 source features was retained (`featureRecall 0.2`).
4. **Coarse-grid expectations.** At 1.5–1.8 cm the grid is only 4–6 knots across; eyes, ears and thin lines cannot all fit. The width-detail copy did not clearly state that the result is a simplified interpretation at these coarse grids.

### Targeted changes (no image-specific exceptions)

- **Exact symmetry enforcement:** mirror any single-sided eye/hole to its partner when source-supported, otherwise drop the lone notch rather than leaving an asymmetric face; symmetrize silhouette occupancy and final non-mark labels for symmetric sources. Source-specific marks (for example the heart highlight) remain free to be asymmetric.
- **Synthetic-background palette safety:** for transparent/replaced backgrounds, foreground colours within 0.12 OKLab distance of the background are dropped; flat opaque colour votes (alpha ≥ 250) are considered before the global quantizer's edge-blended entries. Dark shoulders therefore map to a visible grey replacement instead of vanishing.
- **Coarse-grid explanation:** width-detail copy now states when the grid has 6 or fewer knots across/down that fine features may not fit and the pattern is a simplified interpretation of the overall shape; requested physical width is never widened.
- **Audit checks strengthened:** exact occupancy symmetry for symmetric-character fixtures at every tested width; two-eye checks for `small_eyes` at 1.8 cm and `char_transparent` at 3.0/3.6 cm; minimum contrast between `char_transparent` foreground palette colours and its synthetic background.

### Measured before/after at identical widths

Side-by-side images (previous `a323297` on top, updated on bottom; original source and four roles shown) are in `docs/narrow-width/compare-*.png`:

| Fixture / width | `a323297` | Updated |
| --- | --- | --- |
| `small_eyes` 1.8 cm (5×6) | 1 eye / asymmetric notch; occupancy symmetry 0.83; `details 1` | Two symmetric enclosed eyes; occupancy symmetry 1.00; `details 2` |
| `char_transparent` 3.0 cm (10×10) | 4 colours incl. near-invisible `#1a1e23` shoulders on `#111111`; 2 eyes | 3 colours incl. visible grey `#82807a` shoulders; 2 eyes; exact symmetry; all fg RGB distances from bg ≥ 190 |
| `char_transparent` 1.8 cm (6×6) | Dark shoulders merge with background; 4 colours | Visible grey shoulders; 3 colours; exact symmetry |
| `char_transparent` 1.5 cm (5×5) | Dark shoulders merge with background; 4 colours | Visible grey shoulders; 3 colours; exact symmetry (still a very coarse silhouette) |
| `mushroom_flat` 2.4 cm (10×8) | Occupancy symmetry 0.75; cross-like asymmetric candidate; `featureRecall 0.2` | Occupancy symmetry 1.00; symmetric red cap + grey-blue windows/door; `featureRecall 0.4`; 4 colours |
| `mushroom_flat` 3.6 cm (14×12) | Occupancy symmetry 0.94; 5 colours; details 1 | Exact symmetry; silhouette loss 0.581→0.567; still limited (see below) |
| `character` 3.6 cm (12×12) | 2 eyes; 2 colours; exact occupancy symmetry | Same measurable counts; symmetric label/occupancy checks retained |
| Audit matrix (11 sources × 5 widths = 55 rows) | 55/55 rows, four distinct same-grid candidates | 55/55 rows, four distinct same-grid candidates, palette budgets respected; stricter symmetry/eye/contrast checks pass |

### Honest remaining limits

- **No user-specific validation:** without the actual problematic image and the manually corrected pattern, the exact user case is not reproduced or confirmed fixed. Those files are required for a definitive side-by-side comparison.
- **1.5–1.8 cm (4–6 knots across) is physically too coarse** for detailed characters: eyes, ears, arms and thin lines cannot all survive. The updated results are cleaner, symmetric simplified silhouettes, not faithful portraits.
- **`mushroom_flat` at 3.6 cm remains imperfect:** the 5-colour budget cannot keep background, red cap, dark outline, pale wall, blue windows and brown door simultaneously; the result is a blocky interpretation, not a high-fidelity illustration.
- **Complex photographs/illustrations** (e.g. the independent Great Wave holdout) remain abstract at narrow widths; automated geometric/detail checks are aids, not proof of universal recognizability.
- The four candidates still share the exact requested grid and palette budget; no forced widening, no source/immutable-master mutation, no cumulative resampling.

## 3. Validation and deployment notes

- `npm run typecheck`, `npm test` (34 tests), `scripts/test-features.mjs`, `scripts/test-coach.mjs`, `scripts/test-coach-continuous.mjs`, `scripts/test-editor.mjs`, `scripts/pattern-audit.mjs` and `scripts/test-browser.mjs` pass.
- Physical dimensions and thread lengths remain estimates until checked with a real woven sample. No clinical/anatomical validation or security audit is claimed; the Mimosa pre-commit scan remains incomplete.
