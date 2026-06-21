import { defineConfig } from "vite";
import { resolve } from "node:path";
export default defineConfig({
  root: resolve(__dirname),
  // base: "/" is correct when the site is served from a custom domain (CNAME = docs.minerender.org).
  // If serving from the project sub-path (https://<user>.github.io/MineRender/), change to "/MineRender/".
  base: "/",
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
