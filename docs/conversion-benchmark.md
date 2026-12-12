# Conversion benchmark: previous commit vs current branch

This benchmark answers one question: with the **same source, framing, width and colour budget**, does the current engine preserve more recognizable source features than the engine at `fa5844a`?

It is a regression tool, not a perceptual-quality proof.

## Method

- Previous engine: clean worktree at `fa5844a9d7908a7a645fde7ab1c681e88485a392`.
- Current engine: `feat/v2-redesign` with the topology-aware candidates and profile/framing fixes.
- Same fixtures and measurements in both runs; a neutral benchmark bundle imports each branch's own `src/core` code.
- Widths: 5, 8, 12 and 16 base strings (1.5, 2.4, 3.6 and 4.8 cm at the 0.30 cm standard calibration).
- Fixed colour budgets per fixture: character 2, transparent character 3, dark character 2, silhouette 2, logo 3, small eyes 2, mushroom 4.
- The transparent fixtures use the same selected background mode in both runs.
- Metrics:
  - **Details**: enclosed background holes plus small interior marks (eyes, highlights, counters).
  - **IoU**: coarse silhouette overlap between the source board and the motif. It is not human recognizability.
  - **Probes**: whether representative source colours survive at named points (eyes, horns, ears, tail, window, grass, etc.).
  - **error / edge**: the existing weighted OKLab reconstruction and edge objectives.

The fixtures are synthetic and were made for this project. They are **not an independent holdout set**, and no result here establishes how a real Hollow Knight screenshot or a woven bracelet will look.

## Selected before/after results

| Fixture / width | Previous commit | Current branch |
|---|---|---|
| Character, 12 strings (3.6 cm) | 0 details, IoU 1.0, probes 2/6 | 2 details, IoU 0.58, probes 4/6 |
| Transparent character, 12 strings | 0 details, IoU 0.86, probes 7/7 | 1 detail, IoU 0.84, probes 7/7 |
| Transparent character, 16 strings | 0 details, IoU 0.95, probes 7/7 | 2 details, IoU 0.97, probes 7/7 |
| Silhouette cat, 5 strings | 0 details, IoU 0.57, probes 2/6 | 0 details, IoU 1.0, probes 4/6 |
| Small eyes, 16 strings | 0 details, IoU 1.0, probes 6/6 | 2 details, IoU 0.91, probes 4/6 |
| Logo ring, 16 strings | 1 detail, IoU 0.98, probes 5/6 | 1 detail, IoU 1.0, probes 6/6 |
| Mushroom, 12 strings | 0 details, IoU 0.73, probes 3/5 | 0 details, IoU 0.87, probes 3/5 |
| Mushroom, 16 strings | 0 details, IoU 0.79, probes 5/5 | 0 details, IoU 0.86, probes 5/5 |

### Character, 12 strings: previous

![Previous character pattern](benchmark/character-s12-before.png)

### Character, 12 strings: current

![Current character pattern](benchmark/character-s12-after.png)

The previous output is a pale U with no eyes. The current output has horns and two eye holes. Its silhouette IoU is lower because the dark cloak merges with the dark background; the features that make the character recognizable are present.

### Transparent character, 12 strings: previous

![Previous transparent character](benchmark/char-transparent-s12-before.png)

### Transparent character, 12 strings: current

![Current transparent character](benchmark/char-transparent-s12-after.png)

The previous profile chose a cream background from opaque border samples inside a transparent PNG, making the pale mask almost disappear. The current profile treats transparency as the background and chooses a contrasting dark field.

### Silhouette, 5 strings

Previous: two isolated blocks. Current: a connected cat silhouette with ears and a more complete outline. The tail and whiskers are still not represented at 1.5 cm.

![Previous silhouette](benchmark/silhouette-s5-before.png)
![Current silhouette](benchmark/silhouette-s5-after.png)

### Mushroom, 16 strings

![Previous mushroom](benchmark/mushroom-s16-before.png)
![Current mushroom](benchmark/mushroom-s16-after.png)

Shape fidelity improves, but the windows, spots and grass are still not reliable at this width. The complex multi-colour illustration intentionally keeps the conservative ranking rather than the feature-first ranking.

## Cases where the change is worse

These are real trade-offs, not rounding noise:

- Dark character, 12 strings: previous IoU 1.0 and probes 5/6; current IoU 0.74 and probes 4/6. Both show one merged eye; the current silhouette is blockier.
- Small eyes, 12 strings: previous IoU 1.0 and probes 6/6; current IoU 0.63 and probes 6/6. The current pattern shows antennae but loses silhouette.
- Logo ring, 5 strings: current preserves a hole but has IoU 0.20; previous has no hole but IoU 1.0. At 1.5 cm neither is a good logo.
- Complex mushroom: still not a recognizable house. It needs more knots and/or manual correction.

The new ranker is therefore **not** universally better. It is enabled only for two-colour flat art (and explicit-background art up to four colours); complex multi-colour sources keep the previous ranking with a silhouette guard. The topology candidate remains available as an alternative rather than being forced as the recommendation.

## Reproduce

```bash
npm ci
npm install --prefix .browser-tools --no-save --package-lock=false playwright@1.51.1
node .browser-tools/node_modules/playwright/cli.js install chromium
npm run benchmark
```

Outputs: `.test/bench/results.json`, `.test/bench/comparison.html`, and every source/candidate PNG. The benchmark is a manual/local step in this milestone; it is not wired into CI because the available GitHub token cannot modify workflow files. CI still runs the browser matrix and uploads its own comparison artifacts.

## What this does not establish

- It does not prove that lower error is a better-looking bracelet.
- It does not cover real photographs, compressed illustrations or an independent artist holdout.
- It does not validate physical weaving, thread behaviour or the Flat Alpha technique.
- It does not establish that a narrow bracelet can show two eyes when the source geometry does not allow it; the width screen must still explain the physical limit.
