import { describe, expect, it } from "vitest";
import { duetKeyOdds } from "./key-odds";
import { applyClue, applyGuess, createDuet, guessableCards, guesserOf, judgedSide } from "./rules";
import type { DuetState } from "./types";

function clued(): DuetState {
  const state = createDuet({
    seed: 11,
    ai: [null, null],
    language: "en",
    timerTokens: 9,
    clueTimerSec: 0,
    guessTimerSec: 0,
  });
  return applyClue(state, state.giver, { word: "zqx", count: 2 });
}

const oddsFor = (state: DuetState, mine: "agent" | "bystander" | "assassin") =>
  duetKeyOdds(state).find((o) => o.mine === mine);

describe("a Duet guesser's key odds", () => {
  it("start from the two sides' make-up", () => {
    const state = clued();
    expect(duetKeyOdds(state)).toHaveLength(25);
    expect(oddsFor(state, "agent")).toMatchObject({ agent: 3 / 9, assassin: 1 / 9 });
    expect(oddsFor(state, "bystander")).toMatchObject({ agent: 5 / 13, assassin: 1 / 13 });
    expect(oddsFor(state, "assassin")).toMatchObject({ agent: 1 / 3, assassin: 1 / 3 });
  });

  it("follow what the guesses showed on the partner's side", () => {
    let state = clued();
    const guesser = guesserOf(state);
    const theirs = judgedSide(state);
    // An agent found on the partner's side among the guesser's bystanders.
    const found = guessableCards(state, guesser).find(
      (c) => state.key[c]?.[guesser] === "bystander" && state.key[c]?.[theirs] === "agent",
    );
    if (found === undefined) throw new Error("no such card");
    state = applyGuess(state, guesser, found);
    expect(duetKeyOdds(state).some((o) => o.card === found)).toBe(false);
    expect(oddsFor(state, "bystander")).toMatchObject({ agent: 4 / 12, assassin: 1 / 12 });
    // Then a bystander there: 4 of the 11 still unknown.
    const miss = guessableCards(state, guesser).find(
      (c) => state.key[c]?.[guesser] === "bystander" && state.key[c]?.[theirs] === "bystander",
    );
    if (miss === undefined) throw new Error("no such card");
    state = applyGuess(state, guesser, miss);
    // The turn passed: the old guesser now gives the clue, so read it back from their seat.
    state = applyClue(state, state.giver, { word: "qzx", count: 1 });
    expect(guesserOf(state)).toBe(theirs);
    // From the new guesser's seat the groups are theirs; the earlier reveals were on the
    // OTHER side, so nothing is known on the side now judged.
    expect(oddsFor(state, "agent")).toMatchObject({ agent: 3 / 9, assassin: 1 / 9 });
  });
});
