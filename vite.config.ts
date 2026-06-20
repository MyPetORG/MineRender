import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  build: {
    lib: {
      entry: {
        index: resolve(__dirname, "src/index.ts"),
        "skin/index": resolve(__dirname, "src/renderers/skin/index.ts"),
        // model/entity/gui/combined entries are added by their respective plans (2-4) as each renderer lands
      },
      formats: ["es"],
    },
    rollupOptions: { external: ["three"] },
  },
});
