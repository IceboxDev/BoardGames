// The cloth and rim a card table is drawn in. Game art, not chrome: these
// are material colours (baize, lacquer, walnut), outside the theme tokens.

export interface FeltPalette {
  /** The cloth: a vignette from a lit centre to a dark edge. */
  felt: string;
  /** The cloth's inner shadow. */
  feltInset: string;
  rim: string;
  rimEdge: string;
  /** The table's drop shadow plus the rim's top highlight. */
  shadow: string;
  /** A faint weave over the cloth, or none. */
  weave?: string;
}

const RIM_SHADOW = "0 24px 60px rgba(0, 0, 0, 0.55), inset 0 2px 0 rgba(255, 233, 200, 0.18)";

/** Sensō's indigo cloth on a lacquered rim. */
export const INDIGO_FELT: FeltPalette = {
  felt: "radial-gradient(ellipse at 50% 42%, #243657 0%, #1c2944 58%, #0f172b 100%)",
  feltInset: "inset 0 0 60px rgba(0, 0, 0, 0.45)",
  rim: "linear-gradient(180deg, #5b3a24 0%, #3a2418 45%, #22140c 100%)",
  rimEdge: "#1a0e08",
  shadow: RIM_SHADOW,
};

/** Card-room baize on a walnut rim. */
export const GREEN_FELT: FeltPalette = {
  felt: "radial-gradient(ellipse at 50% 40%, #2f7a4b 0%, #1f5c37 52%, #12391f 100%)",
  feltInset: "inset 0 0 80px rgba(0, 0, 0, 0.5), inset 0 0 0 3px rgba(0, 0, 0, 0.18)",
  rim: "linear-gradient(180deg, #7a4d2c 0%, #573420 45%, #2e1a0e 100%)",
  rimEdge: "#1f1108",
  shadow: RIM_SHADOW,
  weave:
    "repeating-linear-gradient(45deg, rgba(255,255,255,0.018) 0 2px, transparent 2px 5px), repeating-linear-gradient(-45deg, rgba(0,0,0,0.03) 0 2px, transparent 2px 5px)",
};
