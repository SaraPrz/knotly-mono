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
- Runtime deformation: wrist circumference adds a smooth radial tissue offset
  around the wrist axis (full offset at the wrist, tapering over 20 cm of
  forearm with 42% residual thickness, shared up to 52% with the palm from
  +4.6 to +7.2 cm, zero at the fingers). The offset is solved by bisection so
  the deformed wrist hull perimeter equals the requested circumference. Axial
  coordinates are untouched, so hand/finger lengths, pose, wrist position and
  camera framing are fixed; fingers and finger bases keep their original
  vertices.
- No separate textures are bundled; the renderer uses a procedural skin
  material.

The mesh is a reference anatomical model. It is not a scan of the user's hand;
hand and finger proportions are estimates from the reference mesh, and wrist
thickness is adjusted locally to the requested circumference.
