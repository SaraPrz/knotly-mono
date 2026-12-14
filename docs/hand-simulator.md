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
along +Y and the forearm along -Y, and it was uniformly normalised to a 16.0 cm
wrist perimeter. In the renderer it is uniformly scaled by
`user wrist circumference / 16.0 cm`. Hand proportions, finger length, nails
and pose are therefore estimated from the reference model, not measured from
the user.

## Bracelet geometry and invariance

- The bracelet band samples the scaled mesh's radial profile row by row across
  its width, then adds ease and fabric thickness. Wide cuffs follow the
  forearm/palm contour instead of intersecting or floating.
- Closure ties start from the band ends and follow the wrist surface.
- The hand mesh, camera, lighting and background depend only on wrist
  circumference, zoom and view angles. Changing bracelet width or length
  rebuilds only the band group. Pure framing lives in `src/core/hand-view.ts`
  and is covered by Node tests (`3D hand framing depends on wrist and zoom
  only`).
- The band is built from the same woven texture, physical width/length and
  closure gap as the 2D measured cross-section and actual-size preview.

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
by wrist circumference. WebGL is required for the 3D view; without it the app
shows an honest message and keeps the measured cross-section available.
