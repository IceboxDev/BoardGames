/**
 * The opening reveal as data: for each seat, who it sees and as what, built
 * from the scripts of every module in play (RULES.md "Reveal"). A sighting
 * never says more than the eyes-and-thumbs script shows.
 */

import type { CharacterId } from "./characters";
import { sideOf } from "./characters";
import type { Variants } from "./record";

export type SightingKind =
  /** A spy (the base reveal, the Commander's view). */
  | "spy"
  /** A spy who is the spy Chief (Hunter). */
  | "spy-chief"
  /** The Body Guard's view: the Commander — or, with one in play, maybe the False Commander. */
  | "commander"
  | "commander-or-false"
  /** Resistance Chiefs at 8+. */
  | "resistance-chief"
  /** The Resistance Chiefs' view of the Coordinator. */
  | "coordinator"
  /** The spies' view of a thumb with closed eyes: the Deep Agent (or, with one in play, the Pretender). */
  | "deep-agent"
  | "deep-agent-or-pretender"
  /** The spies' view of the spy Defector. */
  | "spy-defector"
  /** Defectors who know each other. */
  | "defector";

export interface Sighting {
  seat: number;
  as: SightingKind;
}

/** Spies who open their eyes in the spy reveal. */
function opensEyes(c: CharacterId, v: Variants): boolean {
  if (sideOf(c) !== "spy" || v.blindSpies) return false;
  if (c === "blind-spy" || c === "defector-spy" || c === "rogue-spy" || c === "deep-agent") {
    return false;
  }
  if (c === "reverser-spy" && v.modules.reverser?.spyHidden) return false;
  return true;
}

/** Seen by the spies as a fellow spy (eyes open or a thumb). */
function seenBySpies(c: CharacterId, v: Variants): SightingKind | null {
  if (c === "chief-spy") return "spy-chief";
  if (c === "defector-spy") return "spy-defector";
  if (c === "deep-agent" || c === "pretender") {
    return v.modules.hunter?.pretender ? "deep-agent-or-pretender" : "deep-agent";
  }
  return opensEyes(c, v) ? "spy" : null;
}

/** Spies the Commander sees (thumbs up). */
function seenByCommander(c: CharacterId, v: Variants): boolean {
  if (sideOf(c) !== "spy") return false;
  if (c === "deep-cover" || c === "rogue-spy") return false;
  if (c === "reverser-spy" && v.modules.reverser?.spyHidden) return false;
  return true;
}

export function revealSightings(characters: readonly CharacterId[], v: Variants): Sighting[][] {
  const n = characters.length;
  const out: Sighting[][] = characters.map(() => []);
  const falseCommander = characters.includes("false-commander");

  for (let s = 0; s < n; s++) {
    const me = characters[s];
    if (me === undefined) continue;
    const see = (seat: number, as: SightingKind) => {
      if (seat !== s) out[s]?.push({ seat, as });
    };
    for (let o = 0; o < n; o++) {
      const other = characters[o];
      if (other === undefined || o === s) continue;
      if (opensEyes(me, v)) {
        const as = seenBySpies(other, v);
        if (as) see(o, as);
      }
      if (me === "commander" && seenByCommander(other, v)) see(o, "spy");
      if (me === "body-guard" && (other === "commander" || other === "false-commander")) {
        see(o, falseCommander ? "commander-or-false" : "commander");
      }
      if (me === "chief-resistance") {
        if (other === "chief-resistance") see(o, "resistance-chief");
        if (other === "coordinator") see(o, "coordinator");
      }
      if (v.modules.defector?.know) {
        const pair =
          me === "defector-resistance"
            ? "defector-spy"
            : me === "defector-spy"
              ? "defector-resistance"
              : null;
        if (pair && other === pair) see(o, "defector");
      }
    }
  }
  return out;
}

/** Sightings that prove a seat is (at the start) a spy. */
export function provesSpy(kind: SightingKind): boolean {
  return kind === "spy" || kind === "spy-chief" || kind === "spy-defector" || kind === "deep-agent";
}
