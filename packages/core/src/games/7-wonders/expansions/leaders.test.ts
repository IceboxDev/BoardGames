import { describe, expect, it } from "vitest";
import { getLegalActions } from "../rules";
import { scoreFinal } from "../scoring";
import type { GameState } from "../types";
import { leaderCardId, leftOf } from "../types";
import { resolveMilitaryX } from "./cities-engine";
import { recruitCost } from "./leaders-engine";
import { card, cardTurn, editSeat, isLegal, newGame, play, resolvePending } from "./test-kit";
import { finishWork, startWork } from "./work";

/** A Leaders game past its draft, at Age I's Recruitment turn. */
function atRecruitment(o: { n?: number; seed?: number; cities?: boolean } = {}): GameState {
  let s = newGame({ ...o, leaders: true });
  while (s.step === "draft")
    s = play(
      s,
      s.players.map(() => null),
    );
  return s;
}

/** Recruitment with chosen Leader hands and Coins. */
function recruiting(hands: string[][], coins = 6): GameState {
  let s = atRecruitment();
  const boards = ["giza", "babylon", "olympia"] as const;
  hands.forEach((leaderHand, i) => {
    s = editSeat(s, i, { leaderHand, coins, wonderId: boards[i], side: "A" });
  });
  return { ...s, selections: s.players.map(() => null), phase: "selecting" };
}

describe("Leaders: setup and the draft", () => {
  it("starts everyone on 6 Coins with 4 Leaders to draft and Age I face down", () => {
    const s = newGame({ leaders: true });
    expect(s.players.every((p) => p.coins === 6)).toBe(true);
    expect(s.step).toBe("draft");
    expect(s.turn).toBe(0);
    expect(s.leaderDraft?.every((h) => h.length === 4)).toBe(true);
    expect(getLegalActions(s, 0).map((a) => a.type)).toEqual(Array(4).fill("draft-leader"));
  });

  it("adds Roma and Abu Simbel to the Wonders only with Leaders", () => {
    const seen = (leaders: boolean) =>
      new Set(
        Array.from({ length: 30 }, (_, seed) =>
          newGame({ n: 7, seed, leaders }).players.map((p) => p.wonderId),
        ).flat(),
      );
    expect(seen(true).has("roma")).toBe(true);
    expect(seen(true).has("abu-simbel")).toBe(true);
    expect(seen(false).has("roma")).toBe(false);
    expect(seen(false).has("abu-simbel")).toBe(false);
  });

  it("passes the rest to the right after each pick and keeps the last Leader", () => {
    const s0 = newGame({ leaders: true });
    const before = s0.leaderDraft as string[][];
    const s1 = play(
      s0,
      before.map((h) => ({ type: "draft-leader", leader: h[0] })),
    );
    expect(s1.players.map((p) => p.leaderHand)).toEqual(before.map((h) => [h[0]]));
    // Seat j now holds what its left neighbour passed (to its right).
    s1.players.forEach((_, j) => {
      expect(s1.leaderDraft?.[j]).toEqual(before[leftOf(j, 3)].slice(1));
    });
    let s = s1;
    while (s.step === "draft")
      s = play(
        s,
        s.players.map(() => null),
      );
    expect(s.players.every((p) => p.leaderHand?.length === 4)).toBe(true);
    expect(s.step).toBe("recruit");
    expect(s.actionLog.some((e) => e.type === "draft-done")).toBe(true);
  });
});

describe("Leaders: Recruitment", () => {
  it("recruits for the printed cost, an Age-cost Leader for the Age", () => {
    const s = recruiting([["Croesus"], ["Makeda"], ["Sappho"]]);
    expect(recruitCost(s, 0, "Croesus")).toBe(1);
    expect(recruitCost(s, 1, "Makeda")).toBe(1);
    expect(recruitCost({ ...s, age: 3 }, 1, "Makeda")).toBe(3);
    const after = play(s, [
      { type: "recruit", leader: "Croesus" },
      { type: "recruit", leader: "Makeda" },
      null,
    ]);
    // Croesus: pay 1, take 6.
    expect(after.players[0].coins).toBe(6 - 1 + 6);
    expect(after.players[0].leaders).toEqual(["Croesus"]);
    expect(after.players[1].coins).toBe(5);
    // Recruitment is turn 0: Age I's first card turn follows.
    expect(after.step).toBeUndefined();
    expect(after.turn).toBe(1);
  });

  it("sells a Leader for 3 Coins back into the box, never the discard pile", () => {
    const s = recruiting([["Croesus"], ["Sappho"], ["Zenobia"]]);
    const box = s.leaderBox?.length ?? 0;
    const after = play(s, [{ type: "discard", cardId: leaderCardId("Croesus") }, null, null]);
    expect(after.players[0].coins).toBe(9);
    expect(after.discard).toEqual([]);
    expect(after.leaderBox?.length).toBeGreaterThan(box);
  });

  it("buries a Leader under a Wonder stage; it goes back to the box", () => {
    const s = editSeat(recruiting([["Croesus"], ["Sappho"], ["Zenobia"]]), 0, {
      wonderId: "giza",
      side: "A",
      tableau: [card("Lumber Yard"), card("Tree Farm")],
    });
    const build = getLegalActions(s, 0).find(
      (a) => a.type === "build-wonder" && a.cardId === leaderCardId("Croesus"),
    );
    expect(build).toBeDefined();
    const after = play(s, [build ?? null, null, null]);
    expect(after.players[0].stagesBuilt).toBe(1);
    expect(after.players[0].leaders).toEqual([]);
    expect(after.leaderBox?.at(-1)).toBe("Croesus");
    expect(after.discard).toEqual([]);
  });

  it("charges nothing with Maecenas; Roma Night saves 2 and its neighbours 1, never below 0", () => {
    let s = recruiting([["Pericles"], ["Pericles"], ["Sappho"]]);
    s = editSeat(s, 2, { leaders: ["Maecenas"] });
    expect(recruitCost(s, 2, "Pericles")).toBe(0);
    s = editSeat(s, 0, { wonderId: "roma", side: "B" });
    expect(recruitCost(s, 0, "Pericles")).toBe(4);
    expect(recruitCost(s, 1, "Pericles")).toBe(5);
    expect(recruitCost(s, 1, "Sappho")).toBe(0);
  });

  it("builds Solomon's discarded card at the end of the Recruitment turn", () => {
    let s = recruiting([["Solomon"], ["Sappho"], ["Zenobia"]]);
    s = { ...s, discard: [card("Altar")] };
    s = play(s, [{ type: "recruit", leader: "Solomon" }, null, null]);
    expect(s.phase).toBe("pending");
    expect(s.pendingQueue[0]).toEqual({ kind: "discard-build", playerIndex: 0 });
    s = resolvePending(s, { type: "pick-discard", cardId: card("Altar") });
    expect(s.players[0].tableau).toContain(card("Altar"));
    expect(s.turn).toBe(1);
  });

  it("returns the unplayed Age III Leader to the box (Roma Night keeps it)", () => {
    let s = recruiting([
      ["Sappho", "Zenobia"],
      ["Sappho", "Zenobia"],
      ["Sappho", "Zenobia"],
    ]);
    s = editSeat({ ...s, age: 3 }, 1, { wonderId: "roma", side: "B" });
    s = play(
      s,
      s.players.map(() => ({ type: "recruit", leader: "Sappho" })),
    );
    expect(s.players[0].leaderHand).toEqual([]);
    expect(s.players[1].leaderHand).toEqual(["Zenobia"]);
  });
});

describe("Leaders: effects and rulings", () => {
  it("Telesilla discards her Defeats; each victim chooses the Victory token to give up", () => {
    let s = recruiting([["Telesilla"], ["Sappho"], ["Sappho"]]);
    s = editSeat(s, 0, { militaryTokens: [-1, -1, 3] });
    s = editSeat(s, 1, { militaryTokens: [1, 5] });
    s = play(s, [{ type: "recruit", leader: "Telesilla" }, null, null]);
    expect(s.players[0].militaryTokens).toEqual([3]);
    expect(s.pendingQueue).toEqual([{ kind: "telesilla", playerIndex: 1 }]);
    expect(getLegalActions(s, 1)).toEqual([
      { type: "give-victory", value: 1 },
      { type: "give-victory", value: 5 },
    ]);
    s = resolvePending(s, { type: "give-victory", value: 1 });
    expect(s.players[1].militaryTokens).toEqual([5]);
  });

  it("Tomyris hands her Defeat to the winner; Nero takes 2 Coins per Victory", () => {
    let s = atRecruitment();
    s = editSeat(s, 0, { leaders: ["Tomyris"], tableau: [] });
    s = editSeat(s, 1, { leaders: ["Nero"], tableau: [card("Barracks")], coins: 0 });
    s = editSeat(s, 2, { tableau: [card("Barracks")] });
    const w = startWork(s);
    resolveMilitaryX(w);
    const out = finishWork(w);
    // Seat 1 beats seat 0: its Victory, and Tomyris' Defeat too.
    expect(out.players[0].militaryTokens).toEqual([]);
    expect(out.players[1].militaryTokens).toEqual([1, -1]);
    expect(out.players[1].coins).toBe(2);
  });

  it("scores Agrippina only as the one face-up Leader (entombed ones do not count)", () => {
    let s = atRecruitment();
    s = editSeat(s, 0, { leaders: ["Agrippina"], entombed: ["Sappho"] });
    expect(scoreFinal(s)[0].leaders).toBe(7 + 2 * 1);
    s = editSeat(s, 0, { leaders: ["Agrippina", "Zenobia"] });
    expect(scoreFinal(s)[0].leaders).toBe(3 + 2 * 1);
  });

  it("takes Aganice and Enheduanna at their best", () => {
    let s = atRecruitment();
    const greens = [card("Apothecary"), card("Workshop"), card("Dispensary"), card("Lodge")];
    s = editSeat(s, 0, { tableau: greens, leaders: [] });
    // compass 3, gear 1: 9 + 1 + 0 sets.
    expect(scoreFinal(s)[0].science).toBe(10);
    // Enheduanna: a fourth compass (16 + 1).
    s = editSeat(s, 0, { leaders: ["Enheduanna"] });
    expect(scoreFinal(s)[0].science).toBe(17);
    // Aganice instead: the gear becomes a fourth compass (16), not a set (13).
    s = editSeat(s, 0, { leaders: ["Aganice"] });
    expect(scoreFinal(s)[0].science).toBe(16);
  });

  it("gives Aspasia a Diplomacy token and 2 VP (the printed card)", () => {
    let s = recruiting([["Aspasia"], ["Sappho"], ["Sappho"]]);
    s = editSeat(s, 0, { diplomacy: 0, debt: 0 });
    s = play(s, [{ type: "recruit", leader: "Aspasia" }, null, null]);
    expect(s.players[0].diplomacy).toBe(1);
    expect(scoreFinal(s)[0].leaders).toBe(2);
  });

  it("scores an entombed Leader at double its cost (an Age Leader: 6)", () => {
    let s = atRecruitment();
    s = editSeat(s, 0, { entombed: ["Pericles", "Makeda"], leaders: [] });
    expect(scoreFinal(s)[0].leaders).toBe(12 + 6);
  });

  it("lays a recruited Leader under Abu Simbel when the stage is built", () => {
    let s = cardTurn(atRecruitment(), [[card("Altar")], [card("Well")], [card("Theater")]]);
    s = editSeat(s, 0, {
      wonderId: "abu-simbel",
      side: "B",
      leaders: ["Pericles", "Sappho"],
      tableau: [card("Clay Pool"), card("Brickyard"), card("Loom")],
    });
    const stage = getLegalActions(s, 0).find((a) => a.type === "build-wonder");
    s = play(s, [stage ?? null, null, null]);
    expect(s.pendingQueue[0]).toEqual({ kind: "entomb", playerIndex: 0 });
    s = resolvePending(s, { type: "entomb", leader: "Pericles" });
    expect(s.players[0].entombed).toEqual(["Pericles"]);
    expect(s.players[0].leaders).toEqual(["Sappho"]);
  });

  it("lets Bilkis buy one resource a turn from the reserve for 1 Coin", () => {
    let s = cardTurn(atRecruitment(), [[card("Baths")], [card("Well")], [card("Theater")]]);
    s = editSeat(s, 0, { leaders: ["Bilkis"], tableau: [], wonderId: "giza", side: "A" });
    s = editSeat(s, 1, { wonderId: "babylon" });
    s = editSeat(s, 2, { wonderId: "olympia" });
    expect(
      isLegal(s, 0, {
        type: "play-card",
        cardId: card("Baths"),
        payment: { kind: "resources", left: 0, right: 0, bank: 1 },
      }),
    ).toBe(false);
    // Giza makes stone already: Bilkis buys a second unit only when needed.
    s = cardTurn(s, [[card("Aqueduct")], [card("Well")], [card("Theater")]]);
    expect(
      isLegal(s, 0, {
        type: "play-card",
        cardId: card("Aqueduct"),
        payment: { kind: "resources", left: 0, right: 0, bank: 1 },
      }),
    ).toBe(false);
    s = editSeat(s, 0, { tableau: [card("Stone Pit")] });
    expect(
      isLegal(s, 0, {
        type: "play-card",
        cardId: card("Aqueduct"),
        payment: { kind: "resources", left: 0, right: 0, bank: 1 },
      }),
    ).toBe(true);
  });

  it("builds a Black card free with Caligula once an Age", () => {
    let s = cardTurn(atRecruitment({ cities: true }), [
      [card("City Gates"), card("Capitol", 3)],
      [card("Well")],
      [card("Theater")],
    ]);
    s = editSeat(s, 0, { leaders: ["Caligula"] });
    const free = {
      type: "play-card",
      cardId: card("City Gates"),
      payment: { kind: "free-build" },
    } as const;
    expect(isLegal(s, 0, free)).toBe(true);
    s = play(s, [free, null, null]);
    expect(s.players[0].freeBlackAge).toBe(1);
  });

  it("scores Gorgo's pairs, Makeda's Coins and Cynisca's clean record", () => {
    let s = atRecruitment();
    s = editSeat(s, 0, { leaders: ["Gorgo"], militaryTokens: [3, 3, 5, 1, 1, 1] });
    expect(scoreFinal(s)[0].leaders).toBe(3 + 1);
    s = editSeat(s, 0, { leaders: ["Makeda", "Cynisca"], militaryTokens: [1], coins: 9 });
    s = editSeat(s, 1, { coins: 8 });
    s = editSeat(s, 2, { coins: 8 });
    expect(scoreFinal(s)[0].leaders).toBe(5 + 6);
    s = editSeat(s, 0, { militaryTokens: [1, -1] });
    expect(scoreFinal(s)[0].leaders).toBe(5);
  });
});
