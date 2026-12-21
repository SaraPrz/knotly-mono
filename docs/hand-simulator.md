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
11.8 cm; `src/core/hand-view.ts` measures that hull and uniformly rescales the
mesh to the user's requested wrist circumference. Hand proportions, finger
length, nails and pose are estimates from the reference model, not measurements
of the user.

## Bracelet geometry and invariance

- The bracelet band samples a smooth per-row cross-section from the scaled mesh
  over the band's axial width (`src/core/hand-geometry.ts`). It uses bounding
  extents of the wrist ring (not radial-bin sampling, which produced spikes),
  smooths the centre/axes along the forearm, expands the ellipse until every
  nearby mesh vertex is covered, and then adds ease and fabric thickness. This
  prevents both skin clipping and protruding flaps on wide cuffs.
- Closure ties start from the band ends and follow the wrist surface.
- The hand mesh scale depends only on wrist circumference. The camera uses
  one fixed physical viewport (cm) and target independent of wrist size, so at
  the same explicit zoom every wrist/bracelet is shown at one consistent
  viewing scale: a larger wrist renders a larger hand, while the physical
  2.4/3.6/4.8 cm bracelet keeps the same screen width. Changing bracelet width
  must never rebuild or move the hand or camera; changing wrist circumference
  must never alter physical bracelet width, knot width, base-string count or
  band axial width (auto-fit changes woven length only). Pure framing lives in
  `src/core/hand-view.ts` and is covered by Node tests
  (`3D hand framing uses one fixed viewing scale across wrist sizes and widths`,
  `wrist changes never alter physical bracelet width, base strings or band
  axial width`). Browser checks also verify real WebGL pixels at 14/16/18/20 cm
  and pixel-hash the hand region before/after width changes.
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

## UI

Main controls: large hand preview, front/side/underside presets, drag rotation,
pinch/wheel zoom, width comparison, wrist circumference, optional skin tone and
an explicit apply-width action. Wrist width/thickness, section shape, zoom
controls and the measured cross-section are inside the optional "Fine-tune &
technical details" disclosure. The approximate photo mode is unchanged.

## Limits

This is a geometric reference preview, not a scan, clinical/anatomical
validation or a physical weaving validation. Skin deformation, soft-tissue
compression, fabric bending, friction and real tension are not simulated. The
mesh is a generic adult-proportioned right hand/forearm; it does not adapt
finger length or wrist shape to an individual, except through uniform scaling
by wrist circumference. WebGL2 gives the smooth PBR view; without it the
Canvas2D fallback uses flat-shaded triangles and is visibly more faceted. The
optional photo overlay cannot recover perspective or full wrist geometry.
