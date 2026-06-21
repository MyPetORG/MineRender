import { defineConfig } from "vite";
import { resolve } from "node:path";
export default defineConfig({
  root: resolve(__dirname),
  resolve: {
    alias: {
      "minerender/skin": resolve(__dirname, "../src/renderers/skin/index.ts"),
      "minerender/model": resolve(__dirname, "../src/renderers/model/index.ts"),
      "minerender/entity": resolve(__dirname, "../src/renderers/entity/index.ts"),
      "minerender/gui": resolve(__dirname, "../src/renderers/gui/index.ts"),
      "minerender/combined": resolve(__dirname, "../src/renderers/combined/index.ts"),
      minerender: resolve(__dirname, "../src/index.ts"),
    },
  },
  server: { port: 5173 },
  build: { outDir: "dist" },
});
