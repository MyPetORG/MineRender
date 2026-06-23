package net.minecraft.client.model.geom;
import net.minecraft.client.model.geom.builders.LayerDefinition;
import net.minecraft.client.model.object.chest.ChestModel;
import java.util.Map; import java.util.HashMap;
public class LayerDefinitions {
  public static Map<Object,LayerDefinition> createRoots() {
    Map<Object,LayerDefinition> m = new HashMap<>();
    m.put(ModelLayers.CHEST, ChestModel.createBodyLayer());
    return m;
  }
}
