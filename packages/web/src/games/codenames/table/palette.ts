// Solid fills in the card palette — a raised token or a result button the
// colour of a cover card, with its darker edge and the ink that reads on it.
// Spelled once here: Tailwind can't see a class assembled at runtime.

export type CnFill = "green" | "tan";

/** The fill and its edge (`border-*` needs the element's own border width). */
export const CN_FILL: Record<CnFill, string> = {
  green: "border-cn-green-deep bg-cn-green",
  tan: "border-cn-tan-deep bg-cn-tan",
};

/** Ink on that fill. */
export const CN_FILL_INK: Record<CnFill, string> = {
  green: "text-white",
  tan: "text-cn-cover-ink",
};
