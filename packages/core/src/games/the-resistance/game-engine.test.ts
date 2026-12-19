import { describe, expect, it } from "vitest";
import { createRng, type Rng } from "../../lib/rng";
import { decideAction } from "./ai-strategies";
import type { CharacterId } from "./characters";
import { sideOf } from "./characters";
import {
  actorsOf,
  advance,
  applyAction,
  createInitialState,
  currentStep,
  getLegalActions,
  type ResistanceSetup,
} from "./game-engine";
import { buildPlayerView } from "./player-view";
import { PLOT_CARD_IDS, plotDeckFor } from "./plot-cards";
import { ResistanceReplayLogSchema, type VariantsInput, VariantsSchema } from "./record";
import { revealSightings } from "./reveal";
import { failsNeeded, openMissions, spyCount, tablePosition, teamSize } from "./rules";
import { RULINGS } from "./rulings";
import { lineUp, setupProblems } from "./setup";
import type { AIStrategyId, GameState, ResistanceAction, Step } from "./types";

function start(
  n: number,
  seed = 1,
  variants: VariantsInput = {},
  strategies?: (AIStrategyId | null)[],
) {
  return createInitialState({
    playerCount: n,
    strategies: strategies ?? Array(n).fill("analyst"),
    variants,
    seed,
  } satisfies ResistanceSetup);
}

/** Rewrite the deal (tests only): characters + their loyalties + the reveal. */
function deal(gs: GameState, characters: CharacterId[]): GameState {
  const next = structuredClone(gs);
  next.characters = [...characters];
  next.record.characters = [...characters];
  next.allegiance = characters.map(sideOf);
  next.record.roles = characters.map(sideOf);
  next.sightings = revealSightings(characters, next.record.variants);
  return next;
}

type Chooser = (
  gs: GameState,
  seat: number,
  legal: ResistanceAction[],
  step: Step,
) => ResistanceAction | undefined;

/** Drive the table with `choose` (falls back to the first legal action) until `until` holds. */
function drive(
  gs: GameState,
  until: (gs: GameState) => boolean,
  choose: Chooser = () => undefined,
): GameState {
  let state = gs;
  for (let guard = 0; guard < 2000 && !until(state) && state.phase !== "game-over"; guard++) {
    const seat = actorsOf(state)[0];
    if (seat === undefined) throw new Error(`Stuck on ${currentStep(state).kind}`);
    const legal = getLegalActions(state, seat).filter((a) => a.type !== "blame");
    const action = choose(state, seat, legal, currentStep(state)) ?? legal[0];
    if (!action) throw new Error(`No action on ${currentStep(state).kind}`);
    state = applyAction(state, seat, action);
  }
  return state;
}

const stepIs = (kind: Step["kind"]) => (gs: GameState) => currentStep(gs).kind === kind;

/** Propose `team` for the next mission, everyone ready, everyone approves. */
function sendTeam(gs: GameState, team: number[]): GameState {
  return drive(gs, stepIs("play"), (_s, _seat, legal, step) => {
    if (step.kind === "propose") {
      return legal.find((a) => a.type === "propose" && a.team.join() === [...team].sort().join());
    }
    if (step.kind === "vote") return { type: "vote", approve: true };
    if (step.kind === "plot-window") return { type: "pass-plot" };
    return undefined;
  });
}

/** Every seat played by a bot through its own view, to the end; checks secrecy at every step. */
function playOut(state: GameState, rng: Rng, strategy?: AIStrategyId): GameState {
  let gs = state;
  for (let guard = 0; guard < 3000 && gs.phase !== "game-over"; guard++) {
    const seat = actorsOf(gs)[0];
    if (seat === undefined) throw new Error(`Stuck on ${currentStep(gs).kind}`);
    const view = buildPlayerView(gs, seat);
    const legal = getLegalActions(gs, seat);
    const action = decideAction(strategy ?? gs.strategies[seat] ?? "random", view, legal, rng);
    gs = applyAction(gs, seat, action);
    if (guard % 7 === 0) expectSecret(gs);
  }
  return gs;
}

/** No seat's view carries anyone's character, loyalty or card before the end — nor another's look. */
function expectSecret(gs: GameState) {
  if (gs.phase === "game-over") return;
  for (let seat = -1; seat < gs.record.playerCount; seat++) {
    const view = buildPlayerView(gs, seat);
    expect(view.record.roles).toBeNull();
    expect(view.record.characters).toBeNull();
    for (const r of view.record.rounds) {
      expect(r.result?.cards).toBeUndefined();
      for (const e of r.events ?? []) {
        if ("seen" in e && e.seen !== undefined) {
          const viewer =
            e.type === "plot-play"
              ? e.viewer
              : e.type === "sergeant"
                ? e.sergeant
                : e.type === "trapper"
                  ? e.leader
                  : e.type === "inquisitor"
                    ? e.holder
                    : -2;
          expect(viewer).toBe(seat);
        }
        if (e.type === "investigation" && e.shown !== undefined) expect(e.investigator).toBe(seat);
      }
    }
  }
}

describe("tables", () => {
  it("matches the rulebook", () => {
    expect([5, 6, 7, 8, 9, 10].map(spyCount)).toEqual([2, 2, 3, 3, 3, 4]);
    expect([0, 1, 2, 3, 4].map((m) => teamSize(5, m))).toEqual([2, 3, 2, 3, 3]);
    expect([0, 1, 2, 3, 4].map((m) => teamSize(8, m))).toEqual([3, 4, 4, 5, 5]);
    expect(failsNeeded(6, 3)).toBe(1);
    expect(failsNeeded(7, 3)).toBe(2);
    expect(failsNeeded(7, 2)).toBe(1);
  });

  it("locks mission 5 under Targeting until two successes", () => {
    expect(openMissions([null, null, null, null, null], 0, true)).toEqual([0, 1, 2, 3]);
    expect(openMissions([true, true, null, null, null], 2, true)).toEqual([2, 3, 4]);
    expect(openMissions([true, null, null, null, null], 1, false)).toEqual([1]);
  });

  it("deals 15 plot cards at 7+ and the ruled seven at 5–6", () => {
    expect(plotDeckFor(7)).toHaveLength(15);
    expect(plotDeckFor(5)).toHaveLength(7);
    expect(new Set(plotDeckFor(10))).toEqual(new Set(PLOT_CARD_IDS));
  });
});

describe("setup", () => {
  it("keeps the table's split with special characters", () => {
    for (let n = 5; n <= 10; n++) {
      const v = start(n, 1, { modules: { hunter: {} } }).record.variants;
      const cards = lineUp(n, v);
      expect(cards).toHaveLength(n);
      expect(cards.filter((c) => sideOf(c) === "spy")).toHaveLength(spyCount(n));
    }
  });

  it("refuses unplayable combinations", () => {
    const v = (x: VariantsInput) => VariantsSchema.parse(x);
    expect(setupProblems(7, v({ modules: { sergeant: true, rogue: {} } }))).not.toEqual([]);
    expect(setupProblems(7, v({ modules: { assassin: {}, hunter: {} } }))).not.toEqual([]);
    expect(setupProblems(5, v({ modules: { assassin: { bodyGuard: true } } }))).not.toEqual([]);
    expect(
      setupProblems(5, v({ modules: { assassin: { bodyGuard: true, deepCover: true } } })),
    ).toEqual([]);
    expect(
      setupProblems(5, v({ modules: { assassin: { deepCover: true, blindSpy: true } } })),
    ).not.toEqual([]);
    expect(setupProblems(8, v({ modules: { hunter: { pretender: true } } }))).not.toEqual([]);
  });
});

describe("base game", () => {
  it("deals the right number of spies", () => {
    for (const n of [5, 7, 10]) {
      expect(start(n).record.roles.filter((r) => r === "spy")).toHaveLength(spyCount(n));
    }
  });

  it("waits for the whole table to be ready before the vote", () => {
    let gs = start(5, 2);
    const leader = tablePosition(gs.record).leader;
    gs = applyAction(gs, leader, { type: "propose", mission: 0, team: [0, 1] });
    expect(currentStep(gs)).toEqual({ kind: "discuss", topic: "team" });
    for (let s = 0; s < 4; s++) gs = applyAction(gs, s, { type: "ready" });
    expect(currentStep(gs).kind).toBe("discuss");
    gs = applyAction(gs, 4, { type: "ready" });
    expect(currentStep(gs).kind).toBe("vote");
  });

  it("never offers a Resistance operative a Fail", () => {
    const gs = sendTeam(start(5, 3), [0, 1]);
    for (const seat of [0, 1]) {
      const cards = getLegalActions(gs, seat).map((a) => (a.type === "play" ? a.card : null));
      expect(cards.includes("fail")).toBe(gs.record.roles[seat] === "spy");
    }
  });

  it("gives the Spies the game on the fifth rejection", () => {
    const gs = drive(
      start(5, 4),
      () => false,
      (_s, _seat, _l, step) =>
        step.kind === "vote" ? { type: "vote", approve: false } : undefined,
    );
    expect(gs.record.winner).toBe("spy");
    expect(gs.record.winReason).toBe("five-rejections");
  });

  it("rejects on a tie and passes the lead clockwise", () => {
    let gs = start(6, 5);
    const leader = tablePosition(gs.record).leader;
    gs = drive(
      gs,
      (s) => tablePosition(s.record).proposalCount === 1,
      (_s, seat, _l, step) =>
        step.kind === "vote" ? { type: "vote", approve: seat < 3 } : undefined,
    );
    expect(tablePosition(gs.record).leader).toBe((leader + 1) % 6);
    expect(tablePosition(gs.record).rejections).toBe(1);
  });

  it("talk is kept in the record, trimmed, and refused after the end", () => {
    let gs = start(5, 6);
    gs = applyAction(gs, 2, { type: "say", text: "  I trust Ada.  " });
    expect(gs.record.talk?.at(-1)).toMatchObject({ seat: 2, text: "I trust Ada." });
    expect(() => applyAction(gs, 2, { type: "say", text: "   " })).toThrow();
  });
});

describe("bot games to the end", () => {
  const tables: [string, VariantsInput][] = [
    ["base", {}],
    ["targeting + blind", { targeting: true, blindSpies: true }],
    ["plot cards", { plotCards: true }],
    [
      "assassin (all)",
      { modules: { assassin: { bodyGuard: true, deepCover: true, falseCommander: true } } },
    ],
    ["trapper", { modules: { trapper: true } }],
    ["defector", { modules: { defector: { know: true } } }],
    ["rogue", { modules: { rogue: {} } }],
    ["sergeant + inquisitor", { modules: { sergeant: true, inquisitor: true } }],
    ["reverser", { modules: { reverser: { spyHidden: true } } }],
    [
      "hunter (all)",
      {
        modules: {
          hunter: {
            dummyAgent: true,
            coordinator: true,
            deepAgent: true,
            pretender: true,
            blame: true,
          },
        },
      },
    ],
    [
      "everything compatible",
      {
        plotCards: true,
        targeting: true,
        modules: { trapper: true, defector: {}, rogue: {}, inquisitor: true, reverser: {} },
      },
    ],
  ];
  for (const [name, variants] of tables) {
    it(`${name}: every size plays to a legal end`, () => {
      for (const n of [5, 6, 7, 8, 9, 10]) {
        if (setupProblems(n, VariantsSchema.parse(variants)).length > 0) continue;
        for (const strategy of ["random", "analyst"] as const) {
          const seed = n * 31 + (strategy === "random" ? 1 : 2);
          const end = playOut(start(n, seed, variants), createRng(seed), strategy);
          expect(end.phase).toBe("game-over");
          expect(end.record.winner).not.toBeNull();
          expect(
            ResistanceReplayLogSchema.safeParse({ formatVersion: 2, seed, ...end.record }).success,
          ).toBe(true);
        }
      }
    });
  }
});

describe("player view", () => {
  it("shows roles and cards to nobody until the game ends", () => {
    let gs = sendTeam(start(7, 9), [0, 1]);
    gs = applyAction(gs, 0, { type: "play", card: "success" });
    gs = applyAction(gs, 1, { type: "play", card: "success" });
    expectSecret(gs);
    for (let seat = -1; seat < 7; seat++) {
      expect(JSON.stringify(buildPlayerView(gs, seat).record)).not.toContain('"cards"');
    }
  });

  it("tells spies about each other, except under Blind Spies", () => {
    const gs = start(8, 11);
    const spies = gs.record.roles.flatMap((r, i) => (r === "spy" ? [i] : []));
    const resistance = gs.record.roles.indexOf("resistance");
    expect(buildPlayerView(gs, spies[0] ?? 0).knownSpies).toEqual(spies);
    expect(buildPlayerView(gs, resistance).knownSpies).toEqual([]);
    const blind = start(8, 11, { blindSpies: true });
    expect(buildPlayerView(blind, spies[0] ?? 0).knownSpies).toEqual([spies[0]]);
  });
});

describe("reveal", () => {
  const v = (x: VariantsInput) => VariantsSchema.parse(x);
  it("the Commander sees every spy but Deep Cover; the Body Guard can't tell the False Commander apart", () => {
    const chars: CharacterId[] = [
      "commander",
      "assassin",
      "body-guard",
      "deep-cover",
      "false-commander",
      "resistance",
      "resistance",
    ];
    const s = revealSightings(
      chars,
      v({ modules: { assassin: { bodyGuard: true, deepCover: true, falseCommander: true } } }),
    );
    expect(s[0]?.map((x) => x.seat).sort()).toEqual([1, 4]);
    expect(s[2]).toEqual([
      { seat: 0, as: "commander-or-false" },
      { seat: 4, as: "commander-or-false" },
    ]);
    // Spies see each other (Deep Cover included).
    expect(s[3]?.map((x) => x.seat).sort()).toEqual([1, 4]);
  });

  it("the spy Rogue and the Blind Spy are outside the spy reveal; the spy Defector is seen but sees nobody", () => {
    const chars: CharacterId[] = [
      "spy",
      "rogue-spy",
      "defector-spy",
      "resistance",
      "defector-resistance",
      "resistance",
      "resistance",
    ];
    const s = revealSightings(chars, v({ modules: { rogue: { sides: "spy" }, defector: {} } }));
    expect(s[0]).toEqual([{ seat: 2, as: "spy-defector" }]);
    expect(s[1]).toEqual([]);
    expect(s[2]).toEqual([]);
  });

  it("Hunter: spies see their Chief; Resistance Chiefs see each other and the Coordinator", () => {
    const chars: CharacterId[] = [
      "chief-spy",
      "hunter-spy",
      "spy",
      "chief-resistance",
      "chief-resistance",
      "coordinator",
      "hunter-resistance",
      "resistance",
    ];
    const s = revealSightings(chars, v({ modules: { hunter: { coordinator: true } } }));
    expect(s[1]).toContainEqual({ seat: 0, as: "spy-chief" });
    expect(s[3]).toEqual([
      { seat: 4, as: "resistance-chief" },
      { seat: 5, as: "coordinator" },
    ]);
  });
});

describe("modules", () => {
  it("Trapper: one more on the team, and the set-aside card doesn't count", () => {
    let gs = start(5, 12, { modules: { trapper: true } });
    gs = deal(gs, ["spy", "resistance", "resistance", "spy", "resistance"]);
    gs = sendTeam(gs, [0, 1, 2]);
    gs = drive(gs, stepIs("trapper"), (_s, seat) => ({
      type: "play",
      card: seat === 0 ? "fail" : "success",
    }));
    const leader = actorsOf(gs)[0] ?? -1;
    gs = applyAction(gs, leader, { type: "set-aside", target: 0 });
    const result = gs.record.rounds[0]?.result;
    expect(result).toMatchObject({ setAside: 0, fails: 0, success: true, team: [1, 2] });
    expect(buildPlayerView(gs, leader).looks).toContainEqual(
      expect.objectContaining({ source: "trapper", target: 0, seen: "fail" }),
    );
  });

  it("Reverser: one Reverse turns a sabotaged mission into a success", () => {
    let gs = start(5, 13, { modules: { reverser: { sides: "resistance" } } });
    gs = deal(gs, ["spy", "reverser-resistance", "resistance", "spy", "resistance"]);
    gs = sendTeam(gs, [0, 1]);
    gs = applyAction(gs, 0, { type: "play", card: "fail" });
    gs = applyAction(gs, 1, { type: "play", card: "reverse" });
    gs = drive(gs, (s) => s.record.rounds[0]?.result !== null);
    expect(gs.record.rounds[0]?.result).toMatchObject({ fails: 1, reverses: 1, success: true });
  });

  it("Defector: Change Allegiance swaps the two loyalties at the start of round 3", () => {
    let gs = start(5, 14, { modules: { defector: {} } });
    gs = deal(gs, ["defector-spy", "defector-resistance", "resistance", "spy", "resistance"]);
    gs.loyaltyDeck = [true, false, false, false, false];
    gs = drive(gs, (s) => s.record.rounds.length === 3 && currentStep(s).kind === "propose");
    if (gs.phase === "game-over") return;
    expect(gs.allegiance[0]).toBe("resistance");
    expect(gs.allegiance[1]).toBe("spy");
    expect(gs.record.rounds[2]?.events?.[0]).toMatchObject({ type: "loyalty-flip", change: true });
    // The switched Defector now must play Success.
    gs = sendTeam(gs, [0, 2]);
    expect(getLegalActions(gs, 0).map((a) => (a.type === "play" ? a.card : ""))).toEqual([
      "success",
    ]);
  });

  it("Rogue: plays Rogue Success unless watched", () => {
    let gs = start(7, 15, { modules: { rogue: { sides: "resistance" } } });
    gs = deal(gs, [
      "rogue-resistance",
      "resistance",
      "resistance",
      "spy",
      "spy",
      "spy",
      "resistance",
    ]);
    gs = drive(gs, stepIs("assign"), (_s, _seat, legal, step) =>
      step.kind === "propose"
        ? legal.find((a) => a.type === "propose" && a.team.join() === "0,1")
        : step.kind === "vote"
          ? { type: "vote", approve: true }
          : step.kind === "plot-window"
            ? { type: "pass-plot" }
            : undefined,
    );
    const leader = actorsOf(gs)[0] ?? -1;
    const watched = applyAction(gs, leader, { type: "assign", token: "watch", seat: 0 });
    expect(getLegalActions(watched, 0).map((a) => (a.type === "play" ? a.card : ""))).toEqual([
      "success",
    ]);
    const free = applyAction(gs, leader, { type: "assign", token: "watch", seat: 1 });
    expect(getLegalActions(free, 0).map((a) => (a.type === "play" ? a.card : ""))).toContain(
      "rogue-success",
    );
  });

  it("Sergeant: a switch turns the target's card over and shows the Sergeant what it was", () => {
    let gs = start(5, 16, { modules: { sergeant: true } });
    gs = deal(gs, ["resistance", "resistance", "spy", "spy", "resistance"]);
    gs = drive(gs, stepIs("play"), (_s, _seat, legal, step) => {
      if (step.kind === "propose")
        return legal.find((a) => a.type === "propose" && a.team.join() === "0,1");
      if (step.kind === "assign")
        return (
          legal.find((a) => a.type === "assign" && a.seat !== tablePosition(_s.record).leader) ??
          legal[0]
        );
      if (step.kind === "vote") return { type: "vote", approve: true };
      return undefined;
    });
    const sergeant = gs.record.rounds[0]?.proposals.at(-1)?.sergeant ?? -1;
    const other = sergeant === 0 ? 1 : 0;
    gs = applyAction(gs, 0, { type: "play", card: "success" });
    gs = applyAction(gs, 1, { type: "play", card: "success" });
    gs = applyAction(gs, sergeant, { type: "switch", target: other });
    gs = drive(gs, (s) => s.record.rounds[0]?.result !== null);
    expect(gs.record.rounds[0]?.result).toMatchObject({ fails: 1, success: false });
    expect(buildPlayerView(gs, sergeant).looks).toContainEqual(
      expect.objectContaining({ source: "sergeant", seen: "success" }),
    );
  });

  it("Inquisitor: looks after missions 2–4 and passes the token on", () => {
    let gs = start(7, 17, { modules: { inquisitor: true } });
    const first = gs.inquisitor?.holder ?? -1;
    expect(first).toBe((gs.record.firstLeader + 6) % 7);
    gs = drive(gs, stepIs("inquire"));
    if (gs.phase === "game-over") return;
    expect(gs.record.rounds.filter((r) => r.result)).toHaveLength(2);
    const target = getLegalActions(gs, first)[0];
    if (target?.type !== "inquire") throw new Error("no inquiry");
    gs = applyAction(gs, first, target);
    expect(gs.inquisitor).toEqual({ holder: target.target, past: [first] });
    expect(buildPlayerView(gs, first).looks.at(-1)).toMatchObject({
      source: "inquisitor",
      seen: gs.allegiance[target.target],
    });
  });

  it("Assassin: naming the Commander after three successes wins for the spies", () => {
    let gs = start(5, 18, { modules: { assassin: {} } });
    gs = deal(gs, ["commander", "assassin", "resistance", "spy", "resistance"]);
    gs = drive(gs, stepIs("assassinate"), (_s, _seat, legal, step) => {
      if (step.kind === "propose")
        return legal.find(
          (a) => a.type === "propose" && !a.team.includes(1) && !a.team.includes(3),
        );
      if (step.kind === "vote") return { type: "vote", approve: true };
      if (step.kind === "plot-window") return { type: "pass-plot" };
      return undefined;
    });
    expect(tablePosition(gs.record).successes).toBe(3);
    expect(gs.phase).toBe("endgame");
    const hit = applyAction(gs, 1, { type: "assassinate", target: 0 });
    expect(hit.record).toMatchObject({ winner: "spy", winReason: "commander-assassinated" });
    const miss = applyAction(gs, 1, { type: "assassinate", target: 2 });
    expect(miss.record).toMatchObject({ winner: "resistance", winReason: "commander-survived" });
  });

  it("Hunter: a wrong accusation turns the third success into a failure; a right one wins", () => {
    let gs = start(5, 19, { modules: { hunter: {} } });
    gs = deal(gs, [
      "chief-resistance",
      "hunter-resistance",
      "chief-spy",
      "hunter-spy",
      "resistance",
    ]);
    const clean = (legal: ResistanceAction[]) =>
      legal.find((a) => a.type === "propose" && !a.team.includes(2) && !a.team.includes(3));
    gs = drive(gs, stepIs("accuse"), (_s, _seat, legal, step) => {
      if (step.kind === "propose") return clean(legal);
      if (step.kind === "vote") return { type: "vote", approve: true };
      return undefined;
    });
    expect(currentStep(gs)).toEqual({ kind: "accuse", side: "resistance" });
    const win = applyAction(gs, 1, { type: "accuse", target: 2 });
    expect(win.record).toMatchObject({ winner: "resistance", winReason: "chief-accused" });
    const wrong = applyAction(gs, 1, { type: "accuse", target: 4 });
    expect(wrong.phase).not.toBe("game-over");
    expect(tablePosition(wrong.record).successes).toBe(2);
    expect(buildPlayerView(wrong, 0).seats[1]?.revealedAs).toBe("hunter-resistance");
  });

  it("No Confidence overturns an approved team and counts as a rejection", () => {
    let gs = start(7, 20, { plotCards: true });
    gs.plotHands[3] = ["no-confidence"];
    gs.plotDeck = [];
    gs = drive(
      gs,
      (s) => currentStep(s).kind === "plot-window",
      (_s, _seat, _l, step) => (step.kind === "vote" ? { type: "vote", approve: true } : undefined),
    );
    const step = currentStep(gs);
    expect(step).toMatchObject({ kind: "plot-window", card: "no-confidence" });
    gs = applyAction(gs, 3, { type: "use-plot", card: "no-confidence" });
    expect(tablePosition(gs.record).rejections).toBe(1);
    expect(currentStep(gs).kind).not.toBe("play");
  });

  it("keeps the drawn plot cards on the record after they are given away", () => {
    let gs = start(7, 23, { plotCards: true });
    for (let i = 0; i < 50 && currentStep(gs).kind !== "plot-give"; i++) {
      const seat = actorsOf(gs)[0] ?? 0;
      const action = getLegalActions(gs, seat)[0];
      if (!action) break;
      gs = applyAction(gs, seat, action);
    }
    const drawn = [...gs.plotDrawn];
    expect(drawn.length).toBeGreaterThan(0);
    while (currentStep(gs).kind === "plot-give") {
      const seat = actorsOf(gs)[0] ?? 0;
      gs = applyAction(gs, seat, getLegalActions(gs, seat)[0] as ResistanceAction);
    }
    const logged = JSON.stringify(gs.record).match(/\{"type":"plot-draw".*?\}/)?.[0] ?? "{}";
    expect(JSON.parse(logged).cards).toEqual(drawn);
  });

  it("Strong Leader takes the lead before the leader acts", () => {
    const gs = start(7, 21, { plotCards: true });
    const leader = tablePosition(gs.record).leader;
    const taker = (leader + 3) % 7;
    gs.plotHands[taker] = ["strong-leader"];
    gs.queue = [
      { kind: "plot-window", card: "strong-leader", order: null, at: 0 },
      { kind: "propose" },
    ];
    advance(gs);
    expect(actorsOf(gs)).toEqual([taker]);
    const took = applyAction(gs, taker, { type: "use-plot", card: "strong-leader" });
    expect(tablePosition(took.record).leader).toBe(taker);
    expect(currentStep(took).kind).toBe("propose");
    expect(actorsOf(took)).toEqual([taker]);
  });

  it("Opinion Makers vote first and everyone sees their votes", () => {
    let gs = start(7, 22, { plotCards: true });
    gs.plotHands[2] = ["opinion-maker"];
    gs.plotDeck = [];
    gs = drive(gs, stepIs("vote"));
    expect(currentStep(gs)).toEqual({ kind: "vote", early: true });
    expect(actorsOf(gs)).toEqual([2]);
    gs = applyAction(gs, 2, { type: "vote", approve: false });
    expect(currentStep(gs)).toEqual({ kind: "vote", early: false });
    expect(buildPlayerView(gs, 5).earlyVotes).toEqual([{ seat: 2, approve: false }]);
  });
});

describe("rulings", () => {
  it("every *R:id* in RULES.md is a ruling", async () => {
    const { readFileSync } = await import("node:fs");
    const text = readFileSync(new URL("./RULES.md", import.meta.url), "utf8");
    const cited = [...text.matchAll(/\*R:([a-zA-Z0-9]+)\*/g)].map((m) => m[1]);
    expect(cited.length).toBeGreaterThan(5);
    for (const id of cited) expect(Object.keys(RULINGS)).toContain(id);
  });
});
