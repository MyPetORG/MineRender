import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  build: {
    lib: {
      entry: {
        index: resolve(__dirname, "src/index.ts"),
        "skin/index": resolve(__dirname, "src/renderers/skin/index.ts"),
        "model/index": resolve(__dirname, "src/renderers/model/index.ts"),
        "entity/index": resolve(__dirname, "src/renderers/entity/index.ts"),
        "gui/index": resolve(__dirname, "src/renderers/gui/index.ts"),
        "combined/index": resolve(__dirname, "src/renderers/combined/index.ts"),
      },
      formats: ["es"],
    },
    rollupOptions: { external: ["three"] },
  },
});
