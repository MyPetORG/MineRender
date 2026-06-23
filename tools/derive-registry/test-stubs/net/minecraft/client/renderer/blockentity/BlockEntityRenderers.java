package net.minecraft.client.renderer.blockentity;
import net.minecraft.world.level.block.entity.BlockEntityTypes;
import java.util.function.Supplier;
public class BlockEntityRenderers {
  static { register(BlockEntityTypes.CHEST, ChestRenderer::new); }
  static void register(Object type, Supplier<ChestRenderer> f) {}
}
