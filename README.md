# MineRender v2

Interactive 3D/2D Minecraft renders. TypeScript, ESM, Three.js peer dependency.

```ts
import { SkinRender } from "minerender/skin";
const r = new SkinRender({ slim: false }, document.querySelector("#app"));
await r.render("/path/to/skin.png");
```

See the live examples in `site/` (`npm run dev`).
