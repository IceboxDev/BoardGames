/**
 * Exact Bayesian inference over every possible set of spies.
 *
 * `analyze` walks a record event by event — each proposal, each vote, each
 * mission — and keeps two views of the worlds:
 *
 *   - `core`: worlds the GAME's rule allows (the Resistance never plays Fail)
 *     plus the perspective's own knowledge — certainty, "proven".
 *   - `weights`: those worlds weighed by the behavioural assumptions — the
 *     Solver's best estimate, "likely".
 *
 * A snapshot after every event lets the UI scrub the timeline and lets the
 * grader judge each decision on what the decider knew at that moment.
 */

import type { MissionCard, ProposalRecord, ResistanceRecord, Role } from "../record";
import { combinations, finalSuccess, maskOf, passed, spyCount } from "../rules";
import type { Assumptions, RuleId } from "./assumptions";
import { RULE_IDS } from "./assumptions";
import { publicLoyalties } from "./evidence";
import {
  type Likelihood,
  type ModelEnv,
  missionLikelihood,
  proposalLikelihood,
  type Situation,
  setting,
  voteLikelihood,
} from "./model";

/** A loyalty someone knows for sure (a look, an investigation, a revealed Hunter). */
export interface KnownLoyalty {
  seat: number;
  role: Role;
}

export type Perspective =
  | { kind: "public"; known?: readonly KnownLoyalty[] }
  | {
      kind: "seat";
      seat: number;
      role: Role;
      knownSpies: readonly number[];
      /** What this seat's looks proved (`evidence.ts:perspectiveOf`). */
      known?: readonly KnownLoyalty[];
    }
  | { kind: "omniscient"; roles: readonly Role[] };

export type SolverEvent = {
  /** Position in `Analysis.events`. */
  index: number;
  round: number;
  proposalIndex: number;
  proposal: ProposalRecord;
  situation: Situation;
} & (
  | { kind: "proposal" }
  | { kind: "vote"; votes: readonly boolean[] }
  | {
      kind: "mission";
      fails: number;
      success: boolean;
      cards?: readonly (MissionCard | null)[];
      /** Public: the card In the Spotlight. */
      spotlight?: { seat: number; card: MissionCard };
      /** Cards seen by a look, and by whom (Sergeant, Keeping a Close Eye, Trapper). */
      looks?: readonly { seat: number; card: MissionCard; viewer: number }[];
      /** Sergeant: whose card was turned over. */
      switched?: number;
      /** Trapper: whose card was set aside. */
      setAside?: number;
      /** Defector: loyalties are swapped while this mission is played. */
      slack?: boolean;
    }
);

export interface Snapshot {
  /** Normalised model weights per world (sum 1). */
  weights: Float64Array;
  /** 1 where the world survives the game's rule and the perspective. */
  core: Uint8Array;
  pSpy: number[];
  /** P(spy) over core worlds alone, uniformly — 0/1 here is PROOF. */
  pSpyCore: number[];
  alive: number;
  aliveCore: number;
  entropyBits: number;
}

export interface Contradiction {
  event: SolverEvent;
  /** Hard assumptions the event broke; relaxed for that event only. */
  rules: RuleId[];
}

/** How and when a world was ruled out. */
export interface Fate {
  /** The event that did it; -1 = before the game (the perspective's own knowledge). */
  event: number;
  by: RuleId | "cards" | "perspective";
}

export interface WorldFate {
  /** Ruled out for certain (the game's rule or the perspective). */
  core: Fate | null;
  /** Ruled out under the assumptions (weight fell to zero). */
  model: Fate | null;
}

export interface Analysis {
  playerCount: number;
  worlds: number[];
  events: SolverEvent[];
  /** `snapshots[i]` = after the first `i` events; `snapshots[0]` = prior. */
  snapshots: Snapshot[];
  contradictions: Contradiction[];
  /** Events the game's own rule can't explain (a data-entry slip); skipped. */
  impossible: SolverEvent[];
  /** `fates[i]` — when and why world `i` was ruled out, if it was. */
  fates: WorldFate[];
  /** Worlds each hard assumption eliminated ("cards" = the game's own rule). */
  eliminatedBy: Partial<Record<RuleId | "cards", number>>;
}

export function enumerateWorlds(playerCount: number): number[] {
  return combinations(playerCount, spyCount(playerCount)).map(maskOf);
}

export function worldAllowed(world: number, perspective: Perspective): boolean {
  const fits = (known: readonly KnownLoyalty[] | undefined) =>
    (known ?? []).every((k) => ((world & (1 << k.seat)) !== 0) === (k.role === "spy"));
  switch (perspective.kind) {
    case "public":
      return fits(perspective.known);
    case "seat": {
      const isSpy = (world & (1 << perspective.seat)) !== 0;
      if (isSpy !== (perspective.role === "spy")) return false;
      if (!fits(perspective.known)) return false;
      return perspective.knownSpies.every((s) => (world & (1 << s)) !== 0);
    }
    case "omniscient":
      return perspective.roles.every((r, s) => ((world & (1 << s)) !== 0) === (r === "spy"));
  }
}

/** The events in a record, in the order the table saw them. */
export function recordEvents(record: ResistanceRecord): SolverEvent[] {
  const events: SolverEvent[] = [];
  let successes = 0;
  let fails = 0;
  const swapsBefore = (r: number) =>
    record.rounds
      .slice(0, r + 1)
      .flatMap((x) => x.events ?? [])
      .filter((e) => e.type === "loyalty-flip" && e.change).length;
  record.rounds.forEach((round, r) => {
    let rejections = 0;
    const roundEvents = round.events ?? [];
    round.proposals.forEach((proposal, p) => {
      const situation = { successes, fails, rejections };
      const base = { round: r, proposalIndex: p, proposal, situation };
      events.push({ ...base, index: events.length, kind: "proposal" });
      if (proposal.votes === null) return;
      events.push({ ...base, index: events.length, kind: "vote", votes: proposal.votes });
      if (!passed(proposal, record.playerCount)) {
        rejections++;
        return;
      }
      const result = round.result;
      if (result && p === round.proposals.length - 1) {
        const sergeantEvent = roundEvents.find((e) => e.type === "sergeant");
        const switchedSeat =
          sergeantEvent?.type === "sergeant" && sergeantEvent.target !== null
            ? sergeantEvent.target
            : undefined;
        const looks = roundEvents.flatMap((e) => {
          if (
            e.type === "plot-play" &&
            e.card === "keeping-a-close-eye" &&
            e.seen &&
            e.target !== undefined &&
            e.viewer !== undefined
          ) {
            // A look after the Sergeant's switch sees the counted card; keep the chosen one.
            const seen = e.seen as MissionCard;
            const card = e.target === switchedSeat ? (opposite(seen) ?? seen) : seen;
            return [{ seat: e.target, card, viewer: e.viewer }];
          }
          if (e.type === "sergeant" && e.target !== null && e.seen) {
            return [{ seat: e.target, card: e.seen, viewer: e.sergeant }];
          }
          if (e.type === "trapper" && e.seen) {
            const card = e.target === switchedSeat ? (opposite(e.seen) ?? e.seen) : e.seen;
            return [{ seat: e.target, card, viewer: e.leader }];
          }
          return [];
        });
        const switched = switchedSeat;
        events.push({
          ...base,
          index: events.length,
          kind: "mission",
          fails: result.fails,
          success: finalSuccess(result),
          cards: result.cards,
          ...(result.spotlight ? { spotlight: result.spotlight } : {}),
          ...(looks.length > 0 ? { looks } : {}),
          ...(switched !== undefined ? { switched } : {}),
          ...(result.setAside !== undefined ? { setAside: result.setAside } : {}),
          ...(record.variants.modules?.defector && swapsBefore(r) % 2 === 1 ? { slack: true } : {}),
        });
      }
    });
    if (round.result) {
      if (finalSuccess(round.result)) successes++;
      else fails++;
    }
  });
  return events;
}

function likelihood(world: number, event: SolverEvent, env: ModelEnv): Likelihood {
  switch (event.kind) {
    case "proposal":
      return proposalLikelihood(world, event.proposal, env);
    case "vote":
      return voteLikelihood(world, event.proposal, event.votes, event.situation, env);
    case "mission":
      return missionLikelihood(
        world,
        {
          mission: event.proposal.mission,
          team: event.proposal.team,
          fails: event.fails,
          cards: event.cards,
          ...(event.switched !== undefined ? { switched: event.switched } : {}),
          ...(event.setAside !== undefined ? { setAside: event.setAside } : {}),
          ...(event.slack ? { slack: true } : {}),
        },
        event.situation,
        env,
      );
  }
}

function snapshotOf(
  worlds: readonly number[],
  weights: Float64Array,
  core: Uint8Array,
  n: number,
): Snapshot {
  const pSpy = Array(n).fill(0);
  const coreCount = Array(n).fill(0);
  let alive = 0;
  let aliveCore = 0;
  let entropy = 0;
  worlds.forEach((world, i) => {
    const w = weights[i];
    if (w > 0) {
      alive++;
      entropy -= w * Math.log2(w);
    }
    if (core[i]) aliveCore++;
    for (let s = 0; s < n; s++) {
      if (world & (1 << s)) {
        pSpy[s] += w;
        if (core[i]) coreCount[s]++;
      }
    }
  });
  return {
    weights,
    core,
    pSpy,
    pSpyCore: coreCount.map((c) => (aliveCore ? c / aliveCore : 0)),
    alive,
    aliveCore,
    entropyBits: entropy,
  };
}

function normalise(weights: Float64Array): number {
  let sum = 0;
  for (const w of weights) sum += w;
  if (sum > 0) for (let i = 0; i < weights.length; i++) weights[i] /= sum;
  return sum;
}

export function analyze(
  record: ResistanceRecord,
  assumptions: Assumptions,
  perspective: Perspective = { kind: "public" },
): Analysis {
  const baseEnv: ModelEnv = {
    playerCount: record.playerCount,
    blindSpies: record.variants.blindSpies,
    assumptions,
  };
  const hardRules = RULE_IDS.filter((id) => setting(baseEnv, id).mode === "hard");
  const relaxed = new Set<RuleId>();
  const contradictions: Contradiction[] = [];

  // A record that breaks a hard assumption is re-read with that assumption
  // relaxed for the whole game — whoever broke it once may do so again.
  // What the whole table saw revealed holds in every perspective.
  const publicFacts = publicLoyalties(record);
  const seen =
    perspective.kind === "omniscient" ? perspective : withKnown(perspective, publicFacts);
  for (;;) {
    const pass = runPass(record, { ...baseEnv, relaxed }, seen);
    if (!pass.contradiction) return { ...pass.analysis, contradictions };
    const fresh = pass.contradiction.rules.filter((r) => !relaxed.has(r));
    const rules = fresh.length > 0 ? fresh : hardRules.filter((r) => !relaxed.has(r));
    if (rules.length === 0) return { ...pass.analysis, contradictions };
    contradictions.push({ event: pass.contradiction.event, rules });
    for (const r of rules) relaxed.add(r);
  }
}

function withKnown(
  perspective: Exclude<Perspective, { kind: "omniscient" }>,
  extra: readonly KnownLoyalty[],
): Perspective {
  if (extra.length === 0) return perspective;
  const known = [...(perspective.known ?? [])];
  for (const k of extra) if (!known.some((x) => x.seat === k.seat)) known.push(k);
  return { ...perspective, known };
}

function runPass(
  record: ResistanceRecord,
  env: ModelEnv,
  perspective: Perspective,
): { analysis: Analysis; contradiction: Contradiction | null } {
  const n = record.playerCount;
  const worlds = enumerateWorlds(n);
  let core = Uint8Array.from(worlds, (w) => (worldAllowed(w, perspective) ? 1 : 0));
  let weights = Float64Array.from(core);
  normalise(weights);

  const events = recordEvents(record).map((e) => withVisibleCards(e, perspective));
  const snapshots: Snapshot[] = [snapshotOf(worlds, weights, core, n)];
  const impossible: SolverEvent[] = [];
  const eliminatedBy: Partial<Record<RuleId | "cards", number>> = {};
  /** The hard assumption that zeroed each world, if one did. */
  const killedBy: (RuleId | null)[] = worlds.map(() => null);
  const fates: WorldFate[] = worlds.map((_, i) => {
    const excluded: Fate | null = core[i] ? null : { event: -1, by: "perspective" };
    return { core: excluded, model: excluded };
  });
  const analysis = (): Analysis => ({
    playerCount: n,
    worlds,
    events,
    snapshots,
    contradictions: [],
    impossible,
    eliminatedBy,
    fates,
  });

  for (const event of events) {
    const next = new Float64Array(worlds.length);
    const nextCore = new Uint8Array(worlds.length);
    const liks = worlds.map((world, i) => {
      const lik = likelihood(world, event, env);
      nextCore[i] = core[i] && lik.feasible ? 1 : 0;
      next[i] = weights[i] * (lik.feasible ? lik.p : 0);
      return lik;
    });
    if (!nextCore.some(Boolean)) {
      // Not even the game's rule explains it — a slip in a hand-entered record.
      impossible.push(event);
      snapshots.push(snapshotOf(worlds, weights, core, n));
      continue;
    }
    liks.forEach((lik, i) => {
      const fate = fates[i];
      if (fate && core[i] && !nextCore[i]) fate.core = { event: event.index, by: "cards" };
      if (weights[i] <= 0) return;
      if (!lik.feasible) {
        eliminatedBy.cards = (eliminatedBy.cards ?? 0) + 1;
        if (fate) fate.model = { event: event.index, by: "cards" };
      } else if (lik.zeroedBy) {
        killedBy[i] = lik.zeroedBy;
        eliminatedBy[lik.zeroedBy] = (eliminatedBy[lik.zeroedBy] ?? 0) + 1;
        if (fate) fate.model = { event: event.index, by: lik.zeroedBy };
      }
    });
    if (total(next) === 0) {
      // The worlds the evidence still allows were killed by these assumptions.
      const rules = new Set<RuleId>();
      worlds.forEach((_, i) => {
        const rule = killedBy[i];
        if (nextCore[i] && rule) rules.add(rule);
      });
      return { analysis: analysis(), contradiction: { event, rules: [...rules] } };
    }
    normalise(next);
    weights = next;
    core = nextCore;
    snapshots.push(snapshotOf(worlds, weights, core, n));
  }
  return { analysis: analysis(), contradiction: null };
}

/**
 * Individual mission cards are secret: the table sees only the Fail count, a
 * seat sees its own card, and only the truth (a finished game) sees them all.
 * A replay log carries every card, so they're filtered here.
 */
const opposite = (card: MissionCard | null | undefined): MissionCard | null =>
  card === "success" ? "fail" : card === "fail" ? "success" : (card ?? null);

function withVisibleCards(event: SolverEvent, perspective: Perspective): SolverEvent {
  if (event.kind !== "mission") return event;
  if (perspective.kind === "omniscient") {
    // The log keeps the COUNTED cards; the model wants what the switched seat chose.
    if (event.switched === undefined || !event.cards) return event;
    const sw = event.switched;
    return { ...event, cards: event.cards.map((c, seat) => (seat === sw ? opposite(c) : c)) };
  }
  const own = perspective.kind === "seat" ? perspective.seat : -1;
  const cards: (MissionCard | null)[] = (event.cards ?? []).map((card, seat) =>
    seat === own ? card : null,
  );
  const put = (seat: number, card: MissionCard) => {
    while (cards.length <= seat) cards.push(null);
    cards[seat] = card;
  };
  // The Sergeant's target knows the card it chose; the table only sees what was counted.
  if (own >= 0 && own === event.switched) {
    const counted = cards[own];
    if (counted === "success") put(own, "fail");
    else if (counted === "fail") put(own, "success");
  }
  if (event.spotlight && event.spotlight.seat !== event.switched) {
    put(event.spotlight.seat, event.spotlight.card);
  }
  for (const look of event.looks ?? []) if (look.viewer === own) put(look.seat, look.card);
  return cards.some((c) => c !== null) ? { ...event, cards } : { ...event, cards: undefined };
}

function total(weights: Float64Array): number {
  let sum = 0;
  for (const w of weights) sum += w;
  return sum;
}

/** P(both spies) for every pair of seats. */
export function pairMatrix(analysis: Analysis, snapshot: Snapshot): number[][] {
  const n = analysis.playerCount;
  const m = Array.from({ length: n }, () => Array(n).fill(0));
  analysis.worlds.forEach((world, i) => {
    const w = snapshot.weights[i];
    if (w === 0) return;
    for (let a = 0; a < n; a++) {
      if (!(world & (1 << a))) continue;
      for (let b = 0; b < n; b++) if (world & (1 << b)) m[a][b] += w;
    }
  });
  return m;
}

/** The most likely worlds, best first. */
export function topWorlds(
  analysis: Analysis,
  snapshot: Snapshot,
  limit = 5,
): { spies: number[]; p: number }[] {
  const n = analysis.playerCount;
  return analysis.worlds
    .map((world, i) => ({ world, p: snapshot.weights[i] }))
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p)
    .slice(0, limit)
    .map(({ world, p }) => ({
      spies: Array.from({ length: n }, (_, s) => s).filter((s) => world & (1 << s)),
      p,
    }));
}
