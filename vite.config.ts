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
        "renderers/gui/index": resolve(__dirname, "src/renderers/gui/index.ts"),
        "renderers/combined/index": resolve(__dirname, "src/renderers/combined/index.ts"),
      },
      formats: ["es"],
    },
    rollupOptions: { external: [/^three(\/.*)?$/] },
  },
});
