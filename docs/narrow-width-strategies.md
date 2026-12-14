# Narrow-width pattern strategies

Narrow bracelets are treated as separate pixel-art designs, not resized wide
patterns. The legacy candidate ranking (`recommended`, `topology`, `easy`,
`detail`, `protected`, row-optimized and original-engine candidates) remains
available as a fallback; the new layer in `src/core/narrow-strategies.ts`
builds three user-facing strategies on the same candidate set and source
constraints.

## Strategies

- **Closest to original** — chooses the candidate that best matches source
  features (holes/marks from the source-only analyser when available), then
  colour and edge error; keeps the most source detail possible at that width.
- **Simplified** — removes resolution-level noise (tiny disconnected
  components and isolated cells), smooths single-cell islands and preserves
  the main silhouettes, contours, colour regions and enclosed openings.
- **Easy to weave** — stronger component cleanup, shorter runs merged only
  when trapped between the same colour, and at most two working colours plus
  the background (protected colours are kept), reducing colour switches and
  working-thread handling.

## Optional feature protection

In the Design stage, "Protect important details" lets the user tap the framed
source (or toggle detected openings/marks). Each protected point reserves its
nearest knot across width changes. If two protected details collapse onto the
same knot or an opening cannot remain enclosed at a narrow width, the app shows
a conflict message with the kept/total count instead of hiding the loss.

## Provenance and manual edits

- The draft stores the immutable source, original conversion parameters, the
  selected strategy, protected points and the edited master grid.
- Saved projects now include optional `sourceConversion` (backward-compatible,
  schema stays 1) with original params, orientation, strategy, selected
  candidate, protected points, edited master and source dimensions.
- Width regeneration from a saved project reuses those saved params and
  strategy.
- Manual edits are still resampled from the original edited master (never
  from a previous resized preview) and protection points are re-applied.

## Benchmark

Run:

```bash
node scripts/strategy-benchmark.mjs
```

It writes `.test/strategy-bench/results.json`, `comparison.html` and PNGs for:
character, transparent character, silhouette, logo/thin outline, facial
features, flat pixel art, lettering and five independent holdout images at
5, 6, 8, 10, 12, 16 and 20 base strings (84 rows). All strategies use the same
source, frame, target grid, colour budget and physical constraints.

Latest run summary (84 rows; geometric metrics only):

| Strategy | Avg changes/row | Isolated cells | Colours | Source feature recall | Silhouette IoU |
|---|---:|---:|---:|---:|---:|
| Previous recommendation | 1.69 | 1.65 | 2.74 | 0.29 | 0.88 |
| Closest to original | 1.95 | 3.07 | 2.80 | 0.29 | 0.81 |
| Simplified | 1.71 | 0.06 | 2.54 | 0.20 | 0.70 |
| Easy to weave | 1.34 | 0.02 | 2.23 | 0.11 | 0.57 |

Interpretation: Easy to weave reduces average colour switches per row by about
21% versus Simplified and 33% versus Closest, and uses fewer threads, at the
cost of lower silhouette/feature scores. Simplified removes nearly all isolated
knots but also drops some small features. Closest stays closest in source
feature recall but is not always the best coarse-IoU candidate. No numeric
score proves subjective recognizability; inspect the per-width images,
especially at 5–6 base strings where even the best strategy is a rough
abstraction of detailed art. The holdout images were not used to tune this
layer.
