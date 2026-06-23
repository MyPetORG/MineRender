package net.minecraft.world.level.block.entity;
import net.minecraft.world.level.block.Blocks;
public class BlockEntityTypes {
  public static final Object CHEST = register(Blocks.CHEST);
  static Object register(Object... blocks) { return new Object(); }
}
