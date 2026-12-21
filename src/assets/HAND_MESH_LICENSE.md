# Hand/forearm reference mesh

`hand-mesh.json` is a reduced, re-indexed and wrist-normalised extraction of the
MakeHuman Community `hm08` base mesh:

- Repository: https://github.com/makehumancommunity/makehuman
- Path: `makehuman/data/3dobjs/base.obj`
- Licence: CC0 1.0 Universal (explicit CC0 release, September 2020; see the
  header of `base.obj` and the repository root).
- Extraction: body faces only, right forearm and hand, transformed so the wrist
  centre is at the origin and the limb runs along +Y (hand up, forearm down),
  then scaled using the extraction script's sparse-ring perimeter estimate (the
  asset records 16.0 cm). The true convex-hull perimeter of that reduced wrist
  ring is ~11.8 cm; `HAND_MESH_WRIST_CM` measures it at runtime.
- Runtime deformation: wrist circumference scales only the radial wrist
  cross-section around the wrist axis (full deformation through ±1.1 cm,
  smoothstep blends into the palm to +4.2 cm and forearm to -6.0 cm). The
  hand, fingers and forearm beyond those blends keep their original vertices:
  hand/finger lengths, pose, wrist axial position and camera framing are fixed.
- No separate textures are bundled; the renderer uses a procedural skin
  material.

The mesh is a reference anatomical model. It is not a scan of the user's hand;
hand and finger proportions are estimates from the reference mesh, and wrist
thickness is adjusted locally to the requested circumference.
