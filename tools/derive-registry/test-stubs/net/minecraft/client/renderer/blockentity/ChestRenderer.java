package net.minecraft.client.renderer.blockentity;
import net.minecraft.client.model.geom.ModelLayers;
import net.minecraft.client.renderer.SpriteMapper;
public class ChestRenderer {
  static final Object TEXTURE = SpriteMapper.BLOCK_ENTITIES_MAPPER.defaultNamespaceApply("chest/normal");
  Object layer;
  public ChestRenderer(int unused) {}
  public ChestRenderer() { this.layer = ModelLayers.CHEST; }
}
