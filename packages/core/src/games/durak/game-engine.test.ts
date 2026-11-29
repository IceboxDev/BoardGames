import { describe, expect, it } from "vitest";
import { buildDeck } from "./deck";
import { applyAction, applyActionPure, createInitialState, DEFAULT_CONFIG } from "./game-engine";
import { replaySteps } from "./replay";
import { checkAction, getActivePlayer, getLegalActions } from "./rules";
import { durakSimulator } from "./tournament-runner";
import type { Card, DurakConfig, GameState, Rank, Suit } from "./types";

const DECK = buildDeck();
const SUIT_CODE: Record<string, Suit> = { s: "spades", c: "clubs", d: "diamonds", h: "hearts" };
const RANK_CODE: Record<string, Rank> = { J: 11, Q: 12, K: 13, A: 14 };

/** "7s", "10h", "Ad" → the deck's card. */
function c(code: string): Card {
  const suit = SUIT_CODE[code.slice(-1)];
  const r = code.slice(0, -1);
  const rank = (RANK_CODE[r] ?? Number(r)) as Rank;
  const card = DECK.find((x) => x.suit === suit && x.rank === rank);
  if (!card) throw new Error(`no card ${code}`);
  return card;
}
const cs = (codes: string) => codes.split(" ").filter(Boolean).map(c);
const idsOf = (codes: string) => cs(codes).map((x) => x.id);

/**
 * A hand-built position: hands per seat, the trump card, the stock above it,
 * seat 0 leading against seat 1 unless told otherwise.
 */
function position(opts: {
  hands: string[];
  trump: string;
  stock?: string;
  config?: Partial<DurakConfig>;
  attacker?: number;
  turnCount?: number;
}): GameState {
  const n = opts.hands.length;
  const state = createInitialState(n, Array(n).fill(null), 1, {
    ...DEFAULT_CONFIG,
    ...opts.config,
  });
  state.players.forEach((p, i) => {
    p.hand = cs(opts.hands[i]);
  });
  state.trumpCard = c(opts.trump);
  state.trumpSuit = state.trumpCard.suit;
  state.drawPile =
    opts.stock === undefined ? [state.trumpCard] : [...cs(opts.stock), state.trumpCard];
  if (opts.stock === "") state.drawPile = [];
  state.turnCount = opts.turnCount ?? 1;
  state.attackerIndex = opts.attacker ?? 0;
  state.defenderIndex = (state.attackerIndex + 1) % n;
  state.boutLimit = Math.min(
    state.turnCount === 0 && state.config.firstBoutFive ? 5 : 6,
    state.players[state.defenderIndex].hand.length,
  );
  state.known = state.players.map(() => []);
  return state;
}

describe("the deal", () => {
  it("deals six each, turns the trump under the stock and lets the lowest trump lead", () => {
    const state = createInitialState(3, [null, null, null], 99);
    expect(state.players.every((p) => p.hand.length === 6)).toBe(true);
    expect(state.drawPile).toHaveLength(36 - 18);
    expect(state.drawPile[state.drawPile.length - 1]).toEqual(state.trumpCard);
    const lowest = (seat: number) =>
      Math.min(
        ...state.players[seat].hand.filter((x) => x.suit === state.trumpSuit).map((x) => x.rank),
      );
    const leader = state.attackerIndex;
    for (let s = 0; s < 3; s++) expect(lowest(leader)).toBeLessThanOrEqual(lowest(s));
    expect(state.defenderIndex).toBe((leader + 1) % 3);
  });

  it("caps the first bout at five cards, and later ones at six", () => {
    expect(createInitialState(2, [null, null], 5).boutLimit).toBe(5);
    expect(
      createInitialState(2, [null, null], 5, { ...DEFAULT_CONFIG, firstBoutFive: false }).boutLimit,
    ).toBe(6);
  });
});

describe("opening an attack", () => {
  const s = () => position({ hands: ["7s 7h 9c Kd", "6d 8d 10s Qs As 8h"], trump: "6c" });

  it("takes any number of cards of one rank", () => {
    expect(checkAction(s(), 0, { type: "attack", cardIds: idsOf("7s 7h") })).toBeNull();
    expect(checkAction(s(), 0, { type: "attack", cardIds: idsOf("7s 9c") })).toMatch(/one rank/);
  });

  it("can't outnumber the defender's hand", () => {
    const state = position({ hands: ["7s 7h 7d", "6d 8d"], trump: "6c" });
    expect(checkAction(state, 0, { type: "attack", cardIds: idsOf("7s 7h 7d") })).toMatch(
      /at most 2/,
    );
  });

  it("is the lead attacker's move alone", () => {
    expect(checkAction(s(), 1, { type: "attack", cardIds: idsOf("6d") })).toMatch(/not your turn/);
  });
});

describe("a bout beaten off", () => {
  it("asks every thrower in turn, then discards the table and hands the lead to the defender", () => {
    // Three players: 0 leads against 1; 2 may throw in too.
    const state = position({
      hands: ["7s Kd", "8s 9h 10s Js", "7h Ah"],
      trump: "6c",
      stock: "6d 6h 6s 7d 8d 9d 10d 7c 8c",
    });
    applyAction(state, { type: "attack", cardIds: idsOf("7s") });
    expect(getActivePlayer(state)).toBe(1);
    applyAction(state, { type: "defend", attackIndex: 0, cardId: c("8s").id });
    // All beaten: 0 has no 7 or 8 left, so the say goes straight to seat 2.
    expect(state.phase).toBe("throw");
    expect(state.thrower).toBe(2);
    expect(checkAction(state, 2, { type: "attack", cardIds: idsOf("Ah") })).toMatch(
      /ranks on the table/,
    );
    applyAction(state, { type: "attack", cardIds: idsOf("7h") });
    expect(state.phase).toBe("defend");
    applyAction(state, { type: "defend", attackIndex: 1, cardId: c("9h").id });
    // Nothing more fits anyone's hand: beaten off.
    expect(state.discardPile.map((x) => x.id).sort()).toEqual(idsOf("7s 8s 7h 9h").sort());
    expect(state.attackerIndex).toBe(1);
    expect(state.defenderIndex).toBe(2);
    expect(state.stats[1].defended).toBe(1);
  });

  it("ends when every thrower passes", () => {
    const state = position({ hands: ["7s 8h Kd", "8s 9s 10s Js"], trump: "6c", stock: "6d 6h" });
    applyAction(state, { type: "attack", cardIds: idsOf("7s") });
    applyAction(state, { type: "defend", attackIndex: 0, cardId: c("8s").id });
    expect(state.thrower).toBe(0);
    applyAction(state, { type: "pass" });
    expect(state.phase).toBe("attack");
    expect(state.attackerIndex).toBe(1);
  });

  it("keeps throw-ins to the defender's two neighbours under that rule", () => {
    const state = position({
      hands: ["7s Kd", "8s 9s 10s Js", "7h Ah", "7d Ac"],
      trump: "6c",
      stock: "6d 6h",
      config: { throwIn: "neighbours" },
    });
    applyAction(state, { type: "attack", cardIds: idsOf("7s") });
    applyAction(state, { type: "defend", attackIndex: 0, cardId: c("8s").id });
    // Seat 2 sits on the defender's left; seat 3 never gets a say.
    expect(state.thrower).toBe(2);
    applyAction(state, { type: "pass" });
    expect(state.phase).toBe("attack");
  });
});

describe("taking", () => {
  it("lets each thrower pile on once, then the defender picks everything up", () => {
    const state = position({
      hands: ["7s 7c Kd", "8h 9h", "7h Ah"],
      trump: "6c",
      stock: "6d 6h 6s 7d 8d 9d 10d 8c 9c 10c Jc Qc",
    });
    applyAction(state, { type: "attack", cardIds: idsOf("7s") });
    applyAction(state, { type: "take" });
    expect(state.phase).toBe("pile-on");
    expect(state.thrower).toBe(0);
    // The defender holds two cards: the table takes one more.
    expect(checkAction(state, 0, { type: "attack", cardIds: idsOf("7c Kd") })).not.toBeNull();
    applyAction(state, { type: "attack", cardIds: idsOf("7c") });
    // Room is gone, so seat 2 is skipped and the defender takes.
    expect(state.players[1].hand.map((x) => x.id)).toEqual(expect.arrayContaining(idsOf("7s 7c")));
    expect(state.known[1]).toEqual(expect.arrayContaining(idsOf("7s 7c")));
    expect(state.stats[1]).toMatchObject({ taken: 1, cardsPickedUp: 2 });
    // The taker loses the lead: the seat after them attacks.
    expect(state.attackerIndex).toBe(2);
    expect(state.lastBout).toMatchObject({ defender: 1, taken: true });
  });

  it("forgets a known card once it is played", () => {
    const state = position({ hands: ["7h Kd", "8h 9h 10h"], trump: "6c", stock: "6d 6h" });
    state.known[1] = idsOf("9h 10h");
    applyAction(state, { type: "attack", cardIds: idsOf("7h") });
    applyAction(state, { type: "defend", attackIndex: 0, cardId: c("9h").id });
    expect(state.known[1]).toEqual(idsOf("10h"));
  });
});

describe("Perevodnoy (transfer)", () => {
  const base = (variant: DurakConfig["variant"]) =>
    position({
      hands: ["7s Kd Qd", "7h 9c 10c", "8s 8h 9h"],
      trump: "6c",
      stock: "6d 6h 6s",
      config: { variant },
    });

  it("passes the attack on with a card of its rank, before anything is beaten", () => {
    const state = base("perevodnoy");
    applyAction(state, { type: "attack", cardIds: idsOf("7s") });
    expect(getLegalActions(state)).toContainEqual({ type: "transfer", cardIds: idsOf("7h") });
    applyAction(state, { type: "transfer", cardIds: idsOf("7h") });
    expect(state.defenderIndex).toBe(2);
    expect(state.attackerIndex).toBe(1);
    expect(state.table).toHaveLength(2);
    expect(state.stats[1].transfers).toBe(1);
  });

  it("is not allowed in Podkidnoy", () => {
    const state = base("podkidnoy");
    applyAction(state, { type: "attack", cardIds: idsOf("7s") });
    expect(checkAction(state, 1, { type: "transfer", cardIds: idsOf("7h") })).toMatch(
      /cannot transfer/,
    );
  });

  it("needs the next defender to hold enough cards", () => {
    const state = position({
      hands: ["7s 7d Kd", "7h 9c 10c", "8s"],
      trump: "6c",
      stock: "6d 6h 6s",
      config: { variant: "perevodnoy" },
    });
    applyAction(state, { type: "attack", cardIds: idsOf("7s") });
    expect(checkAction(state, 1, { type: "transfer", cardIds: idsOf("7h") })).toMatch(
      /cannot transfer/,
    );
  });
});

describe("the end", () => {
  it("names the last player holding cards the durak", () => {
    const state = position({ hands: ["7s", "8h 9h"], trump: "6c", stock: "" });
    applyAction(state, { type: "attack", cardIds: idsOf("7s") });
    applyAction(state, { type: "take" });
    expect(state.phase).toBe("game-over");
    expect(state.durak).toBe(1);
    expect(state.outOrder).toEqual([0]);
  });

  it("is a draw when the last two go out together", () => {
    const state = position({ hands: ["7s", "8s"], trump: "6c", stock: "" });
    applyAction(state, { type: "attack", cardIds: idsOf("7s") });
    applyAction(state, { type: "defend", attackIndex: 0, cardId: c("8s").id });
    expect(state.phase).toBe("game-over");
    expect(state.durak).toBeNull();
  });
});

describe("whole games", () => {
  it.each([2, 3, 4, 5])("always finish at %i players, every variant", (players) => {
    for (let seed = 1; seed <= 25; seed++) {
      const strategies = Array.from(
        { length: players },
        (_, i) => ["random", "heuristic-v1"][i % 2],
      );
      expect(durakSimulator.simulate({ strategies, seed }).kind).toBe("ranked");
    }
  });

  it("replays exactly from seed, options and moves", () => {
    const config: DurakConfig = { variant: "perevodnoy", throwIn: "all", firstBoutFive: true };
    let state = createInitialState(3, ["heuristic-v1", "random", null], 17, config);
    const moves = [];
    for (let i = 0; state.phase !== "game-over" && i < 2000; i++) {
      const legal = getLegalActions(state);
      const action = legal[i % legal.length];
      moves.push(action);
      state = applyActionPure(state, action);
    }
    const steps = replaySteps({
      formatVersion: 2,
      seed: 17,
      config,
      strategies: ["heuristic-v1", "random", null],
      moves,
      durak: state.durak,
    });
    expect(steps[steps.length - 1].state.durak).toBe(state.durak);
    expect(steps[steps.length - 1].state.discardPile).toEqual(state.discardPile);
  });

  it("rejects an illegal move without touching the state", () => {
    const state = createInitialState(2, [null, null], 3);
    const before = JSON.stringify(state);
    expect(() => applyAction(state, { type: "take" })).toThrow();
    expect(JSON.stringify(state)).toBe(before);
  });
});
