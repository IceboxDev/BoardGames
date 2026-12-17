import { describe, expect, it } from "vitest";
import { card, cardTurn, editSeat, newGame } from "../../expansions/test-kit";
import { applyPendingAction, applyReveal, applySelection } from "../../game-engine";
import { getLegalActions } from "../../rules";
import type { GameState, SevenWondersAction } from "../../types";
import { heuristicAction } from "./choose";
import { blindHidden, harmValue, holdValue, settleOwnChoices } from "./expansion-choose";
import { effectsValue, makeExpansionPricer, militaryValueX, navalValue } from "./expansion-eval";
import { EXPANSION_WEIGHTS } from "./expansion-weights";
import { playGame } from "./self-play";
import { TUNED_WEIGHTS } from "./tuned.gen";
import { standInWeights, tunedWeights } from "./weights";

const W = tunedWeights(3);
const X = EXPANSION_WEIGHTS;

const FREE = { kind: "resources", left: 0, right: 0 } as const;

/** Every seat plays Mason to the end of a seeded expansion game. */
function playX(o: Parameters<typeof newGame>[0]): void {
  let s = newGame({ ...o, n: o?.n ?? 3 });
  const n = s.playerCount;
  const decide = (seat: number): SevenWondersAction => {
    const a = heuristicAction(s, seat, tunedWeights(n));
    if (!a) throw new Error("no move");
    return a;
  };
  for (let guard = 0; guard < 2000 && s.phase !== "game-over"; guard++) {
    if (s.phase === "selecting") {
      for (let i = 0; i < n; i++) if (s.selections[i] === null) s = applySelection(s, i, decide(i));
      if (s.phase === "revealing") s = applyReveal(s);
    } else if (s.phase === "revealing") s = applyReveal(s);
    else if (s.phase === "pending") {
      const seat = s.pendingQueue[0].playerIndex;
      s = applyPendingAction(s, seat, decide(seat));
    }
  }
  expect(s.phase).toBe("game-over");
}

describe("Mason in a base game", () => {
  it("is the tuned Architect: the expansion block is the only addition", () => {
    for (let n = 3; n <= 7; n++) {
      const { expansion, ...rest } = tunedWeights(n);
      expect(expansion).toBeDefined();
      expect(rest).toEqual(TUNED_WEIGHTS[n as 3 | 4 | 5 | 6 | 7]);
      expect(standInWeights(n)).toBe(TUNED_WEIGHTS[n as 3 | 4 | 5 | 6 | 7]);
    }
  });

  it("chooses exactly as before in seeded base and Edifice games", () => {
    for (const [n, edifice] of [
      [3, false],
      [5, true],
      [7, false],
    ] as const) {
      const moves: SevenWondersAction[][] = [[], []];
      const bot =
        (k: 0 | 1) =>
        (s: GameState, i: number): SevenWondersAction | null => {
          const a = heuristicAction(s, i, k === 0 ? tunedWeights(n) : standInWeights(n));
          if (a) moves[k].push(a);
          return a;
        };
      const a = playGame(
        40 + n,
        Array.from({ length: n }, () => bot(0)),
        edifice,
      );
      const b = playGame(
        40 + n,
        Array.from({ length: n }, () => bot(1)),
        edifice,
      );
      expect(a).toEqual(b);
      expect(moves[0]).toEqual(moves[1]);
    }
  });
});

describe("Mason in Leaders / Cities / Armada", () => {
  it("finishes whole games in every setup with legal moves only", () => {
    // `applySelection` / `applyPendingAction` reject any illegal move.
    playX({ leaders: true, seed: 3 });
    playX({ cities: true, seed: 4 });
    playX({ armada: true, seed: 5 });
    playX({ leaders: true, cities: true, armada: true, edifice: true, seed: 6, n: 4 });
  });

  it("never reads the hidden Island order or the Leader box", () => {
    let s = newGame({ n: 3, armada: true, leaders: true, seed: 11 });
    // Fast-forward through the draft with Mason's own picks.
    for (let guard = 0; guard < 10 && s.step === "draft"; guard++) {
      for (let i = 0; i < 3; i++)
        s = applySelection(s, i, heuristicAction(s, i, W) as SevenWondersAction);
      s = applyReveal(s);
    }
    const reordered: GameState = {
      ...s,
      islandDecks: s.islandDecks && {
        1: [...s.islandDecks[1]].reverse(),
        2: [...s.islandDecks[2]].reverse(),
        3: [...s.islandDecks[3]].reverse(),
      },
      leaderBox: s.leaderBox && [...s.leaderBox].reverse(),
    };
    expect(blindHidden(s, 0)).toEqual(blindHidden(reordered, 0));
    for (let i = 0; i < 3; i++) {
      expect(heuristicAction(reordered, i, W)).toEqual(heuristicAction(s, i, W));
    }
  });

  it("values Naval strength by rank, and Forgotten Oasis spares the last place", () => {
    let s = newGame({ n: 3, armada: true });
    const weak = navalValue(s, 0, X);
    s = editSeat(s, 0, { fleets: { red: 3, yellow: 0, blue: 0, green: 0 } });
    expect(navalValue(s, 0, X)).toBeGreaterThan(weak + 3);
    const behind = editSeat(s, 1, { fleets: { red: 6, yellow: 0, blue: 0, green: 0 } });
    const last = navalValue(behind, 2, X);
    expect(last).toBeLessThan(navalValue(behind, 0, X));
    expect(navalValue(behind, 0, X)).toBeLessThan(navalValue(behind, 1, X));
    expect(navalValue(editSeat(behind, 2, { islands: ["Forgotten Oasis"] }), 2, X)).toBeGreaterThan(
      last,
    );
  });

  it("reads Diplomacy and Boardings into the wars ahead", () => {
    const s = editSeat(newGame({ n: 3, cities: true }), 1, { bonusShields: 0 });
    const strong = editSeat(s, 0, { bonusShields: 4 });
    const fights = militaryValueX(strong, 0, W);
    // A Diplomacy token: this Age's war is skipped — less to win for the strongest city.
    expect(militaryValueX(editSeat(strong, 0, { diplomacy: 1 }), 0, W)).toBeLessThan(fights);
    // A Boarding adds a war against the target.
    const boarded: GameState = { ...strong, boardings: [{ from: 0, to: 2 }] };
    expect(militaryValueX(boarded, 0, W)).toBeGreaterThan(fights);
  });

  it("settles its own free Fleet step at its best", () => {
    const s = cardTurn(newGame({ n: 3, armada: true }), [
      [card("Dry Hold"), card("Lumber Yard")],
      [card("Stone Pit"), card("Clay Pool")],
      [card("Ore Vein"), card("Loom")],
    ]);
    const play: SevenWondersAction = { type: "play-card", cardId: card("Dry Hold"), payment: FREE };
    let p = applySelection(s, 0, play);
    p = applySelection(p, 1, { type: "discard", cardId: card("Stone Pit") });
    p = applySelection(p, 2, { type: "discard", cardId: card("Ore Vein") });
    const projected = applyReveal(p);
    expect(projected.phase).toBe("pending");
    const settled = settleOwnChoices(projected, 0, W, makeExpansionPricer());
    expect(settled.phase).not.toBe("pending");
    const f = settled.players[0].fleets;
    expect(f && f.red + f.yellow + f.blue + f.green).toBe(1);
  });

  it("counts the other seats' Coin losses as a gain", () => {
    const s = cardTurn(newGame({ n: 3, cities: true }), [
      [card("Opium Stash"), card("Lumber Yard")],
      [card("Stone Pit"), card("Clay Pool")],
      [card("Ore Vein"), card("Loom")],
    ]);
    const rich = editSeat(editSeat(editSeat(s, 0, { coins: 10 }), 1, { coins: 5 }), 2, {
      coins: 5,
    });
    const harmOf = (name: string) => {
      const action = getLegalActions(rich, 0).find(
        (a) => a.type === "play-card" && a.cardId === card(name),
      ) as SevenWondersAction;
      let p = applySelection(rich, 0, action);
      p = applySelection(p, 1, { type: "discard", cardId: card("Stone Pit") });
      p = applySelection(p, 2, { type: "discard", cardId: card("Ore Vein") });
      return harmValue(rich, applyReveal(p), 0, action, W);
    };
    // Each other seat owes 1 Coin (paid or as Debt): worth more than a plain build.
    expect(harmOf("Opium Stash")).toBeCloseTo(harmOf("Lumber Yard") + 2 * X.owedVP * X.harmShare);
  });

  it("keeps the best Leaders for the Recruitments ahead", () => {
    const s = editSeat({ ...newGame({ n: 3, leaders: true }), age: 1 }, 0, {
      leaderHand: ["Croesus", "Cleopatra", "Sappho", "Zenobia"],
    });
    const worths = new Map([
      ["Croesus", 2],
      ["Cleopatra", 4],
      ["Sappho", 1],
      ["Zenobia", 3],
    ]);
    // Age I: two Recruitments ahead after this one — the best two of the rest count.
    expect(holdValue(s, 0, "Sappho", worths, W)).toBeCloseTo(X.holdShare * 7);
    expect(holdValue(s, 0, "Cleopatra", worths, W)).toBeCloseTo(X.holdShare * 5);
    expect(holdValue({ ...s, age: 3 }, 0, null, worths, W)).toBe(0);
  });

  it("reads a 'more than each neighbour' Leader by the lead it holds", () => {
    const s = editSeat(newGame({ n: 3, leaders: true }), 0, { leaders: ["Theano"] });
    const greens = [card("Apothecary"), card("Workshop")];
    const ahead = editSeat(s, 0, { tableau: greens });
    const behind = editSeat(s, 1, { tableau: greens });
    expect(effectsValue(ahead, 0, W, X)).toBeLessThan(0);
    expect(effectsValue(behind, 0, W, X)).toBeLessThan(effectsValue(s, 0, W, X));
    // The lead now (scored by the VP term) is kept only with some chance.
    expect(effectsValue(ahead, 0, W, X)).toBeGreaterThan(-5);
  });
});
