# deriveBlockEntities test stubs

Minimal Java stubs (no Minecraft code) that mimic **only** the bytecode shapes
`src/assets/deriveBlockEntities.ts` reads, used to generate the synthetic fixtures in
`test/assets/deriveBlockEntities.test.ts`. They reproduce, for one entity (chest):

- `BlockEntityRenderers.<clinit>` → `register(BlockEntityTypes.CHEST, ChestRenderer::new)` (an
  `invokedynamic` whose impl method handle the derivation must follow through `BootstrapMethods`)
- `BlockEntityTypes.<clinit>` → `CHEST = register(Blocks.CHEST)`
- `LayerDefinitions.createRoots()` → `put(ModelLayers.CHEST, ChestModel.createBodyLayer())`
- `ChestRenderer` bakes `ModelLayers.CHEST` in its **second** constructor (regression for the
  `allBodies` fix — the scan must look past the first `<init>`)

## Regenerate the fixtures

```bash
cd tools/derive-registry/test-stubs
javac $(find net -name '*.java')
# base64 each .class and paste the { path: b64 } map into the FIXTURES const in
# test/assets/deriveBlockEntities.test.ts (paths are net/minecraft/.../X.class)
for f in $(find net -name '*.class'); do echo "$f"; base64 -i "$f"; done
```
