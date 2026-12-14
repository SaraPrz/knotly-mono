# Hand/forearm reference mesh

`hand-mesh.json` is a reduced, re-indexed and wrist-normalised extraction of the
MakeHuman Community `hm08` base mesh:

- Repository: https://github.com/makehumancommunity/makehuman
- Path: `makehuman/data/3dobjs/base.obj`
- Licence: CC0 1.0 Universal (explicit CC0 release, September 2020; see the
  header of `base.obj` and the repository root).
- Extraction: body faces only, right forearm and hand, transformed so the wrist
  centre is at the origin and the limb runs along +Y (hand up, forearm down),
  then uniformly scaled so the measured wrist perimeter is 16.0 cm. The JS
  renderer scales the result to the user's wrist circumference.
- No separate textures are bundled; the renderer uses a procedural skin
  material.

The mesh is a reference anatomical model. It is not a scan of the user's hand;
hand proportions are estimated from the reference mesh and scaled by the
measured wrist circumference.
