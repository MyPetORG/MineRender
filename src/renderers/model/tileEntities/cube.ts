// A plain full-block cube, used as a PLACEHOLDER for block entities whose real geometry isn't
// available yet — the copper golem statue (brand-new in 26.2, absent from any decompile), the end
// portal / end gateway (a shader-driven void, not geometry), and the ender dragon head (a bespoke
// model the extractor's box parser can't read). Paired with a representative texture in the registry
// so the gallery at least shows a correctly-coloured block instead of nothing.
import type { EntityModelJson } from "../../../formats/entity";

const FACE: [number, number, number, number] = [0, 0, 16, 16];
export const cubeModel: EntityModelJson = {
  groups: [
    {
      name: "cube",
      pivot: [0, 0, 0],
      cubes: [
        {
          origin: [0, 0, 0],
          size: [16, 16, 16],
          uv: { top: FACE, bottom: FACE, left: FACE, right: FACE, front: FACE, back: FACE },
        },
      ],
    },
  ],
};
