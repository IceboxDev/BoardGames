/**
 * A table's line-up — which Character cards are dealt — and what makes a set
 * of variants unplayable (*R:combinations*). Browser-safe: the setup screen
 * disables options with `setupProblems` before the server refuses them.
 */

import type { CharacterId } from "./characters";
import { sideOf } from "./characters";
import type { Variants } from "./record";
import { spyCount } from "./rules";

/** The special characters a table deals, before the standard cards fill it. */
export function specialCharacters(playerCount: number, variants: Variants): CharacterId[] {
  const m = variants.modules;
  const out: CharacterId[] = [];
  if (m.assassin) {
    out.push("commander", "assassin");
    if (m.assassin.bodyGuard) out.push("body-guard");
    if (m.assassin.deepCover) out.push("deep-cover");
    if (m.assassin.blindSpy) out.push("blind-spy");
    if (m.assassin.falseCommander) out.push("false-commander");
  }
  if (m.defector) out.push("defector-resistance", "defector-spy");
  if (m.rogue) {
    if (m.rogue.sides !== "spy") out.push("rogue-resistance");
    if (m.rogue.sides !== "resistance") out.push("rogue-spy");
  }
  if (m.reverser) {
    if (m.reverser.sides !== "spy") out.push("reverser-resistance");
    if (m.reverser.sides !== "resistance") out.push("reverser-spy");
  }
  if (m.hunter) {
    out.push("chief-resistance", "hunter-resistance", "chief-spy", "hunter-spy");
    if (playerCount >= 8) out.push("chief-resistance");
    if (playerCount >= 10) out.push("chief-spy");
    if (m.hunter.dummyAgent) out.push("dummy-agent");
    if (m.hunter.coordinator) out.push("coordinator");
    if (m.hunter.deepAgent) out.push("deep-agent");
    if (m.hunter.pretender) out.push("pretender");
  }
  return out;
}

/** Every card dealt, specials first then standard cards (unshuffled). */
export function lineUp(playerCount: number, variants: Variants): CharacterId[] {
  const specials = specialCharacters(playerCount, variants);
  const spies = spyCount(playerCount);
  const specialSpies = specials.filter((c) => sideOf(c) === "spy").length;
  const specialResistance = specials.length - specialSpies;
  return [
    ...specials,
    ...Array<CharacterId>(Math.max(0, spies - specialSpies)).fill("spy"),
    ...Array<CharacterId>(Math.max(0, playerCount - spies - specialResistance)).fill("resistance"),
  ];
}

/** Why this table can't be played; empty = fine. */
export function setupProblems(playerCount: number, variants: Variants): string[] {
  const m = variants.modules;
  const problems: string[] = [];
  const specials = specialCharacters(playerCount, variants);
  const spies = spyCount(playerCount);
  const specialSpies = specials.filter((c) => sideOf(c) === "spy").length;
  const specialResistance = specials.length - specialSpies;
  if (specialSpies > spies) {
    problems.push(
      `${specialSpies} special spy characters, but only ${spies} spies at ${playerCount}`,
    );
  }
  if (specialResistance > playerCount - spies) {
    problems.push(
      `${specialResistance} special Resistance characters, but only ${playerCount - spies} Resistance at ${playerCount}`,
    );
  }
  if (m.sergeant && (m.rogue || m.reverser || (m.hunter && playerCount >= 7))) {
    problems.push("The Sergeant can't be used with modules that add mission cards");
  }
  if (m.assassin && m.hunter) {
    problems.push("Assassin and Hunter both end the game on the third success");
  }
  if (
    m.assassin?.bodyGuard &&
    playerCount === 5 &&
    !m.assassin.deepCover &&
    !m.assassin.falseCommander
  ) {
    problems.push("At 5 players the Body Guard needs Deep Cover or the False Commander");
  }
  if (m.hunter?.pretender && !m.hunter.deepAgent)
    problems.push("The Pretender needs the Deep Agent");
  if (m.hunter?.blame && !(m.hunter.deepAgent && m.hunter.pretender)) {
    problems.push("Blame needs both the Deep Agent and the Pretender");
  }
  return problems;
}
