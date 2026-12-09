# Knotly Mono: independent development
Baseline: SaraPrz/knotly @ d3982a2ea35293c92143c61080c29eec0e2e64e0. No upstream changes.

This branch starts with edition isolation (IndexedDB and service-worker caches), conservative conversion fixes, and a real-browser CI gate. The original source image is kept by default; cropping and background removal are opt-in. Binary threshold sampling honors the selected polarity; cleanup uses source votes rather than deleting every isolated cell. This is not a semantic segmentation engine or a demonstrated benchmark win. The browser matrix and synthetic cases are regression checks, not a perceptual quality benchmark.

Next acceptance gates:
1. Compare both engines on same source, framing, width and palette constraints; include silhouettes, lettering, fine details, photos and an independent holdout. Publish every output and quality failures.
2. Build candidate ranking that trades fidelity against actual weaving complexity; add subject mask editing and responsive worker processing.
3. Simplify the creation path without removing advanced controls; preserve bilingual and offline behavior.
4. Redesign lessons around physical thread practice, one motion at a time; validate actual Flat Alpha color changes and edge technique against reliable craft references and a real woven sample. Do not claim physical validation from software tests.
5. Verify independent installed PWA identity, scoped offline caches, project persistence and Android use before release.

Do not deploy the development branch to Pages. Main stays at the baseline until the candidate is verified and approved.
