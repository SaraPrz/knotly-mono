# Interactive weaving experience and learning redesign

Baseline: `ada21cd` on `feat/v2-redesign` (live `1.0.0-70ec344600`). `main` remains untouched. This pass preserves image/narrow conversion, smart cropping, hard physical width, placement/strategies, the editable pattern and immutable master, projects/drafts, the materials/planner/calibration/PDF exports, the anatomical 3D wrist simulator and Canvas2D fallback, Guided Craft, Weaving vs Preview/Practice, continuous coach navigation, themes, EN/FA, offline PWA and the existing learning routes.

## 1. Initial instructional audit — concrete problems found

Before changing UI, the rendered mobile and desktop screens, coach code, animations, SwitchLab, lessons, themes and Persian RTL layout were audited:

- **Preparation was static.** Create's Start stage and Project Prepare only listed three short setup lines beside a small generic diagram. There was no project-specific materials overview with actual base counts, working colours and cut lengths; no numbered base arrangement; no clear tape/clipboard anchoring demonstration; and the diagram used theme-dependent ink on dark backgrounds and a working-thread label that could overlap the anchor.
- **Coach had no live bracelet context.** The only live preview was a small canvas hidden inside "Pattern & more options". There was no always-visible miniature full-pattern navigator, no local row/window view with completed/current/remaining knots, and no display of inactive/carried/trapped threads from the real plan. A completed row was only represented by a number.
- **Knot animations lacked fixed diagram contrast.** `KnotAnim` used `currentColor` labels against theme card colours, a thin dark outline instead of a contrast halo, no base number, no explicit hold marker, no carried/inactive-thread visibility, and labels could overlap the base/anchor tape. Front/back was only a view-layer swap, not a clearly labelled physical viewpoint.
- **Row transitions were text only.** The first action of a row said "Row N: work left-to-right/right-to-left"; nothing showed the previous row's completed last knot, working-thread side, direction reversal, straight-edge reminder or exact first base of the new row.
- **Colour-switch visuals were a generic before/after schematic.** `SwitchDiagram` showed one static before/after picture with tiny text, did not expose physical phases or a back view, and did not explain old/new/inactive thread positions for Standard, Flat interior, Flat edge, first use or reuse. SwitchLab used a separate hardcoded phase SVG only for Flat interior and a different convention elsewhere.
- **Coach hierarchy was cluttered.** Controls and explanation competed with the action, the switch card and animation order changed across CSS passes, and compact/fast knots was hidden under "Pattern & more options". The finishing preview and done screen were summary-only.
- **Finishing was generic.** The finishing lesson offered general closure sketches; the project/coach did not show closure-specific steps from the real closure setting, distinguish the woven band from the finished wearable, or give project-specific lengths and safe trimming guidance.
- **Academy visuals were inconsistent.** Lessons used a separate hardcoded SVG palette without contrast halos, static switch labels treated Standard interior switches as "hidden beside the base", and there was no contextual return link to the current project.
- **Persian/RTL and dark mode exposed real defects.** Numbers inside RTL ratios could visually reverse, some diagram text used theme colours, and fixed-paper diagrams were not enforced in dark mode. A Persian setup action also contained an unevaluated `${firstLetter}` placeholder during review; it was fixed before delivery.

## 2. Shared instructional visual system

New/updated shared modules:

- **`src/core/instruction-model.ts`** derives all project-specific instructional state from the compiled `Plan`:
  - `knotThreadContext(plan, ki)` — active thread colour/letter/physical side before/after, base string number, carried/trapped/behind/finished inactive threads, total working threads.
  - `rowTransitionContext(plan, ki)` — previous row's completed last knot, previous working-thread side, current row direction, reversal flag, exact start base, previous last base and first/last base range.
  - `switchPhaseKeys` — ordered physical frames (`before`, `moveOld`/`liftOld`, `firstHitch`, optional `tuck`, `secondHitch`, `finished`), with tuck only for interior Flat switches; edge switches never receive a tuck frame.
  - `finishStepKeys` — six project finishing stages: `lastKnot`, `secureWork`, `tails`, `closure`, `trim`, `check`.
- **`src/ui/Instructional.tsx`** provides one visual language:
  - fixed neutral diagram paper/ink tokens (`DIAGRAM`), so light and dark themes keep identical thread/ink contrast;
  - `threadPaint(hex)` contrast halos for every thread colour (black, white, near-theme and similar adjacent colours stay visible without changing the represented thread colour);
  - reusable `ThreadStroke`, `ThreadChip`, `KnotBead`, `BaseNumberBadge`, `ViewBadge`, legends and expected-knot preview;
  - `BraceletOverview` — miniature full-pattern navigator (rows as columns) with woven/current/not-yet-woven/colour-switch states, auto-scroll and tap-to-inspect;
  - `LocalBraceletView` — project-specific local window around the current row (base strings in real order and numbers, completed/current/remaining knots in actual colours, active working-thread approach from its physical side, inactive-thread labels, direction caption).
- **`src/ui/KnotAnim.tsx`** upgraded: fixed neutral paper/ink, full-thread halos, numbered base, hold marker, tape-accurate anchor, front/back badge, inactive thread strands, carried bundle halos, clearer phase arrows and labels, faster/compact variation via the same physical phases.
- **`src/ui/SwitchDiagram.tsx`** now renders the same project-specific diagram for coach, SwitchLab and courses, with `SwitchPlayer` (play/pause, previous/next, replay, front/back, phase dots, real-colour legend and expected result). `SwitchDiagram` draws layer-ordered threads for front and back, old/new/inactive threads, base string, half-hitch formation, tuck frame and trapped-old-thread disclosure on the back view.
- **`src/ui/RowTransitionDemo.tsx`** shows the previous row's completed last knot, working-thread side, direction reversal arrow, straight-edge reminder and exact start base of the current row.
- **`src/ui/PreparationGuide.tsx`** — four project-specific steps from real plan/measurements:
  1. Materials/cut lengths (base count/length, working colours, practical pieces and join allowance);
  2. Arrange and number base strings (base 1 physical left, row-1 direction, first working colour ready);
  3. Secure (one wide tape strip across all base strings and board/clip; working threads free);
  4. Ready before knot 1 (actual base 1 colour, hold/move reference, expected first knot and result).
  Each step has one action, illustration, expected result, replay, previous/next and clickable step dots.
- **`src/ui/FinishingGuide.tsx`** — closure-specific six-step guide using the actual plan/grid/closure/wrist measurements: final knot → secure last edge knots → hide working tails at the back → closure (`braids`, `loop` or `sliding`, with distinct visual and steps) → safe trim (4 cm hidden tails, ~1.5 cm beyond braid knots; never cut base strings) → check finished fit/edges. It explicitly contrasts woven pattern dimensions with the finished wearable and labels estimates when not calibrated.
- **`src/ui/ProjectReturn.tsx`** — contextual "back to my project/weaving" link in lessons, showing saved knot location; learning never changes project progress.
- **`src/learn/diagrams.tsx`, `AlphaCourse.tsx`, `SwitchLab.tsx`** now use neutral fixed diagram paper/ink, halo thread helpers, larger labels and the shared SwitchPlayer/SwitchDiagram conventions. Static `Prep` now shows a board with one wide tape strip physically covering all base strings.
- **`src/guided.css`** adds fixed diagram styling for all light/dark cases, readable diagram typography, responsive control sizing, accessible scroll margins, coach hierarchy ordering and mobile rules (2×2 SwitchLab phases, no horizontal overflow).

## 3. Preparation, set-up and anchoring

- Create's Start stage and saved-project Prepare use `PreparationGuide` with the real `plan` and `meas` (base count, colours, practical cuts, join allowance, first knot info).
- The materials step lists actual cut lengths from the measurement engine; arrangement numbers every base string from the physical left; securing shows tape overlapping every base string and the board/table edge with working threads left free; ready shows base 1 held taut, the working thread crossing over/under/through and the expected result badge.
- The persistent hold/move reference in the guide shows the same first-knot texts used by the coach; no floating objects or unexplained arrows.
- The old `SetupDiagram.tsx` remains in the repository as an unused earlier component; no screen depends on it.

## 4. Project-specific live bracelet visualization

- **Always-visible miniature full-pattern overview** (`coach-overview`, `BraceletOverview`): every knot is placed from the real plan, shows exact pattern colours, woven/current/not-yet-woven states, colour-switch markers and tap-to-jump.
- **Larger local action-focused view** (`coach-live-view`, `LocalBraceletView`): shows neighbouring rows with the current row band, every base string in real order/number, completed knots marked, current knot ringed with its thread letter, remaining knots shown only as unworked outlines (never as completed), working thread approaching from its real physical side, actual base and active colours, inactive thread chips and front/back annotation.
- Both update after Next/Back, row/knot/colour jumps, mini-map taps, language/theme changes and preview/return without changing saved progress.

## 5. Physically meaningful knot, row and colour-switch demonstrations

### Half-hitch animation

`KnotAnim` keeps one continuous path per half-hitch through the over → under/through loop → pull phases; back-layer runs are drawn under the base, front runs over it; carried and inactive threads are visible; the base string stays straight and marked HOLD; each half-hitch completes and the expected-knot preview shows the completed front/back result. Compact mode plays the same phases faster, never differently.

### Row transitions

At the first action of each row, `RowTransitionDemo` uses the new `rowTransitionContext`:
- Row 1: shows base 1 physical left, working-thread approach side, direction arrow and first knot.
- Row N: shows row N−1's completed last knot on its real base, the working-thread side after it, the path around to the new row's first base, the exact start base, whether direction reverses, and the straight-edge reminder for that base.

### Colour switches (project-specific phases)

`SwitchPlayer` drives all colour-switch views from `ColorSwitchInfo` and the compiled plan:
- **Standard/ordinary switches** (including Standard interior and all edge switches): old thread moves behind the work and out of the new knot; new thread ties both half-hitches.
- **Flat Alpha interior switches**: old thread is lifted aside, first half-hitch is tied with the new thread, old thread is laid across, second half-hitch traps it between the two half-hitches at the back.
- **Flat Alpha edge switches**: ordinary switch, never tucked; the coach/lesson explicitly says not to tuck an edge knot.
- First use/reuse/returning colours, carry mode, float-before-switch positions, retiring tails ("do not cut yet") and real old/new/base colours are read from `colorSwitchInfo`, not a generic two-colour example.
- Front and back views use the same plan state with different layer order and explicit front/back captions; a back-view trapped label is drawn above thread layers so it stays readable.

### Craft reference check and unresolved uncertainty

Craft rules were cross-checked against BraceletBook tutorial 106 (“How To Make Color Switches In An Alpha”, https://www.braceletbook.com/tutorials/106_how-to-make-color-switches-in-an-alpha/):
- ordinary/edge switch: old working thread goes behind the work and out of the knot path to the side; the new thread ties both half-hitches; edge knots are never tucked;
- Flat Alpha (tutorial-106 interpretation): ordinary switches at edges, old thread trapped between first and second half-hitches only at interior switches.

BraceletBook tutorial 170 (“Flat alpha technique 2.0”) is a different sequence (old thread makes an upside-down half-knot under the base, is tightened/put behind, then the new thread completes its knot). Knotly implements the tutorial-106 tucked switch and does **not** label it Flat Alpha 2.0. The “carry inside” setting continues to describe how idle strings travel inside row knots generally; at a colour switch this pass now consistently moves the switched-out working thread behind the work/out of the new knot, and only Flat interior switches trap it between half-hitches. This wording change was applied to `instructions.ts`, the coach/SwitchPlayer, SwitchLab, Alpha course, Two-colour practice, the static lesson and i18n strings, with unit/browser tests asserting the distinction.

**Unresolved uncertainty / not physically validated:** no real sample has been woven to verify these instructions. Thread positions are derived from the engine and reference mechanics, not physical trial; real-thread tension, knot bulk, whether a particular yarn hides/traps neatly, and exact thread consumption/closure fit remain unverified until a sample is woven. No claim of physical, anatomical/clinical or security validation is made.

## 6. Coach UX, Beginner/Compact modes and finishing

- Coach hierarchy in the final layout: current row/knot + direction → what to do now with hold/move → large demonstration (`RowTransitionDemo` when starting a row + `KnotAnim`) → switch phase player when relevant → expected knot result → supporting troubleshooting/options → fixed Back/Next. Navigation/jump/overview stay compact above.
- **Beginner** is default: one physical motion at a time, three half-hitch phase buttons, hold/move card, row-transition demo, full switch explanation.
- **Compact** is available from the coach pill and the Coach detail-level segmented control in "Pattern & more options" (`Beginner — Guided actions` / `Compact — Fast knots` for existing accessibility names): shows knot/colour/base/direction summary, smaller visualization, hides per-motion hold/move and phase buttons, advances one knot per confirmation, and plays the same physical animation faster. Switching levels never changes `ki`, action index or half-hitch phase; switching back restores the exact prior text/phase. Preview/fast navigation still never writes saved progress.
- Front/back is directly toggleable in the animation area (`Front view` / `Back view`) with explicit badges in both the knot and switch diagrams.
- **Finishing** now appears in the coach finishing preview, the completed screen and Project Complete, always built from the project's closure setting and real dimensions. The preview/done screens preserve the existing "Return to my weaving" / "Back to weaving" behavior and never write progress while previewing. The finishing lesson includes an interactive closure-type practice (`FinishingPractice`) using the same `FinishingGuide`.

## 7. Learning Academy

- Knot School, Alpha course, Flat Alpha/SwitchLab and Two-colour practice use the same `KnotAnim`, `SwitchPlayer`/`SwitchDiagram`, fixed neutral diagram paper and halo conventions.
- Lessons show fixed paper backgrounds and readable contrast in dark mode.
- Finishing lesson steps were rewritten to match the safe project finishing guidance (finishing the tails, closure-specific braids/loop/sliding steps, ~4 cm hidden tail trim, never cutting base/braided sections) and includes an interactive closure practice.
- Every special lesson route and guided lesson shows a contextual return link to the most recent project (or saved weaving) without changing progress.
- Alpha course diagrams (`AlphaVsNormalDiagram`, `RowSetupDiagram`, `DirectionDiagram`) were moved to fixed neutral paper/ink so dark/Persian themes do not invert them.

## 8. Files changed (this pass)

New:
- `src/core/instruction-model.ts`
- `src/ui/Instructional.tsx`
- `src/ui/PreparationGuide.tsx`
- `src/ui/FinishingGuide.tsx`
- `src/ui/RowTransitionDemo.tsx`
- `src/ui/ProjectReturn.tsx`
- `scripts/test-instructional.mjs`
- `scripts/capture-instructional-evidence.mjs`
- `scripts/record-instructional-videos.mjs`
- `docs/interactive-weaving-experience.md`
- `docs/instructional/` (before/after screenshots + 6 videos)

Modified:
- `src/core/instructions.ts` — Standard/ordinary switch wording now behind/out of new knot; steps unchanged where existing saved-action index compatibility matters.
- `src/ui/KnotAnim.tsx`, `src/ui/SwitchDiagram.tsx`, `src/ui/SetupDiagram.tsx` (retained), `src/guided.css`
- `src/ui/Weave.tsx` — overview, local view, row transition, switch player, Beginner/Compact, front/back toggle, finishing guide, fixed-paper labels, RTL ratio bidi isolation.
- `src/ui/Create.tsx`, `src/ui/Project.tsx` — PreparationGuide integration, finishing guide on Complete.
- `src/learn/SwitchLab.tsx`, `src/learn/Learn.tsx`, `src/learn/AlphaCourse.tsx`, `src/learn/TwoColorSwitch.tsx`, `src/learn/diagrams.tsx`, `src/learn/lessons.tsx`, `src/ui/i18n.ts`
- `tests/engine.test.ts` — new instruction-model test and corrected Standard/Flat assertions.
- `README.md`

## 9. Validation and evidence

Automated:
- `npm run typecheck` passes.
- `npm test` passes: 35 tests, including new `instruction-model` test for thread context, row transitions, Standard/Flat/edge phase ordering and finishing steps.
- `scripts/test-instructional.mjs` passes: Projects A (2-colour Standard two-colour), B (multicolour Flat Alpha with interior tuck + ordinary edge + loop finishing), C (manually edited all-green pattern: 5×10 plan grid with full 5×6 edited motif and only plan background rows, no fallback to old source colour), contrast (black base/white/base-like cream threads), setup 4-step guide, first knot/expected result, row reversal, Standard phase sequence (no tuck), Flat interior phase sequence (tuck between half-hitches) and back-view trapped label, Flat edge sequence (no tuck), inactive threads, preview isolation, exact return restoration of knot/action/half-hitch phase, Beginner/Compact switching without reset and compact preview stepping, finishing braids/loop, Persian RTL dark mode preserving the identical physical knot/action/phase, fixed diagram paper/ink in dark mode, lessons/return links, 320/390/430/desktop overflow checks and offline reload.
- Existing regressions: `test-browser.mjs`, `test-features.mjs`, `test-editor.mjs`, `test-usability.mjs`, `test-coach.mjs`, `test-coach-continuous.mjs`, `test-voice-removed.mjs`, `pattern-audit.mjs` all pass on the final build.
- Production build passes; PWA/service worker precache unchanged in mechanism.

Human-readable evidence (`docs/instructional/`):
- Genuine before screenshots from baseline `ada21cd` (`before-*.png`) vs current (`after-*.png`) for: setup/anchoring, first coach knot, row reversal, Standard switch, Flat interior switch, Flat edge switch, finishing preview, fast/compact coach, Flat Alpha lesson and Persian dark mode.
- Additional current screenshots: `after-setup-materials/arrange/secure/ready.png`, `after-first-knot.png`, `after-row-transition-detail.png`, `after-completed-first-row.png`, `after-switch-standard(-card/-back).png`, `after-switch-flat-interior(-card)/back/edge.png`, `after-front-back-guidance.png`, `after-coach-beginner.png`, `after-coach-compact.png`, `after-finishing-braids/loop.png`, `after-lesson-knot-school.png`, `after-lesson-flat-lab.png`, `after-lesson-finishing.png`, `after-fa-dark-coach/setup/finishing.png`, `after-contrast-threads.png`, `after-coach-320/430/desktop.png`.
- Short videos: `setup-to-first-knot.webm`, `continuous-several-knots.webm`, `standard-switch.webm`, `flat-switch.webm`, `jump-later-and-continue.webm`, `finishing-guide.webm`.
- Screenshots and sampled video frames were inspected during review; defects found and fixed included: KnotAnim badge covered by the anchor tape, Setup ready illustration clipped bottom text and Persian `${firstLetter}` placeholder, RowTransition label/pill overlaps, SwitchDiagram back-view trapped label hidden by thread layers, tiny SwitchDiagram typography, SwitchLab four-column phase squeeze on mobile, and old Standard-switch “hidden inside the knot” wording.

## 10. Limitations

- No physical sample was woven; all mechanics, vocabulary and visuals are engine/design-derived. Beginners should still test a small real-thread sample and calibrate before trusting dimensions.
- Exact physical visibility of a trapped old thread (Flat interior) or a hidden carried thread depends on yarn thickness/tension; the diagram represents the intended mechanical path, not a guarantee of appearance.
- Complex/narrow patterns remain limited by knot resolution (see earlier narrow-width docs); instructional visuals cannot make a too-coarse pattern recognizable.
- The baseline `before-*` screenshots use the same seeded projects and viewport where the old UI had an equivalent state; there was no old row-transition/local-view/finishing-step UI to capture, so those after images are new capabilities.
- Offline reload was verified in Chromium desktop; installation on a physical Android device was not re-tested in this pass.
- Mimosa pre-commit/pre-push scans remain incomplete (`library_source/library_source_limit_exceeded`, `callgraph/callgraph_fact_partial`). No security audit is claimed.
- No anatomical/clinical validation is claimed; the existing anatomical simulator remains a generic reference model with Canvas2D fallback.
