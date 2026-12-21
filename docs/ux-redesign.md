# Product UX & information-architecture redesign

## Before audit (commit 9d1366b, captured on the live preview at 390 px)

The core engine and the anatomical wrist simulator were working, but the shell
and creation flow had accumulated too many parallel choices:

- **Navigation:** five bottom tabs including Library, while Projects contained
  another "My designs" library and Settings was separate from the tabs. The
  active-tab mapping sent Library to its own destination, so Create and
  Library were competing entry points.
- **Home:** a hero CTA, a separate first-knot card, an active-project card,
  a four-button Quick start grid, a Featured patterns carousel and a footer
  status line. The primary next action was not visually distinct from
  secondary exploration.
- **Create:** three stages (Design, Size, Review). Design already contained the
  strategy picker, feature protection, image cleanup, background controls,
  advanced conversion controls, alternate candidates and a large edit-pattern
  card before the user had even chosen a size. Size contained four sub-cards
  including the full finished-bracelet preview and thread-cut list, so
  Review then repeated the summary and contained the final generate button.
- **Projects:** one filter ("Active / All / Finished") did not distinguish
  ready-to-weave projects from in-progress ones, drafts were invisible, and
  clicking an in-progress project went to an intermediate hub rather than
  resuming weaving.
- **Project page:** the primary "Start weaving" CTA was buried below a long
  preparation checklist and preview; design editing and weaving progress sat
  in the same undifferentiated stack.
- **Learning:** content was strong and the Alpha course was independent, but
  there was no quick learning-path navigation across the seven categories and
  lesson screens led with long text paragraphs.
- **Draft fidelity:** interrupted drafts were re-encoded as lossy WebP; the
  same picture could convert to a slightly different automatic pattern after
  reload.

Screenshots: `docs/ux/before-home-390.png`, `before-create-390.png`,
`before-learn-390.png`.

## After information architecture

**Four primary mobile destinations:** Home, Create, Projects, Learn.
Library is a sub-flow (ready patterns) reached from Home/Create and is still
directly routable; Settings stays behind the Home header.

- **Home** — three actions only: Create a bracelet, Continue/Open current work
  (when one exists), Start learning. The old Quick start grid, Featured
  carousel and project/library counts were removed.
- **Create** — one guided five-step journey with one primary action per step.
- **My Projects** — status tabs: All, Drafts, Ready, In progress, Completed.
  Drafts resume in Create; in-progress cards have a full-width Continue
  action that opens the weaving coach directly; ready/completed open the
  project hub.
- **Learn** — seven categories and learning-path chips; independent Alpha
  course remains the recommended start when it is unfinished.
- **Settings** — unchanged destination, kept out of the main tabs.

## Five-step creation journey

1. **Choose a design** — clear start screen with Upload picture vs Browse
   ready patterns. After import the step shows your picture beside the knot
   pattern, a quick row for Change picture / Ready patterns / Fix knots, and
   the auto-chosen conversion settings. Image cleanup, background choice,
   colour count and advanced conversion controls live inside the collapsed
   "Adjust image & style" disclosure.
2. **Choose size** — wrist circumference first (14 cm tested), automatic
   recommendation card (recommended width, base strings, woven length and
   wearable circumference), synchronized width cm/base-string controls, quick
   width presets and visual per-width previews with detail trade-offs. Wrist
   14 cm produces an automatic 12.5 cm woven length with the default 2.5 cm
   closure gap. Shape/thickness, section shape, orientation and repeats stay
   behind advanced disclosures.
3. **Review & customize** — woven/grid/photo preview first, concise summary
   and Edit size, then narrow-width strategies (Closest to original /
   Simplified / Easy to weave), optional feature protection, manual knot
   editing and an "Advanced pattern options" disclosure. Optional wrist
   preview and actual-size preview stay available without being forced.
4. **Prepare materials** — measured vs estimated dimensions are separated:
   wrist circumference (measured by the user), width/woven length (estimated
   from calibration) and closure/loose ties (estimate). Exact base strings,
   each working colour, cut count and length, total thread estimate, a
   checklist that saves automatically and calibration access.
5. **Start weaving** — first-knot setup: Anchor, Hold (actual first base
   string from the plan), Move (actual first working colour/action), colour
   change guidance with a switch diagram generated from the project's real
   thread state, final summary and "Save & start weaving" which opens the
   coach directly. "Save only" remains available.

Every step keeps Back, and the draft (including step, checklist, strategy and
losslessly encoded source) is saved automatically. Revisiting an earlier step
keeps the same pattern; after the PDF-era 2D/3D/learning changes all existing
data remains compatible.

## Projects and editing separation

- Drafts (IndexedDB create-draft) appear as their own card and resume in
  Create.
- Ready to weave, In progress and Completed are distinct states based on
  actual progress.
- Project hub puts Continue/Start weaving first, with wrist preview and
  actual size beside it. Prepare materials and advanced settings sit below.
- Design editing is explicitly separated from weaving: editing the pattern
  keeps progress; changing width/base settings warns before resetting progress.
- The coach still saves each confirmed action and can be resumed after reload.

## Usability measurements

| Measure | Before | After |
|---|---:|---:|
| Primary bottom tabs | 5 | 4 |
| Home action groups above the fold / competing cards | 5+ (hero, learn, continue, quick-start, featured) | 3 (Create, Continue, Learn) |
| Creation stages | 3, with four sub-cards in Size and duplicated review/materials | 5 guided steps, one primary action each |
| Advanced conversion/protection choices on Design step | visible on step 1 | hidden in Review disclosures |
| Project status filters | 3 (Active / All / Done) | 5 explicit states incl. Drafts and Ready |
| From import to first weaving screen | import → Design → Size → Review → create project → project hub → Start weaving | import → Design → Size → Review → Materials → Weave → Save & start weaving (5 steps, direct to coach) |
| Draft fidelity after reload | lossy WebP could change automatic pattern | lossless PNG; identical pattern signature verified |

## Validation

- Actual journey inspected at 390 px, plus 320 px, 430 px and desktop
  (`docs/ux/after-*.png`).
- Complete beginner journey verified automatically: Home → upload picture →
  Design (adjust, edit, background) → Size (wrist 14/16/22/10 cm checks) →
  Review (wrist preview 3D/2D, actual size, strategies, protection) →
  Materials (checklist) → Weave setup → first coach actions → reload/resume.
- Experienced-user path verified: open existing project, edit pattern,
  advanced options, width preview/apply, materials/PDF/JSON exports.
- `npm run typecheck`, 25 Node tests and the full Playwright suite pass;
  CI build and GitHub Pages deploy pass.
- Wrist simulator untouched functionally (width-invariant hand/camera and 2D
  fallback checks remain in the suite).

## Honest remaining limitations

- Lesson bodies are still text-plus-static-diagram/SVG screens; navigation and
  resume are improved, but converting every legacy lesson into micro-
  interactions was not done in this milestone.
- The visual system retains the existing Atelier token palette and some
  legacy project-detail panels remain below the new hub; they are
  progressively disclosed rather than fully rewritten.
- Lossless draft images are larger in IndexedDB than the previous WebP drafts;
  quota storage failures are surfaced with the existing draft-save warning.
- Not physically validated; no security-audit claim is made.
