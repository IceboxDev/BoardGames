import { describe, expect, it } from "vitest";
import type { CharacterId } from "../../characters.ts";
import { beginNight, createGame, kill } from "../../companion.ts";
import type { InfoPayload } from "../../info.ts";
import type { CompanionState } from "../../schema.ts";
import { chooseLie, isLegalLie, type LieContext, lieOptions } from "./lies.ts";

// Chairs 0–6, room seats 1–7 (seat 0 is the Storyteller):
// 1 Alice Imp · 2 Bob Poisoner · 3 Cara Empath · 4 Dan Fortune Teller
// 5 Eve Monk · 6 Finn Washerwoman · 7 Gwen Investigator (the red herring)
const CHARS: CharacterId[] = [
  "imp",
  "poisoner",
  "empath",
  "fortune-teller",
  "monk",
  "washerwoman",
  "investigator",
];
const NAMES = ["Alice", "Bob", "Cara", "Dan", "Eve", "Finn", "Gwen"];

function game(): CompanionState {
  const state = beginNight(
    createGame({
      seats: CHARS.map((character, seat) => ({ seat, name: NAMES[seat] ?? "", character })),
      distribution: { townsfolk: 5, outsiders: 0, minions: 1, demons: 1 },
      demonBluffs: ["chef", "slayer", "saint"],
      redHerringSeat: 6,
    }),
  );
  return { ...state, players: state.players.map((p, i) => ({ ...p, roomSeat: i + 1 })) };
}

const ROOM = [1, 2, 3, 4, 5, 6, 7];
const IMP = 1;
const POISONER = 2;

function lie(
  state: CompanionState,
  character: CharacterId,
  waker: number,
  truth: InfoPayload,
  extra: { picked?: number[]; covers?: Record<string, CharacterId> } = {},
): InfoPayload {
  const ctx: LieContext = { state, character, truth, seats: ROOM, wakers: [waker] };
  const options = lieOptions(ctx);
  if (!options) throw new Error("no options");
  let n = 0;
  const told = chooseLie({
    ...ctx,
    options,
    ...extra,
    rng: () => [0.1, 0.7, 0.4, 0.9][n++ % 4] ?? 0,
  });
  expect(isLegalLie(told, truth, options)).toBe(true);
  return told;
}

describe("the bot Storyteller's lie (chooseLie)", () => {
  it("helps evil all game: the Poisoner's hit still counts when one wrong execution decides it", () => {
    // Four alive (Imp, Poisoner and two good): evil is a mislynch from winning.
    let late = game();
    for (const chair of [2, 3, 4]) late = kill(late, chair, "storyteller");
    const truth: InfoPayload = { kind: "number", value: 1, label: "evil neighbours" };
    // A poisoned Empath next to the Imp hears 0.
    expect(lie(late, "empath", 6, truth)).toEqual({ ...truth, value: 0 });
  });

  it("an Empath beside the Imp's Minion is told 0, never a number that takes in evil", () => {
    const truth: InfoPayload = { kind: "number", value: 1, label: "evil neighbours" };
    expect(lie(game(), "empath", 3, truth)).toEqual({ ...truth, value: 0 });
  });

  it("an Empath between good players is told 1: the town looks at good neighbours", () => {
    const truth: InfoPayload = { kind: "number", value: 0, label: "evil neighbours" };
    expect(lie(game(), "empath", 5, truth)).toEqual({ ...truth, value: 1 });
  });

  it("a Chef who would count the evil pair is told 0", () => {
    const truth: InfoPayload = { kind: "number", value: 1, label: "evil pairs" };
    expect(lie(game(), "chef", 4, truth)).toEqual({ ...truth, value: 0 });
  });

  it("a Fortune Teller who picked the Demon hears NO; one who picked good players hears YES", () => {
    const truth: InfoPayload = { kind: "yes-no", value: true, label: "a Demon" };
    expect(lie(game(), "fortune-teller", 4, truth, { picked: [IMP, 5] })).toEqual({
      ...truth,
      value: false,
    });
    const no: InfoPayload = { kind: "yes-no", value: false, label: "a Demon" };
    expect(lie(game(), "fortune-teller", 4, no, { picked: [5, 6] })).toEqual({
      ...no,
      value: true,
    });
  });

  it("an Investigator is shown two good players as the Minion in play — never an evil one", () => {
    const truth: InfoPayload = {
      kind: "players-character",
      seats: [POISONER, 5],
      character: "poisoner",
    };
    const told = lie(game(), "investigator", 7, truth);
    if (told.kind !== "players-character") throw new Error(told.kind);
    expect(told.character).toBe("poisoner");
    expect(told.seats).toHaveLength(2);
    expect(told.seats.some((s) => s === IMP || s === POISONER || s === 7)).toBe(false);
  });

  it("a Washerwoman vouches for an evil player — as their public cover when it fits", () => {
    const truth: InfoPayload = { kind: "players-character", seats: [4, 5], character: "monk" };
    const told = lie(game(), "washerwoman", 6, truth, { covers: { [String(IMP)]: "chef" } });
    if (told.kind !== "players-character") throw new Error(told.kind);
    expect(told.seats).toContain(IMP);
    expect(told.character).toBe("chef");
    // No cover known: still an evil player, as a Townsfolk nobody really is.
    const bare = lie(game(), "washerwoman", 6, truth);
    if (bare.kind !== "players-character") throw new Error(bare.kind);
    expect(bare.seats.some((s) => s === IMP || s === POISONER)).toBe(true);
    expect(CHARS).not.toContain(bare.character);
  });

  it("an Undertaker sees an executed evil player as their cover, a good one as the Minion", () => {
    const evil: InfoPayload = { kind: "character", character: "poisoner", seat: POISONER };
    expect(lie(game(), "undertaker", 6, evil, { covers: { [String(POISONER)]: "monk" } })).toEqual({
      ...evil,
      character: "monk",
    });
    const good: InfoPayload = { kind: "character", character: "monk", seat: 5 };
    expect(lie(game(), "undertaker", 6, good)).toEqual({ ...good, character: "poisoner" });
  });
});
