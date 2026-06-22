// src/core/texture.ts
import * as THREE from "three";

/**
 * Build a Minecraft-style pixel texture from a decoded image: nearest filtering (crisp pixels) and
 * sRGB color space. The renderer outputs sRGB, so a color texture left at the default NoColorSpace
 * is sampled as if linear and re-encoded on output — washing the colors out (pale wood, grey frames,
 * lifted darks). Tagging it sRGB makes what renders match the source texture.
 */
export function createTexture(image: ImageBitmap | HTMLImageElement): THREE.Texture {
  const texture = new THREE.Texture(image as unknown as HTMLImageElement);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
