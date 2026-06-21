import { defineConfig } from "vite";
import { resolve } from "node:path";

// Self-contained CDN/<script> bundle: three is BUNDLED (not external),
// and the MineRender namespace is exposed as window.MineRender.
export default defineConfig({
  build: {
    // Do not wipe the ESM build output produced by vite.config.ts.
    emptyOutDir: false,
    lib: {
      entry: resolve(__dirname, "src/global.ts"),
      name: "MineRender",
      formats: ["iife"],
      fileName: () => "minerender.global.js",
    },
    rollupOptions: {
      // three is intentionally NOT external here — it is bundled into the file.
      output: { extend: true, exports: "named" },
    },
  },
});
