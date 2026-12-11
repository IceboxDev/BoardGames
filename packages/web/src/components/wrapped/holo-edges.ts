// Contoured holo: a foil that shines along the painting's own lines, as the
// etched foil on a real rare card does. Each picture's edge map is computed
// ahead of time by scripts/wrapped-edges.mjs (`pnpm wrapped-edges`, rerun after
// adding a place tile or a game thumbnail) and fetched only for the one
// picture that is shiny — the browser never runs edge detection.

import { useEffect, useState } from "react";

const maps = import.meta.glob<string>("../../assets/wrapped/edges/*.webp", {
  query: "?url",
  import: "default",
});

/** An edge map's key: `place-<tile>` or `game-<slug>`. */
export type EdgeKey = `place-${string}` | `game-${string}`;

/** The edge map's URL (white, alpha = line strength) once loaded; undefined without one. */
export function useEdgeMask(key: EdgeKey | undefined): string | undefined {
  const [mask, setMask] = useState<{ key: string; url: string } | null>(null);
  useEffect(() => {
    const load = key ? maps[`../../assets/wrapped/edges/${key}.webp`] : undefined;
    if (!key || !load) return;
    let live = true;
    load().then((url) => {
      if (live) setMask({ key, url });
    });
    return () => {
      live = false;
    };
  }, [key]);
  return mask && mask.key === key ? mask.url : undefined;
}

/** The mask style that lays an edge map over a picture drawn with `fit` at `position`. */
export function edgeMaskStyle(
  url: string,
  fit: "fill" | "cover" = "fill",
  position = "50% 50%",
): React.CSSProperties {
  const size = fit === "cover" ? "cover" : "100% 100%";
  return {
    maskImage: `url(${url})`,
    WebkitMaskImage: `url(${url})`,
    maskSize: size,
    WebkitMaskSize: size,
    maskPosition: position,
    WebkitMaskPosition: position,
    maskRepeat: "no-repeat",
    WebkitMaskRepeat: "no-repeat",
  };
}
