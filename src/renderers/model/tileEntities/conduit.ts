// src/renderers/model/tileEntities/conduit.ts
import type { EntityModelJson } from "../../../formats/entity";

// Conduit shell (inactive), a 6x6x6 cube centred in the block. Texture entity/conduit/base.png
// (32x16), texOffs (0,0). Top texture row is up|down; per Minecraft the UP (+y) face is the
// second cell ([u+d+w, v, ...]).
export const conduitModel: EntityModelJson = {
  groups: [
    {
      name: "conduit",
      pivot: [0, 0, 0],
      cubes: [
        {
          origin: [5, 5, 5],
          size: [6, 6, 6],
          uv: {
            top: [12, 0, 18, 6],
            bottom: [6, 0, 12, 6],
            left: [0, 6, 6, 12],
            front: [6, 6, 12, 12],
            right: [12, 6, 18, 12],
            back: [18, 6, 24, 12],
          },
        },
      ],
    },
  ],
};
