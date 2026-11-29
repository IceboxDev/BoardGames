import { MotionConfigContext, type Transition, useReducedMotion } from "framer-motion";
import { useContext } from "react";

/** A card flying from a seat to the cloth. */
export const CARD_FLIGHT: Transition = { type: "spring", stiffness: 260, damping: 26, mass: 0.9 };
/** Cards swept off the cloth to a pile or a hand. */
export const CARD_SWEEP: Transition = { type: "tween", duration: 0.45, ease: [0.4, 0, 0.2, 1] };
export const INSTANT: Transition = { duration: 0 };

/**
 * Whether to draw a table static. framer's `useReducedMotion` reads only
 * the OS setting; a surrounding `<MotionConfig reducedMotion="always">`
 * (tests, headless screenshots) must win too.
 */
export function useTableReducedMotion(): boolean {
  // `MotionConfigContext` DEFAULTS to "never", so "never" cannot mean "ignore
  // the OS": only an explicit "always" overrides the user's preference.
  const { reducedMotion } = useContext(MotionConfigContext);
  const os = useReducedMotion() ?? false;
  return reducedMotion === "always" || os;
}
