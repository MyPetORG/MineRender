import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  build: {
    lib: {
      entry: {
        index: resolve(__dirname, "src/index.ts"),
        "renderers/skin/index": resolve(__dirname, "src/renderers/skin/index.ts"),
        // renderers/model|entity|gui|combined added by Plans 2-4 as each lands
      },
      formats: ["es"],
    },
    rollupOptions: { external: ["three"] },
  },
});
