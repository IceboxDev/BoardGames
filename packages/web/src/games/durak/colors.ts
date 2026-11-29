// Durak's table materials. Game art, not chrome: the card room's paper
// nameplates and chalk on the baize (the cloth itself is GREEN_FELT in
// components/card-table).

/** A seat's nameplate: card-room paper with dark ink. */
export const PLATE_PAPER = "linear-gradient(180deg, #f6efdc 0%, #ece0c2 100%)";
export const PLATE_EDGE = "#b9a374";
export const PLATE_INK = "#2a2116";
export const PLATE_INK_SOFT = "rgba(42, 33, 22, 0.62)";

/** Writing on the cloth: chalk white and a dimmer chalk. */
export const CHALK = "#f3ecd8";
export const CHALK_SOFT = "rgba(243, 236, 216, 0.62)";
/** An empty pair slot: a chalk outline. */
export const SLOT_STROKE = "rgba(243, 236, 216, 0.22)";
/** A slot past this bout's limit: barely there. */
export const SLOT_STROKE_CLOSED = "rgba(243, 236, 216, 0.07)";

/** Role chips on the plates. */
export const ROLE_COLORS = {
  attacks: { bg: "#b4532a", ink: "#fff7ea" },
  defends: { bg: "#2f5f8f", ink: "#f2f7ff" },
  throws: { bg: "#8a6d1f", ink: "#fff9e6" },
  passed: { bg: "#6b6253", ink: "#f4efe4" },
  out: { bg: "#2f7a4b", ink: "#effff4" },
  durak: { bg: "#7c1d2a", ink: "#fff0f2" },
} as const;
export const PLATE_RED = "#b3261e";
