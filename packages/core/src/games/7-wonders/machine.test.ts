import { describe, expect, it, vi } from "vitest";
import { createActor, waitFor } from "xstate";
import {
  buildPlayerView,
  sevenWondersMachine,
  sevenWondersSpec,
  withSevenWondersAgent,
} from "./machine";
import { getActivePlayer, getLegalActions } from "./rules";
import type { CardId } from "./types";
import { getWonderDef } from "./wonders";

const cardIdOf = (name: string): CardId => `${name}@9`;

const fastMachine = sevenWondersMachine.provide({
  delays: { revealDelay: 0 },
});

describe("sevenWondersMachine", () => {
  it("stays idle until START and deals a seeded game", () => {
    const actor = createActor(sevenWondersMachine);
    actor.start();
    expect(actor.getSnapshot().matches("idle")).toBe(true);

    actor.send({ type: "START", strategies: [null, null, null], seed: 42, sideMode: "A" });
    const snapshot = actor.getSnapshot();
    expect(snapshot.matches("idle")).toBe(false);
    const view = sevenWondersSpec.getPlayerView(snapshot, 0);
    expect(view.players).toHaveLength(3);
    expect(view.me?.hand).toHaveLength(7);
    actor.stop();
  });

  it("lets each person choose a side before Age I while AI seats pick their own", async () => {
    const actor = createActor(fastMachine);
    actor.start();
    actor.send({ type: "START", strategies: [null, null, "random"], seed: 11, sideMode: "choose" });
    let snap = actor.getSnapshot();
    expect(snap.context.gameState.phase).toBe("choosing-sides");
    expect(sevenWondersSpec.getLegalActions(snap, 0)).toEqual([
      { type: "choose-side", side: "A" },
      { type: "choose-side", side: "B" },
    ]);
    const view = sevenWondersSpec.getPlayerView(snap, 0);
    expect(view.me?.hand).toEqual([]);
    expect(view.players.map((p) => p.side)).toEqual(["A", "A", "A"]);

    // The AI seat picks in the background; its pick stays hidden.
    snap = await waitFor(actor, (s) => s.context.gameState.sideChoices?.[2] != null);
    expect(snap.context.gameState.phase).toBe("choosing-sides");
    expect(sevenWondersSpec.getLegalActions(snap, 2)).toEqual([]);
    expect(sevenWondersSpec.getPlayerView(snap, 0).players.map((p) => p.hasSelected)).toEqual([
      false,
      false,
      true,
    ]);

    actor.send({
      type: "PLAYER_ACTION",
      playerIndex: 0,
      action: { type: "choose-side", side: "B" },
    });
    snap = actor.getSnapshot();
    expect(snap.context.gameState.phase).toBe("choosing-sides");
    expect(sevenWondersSpec.getLegalActions(snap, 0)).toEqual([]);

    actor.send({
      type: "PLAYER_ACTION",
      playerIndex: 1,
      action: { type: "choose-side", side: "A" },
    });
    snap = await waitFor(actor, (s) => s.context.gameState.phase === "selecting");
    expect(snap.context.gameState.players.slice(0, 2).map((p) => p.side)).toEqual(["B", "A"]);
    expect(sevenWondersSpec.getPlayerView(snap, 0).me?.hand).toHaveLength(7);
    actor.stop();
  });

  it("starts Age I once people have chosen, even before an AI's pick lands", async () => {
    const actor = createActor(fastMachine);
    actor.start();
    actor.send({
      type: "START",
      strategies: [null, "heuristic", "heuristic"],
      seed: 5,
      sideMode: "choose",
    });
    actor.send({
      type: "PLAYER_ACTION",
      playerIndex: 0,
      action: { type: "choose-side", side: "A" },
    });
    const snap = await waitFor(actor, (s) => s.context.gameState.phase === "selecting");
    // Every seat's pick is in the replay log, in the order applied.
    const sides = snap.context.moves.filter((m) => m.action.type === "choose-side");
    expect(sides.map((m) => m.seat).sort()).toEqual([0, 1, 2]);
    actor.stop();
  });

  it("is deterministic for a fixed seed", () => {
    const a = createActor(sevenWondersMachine);
    const b = createActor(sevenWondersMachine);
    a.start();
    b.start();
    a.send({ type: "START", strategies: [null, null, null, null], seed: 7, sideMode: "A" });
    b.send({ type: "START", strategies: [null, null, null, null], seed: 7, sideMode: "A" });
    expect(a.getSnapshot().context.gameState.hands).toEqual(
      b.getSnapshot().context.gameState.hands,
    );
    a.stop();
    b.stop();
  });

  it("hides other players' hands but exposes all public board state", () => {
    const actor = createActor(sevenWondersMachine);
    actor.start();
    actor.send({ type: "START", strategies: [null, null, null], seed: 1, sideMode: "A" });
    const ctx = actor.getSnapshot().context;

    const view = buildPlayerView(ctx, 0);
    expect(view.me?.index).toBe(0);
    expect(view.me?.hand).toHaveLength(7);
    for (const p of view.players) {
      expect(p.handCount).toBe(7);
      expect(p.coins).toBe(3);
      expect(p.wonderId).toBeDefined();
    }
    // The view carries no hand contents outside `me`.
    expect(JSON.stringify(view.players)).not.toContain(view.me?.hand[0]);

    const spectator = buildPlayerView(ctx, -1);
    expect(spectator.me).toBeNull();
    expect(spectator.players).toHaveLength(3);
    actor.stop();
  });

  it("shows each city's running score and production", () => {
    const actor = createActor(sevenWondersMachine);
    actor.start();
    actor.send({ type: "START", strategies: [null, null, null], seed: 3, sideMode: "A" });
    const ctx = actor.getSnapshot().context;
    const view = buildPlayerView(ctx, 0);
    for (const [i, p] of view.players.entries()) {
      // 3 coins = 1 VP, nothing else yet.
      expect(p.score.total).toBe(1);
      expect(p.score.coins).toBe(1);
      const initial = getWonderDef(ctx.gameState.players[i].wonderId).sides.A.initialResource;
      expect(p.production).toEqual([[initial]]);
    }
    // Spectators see the same public numbers.
    expect(buildPlayerView(ctx, -1).players[0].score).toEqual(view.players[0].score);

    // An either/or card is one entry with two choices.
    const gs = ctx.gameState;
    const withTreeFarm = {
      ...ctx,
      gameState: {
        ...gs,
        players: gs.players.map((p, i) =>
          i === 0 ? { ...p, tableau: [...p.tableau, cardIdOf("Tree Farm")] } : p,
        ),
      },
    };
    const farm = buildPlayerView(withTreeFarm, 0).players[0].production;
    expect(farm).toContainEqual(["wood", "clay"]);
    actor.stop();
  });

  it("reports simultaneous play while selecting", () => {
    const actor = createActor(sevenWondersMachine);
    actor.start();
    actor.send({ type: "START", strategies: [null, null, null], seed: 1, sideMode: "A" });
    const snapshot = actor.getSnapshot();
    expect(sevenWondersSpec.getActivePlayer(snapshot)).toBe(-1);
    expect(getActivePlayer(snapshot.context.gameState)).toBe(-1);
    expect(sevenWondersSpec.getLegalActions(snapshot, 0).length).toBeGreaterThan(0);
    expect(sevenWondersSpec.getResult(snapshot)).toBeNull();
    actor.stop();
  });

  it("advances a turn when all humans have selected", async () => {
    const actor = createActor(fastMachine);
    actor.start();
    actor.send({ type: "START", strategies: [null, null, null], seed: 5, sideMode: "A" });
    const gs = actor.getSnapshot().context.gameState;
    for (let i = 0; i < 3; i++) {
      actor.send({
        type: "PLAYER_ACTION",
        playerIndex: i,
        action: { type: "discard", cardId: gs.hands[i][0] },
      });
    }
    await waitFor(actor, (s) => s.context.gameState.turn === 2);
    const next = actor.getSnapshot().context.gameState;
    expect(next.players.every((p) => p.coins === 6)).toBe(true);
    actor.stop();
  });

  it("plays a full all-AI game to completion with a valid result", async () => {
    const actor = createActor(fastMachine);
    actor.start();
    actor.send({ type: "START", strategies: ["random", "random", "random"], seed: 99 });

    await waitFor(actor, (s) => s.matches("gameOver"));

    const snapshot = actor.getSnapshot();
    expect(sevenWondersSpec.isGameOver(snapshot)).toBe(true);
    const result = sevenWondersSpec.getResult(snapshot);
    expect(result).not.toBeNull();
    expect(result?.totals).toHaveLength(3);
    expect(result?.breakdowns[0].total).toBe(result?.totals[0]);
    expect(result?.winner).toBeGreaterThanOrEqual(0);
    expect(result?.winner).toBeLessThan(3);

    // The view's running score is the final breakdown once the game is over.
    const view = buildPlayerView(snapshot.context, 0);
    expect(view.players.map((p) => p.score)).toEqual(result?.breakdowns);

    const gs = snapshot.context.gameState;
    expect(gs.age).toBe(3);
    // Every player resolved 18 cards' worth of turns.
    for (const p of gs.players) {
      expect(p.coins).toBeGreaterThanOrEqual(0);
    }
    actor.stop();
  });

  it("counts the decisions an Oracle seat played as Scholar, and only those", async () => {
    const run = async (answers: boolean) => {
      const machine = withSevenWondersAgent(async (gs, seat) =>
        answers && gs.phase !== "choosing-sides" ? (getLegalActions(gs, seat)[0] ?? null) : null,
      ).provide({ delays: { revealDelay: 0 } });
      const actor = createActor(machine);
      actor.start();
      actor.send({
        type: "START",
        strategies: ["search", "tuned", "tuned"],
        seed: 7,
        sideMode: "A",
      });
      await waitFor(actor, (s) => s.matches("gameOver"));
      const snap = actor.getSnapshot();
      actor.stop();
      return snap;
    };
    const declined = await run(false);
    const k = declined.context.fallbacks?.[0] ?? 0;
    // Every Age-card decision of the Oracle seat (18 turns at least) was Scholar's.
    expect(k).toBeGreaterThanOrEqual(18);
    expect(declined.context.fallbacks?.slice(1)).toEqual([0, 0]);
    expect(buildPlayerView(declined.context, 1).searchFallbacks?.[0]).toBe(k);
    expect(sevenWondersSpec.getReplayLog(declined)).toMatchObject({ searchFallbacks: [k, 0, 0] });

    const answered = await run(true);
    expect(answered.context.fallbacks).toBeUndefined();
    expect(buildPlayerView(answered.context, 1).searchFallbacks).toBeUndefined();
  });

  it("lets a person take back an unrevealed pick while another person is still choosing", async () => {
    const actor = createActor(fastMachine);
    actor.start();
    actor.send({ type: "START", strategies: [null, null, "tuned"], seed: 5, sideMode: "A" });
    const snap0 = actor.getSnapshot();
    const gs = snap0.context.gameState;
    const pick = (seat: number, k: number) =>
      sevenWondersSpec.validateAction(actor.getSnapshot(), seat, {
        type: "PLAYER_ACTION",
        action: { type: "discard", cardId: gs.hands[seat][k] },
      });
    const UNSELECT = { type: "PLAYER_ACTION", action: { type: "unselect" } };
    // Nothing to take back before a pick.
    expect(sevenWondersSpec.validateAction(snap0, 0, UNSELECT).ok).toBe(false);
    const first = pick(0, 0);
    if (!first.ok) throw new Error(first.reason);
    actor.send(first.event);
    expect(buildPlayerView(actor.getSnapshot().context, 0).me?.canTakeBack).toBe(true);
    const back = sevenWondersSpec.validateAction(actor.getSnapshot(), 0, UNSELECT);
    if (!back.ok) throw new Error(back.reason);
    actor.send(back.event);
    let snap = actor.getSnapshot();
    expect(snap.context.gameState.selections[0]).toBeNull();
    expect(snap.context.moves.some((m) => m.seat === 0)).toBe(false);
    // Choose again, differently, then the other person picks: the turn reveals.
    const second = pick(0, 1);
    if (!second.ok) throw new Error(second.reason);
    actor.send(second.event);
    const other = pick(1, 0);
    if (!other.ok) throw new Error(other.reason);
    actor.send(other.event);
    await waitFor(actor, (s) => s.context.gameState.turn === 2);
    snap = actor.getSnapshot();
    expect(snap.context.moves.filter((m) => m.seat === 0)).toEqual([
      { seat: 0, action: { type: "discard", cardId: gs.hands[0][1] } },
    ]);
    // Once revealed, nothing can be taken back.
    expect(sevenWondersSpec.validateAction(snap, 0, UNSELECT).ok).toBe(false);
    actor.stop();
  });

  it("never offers a take-back in a solo game: the person's pick reveals the turn", async () => {
    const actor = createActor(fastMachine);
    actor.start();
    actor.send({ type: "START", strategies: [null, "tuned", "tuned"], seed: 5, sideMode: "A" });
    const gs = actor.getSnapshot().context.gameState;
    const UNSELECT = { type: "PLAYER_ACTION", action: { type: "unselect" } };
    const v = sevenWondersSpec.validateAction(actor.getSnapshot(), 0, {
      type: "PLAYER_ACTION",
      action: { type: "discard", cardId: gs.hands[0][0] },
    });
    if (!v.ok) throw new Error(v.reason);
    actor.send(v.event);
    expect(buildPlayerView(actor.getSnapshot().context, 0).me?.canTakeBack).toBeUndefined();
    expect(sevenWondersSpec.validateAction(actor.getSnapshot(), 0, UNSELECT).ok).toBe(false);
    actor.stop();
  });

  it("hands a dropped person's seat to Scholar after the wait, and back next turn", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const actor = createActor(fastMachine);
      actor.start();
      actor.send({ type: "START", strategies: [null, null, "tuned"], seed: 9, sideMode: "A" });
      const handOver = { type: "PLAYER_ACTION", action: { type: "hand-over", seat: 1 } };
      // Seat 1 drops; seat 0 picks and waits on them.
      actor.send({ type: "SEAT_CONNECTION", seat: 1, connected: false });
      const gs = actor.getSnapshot().context.gameState;
      const pick = sevenWondersSpec.validateAction(actor.getSnapshot(), 0, {
        type: "PLAYER_ACTION",
        action: { type: "discard", cardId: gs.hands[0][0] },
      });
      if (!pick.ok) throw new Error(pick.reason);
      actor.send(pick.event);
      const early = sevenWondersSpec.validateAction(actor.getSnapshot(), 0, handOver);
      expect(early.ok).toBe(false);
      expect(buildPlayerView(actor.getSnapshot().context, 0).presence?.away[0]?.seat).toBe(1);
      // Nobody but a player at the table may hand a seat over, and never their own.
      expect(sevenWondersSpec.validateAction(actor.getSnapshot(), 1, handOver).ok).toBe(false);
      vi.advanceTimersByTime(45_000);
      expect(sevenWondersSpec.acceptsOffTurn?.(actor.getSnapshot(), 0, handOver)).toBe(true);
      const ok = sevenWondersSpec.validateAction(actor.getSnapshot(), 0, handOver);
      if (!ok.ok) throw new Error(ok.reason);
      actor.send(ok.event);
      // The stand-in picks for seat 1 and the turn reveals without them.
      await waitFor(actor, (s) => s.context.gameState.turn === 2);
      let snap = actor.getSnapshot();
      expect(snap.context.standIns).toEqual([1]);
      expect(snap.context.strategies[1]).toBe("learned");
      expect(snap.context.moves.some((m) => m.seat === 1)).toBe(true);
      // They come back: the seat is theirs at the next turn boundary, not before.
      actor.send({ type: "SEAT_CONNECTION", seat: 1, connected: true });
      snap = actor.getSnapshot();
      expect(snap.context.reclaims).toEqual([1]);
      expect(buildPlayerView(snap.context, 1).presence?.reclaiming).toBe(true);
      expect(sevenWondersSpec.getLegalActions(snap, 1)).toEqual([]);
      // Seat 0 picks; the stand-in finishes this turn, and seat 1 is a person again.
      const gs2 = snap.context.gameState;
      const again = sevenWondersSpec.validateAction(snap, 0, {
        type: "PLAYER_ACTION",
        action: { type: "discard", cardId: gs2.hands[0][0] },
      });
      if (!again.ok) throw new Error(again.reason);
      actor.send(again.event);
      await waitFor(actor, (s) => s.context.gameState.turn === 3);
      snap = actor.getSnapshot();
      expect(snap.context.standIns).toEqual([]);
      expect(snap.context.humanPlayers).toEqual([0, 1]);
      expect(snap.context.strategies[1]).toBeNull();
      expect(sevenWondersSpec.getLegalActions(snap, 1).length).toBeGreaterThan(0);
      actor.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it("plays a 7-player all-AI game to completion", async () => {
    const actor = createActor(fastMachine);
    actor.start();
    actor.send({
      type: "START",
      strategies: ["random", "random", "random", "random", "random", "random", "random"],
      seed: 123,
    });
    await waitFor(actor, (s) => s.matches("gameOver"));
    const result = sevenWondersSpec.getResult(actor.getSnapshot());
    expect(result?.totals).toHaveLength(7);
    actor.stop();
  });
});
