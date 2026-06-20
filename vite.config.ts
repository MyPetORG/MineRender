import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  build: {
    lib: {
      entry: {
        index: resolve(__dirname, "src/index.ts"),
        "renderers/skin/index": resolve(__dirname, "src/renderers/skin/index.ts"),
        "renderers/model/index": resolve(__dirname, "src/renderers/model/index.ts"),
        "renderers/entity/index": resolve(__dirname, "src/renderers/entity/index.ts"),
        // renderers/gui|combined added by Plans 3-4 as each lands
      },
      formats: ["es"],
    },
    rollupOptions: { external: ["three"] },
  },
});
