// src/renderers/skin/source.ts
// Resolve a "skin source" (a direct URL, a Minecraft username, or a player UUID) to a fetchable
// PNG URL — the v1 string/{username}/{uuid} behaviour. Player skins are fetched from CORS-enabled
// public services so the library works from the browser without a proxy.

export interface SkinSource {
  /** A direct skin PNG URL (http(s):, data:, blob:, or a path). */
  url?: string;
  /** A Minecraft username (1–16 chars); resolved via mc-heads.net (CORS-enabled). */
  username?: string;
  /** A player UUID (dashed or undashed); resolved via mc-heads.net (CORS-enabled). */
  uuid?: string;
  /** A MineSkin id; resolved to its texture via the MineSkin API (CORS-enabled). */
  mineskin?: string;
}

const UUID_RE = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;

/**
 * Classify a bare string into a SkinSource by shape: a 32-hex (dashed or not) value is a UUID, a
 * 1–16 word-character value is a username, anything else (contains `/`, `.`, `:`, …) is a URL.
 */
export function classifySkinString(str: string): SkinSource {
  if (UUID_RE.test(str)) return { uuid: str };
  if (/^\w{1,16}$/.test(str)) return { username: str };
  return { url: str };
}

/**
 * Resolve a skin source to a fetchable PNG URL (v1 parity). An explicit `url` wins; a `uuid` or
 * `username` is resolved via mc-heads.net, which serves the skin PNG with CORS for both forms
 * (Crafatar, which v1 used, does not send CORS headers, so it can't be fetched from the browser).
 * A bare string is classified first. Throws if the source carries none of url/uuid/username.
 */
export function resolveSkinUrl(source: string | SkinSource): string {
  const s = typeof source === "string" ? classifySkinString(source) : source;
  if (s.url) return s.url;
  if (s.uuid) return `https://mc-heads.net/skin/${s.uuid.replace(/-/g, "")}`;
  if (s.username) return `https://mc-heads.net/skin/${encodeURIComponent(s.username)}`;
  if (s.mineskin)
    return `https://api.mineskin.org/v2/skins/${encodeURIComponent(s.mineskin)}/texture`;
  throw new Error("SkinRender: skin source has no url, uuid, username, or mineskin id");
}

/** True if a value is a SkinSource object (vs a string or an ImageBitmap/HTMLImageElement). */
export function isSkinSource(x: unknown): x is SkinSource {
  return (
    typeof x === "object" &&
    x !== null &&
    ("url" in x || "username" in x || "uuid" in x || "mineskin" in x)
  );
}
