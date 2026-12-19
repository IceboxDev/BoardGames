/**
 * The model-free bots — the LLM operatives' stand-in and the tournament's
 * players. Each decides from ITS OWN player view (the same projection a
 * person's browser gets), so a bot never sees a role or a card it shouldn't.
 *
 * `analyst` plays what the Solver recommends. Its spies follow the Solver's
 * default assumptions (one spy per team, fail at match point, hesitate on
 * two-player teams…) and decide their cards independently, exactly as the
 * model assumes — spies can't coordinate at the table. Module decisions the
 * Solver doesn't price yet are taken on its spy odds (`suspicion`).
 */

import type { Rng } from "../../lib/rng";
import { failsNeeded, maskOf, popcount, spyCount, tablePosition } from "./rules";
import { defaultAssumptions } from "./solver/assumptions";
import { adviseDecision } from "./solver/decisions";
import { perspectiveOf } from "./solver/evidence";
import { type ModelEnv, type Situation, spyFailChance } from "./solver/model";
import { analyze, type Perspective } from "./solver/posterior";
import { rankSpyTeams, rankTeams, type TeamOdds, teamOdds } from "./solver/recommend";
import { BOT_SPY_FAIL_RATE } from "./solver/simulate";
import type { AIStrategyId, ResistanceAction, ResistancePlayerView } from "./types";

function pick<T>(items: readonly T[], rng: Rng): T {
  const item = items[Math.floor(rng() * items.length)];
  if (item === undefined) throw new Error("Nothing to pick from");
  return item;
}

function seatPerspective(view: ResistancePlayerView): Perspective {
  return perspectiveOf(view);
}

function envOf(view: ResistancePlayerView): ModelEnv {
  return {
    playerCount: view.playerCount,
    blindSpies: view.variants.blindSpies,
    assumptions: defaultAssumptions(),
  };
}

/** P(spy) per seat from this seat's view; uniform if the Solver can't read the table. */
export function suspicion(view: ResistancePlayerView): number[] {
  const n = view.playerCount;
  const base = spyCount(n) / n;
  try {
    const snap = analyze(view.record, envOf(view).assumptions, seatPerspective(view)).snapshots.at(
      -1,
    );
    if (snap && snap.alive > 0) return [...snap.pSpy];
  } catch {
    // Module records the Solver can't model yet fall back to the prior.
  }
  return Array.from({ length: n }, (_, s) =>
    view.knownSpies.includes(s) ? 1 : s === view.seat && view.role === "resistance" ? 0 : base,
  );
}

/** One of the near-best options, so a bot isn't perfectly predictable. */
function nearBest(ranked: readonly TeamOdds[], rng: Rng, key: "pSuccess" | "pClean"): TeamOdds {
  const best = ranked[0];
  if (!best) throw new Error("No team to propose");
  const close = ranked.filter((t) => t[key] >= best[key] - 0.01).slice(0, 6);
  return pick(close, rng);
}

function situationOf(view: ResistancePlayerView): Situation {
  const pos = tablePosition(view.record);
  return { successes: pos.successes, fails: pos.fails, rejections: pos.rejections };
}

function analystProposal(
  view: ResistancePlayerView,
  rng: Rng,
): { mission: number; team: number[] } {
  const env = envOf(view);
  const pos = tablePosition(view.record);
  const situation = situationOf(view);
  const spiesKnown = view.knownSpies.length === spyCount(view.playerCount);

  if (view.role === "spy" && spiesKnown) {
    const pub = analyze(view.record, env.assumptions);
    const snap = pub.snapshots.at(-1);
    if (snap) {
      const ranked = rankSpyTeams(pub, snap, view.knownSpies, pos.openMissions, situation, env);
      // Leaders usually sit on their own team; a spy leader who doesn't stands out.
      const withSelf = ranked.filter((t) => t.team.includes(view.seat));
      const pool = withSelf.length > 0 ? withSelf : ranked;
      if (pool.length > 0) return nearBest(pool, rng, "pClean");
    }
  }

  const analysis = analyze(view.record, env.assumptions, seatPerspective(view));
  const snap = analysis.snapshots.at(-1);
  if (!snap) throw new Error("Analysis without a snapshot");
  let ranked = rankTeams(analysis, snap, pos.openMissions, situation, env, view.seat);
  // A blind spy knows only itself; it still wants to be aboard to sabotage.
  if (view.role === "spy") ranked = ranked.filter((t) => t.team.includes(view.seat));
  return nearBest(ranked, rng, "pSuccess");
}

function analystVote(view: ResistancePlayerView, rng: Rng): boolean {
  const proposal = view.record.rounds.at(-1)?.proposals.at(-1);
  if (!proposal) return true;
  const pos = tablePosition(view.record);
  const hammer = pos.rejections === 4;
  const env = envOf(view);
  const situation = situationOf(view);

  if (view.role === "spy") {
    const spiesAboard = popcount(maskOf(proposal.team) & maskOf(view.knownSpies));
    if (hammer) return true; // A lone "no" on the hammer outs a spy for nothing.
    if (pos.successes === 2 && spiesAboard === 0) return false; // A clean team now wins it.
    // Otherwise vote like the Resistance would, with only a nudge towards spy
    // teams — backing them heavily is a tell the Solver reads.
    const disguise = resistanceVote(view, proposal, situation, env, {
      kind: "seat",
      seat: view.seat,
      role: "resistance",
      knownSpies: [],
    });
    return disguise || (spiesAboard > 0 && rng() < 0.35);
  }

  if (hammer) return true;
  return resistanceVote(view, proposal, situation, env, seatPerspective(view));
}

/** Approve a team whose odds are close to the best this mission could get. */
function resistanceVote(
  view: ResistancePlayerView,
  proposal: { team: number[]; mission: number },
  situation: Situation,
  env: ModelEnv,
  perspective: Perspective,
): boolean {
  const analysis = analyze(view.record, env.assumptions, perspective);
  const snap = analysis.snapshots.at(-1);
  if (!snap || snap.alive === 0) return true;
  const odds = teamOdds(analysis, snap, proposal.team, proposal.mission, situation, env);
  const best = rankTeams(analysis, snap, [proposal.mission], situation, env)[0];
  if (!best) return true;
  return odds.pSuccess >= 0.95 || odds.pSuccess >= best.pSuccess - 0.1;
}

/** Would a spy in this seat sabotage now? (independently — no coordination). */
function wouldSabotage(view: ResistancePlayerView, rng: Rng): boolean {
  if (view.role !== "spy") return false;
  const proposal = view.record.rounds.at(-1)?.proposals.at(-1);
  if (!proposal) return false;
  const spiesOnTeam = Math.max(1, popcount(maskOf(proposal.team) & maskOf(view.knownSpies)));
  const { chance } = spyFailChance(
    {
      mission: proposal.mission,
      teamSize: proposal.team.length,
      spiesOnTeam,
      situation: situationOf(view),
    },
    { ...envOf(view), assumptions: { ...defaultAssumptions(), baseFailRate: BOT_SPY_FAIL_RATE } },
  );
  // A spy who can't reach the fails needed on its own (and knows it) keeps its cover.
  const knowsTeam = view.knownSpies.length > 1 && !view.variants.blindSpies;
  if (knowsTeam && spiesOnTeam < failsNeeded(view.playerCount, proposal.mission)) return false;
  return rng() < chance;
}

function analystCard(view: ResistancePlayerView, legal: readonly ResistanceAction[], rng: Rng) {
  const has = (card: string) => legal.some((a) => a.type === "play" && a.card === card);
  if (view.role === "resistance") {
    // A Rogue builds towards its own win; a Reverser saves it for a doomed team.
    if (has("rogue-success") && rng() < 0.7) return "rogue-success";
    if (has("reverse")) {
      const team = view.record.rounds.at(-1)?.proposals.at(-1)?.team ?? [];
      const p = suspicion(view);
      const doomed = team.some((s) => s !== view.seat && (p[s] ?? 0) > 0.8);
      if (doomed) return "reverse";
    }
    return "success";
  }
  const sabotage = wouldSabotage(view, rng);
  if (!sabotage) return "success";
  if (has("fail")) return "fail";
  if (has("chief-fail")) return "chief-fail";
  if (has("reverse")) return "reverse";
  return "success";
}

/** The seat this view trusts least / most among `pool`. */
function byTrust(
  view: ResistancePlayerView,
  pool: readonly number[],
  least: boolean,
): number | null {
  const p = suspicion(view);
  const sorted = [...pool].sort((a, b) => ((p[a] ?? 0) - (p[b] ?? 0)) * (least ? -1 : 1));
  return sorted[0] ?? null;
}

function analystOther(
  view: ResistancePlayerView,
  legal: readonly ResistanceAction[],
  rng: Rng,
): ResistanceAction {
  const first = legal[0];
  if (!first) throw new Error("Bot has no legal action");
  const spy = view.role === "spy";
  // The Assassin and the Trapper read the table the way the Coach does.
  if (first.type === "assassinate" || first.type === "set-aside") {
    const advice = safely(() => adviseDecision(view, legal, suspicion(view), String), null);
    if (advice) return advice.action;
  }
  const targetsOf = <T extends ResistanceAction["type"]>(type: T) =>
    legal.filter((a): a is Extract<ResistanceAction, { type: T }> => a.type === type);

  switch (first.type) {
    case "ready":
      return first;
    case "give-plot": {
      // The Resistance arms who it trusts; a spy arms a fellow spy when it knows one.
      const gives = targetsOf("give-plot");
      const seats = [...new Set(gives.map((g) => g.to))];
      const allies = seats.filter((s) => view.knownSpies.includes(s));
      const to =
        spy && allies.length > 0 ? pick(allies, rng) : (byTrust(view, seats, false) ?? seats[0]);
      return gives.find((g) => g.to === to) ?? first;
    }
    case "use-plot":
    case "pass-plot": {
      const uses = targetsOf("use-plot");
      const pass = legal.find((a) => a.type === "pass-plot");
      const card = uses[0]?.card;
      if (!card) return pass ?? first;
      if (card === "no-confidence") {
        const approve = safely(() => analystVote(view, rng), true);
        return !approve && uses[0] ? uses[0] : (pass ?? first);
      }
      if (card === "strong-leader") return rng() < 0.4 && uses[0] ? uses[0] : (pass ?? first);
      if (card === "in-the-spotlight" || card === "keeping-a-close-eye") {
        const targets = uses.flatMap((u) => (u.target === undefined ? [] : [u.target]));
        const t = spy
          ? pick(targets, rng)
          : (byTrust(
              view,
              targets.filter((s) => s !== view.seat),
              true,
            ) ?? pick(targets, rng));
        return uses.find((u) => u.target === t) ?? first;
      }
      // ★ resolutions: look at the least trusted neighbour / show the most trusted.
      if (card === "overheard-conversation") {
        const targets = uses.flatMap((u) => (u.target === undefined ? [] : [u.target]));
        const t = byTrust(view, targets, true);
        return uses.find((u) => u.target === t) ?? first;
      }
      if (card === "establish-confidence" || card === "open-up") {
        const targets = uses.flatMap((u) => (u.target === undefined ? [] : [u.target]));
        const t = spy ? pick(targets, rng) : byTrust(view, targets, false);
        return uses.find((u) => u.target === t) ?? first;
      }
      return pick(uses, rng);
    }
    case "assign": {
      const seats = targetsOf("assign").map((a) => a.seat);
      const t = spy
        ? (seats.find((s) => view.knownSpies.includes(s)) ?? pick(seats, rng))
        : (byTrust(view, seats, false) ?? pick(seats, rng));
      return targetsOf("assign").find((a) => a.seat === t) ?? first;
    }
    case "switch": {
      // A spy Sergeant turns a teammate's Success into a Fail when the mission needs one.
      const switches = targetsOf("switch");
      const none = switches.find((a) => a.target === null) ?? first;
      if (!spy) return none;
      const targets = switches.filter(
        (a) => a.target !== null && !view.knownSpies.includes(a.target),
      );
      return targets.length > 0 && rng() < 0.6 ? pick(targets, rng) : none;
    }
    case "set-aside":
      return pick(targetsOf("set-aside"), rng);
    case "accuse":
    case "assassinate":
    case "investigate":
    case "inquire": {
      const actions = legal.filter((a) => "target" in a && a.target !== null);
      const targets = actions.flatMap((a) =>
        "target" in a && typeof a.target === "number" ? [a.target] : [],
      );
      if (first.type === "accuse" && legal.some((a) => a.type === "accuse" && a.target === null)) {
        // Early accusation: only on a strong read.
        return legal.find((a) => a.type === "accuse" && a.target === null) ?? first;
      }
      const notSpies = targets.filter((s) => !view.knownSpies.includes(s));
      const pool = notSpies.length > 0 ? notSpies : targets;
      const t =
        first.type === "inquire" ? (byTrust(view, pool, true) ?? pick(pool, rng)) : pick(pool, rng);
      return actions.find((a) => "target" in a && a.target === t) ?? first;
    }
    case "show": {
      const chief = legal.find((a) => a.type === "show" && a.card !== "not-a-chief");
      return chief ?? first;
    }
    default:
      return pick(legal, rng);
  }
}

function safely<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

/** The bot's move from its own view and its legal actions. */
export function decideAction(
  strategy: AIStrategyId,
  view: ResistancePlayerView,
  legal: readonly ResistanceAction[],
  rng: Rng,
): ResistanceAction {
  // Blame is optional at any moment of the discussion; the model-free bots never use it.
  const options = legal.filter((a) => a.type !== "blame");
  const first = options[0];
  if (!first) throw new Error("Bot has no legal action");
  if (strategy === "random") return pick(options, rng);

  if (first.type === "propose") {
    const choice = safely(() => analystProposal(view, rng), null);
    const match =
      choice &&
      options.find(
        (a) =>
          a.type === "propose" &&
          a.mission === choice.mission &&
          a.team.join() === choice.team.join(),
      );
    if (match) return match;
    // Trapper sizes and module tables the Solver can't rank: a team with itself on it.
    const withSelf = options.filter((a) => a.type === "propose" && a.team.includes(view.seat));
    return pick(withSelf.length > 0 ? withSelf : options, rng);
  }
  if (first.type === "vote") {
    return { type: "vote", approve: safely(() => analystVote(view, rng), rng() < 0.5) };
  }
  if (first.type === "play") {
    const card = safely(() => analystCard(view, options, rng), "success");
    return options.find((a) => a.type === "play" && a.card === card) ?? first;
  }
  return analystOther(view, options, rng);
}
