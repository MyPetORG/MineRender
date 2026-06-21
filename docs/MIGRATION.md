# Migrating from MineRender v1 to v2

MineRender v2 is a full TypeScript rewrite. There is **no compatibility shim** — the public
API changed deliberately. This guide maps every v1 API to its v2 equivalent.

## At a glance

| v1                                                                                     | v2                                                                                       |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `<script>` tags + `window.SkinRender` / `window.ModelRender` etc. globals             | ESM imports: `import { SkinRender } from "minerender/skin"`                              |
| Three.js loaded via separate `<script>` (re-exposed on `window` to dodge a Three bug) | `three` is a **peer dependency** in ESM; bundled in the IIFE/CDN build                  |
| jQuery required (`import * as $ from "jquery"`)                                        | jQuery removed entirely                                                                  |
| `render(input, callback)` — callback-based, errors swallowed via `console.warn`        | `await render(input)` — returns a `Promise`; rejects on error                           |
| `assetRoot` option string                                                              | pluggable `source` option (`new McAssetCloudSource(version)` / custom `AssetSource`)    |
| Three.js 0.93 API (pre-BufferGeometry-only style)                                     | Three.js peer dep `>=0.160.0`                                                            |
| No teardown — leaked GL context, OrbitControls listeners, observers                   | `dispose()` releases the GL context, OrbitControls, and event / IntersectionObserver    |

---

## Installation / Loading

### v1 — script tags + globals

```html
<!-- CDN Three.js (required) and jQuery (required) loaded before the bundle -->
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r93/three.min.js"></script>
<script src="https://code.jquery.com/jquery-3.3.1.min.js"></script>
<script src="dist/all.js"></script>
<script>
  // Classes available on window directly
  const r = new SkinRender({}, document.getElementById("render"));
  r.render("Steve", () => console.log("done"));
</script>
```

### v2 — ESM (npm)

```bash
npm install minerender three
```

```ts
import { SkinRender } from "minerender/skin";

const r = new SkinRender({}, document.getElementById("render")!);
await r.render("/path/to/skin.png");
r.dispose();
```

Three.js is a **peer dependency** — you install it separately and your bundler deduplicates it.
jQuery is no longer required or used.

### v2 — script tag / CDN (IIFE build, three bundled)

```html
<!-- three is bundled inside minerender.global.js — do NOT load it separately -->
<script src="https://unpkg.com/minerender/dist/minerender.global.js"></script>
<script>
  // All classes are under window.MineRender — NOT bare window globals
  const r = new MineRender.SkinRender({}, document.getElementById("render"));
  r.render("/path/to/skin.png");
  // also available: MineRender.ModelRender, MineRender.EntityRender,
  //                 MineRender.GuiRender, MineRender.CombinedRender
</script>
```

> **Important:** v1 exposed bare globals (`window.SkinRender`, `window.ModelRender`, …). v2
> namespaces them under `window.MineRender.*`. Update every reference when migrating CDN usage.

---

## Subpath imports (ESM)

v2 uses [package exports](https://nodejs.org/api/packages.html#exports) with per-renderer
subpath entries:

| Renderer       | Import path                                               |
| -------------- | --------------------------------------------------------- |
| `SkinRender`   | `import { SkinRender } from "minerender/skin"`            |
| `ModelRender`  | `import { ModelRender } from "minerender/model"`          |
| `EntityRender` | `import { EntityRender } from "minerender/entity"`        |
| `GuiRender`    | `import { GuiRender } from "minerender/gui"`              |
| `CombinedRender` | `import { CombinedRender } from "minerender/combined"`  |
| Umbrella (all) | `import { SkinRender, ModelRender, … } from "minerender"` |
| Types / helpers | `import type { RenderOptions } from "minerender"`        |

---

## SkinRender

| v1                                                                                                                           | v2                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `new SkinRender(options, element)`                                                                                           | `new SkinRender(options?, element?)` — same shape; options now typed                 |
| `render(texture, cb)` where `texture` is a username / URL / Base64 string **or** `{ url, data, username, uuid, mineskin, slim, cape, capeUser, capeUrl, capeData }` | `await render(skin)` where `skin` is a `string \| ImageBitmap \| HTMLImageElement` |
| `slim`/`cape` passed inside the `render()` object argument                                                                   | `slim` / `cape` move to **constructor options**: `new SkinRender({ slim: true }, el)` |
| `cb` invoked when done; errors logged via `console.warn`                                                                     | `await` the returned `Promise`; wrap in `try/catch` for error handling               |

```ts
// v1
new SkinRender({}, el).render({ username: "Steve", slim: true }, () => {
  console.log("done");
});

// v2
const r = new SkinRender({ slim: true }, el);
await r.render("/skins/steve.png"); // string URL, ImageBitmap, or HTMLImageElement
r.dispose();
```

> **Note:** v2 `SkinRender.render()` accepts a URL/path string that is fetched directly
> (no server-side UUID-to-skin lookup). Username-based lookups must be resolved to a skin
> URL before calling `render()`.

---

## ModelRender

| v1                                                                                  | v2                                                                                    |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `new ModelRender(options, element)`                                                 | `new ModelRender(options?, element?)` — same shape; options now typed                |
| `render(models, cb)` — `models` is an array of strings or model descriptor objects | `await render(models)` — models is `Array<string \| ModelInput>`                    |
| `assetRoot` option string (URL prefix)                                              | `source` option: `new McAssetCloudSource("1.20")` or a custom `AssetSource`         |
| `three-instanced-mesh` fork for instancing                                          | native `THREE.InstancedMesh` (internal; no external `three-instanced-mesh` dep)      |
| `useWorker` option (Web Worker for model parsing)                                   | `useWorker` option retained (defaults to `true`)                                      |

```ts
// v1
new ModelRender({ assetRoot: "https://assets.mcasset.cloud/1.20" }, el)
  .render(["block/stone"], () => {});

// v2
import { ModelRender } from "minerender/model";
import { McAssetCloudSource } from "minerender";

const r = new ModelRender({ source: new McAssetCloudSource("1.20") }, el);
await r.render(["block/stone"]);
r.dispose();
```

### ModelInput shape (v2)

```ts
interface ModelInput {
  model: string;               // e.g. "stone" or "block/stone"
  type?: "block" | "item";
  offset?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  variant?: string;
}
```

> **Note:** `ModelInput.variant` is accepted by the type but is currently **ignored at runtime** —
> blockstate-variant resolution (e.g. picking the right model variant for `facing=north`) is not
> yet implemented in v2. Setting it has no effect; the default/first model variant is always used.

---

## EntityRender

| v1                                             | v2                                                                       |
| ---------------------------------------------- | ------------------------------------------------------------------------ |
| `new EntityRender(options, element)`           | `new EntityRender(options?, element?)` — same shape; options now typed  |
| `render(entities, cb)`                         | `await render(entities)` where `entities` is `EntityInput \| EntityInput[] \| string` |

```ts
// v1
new EntityRender({}, el).render([{ model: "creeper", texture: "creeper/creeper" }], () => {});

// v2
import { EntityRender } from "minerender/entity";

const r = new EntityRender({}, el);
await r.render([{ model: "creeper", texture: "creeper/creeper" }]);
r.dispose();
```

### EntityInput shape (v2)

```ts
interface EntityInput {
  model: string;          // entity model name (resolved from assets)
  texture: string;        // texture path under "entity/"
  textureScale?: number;  // defaults to 1
}
```

---

## GuiRender

| v1                                         | v2                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------ |
| `new GuiRender(options, element)`          | `new GuiRender(options?, element?)` — same shape; options now typed     |
| `render(layers, cb)`                       | `await render(layers)` where `layers` is `Array<GuiLayer \| string>`   |

```ts
// v1
new GuiRender({}, el).render([{ texture: "gui/container/inventory" }], () => {});

// v2
import { GuiRender } from "minerender/gui";

const r = new GuiRender({}, el);
await r.render([{ texture: "gui/container/inventory" }]);
r.dispose();
```

Static helpers are preserved:

```ts
GuiRender.Positions;       // GUI_POSITIONS map
GuiRender.inventorySlot;   // inventorySlot() helper
```

---

## CombinedRender

| v1                                                                                                      | v2                                                                                |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `window.CombinedRender`, `window.SkinRender`, `window.ModelRender`, `window.GuiRender` globals         | ESM: `import { CombinedRender } from "minerender/combined"`; IIFE: `MineRender.CombinedRender` |
| `CombinedRender.SkinRender` / `.ModelRender` / `.GuiRender` static properties                          | Removed — import each renderer directly from its own subpath                     |
| `init(renders)` then `render()`                                                                         | `init(renders)` then `render()` — same two-step pattern                           |
| Children shared scene via `window`-global workaround (`window.SkinRender = …`)                         | Children share scene via a typed `attachTo` primitive (no window globals)        |
| Loading all as one `<script>` was required because separate scripts caused Three.js duplication bugs    | ESM naturally avoids this; IIFE bundles one copy of three                        |

```ts
// v1 (all as one <script> to avoid THREE duplication)
const combined = new CombinedRender({}, el);
// CombinedRender.SkinRender was the safe way to access SkinRender
const skin = new CombinedRender.SkinRender({}, el);
const model = new CombinedRender.ModelRender({}, el);
skin.render("/skins/steve.png", () => {});
model.render(["block/stone"], () => {});
combined.init([skin, model]);
combined.render();

// v2
import { SkinRender } from "minerender/skin";
import { ModelRender } from "minerender/model";
import { CombinedRender } from "minerender/combined";

const combined = new CombinedRender({}, el);
const skin = new SkinRender({}, el);
const model = new ModelRender({}, el);

// init() must be called before render() — it sets up the shared scene and attaches children
combined.init([skin, model]);

// render each child *after* init() so they draw into the shared scene
await skin.render("/skins/steve.png");
await model.render(["block/stone"]);

// start the shared rAF loop
combined.render();

// teardown: disposes children and the shared renderer
combined.dispose();
```

> **Note:** `GuiRender` inside a `CombinedRender` is not a supported use case — the GUI
> orthographic camera conflicts with the shared 3D camera.

---

## Options changes

| Option (v1)          | Option (v2)                                     | Notes                                                                    |
| -------------------- | ----------------------------------------------- | ------------------------------------------------------------------------ |
| `assetRoot` (string) | `source` (`AssetSource`)                        | `new McAssetCloudSource("1.20")` replaces the raw URL string            |
| `controls.enabled`   | `controls.enabled`                              | Unchanged                                                                |
| `controls.zoom`      | `controls.zoom`                                 | Unchanged                                                                |
| `controls.rotate`    | `controls.rotate`                               | Unchanged                                                                |
| `controls.pan`       | `controls.pan`                                  | Unchanged                                                                |
| `controls.keys`      | removed                                         | Key bindings not exposed in v2                                           |
| `camera.type`        | `camera.type`                                   | `"perspective"` \| `"orthographic"` — unchanged                         |
| `camera.x/y/z`       | `camera.x/y/z`                                  | Unchanged                                                                |
| `camera.target`      | `camera.target`                                 | Unchanged `[x, y, z]` array                                              |
| `canvas.width/height`| `canvas.width/height`                           | Unchanged                                                                |
| `frameRateLimit`     | `frameRateLimit`                                | Unchanged                                                                |
| `pauseHidden`        | `pauseHidden`                                   | Unchanged                                                                |
| `showAxes`           | `showAxes`                                      | Unchanged                                                                |
| `showGrid`           | `showGrid`                                      | Unchanged                                                                |
| `enableStats`        | removed (stats.js dropped)                      | stats.js was a v1 dev dependency; removed in v2                          |
| `forceContext`       | removed                                         | —                                                                        |
| `sendStats`          | removed                                         | Server-side stat collection removed from the library                     |
| `slim` (in render arg) | `slim` (constructor option on `SkinRenderOptions`) | Moved out of `render()` into constructor                           |
| `cape`               | `cape` (constructor option, not yet implemented)| Shape preserved; cape rendering deferred                                 |

All options objects are now fully typed as `DeepPartial<RenderOptions>` (or the renderer-specific
subtype), so TypeScript will catch misspelled keys at compile time.

---

## Custom asset source

v1 used a bare `assetRoot` string that was string-concatenated with asset paths:

```js
// v1
new ModelRender({ assetRoot: "https://assets.mcasset.cloud/1.20" }, el)
```

v2 introduces an `AssetSource` interface and the built-in `McAssetCloudSource`:

```ts
// v2 — default source (same URL, version "1.20")
import { ModelRender } from "minerender/model";
const r = new ModelRender({}, el); // McAssetCloudSource("1.20") used by default

// v2 — explicit version
import { McAssetCloudSource } from "minerender";
const r = new ModelRender({ source: new McAssetCloudSource("1.21") }, el);

// v2 — custom source (e.g. self-hosted assets)
class MySource implements AssetSource {
  readonly root = "https://example.com/mc-assets";
  resolve(path: string): string {
    return `${this.root}/${path.replace(/^\//, "")}`;
  }
}
const r = new ModelRender({ source: new MySource() }, el);
```

---

## Error handling

v1 swallowed most failures with `console.warn` or hung on unresolved callbacks. v2 rejects
the `render()` Promise so errors are catchable.

Asset load failures throw `AssetLoadError` (with `.url` and `.status` properties):

```ts
// v1 — silent failure
new SkinRender({}, el).render("/missing.png", () => {
  // may never be called; error goes to console.warn only
});

// v2 — explicit rejection; catch and inspect typed errors
import { AssetLoadError } from "minerender";

try {
  await new SkinRender({}, el).render("/missing.png");
} catch (e) {
  if (e instanceof AssetLoadError) {
    console.error("asset load failed:", e.url, e.status);
  } else {
    throw e;
  }
}
```

> **Note:** `AssetLoadError` is exported from the umbrella `"minerender"` entry and from
> `"minerender/model"` (any renderer subpath that triggers asset loading also exposes it).

---

## Cleanup / dispose

v1 had no teardown — removing the canvas element leaked the WebGL context, OrbitControls
event listeners, and IntersectionObserver (used for `pauseHidden`).

v2 adds `dispose()` on every renderer. Always call it when removing a render from the page:

```ts
// v2
const r = new SkinRender({}, el);
await r.render("/skins/steve.png");

// later, when done:
r.dispose(); // stops the rAF loop, disposes OrbitControls, removes the canvas, frees the GL context
```

`CombinedRender.dispose()` also disposes all child renderers automatically:

```ts
combined.dispose(); // disposes children and the shared WebGLRenderer
```

---

## Gotchas

1. **Must `await` render().** `render()` is `async` — calling it without `await` means scene
   objects are added asynchronously; the loop may start before meshes are ready.

2. **three is a peer dependency in ESM.** `npm install three` separately; your bundler
   deduplicates it. In the IIFE/CDN build three is already bundled — do _not_ load it from
   a separate `<script>`.

3. **Subpath imports are required.** `import { SkinRender } from "minerender/skin"` — not
   `from "minerender/src/renderers/skin"`. Node 12+ and modern bundlers (Vite, webpack 5,
   Rollup) support `exports` maps. If your bundler does not, upgrade or use the umbrella
   `"minerender"` entry.

4. **Globals are under `window.MineRender`, not bare `window`.**
   `new SkinRender(…)` → `new MineRender.SkinRender(…)` for CDN users.

5. **`CombinedRender` children must be `await`-ed after `init()`.** Call `combined.init([skin, model])` first (this attaches them to the shared scene), then `await skin.render(…)` / `await model.render(…)`, then `combined.render()` to start the loop.

6. **jQuery is gone.** Remove any `<script>` tags or `require("jquery")` calls — v2 has no
   jQuery dependency.

7. **Three.js API version.** v1 targeted Three.js 0.93 (older, non-BufferGeometry-only API).
   v2 requires `>=0.160.0`. Three.js has many breaking changes between those versions; custom
   code that imports Three.js directly must be updated to the newer API.
