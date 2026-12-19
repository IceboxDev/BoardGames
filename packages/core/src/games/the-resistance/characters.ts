/**
 * Every Character card of the consolidated rulebook. A seat's character is
 * fixed (except after a Blame swap); its loyalty starts at `side` and only a
 * Defector switch (or Blame) changes it — `GameState.allegiance` holds the
 * current one. Browser-safe.
 */

import { z } from "zod";
import type { Role } from "./record";

export const CHARACTER_IDS = [
  "resistance",
  "spy",
  // Assassin
  "commander",
  "assassin",
  "body-guard",
  "deep-cover",
  "blind-spy",
  "false-commander",
  // Defector
  "defector-resistance",
  "defector-spy",
  // Rogue Agent
  "rogue-resistance",
  "rogue-spy",
  // Reverser
  "reverser-resistance",
  "reverser-spy",
  // Hunter
  "chief-resistance",
  "chief-spy",
  "hunter-resistance",
  "hunter-spy",
  "dummy-agent",
  "coordinator",
  "deep-agent",
  "pretender",
] as const;

export const CharacterIdSchema = z.enum(CHARACTER_IDS);
export type CharacterId = z.infer<typeof CharacterIdSchema>;

export type ModuleId = "base" | "assassin" | "defector" | "rogue" | "reverser" | "hunter";

export interface CharacterInfo {
  readonly label: string;
  /** The loyalty printed on the card. */
  readonly side: Role;
  readonly module: ModuleId;
  /** One line for the rail and the bots' brief. */
  readonly power: string;
}

export const CHARACTERS: Record<CharacterId, CharacterInfo> = {
  resistance: {
    label: "Resistance Operative",
    side: "resistance",
    module: "base",
    power: "Must play Success. Win three missions.",
  },
  spy: {
    label: "Spy",
    side: "spy",
    module: "base",
    power: "May play Fail. Sink three missions.",
  },
  commander: {
    label: "Commander",
    side: "resistance",
    module: "assassin",
    power: "Knows the spies. If the Assassin names you after three successes, the spies win.",
  },
  assassin: {
    label: "Assassin",
    side: "spy",
    module: "assassin",
    power: "After three successes, name the Commander to win for the spies.",
  },
  "body-guard": {
    label: "Body Guard",
    side: "resistance",
    module: "assassin",
    power: "Knows the Commander (and the False Commander, unsure which is which).",
  },
  "deep-cover": {
    label: "Deep Cover",
    side: "spy",
    module: "assassin",
    power: "Hidden from the Commander.",
  },
  "blind-spy": {
    label: "Blind Spy",
    side: "spy",
    module: "assassin",
    power: "Doesn't see the other spies and isn't seen by them.",
  },
  "false-commander": {
    label: "False Commander",
    side: "spy",
    module: "assassin",
    power: "Looks like the Commander to the Body Guard.",
  },
  "defector-resistance": {
    label: "Resistance Defector",
    side: "resistance",
    module: "defector",
    power: "Your loyalty may switch with the spy Defector from round 3 on.",
  },
  "defector-spy": {
    label: "Spy Defector",
    side: "spy",
    module: "defector",
    power: "Known to the spies but doesn't know them. Your loyalty may switch from round 3 on.",
  },
  "rogue-resistance": {
    label: "Resistance Rogue",
    side: "resistance",
    module: "rogue",
    power:
      "May play Rogue Success unless watched. Play it on the third success and once before to win alone.",
  },
  "rogue-spy": {
    label: "Spy Rogue",
    side: "spy",
    module: "rogue",
    power:
      "Unknown to the spies. Play Fail on the third failed mission and once before to win alone.",
  },
  "reverser-resistance": {
    label: "Resistance Reverser",
    side: "resistance",
    module: "reverser",
    power: "May play Reverse: one Reverse flips a mission's result.",
  },
  "reverser-spy": {
    label: "Spy Reverser",
    side: "spy",
    module: "reverser",
    power: "May play Success or Reverse, never Fail.",
  },
  "chief-resistance": {
    label: "Resistance Chief",
    side: "resistance",
    module: "hunter",
    power: "If the spy Hunter accuses you, the spies win.",
  },
  "chief-spy": {
    label: "Spy Chief",
    side: "spy",
    module: "hunter",
    power: "Known to the spies. At 7+ you play Chief Fail, never Fail.",
  },
  "hunter-resistance": {
    label: "Resistance Hunter",
    side: "resistance",
    module: "hunter",
    power: "After the third success, accuse the spy Chief to win.",
  },
  "hunter-spy": {
    label: "Spy Hunter",
    side: "spy",
    module: "hunter",
    power: "After the third failure (or a Chief's sabotage), accuse the Resistance Chief to win.",
  },
  "dummy-agent": {
    label: "Dummy Agent",
    side: "resistance",
    module: "hunter",
    power: "May pose as the Resistance Chief when investigated.",
  },
  coordinator: {
    label: "Coordinator",
    side: "resistance",
    module: "hunter",
    power: "Known to the Resistance Chiefs. If the spy Hunter accuses you, the spies win.",
  },
  "deep-agent": {
    label: "Deep Agent",
    side: "spy",
    module: "hunter",
    power: "Known to the spies but doesn't know them.",
  },
  pretender: {
    label: "Pretender",
    side: "resistance",
    module: "hunter",
    power: "Looks like the Deep Agent to the spies.",
  },
};

export function sideOf(character: CharacterId): Role {
  return CHARACTERS[character].side;
}

export function isChief(character: CharacterId, side?: Role): boolean {
  if (character === "chief-resistance") return side === undefined || side === "resistance";
  if (character === "chief-spy") return side === undefined || side === "spy";
  return false;
}
