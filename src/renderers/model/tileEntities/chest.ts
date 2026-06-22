// src/renderers/model/tileEntities/chest.ts
import type { EntityModelJson } from "../../../formats/entity";

// Single, closed chest authored to match entity/chest/normal.png (64x64). 16 units = 1 block,
// same scale/Y-up convention as the models under res/models/entities. UVs are the standard
// box unwrap at each part's texture offset (bottom box texOffs (0,19), lid texOffs (0,0), lock
// texOffs (0,0)). Top row holds up|down: per Minecraft, the UP (+y) face is the SECOND cell
// ([u+d+w, v, ...]) and DOWN the first ([u+d, v, ...]) — so `top` uses the +w-shifted rect.
export const chestModel: EntityModelJson = {
  groups: [
    {
      name: "chest",
      pivot: [0, 0, 0],
      cubes: [
        {
          origin: [1, 0, 1],
          size: [14, 10, 14],
          uv: {
            top: [28, 19, 42, 33],
            bottom: [14, 19, 28, 33],
            left: [0, 33, 14, 43],
            front: [14, 33, 28, 43],
            right: [28, 33, 42, 43],
            back: [42, 33, 56, 43],
          },
        },
        {
          origin: [1, 9, 1],
          size: [14, 5, 14],
          uv: {
            top: [28, 0, 42, 14],
            bottom: [14, 0, 28, 14],
            left: [0, 14, 14, 19],
            front: [14, 14, 28, 19],
            right: [28, 14, 42, 19],
            back: [42, 14, 56, 19],
          },
        },
        {
          origin: [7, 7, 15],
          size: [2, 4, 1],
          uv: {
            top: [3, 0, 5, 1],
            bottom: [1, 0, 3, 1],
            left: [0, 1, 1, 5],
            front: [1, 1, 3, 5],
            right: [3, 1, 4, 5],
            back: [4, 1, 6, 5],
          },
        },
      ],
    },
  ],
};
