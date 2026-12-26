# Voice removal, smarter narrow conversion and beginner simplification

Baseline for this pass: `dd7f2cb` on `feat/v2-redesign`. The approved Guided Craft flow, accepted anatomical wrist simulator + Canvas2D fallback, sizing/materials planner, editor repair tools, saved projects, immutable edited-master rules and continuous coach navigation are preserved.

## 1. Voice narration removed

- Removed `speechSynthesis` / `SpeechSynthesisUtterance` playback from the weaving coach and all speech-related effects; there was no separate TTS implementation in lessons.
- Removed the coach volume/mute toggle, the Settings voice toggle, `AppSettings.voice`, the `voice`/`voiceHint` strings and unused volume/mute icons.
- `StoreProvider` strips a legacy stored `voice` flag when loading settings and writes the cleaned settings back, so an old profile cannot reactivate voice.
- Visual knot animations, half-hitch phase controls and instructional text are unchanged. No replacement voice was added.
- `scripts/test-voice-removed.mjs` seeds a legacy `voice: true` profile with spies on `speechSynthesis`/`SpeechSynthesisUtterance`, checks Settings has no voice control, verifies the stored flag is removed, visits the coach and lesson, and asserts zero speech calls/utterances.

## 2. Narrow-width conversion: smarter preparation and honest recommendation

### Smart cropping / foreground isolation

- `focusSubject` now crops uniform outer margins for any confidently uniform opaque border as well as transparent artwork (the original image stays untouched as `sourceOriginal`, and the prepared cropped canvas is what conversion/width regeneration use).
- Crop padding was reduced from 7% to 4% so narrow widths keep more useful subject area.
- The cropped source is re-profiled for width recommendations, so detail positions/counts match the image actually converted.
- Example: the flat mushroom-house illustration keeps its subject proportions instead of being letterboxed into the square source frame; at 3.6 cm the grid changes from 14×12 to 19×12 using available bracelet length, and at 2.4 cm from 10×8 to 13×8 — width remains fixed.

### Placement, length and feature priority

- Picture placement (`Along the bracelet` / `Across (upright)`) is now a visible Size control instead of being buried in advanced settings; changing it regenerates the real pattern at the same width.
- Automatic length continues to use the available bracelet length to preserve the source aspect; the compact Size planner now exposes automatic vs custom length and practical thread cuts without duplicating the full planner.
- Candidate comparison now scores shape, feature retention, silhouette, visual error and weaveability on one scale (`qualityScore`). The strongest result is recommended instead of forcing `narrow-recognizable`; only genuinely different, useful alternatives within a small quality margin are shown in the UI. Forced four-way distinctness was removed from generation.
- Flat illustrations can therefore recommend a cleaned/minimalist/topology candidate when it preserves defining features better than the raw downsampling, while transparent characters still prefer a candidate with visible shoulders and eyes.
- The audit now reports distinct-style counts instead of failing unless four are produced (`{"2":11,"3":26,"4":18}` across 55 rows), and checks that every shown recommendation is not weaker than another shown candidate.
- Width-fit guidance is visible directly under the width cards (not hidden in advanced fit): it states how many detected details survive, when the grid is coarse, and that the selected width stays fixed.

### Editor reference overlay

- `DraftPatternEditor` now has a **Reference overlay** toggle with opacity slider. The source is framed with the same frame/aspect as conversion so the photo lines up with the knot grid; the overlay is visual only.
- The full saved-project editor (`Editor.tsx`) also has a reference overlay using the prepared `project-source:<id>` blob (falling back to the imported image and its saved conversion frame).
- Mirror/repair/show-edits tools and immutable-master behavior are unchanged; overlay state never modifies cells or masters.

### Same-width visual comparison (baseline `dd7f2cb` vs updated)

No user-specific source image, generated result or manually corrected pattern was supplied in the workspace or session, so none was fabricated. Comparisons use repository fixtures at the same requested physical width; diagnostic audit panels still show role comparisons, while the app UI only offers useful styles.

- [mushroom_flat 3.6 cm](narrow-width/compare-dd7f2cb-mushroom_flat-3.6cm.png): cropped 19×12 proportions, 5 colours, 2 details, symmetric house with windows/door; previous 14×12 was letterboxed and had one detail.
- [mushroom_flat 2.4 cm](narrow-width/compare-dd7f2cb-mushroom_flat-2.4cm.png): cropped 13×8 uses available length; 3 colours, 1 detail; still a coarse abstraction.
- [character 1.8 cm](narrow-width/compare-dd7f2cb-character-1.8cm.png): 6×6, cleaner silhouette, feature loss 0, symmetry applied.
- [char_transparent 3.0 cm](narrow-width/compare-dd7f2cb-char_transparent-3cm.png): visible grey shoulders, 2 symmetric eyes, symmetric silhouette.
- [small_eyes 1.8 cm](narrow-width/compare-dd7f2cb-small_eyes-1.8cm.png): two symmetric eyes, exact symmetry.
- [heart_transparent 1.8 cm](narrow-width/compare-dd7f2cb-heart_transparent-1.8cm.png), [logo_ring 2.4 cm](narrow-width/compare-dd7f2cb-logo_ring-2.4cm.png) and [character 3.6 cm](narrow-width/compare-dd7f2cb-character-3.6cm.png): strongest candidate now selected by quality score; distinct alternatives vary by row (2–4 styles) instead of inventing inferior fourth candidates.

### Honest limits

- The exact user-specific failure cannot be reproduced without their source image and manually corrected output.
- 1.5–1.8 cm (4–6 knots across) remains physically too coarse for detailed faces; the result is an honest simplified silhouette.
- Automatic cropping only isolates subjects when the outer background is confidently uniform (or transparent); busy photos still use the subject brush/manual crop.
- Complex illustrations and the licensed Great Wave holdout remain abstract at narrow widths; automated metrics are aids, not proof of recognizability.
- Smart cropping changes available length, never the requested width; physical size/thread numbers remain estimates until calibrated with a sample.

## 3. Beginner usability simplification

Mobile screenshots before (baseline `dd7f2cb`) and after are in `docs/usability/` (`before-*.png` / `after-*.png`, 390 px unless noted; 320 px coach included).

### Design → Size → Review → Prepare → Start

- Navigation uses clear five-step terminology: Design, Size, Review, Prepare, Start (Persian equivalents updated).
- **Design:** concise heading; picture/pattern preview, change picture, ready patterns, fix individual knots; auto-trim note with one-click original restore is visible; removed the duplicate design-stage raw "See other pattern versions" control list.
- **Size:** top summary bar shows width × woven length, base threads, working threads, colours, time and practical thread cut. Width cards show real patterns, cm/base strings/detail status; visible width-fit guidance; picture placement is primary; custom width/full comparison and technical fit remain in one disclosure. The compact length/thread plan keeps automatic vs custom length, practical thread cuts and full calculations/thread list inside optional disclosures; duplicate length-mode control was removed.
- **Review:** shorter heading, front-only preview switch, summary card, wrist/actual-size tools, all measurements disclosure, one optional fine-tune block. Removed the duplicate "other pattern versions" list and redundant mirrored-back explanation.
- **Prepare:** one thread-cutting checklist with visual flat figure, practical cut lengths, estimated need, a single long-thread help disclosure, one tools check and auto-saved progress. The duplicate base-string setup checkbox moved exclusively to the setup step.
- **Start:** new shared visual setup diagram (anchored base strings, base 1 left, working thread), three concise setup steps, summary and one primary **Start weaving** action; **Save for later** remains a secondary option.
- **Saved projects:** Prepare stage uses the same visual setup diagram and shorter copy while keeping the checklist, calibration and one Start weaving action.

### Coach

- Action-first visual order: location → current physical action → large knot animation → supporting thread/switch state. The current thread card is hidden when a switch card already shows it.
- Knot animation enlarged to 300 px on mobile (318 px desktop) and positioned directly under the instruction.
- Added a clearly labelled **Next colour** control in the top navigation strip; row/knot navigation and Jump… remain available.
- Bottom Back / Next controls remain fixed and prominent; mode bar keeps explicit **Weaving mode** vs **Preview / Practice** separation with Return to my weaving.
- Removed the redundant bottom explanatory paragraph; troubleshooting, full step list, view selector, speed and live progress remain contextual under disclosures.

### Full beginner journey validation

`scripts/test-usability.mjs` runs the real upload → Design → Size → Review → Prepare → Start → Coach → Practice/Return journey at 390 px and checks 320 px overflow; it asserts visible summary/thread counts, width guidance, no duplicate candidate/length controls, visual setup guide, action-first coach order, animation size and next-colour control. `scripts/test-browser.mjs` continues to cover the full journey, projects, simulator, planner, PDF/RTL/dark mode and persisted drafts.

## Validation summary

- `npm run typecheck`, `npm test` (34 tests) pass.
- `scripts/test-voice-removed.mjs`, `scripts/test-usability.mjs`, `scripts/test-editor.mjs`, `scripts/test-features.mjs`, `scripts/test-coach.mjs`, `scripts/test-coach-continuous.mjs`, `scripts/pattern-audit.mjs` (55 rows, 2–4 distinct styles) and full `scripts/test-browser.mjs` pass.
- Physical measurements/thread consumption remain estimates until a real sample is woven and calibrated. No anatomical/clinical validation or security audit is claimed; the Mimosa scan remains incomplete.
