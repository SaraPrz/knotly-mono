# Reference hand simulator

## Mesh source and licence

The 3D wrist preview uses a reduced, re-indexed extraction of the MakeHuman
Community `hm08` base mesh:

- Repository: https://github.com/makehumancommunity/makehuman
- File: `makehuman/data/3dobjs/base.obj`
- Licence: CC0 1.0 Universal (explicit CC0 release, September 2020; see the
  file header and repository root).
- Bundled asset: `src/assets/hand-mesh.json` (about 91 KB, 1,896 vertices,
  3,760 triangles). Attribution and extraction notes are in
  `src/assets/HAND_MESH_LICENSE.md`.
- No external textures are needed; the skin uses a procedural PBR material and
  an optional tone selector.

Approaches considered before choosing this one:

1. A procedural superellipse forearm sweep (the previous implementation):
   small, but no fingers, palm, wrist crease or natural silhouette.
2. MPFB/MakeHuman assets exported through Blender: fully featured with human
   generator and clothing, but the Blender dependency and asset weight were
   much larger than this preview needs.
3. This direct CC0 `hm08` extraction: real anatomical hand geometry with palm,
   fingers, wrist and forearm, small enough to bundle offline and render in
   Three.js. Chosen.

The mesh was transformed so the wrist centre is at the origin, the hand points
along +Y and the forearm along -Y. It was nominally normalised to a 16 cm wrist
ring, but the reduced vertex ring's true convex-hull perimeter is about
11.8 cm; `HAND_MESH_WRIST_CM` measures that hull at runtime. Hand proportions,
finger length, nails and pose are estimates from the reference model, not
measurements of the user.

## Anatomical wrist thickness profile

Wrist circumference does **not** uniformly scale the hand, and it no longer
scales a narrow wrist slice. `handMeshData()` in `src/core/hand-geometry.ts`
divides the request into a smooth radial tissue **offset** solved against the
reference mesh:

- `axialWristWeight(y)` applies the full offset at the wrist (y = 0), tapers
  gradually toward the elbow over 20 cm of forearm (carrying 42% residual
  thickness so the forearm-to-wrist taper stays continuous), shares a smooth
  52% maximum offset with the palm between +4.6 and +7.2 cm, and fades to zero
  before the fingers.
- `wristOffsetCm(wristCm)` solves the single radial offset by bisection so the
  deformed wrist-ring convex-hull perimeter equals the requested circumference
  exactly. Offsets at 14/16/18/20/22/24 cm are 0.360 / 0.686 / 1.011 / 1.335 /
  1.659 / 1.982 cm, giving wrist ring width × depth 4.09×4.71 / 4.71×5.36 /
  5.33×6.00 / 5.94×6.64 / 6.58×7.29 / 7.21×7.93 cm.
- Each vertex moves only in X/Z along its radial direction by
  `offset × axialWristWeight(y)`; local mesh detail keeps its absolute size
  instead of being multiplied. Axial Y coordinates are never modified: hand
  length, finger lengths, pose and wrist position remain identical for every
  wrist circumference. Fingers and finger bases beyond +7.2 cm are identical to
  the reference mesh.
- This replaced the earlier narrow-plateau radial scale, which produced a
  visible localized bulge at 22 cm.

The camera uses one fixed physical viewport and target for every wrist and
bracelet. With identical zoom, the hand stays the same screen size and position
for all wrist sizes; only wrist thickness and band curvature change. Zoom
changes only when the user explicitly zooms.

## Bracelet geometry and invariance

- The bracelet band samples a smooth per-row cross-section from the deformed
  mesh over the band's axial width (`src/core/hand-geometry.ts`). It uses
  bounding extents of the deformed wrist ring (not radial-bin sampling), smooths
  the centre/axes along the forearm, expands the ellipse until every nearby
  mesh vertex is covered, and then adds ease and fabric thickness. Curvature
  adapts to each wrist while physical band width stays fixed; this prevents
  skin clipping, gaps and protruding flaps on wide cuffs.
- Closure ties start from the band ends and follow the wrist surface.
- Changing bracelet width never rebuilds or moves the hand or camera. Changing
  wrist circumference never alters physical bracelet width, knot width,
  base-string count or band axial width (auto-fit changes woven length only).
  Tests cover the smooth axial offset profile, exact wrist hull perimeters at
  14/16/18/20/22/24 cm, untouched hand/finger vertices, unchanged axial bounds
  and camera framing, band curvature growth and no-clipping coverage for
  2.4/3.6/4.8 cm bands across those wrist sizes.
- Both the WebGL renderer and the Canvas2D fallback use the same deformed mesh,
  band profiles and fixed camera. The 2D fallback recomputes normals from the
  deformed positions.
- The band is built from the same woven texture, physical width/length and
  closure gap as the 2D measured cross-section and actual-size preview.

## WebGL failure and functional 2D fallback

If WebGL2 context creation fails, the Three.js lazy chunk throws, WebGL context
is lost, or the scene does not become ready within 5 seconds, `WristFit` shows
`WristFallback` (`src/ui/WristFallback.tsx`, `src/core/hand-canvas.ts`). It is a
Canvas2D painter's-algorithm renderer for the same anatomical mesh, band
cross-section and woven texture, with the same camera framing. Drag rotation,
front/side/underside views, width previews, wrist circumference, zoom and skin
tone remain functional. A short status note explains the 2D mode; it is not
presented as a WebGL render.

## UI and theming

Main controls: large hand preview, front/side/underside presets, drag rotation,
pinch/wheel zoom, width comparison, wrist circumference, optional skin tone and
an explicit apply-width action. Wrist width/thickness, section shape, zoom
controls and the measured cross-section are inside the optional "Fine-tune &
technical details" disclosure. The approximate photo mode is unchanged.

The simulator uses semantic theme tokens (`--wrist-stage-*`, `--wrist-ok-*`,
`--wrist-warn-*`, `--wrist-error-*`, plus `--card`, `--bg2`, `--ink`, `--ink2`,
`--line`, `--accent`, `--accent-ink`) for both light and dark themes instead of
fixed light colors. Fit states (ok / short / long), technical disclosures,
inputs, sliders, selected tabs and warning cards were audited in light and dark,
English LTR and Persian RTL. Measurements in badges, readouts, fit cards and
the cross-section canvas are direction-isolated so values and units stay in
LTR order inside RTL layouts. Mobile tabs wrap so every control remains
visible.

## Limits

This is a geometric reference preview, not a scan, clinical/anatomical
validation or a physical weaving validation. Skin deformation, soft-tissue
compression, fabric bending, friction and real tension are not simulated. The
mesh is a generic adult-proportioned right hand/forearm; it does not adapt
finger length or wrist shape to an individual, except through the radial
thickness profile described above. WebGL2 gives the smooth PBR view; without it
the Canvas2D fallback uses flat-shaded triangles and is visibly more faceted.
The optional photo overlay cannot recover perspective or full wrist geometry.
