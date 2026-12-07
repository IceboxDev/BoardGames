// Duet bench arms, shared by every Duet bench script (games, positions,
// calibration). An arm is a NAME parsed into one resolved config; the config
// travels with each game's own inputs (`ClueInput.duetTuning`, the arm's
// `GuessProfile`), never through module globals — on 2026-12-04 global
// switches set by one arm silently ran in every arm of the same process
// (p9c bold ran with close-out on; bolder and bold-vote shared one `behind`).
//
// Name grammar: parts joined by "-", an optional "#n" replica suffix last.
//   timer    old            the giver reads the timer as its own (no totalAgentsLeft)
//            pace           the shared-timer read (the machine's input) — default
//            bold           pace, behind from a pace of 1.4 (the default since 2026-12-07; behind2 = before)
//            bolder         behind from 0 (always behind)
//            behind<x>      behind from x, e.g. behind1.6
//   clue     plan           the giver plans its whole side into groups (`DuetClueTuning.plan`)
//   clue     hunt           endgame: clues hunted for every pair/triple of its last 2–5 agents (`.hunt`)
//            read           Duet's own test-read pricing (`DuetClueTuning.read`)
//            value          ideas played out on the real guesser, scored by the win table (--fit=)
//            safe           (after value) an idea that ever touched the assassin is ruled out; top 3 replayed
//   guess    vote           two reads merged (`votes: 2`)
//            floor[<x>]     nothing under x (0.5) before the final turn (`duetFloor`)
//            opfloor<x>     the operative's own floor is x, everywhere, replacing the tier's Duet
//                           rule (medium 0.7, hard 0.5, expert `DUET_OPERATIVE`: 0.6 + endgame
//                           tempo; opfloor0.35 = the Mastermind before 2026-12-07) — the
//                           spymaster's play-outs use it too
//            tempo[<x>]     (after opfloor) with ≤ 5 tokens after this turn and more than x (1.2)
//                           agents left per token after it, picks down to 0.35 are touched anyway
//            extra[<x>]     go past the number while agent ≥ x × assassin (6) (`duetExtras`)
//            commit[<x>]    within the number while agent ≥ x × assassin (4) (`duetCommit`)
//            fit            the calibrated pick rule (`duetPick`, model from --fit=)
//            plainsd        the plain sudden-death guess (`suddenDeath: "plain"`)
//            stopfinal      no final-turn push (`finalTurn: "stop"`)
//            duet           Duet's own operative playbook, no number cap (`duetPlaybook`)
//   replica  #2, #3 …       the same config again under another name (noise floor: bold,bold#2)

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type {
  ClueInput,
  DuetClueTuning,
  OperativeTuning,
} from "@boardgames/core/games/codenames/ai/agent";
import { fallbackClue, fallbackGuess } from "@boardgames/core/games/codenames/ai/fallback";
import type { CodenamesAiModel } from "@boardgames/core/games/codenames/ai/models";
import {
  buildDuetClueInput,
  buildDuetGuessInput,
} from "@boardgames/core/games/codenames-duet/machine";
import {
  agentsFound,
  applyClue,
  applyEndTurn,
  applyGuess,
  clueProblemFor,
  guessableCards,
  guesserOf,
} from "@boardgames/core/games/codenames-duet/rules";
import type { DuetState } from "@boardgames/core/games/codenames-duet/types";
import {
  DUET_OPERATIVE,
  duetProfileOf,
  type GuessProfile,
  guessWith,
  llmCodenamesAgent,
  profileOf,
  withOperative,
} from "../games/codenames-agent.ts";
import { checkModel, type DuetPickModel } from "../games/codenames-duet-pick.ts";

export interface ArmConfig {
  /** false = "old": the clue input without `totalAgentsLeft`. */
  sharedTimer: boolean;
  clue: DuetClueTuning;
  guess: {
    votes: number;
    duetFloor?: number;
    /** The operative's own floor and tempo rule (`OperativeTuning`), guesser and play-outs alike. */
    floor?: number;
    tempo?: { pace: number; floor: number; within: number };
    duetExtras?: number;
    duetCommit?: number;
    suddenDeath: "owed" | "plain";
    finalTurn: "push" | "stop";
    /** Duet's operative playbook and no cap at the clue's number. */
    duetPlaybook?: boolean;
    /** Path of the fitted pick model (`codenames-duet-calibrate.ts --write`), and its content hash. */
    fit?: { path: string; sha: string };
  };
}

/**
 * `tempo`'s numbers are the Mastermind's Duet default (`DUET_OPERATIVE`):
 * down to 0.35, only with ≤ 5 tokens after the turn and past 1.2 a token. The
 * first cut (pace 1.45, any time) fired mostly early and lost f12's first
 * game to a 0.55 assassin at 8 tokens; this one won f12b 80/80.
 */
const PRODUCTION_TEMPO = DUET_OPERATIVE["codenames-expert"]?.tempo ?? {
  pace: 1.2,
  floor: 0.35,
  within: 5,
};

/** The arm's operative stop rule, or nothing when the arm keeps the tier's. */
function operativeOf(config: ArmConfig): OperativeTuning | undefined {
  const { floor, tempo } = config.guess;
  if (floor === undefined && !tempo) return undefined;
  return { ...(floor !== undefined ? { floor } : {}), ...(tempo ? { tempo: { ...tempo } } : {}) };
}

const num = (raw: string, fallback: number) => {
  if (raw === "") return fallback;
  const v = Number(raw);
  if (!Number.isFinite(v)) throw new Error(`not a number: ${raw}`);
  return v;
};

/** One arm name → its config. Throws on any part it doesn't know: a typo must not run as the baseline. */
export function parseArm(name: string, opts: { fit?: string } = {}): ArmConfig {
  const base = name.split("#")[0] ?? name;
  const config: ArmConfig = {
    sharedTimer: true,
    clue: {},
    guess: { votes: 1, suddenDeath: "owed", finalTurn: "push" },
  };
  for (const part of base.split("-")) {
    // "floor0.55" → ["floor", "0.55"]; a bare "floor" → ["floor", ""].
    const [, key = part, value = ""] = /^([a-z]+)([\d.]*)$/.exec(part) ?? [];
    if (part === "pace") continue;
    if (part === "old") config.sharedTimer = false;
    else if (part === "bold") config.clue.behind = 1.4;
    else if (part === "bolder") config.clue.behind = 0;
    else if (key === "behind" && value) config.clue.behind = num(value, 2);
    else if (part === "plan") config.clue.plan = true;
    else if (part === "read") config.clue.read = true;
    else if (part === "value") {
      if (!opts.fit) throw new Error(`arm ${name}: "value" needs --fit=<model.json>`);
      const m = checkModel(JSON.parse(readFileSync(opts.fit, "utf8")) as DuetPickModel);
      config.clue.value = { win: m.win, ...(m.winModel ? { winModel: m.winModel } : {}) };
    } else if (part === "hunt") config.clue.hunt = true;
    else if (part === "vote") config.guess.votes = 2;
    else if (part === "safe") {
      if (!config.clue.value) throw new Error(`arm ${name}: "safe" goes after "value"`);
      config.clue.value = { ...config.clue.value, safe: true };
    } else if (key === "floor") config.guess.duetFloor = num(value, 0.5);
    else if (key === "opfloor" && value) config.guess.floor = num(value, 0.35);
    else if (key === "tempo") {
      if (config.guess.floor === undefined)
        throw new Error(`arm ${name}: "tempo" goes after "opfloor<x>"`);
      config.guess.tempo = {
        pace: num(value, PRODUCTION_TEMPO.pace),
        floor: PRODUCTION_TEMPO.floor,
        within: PRODUCTION_TEMPO.within,
      };
    } else if (key === "extra") config.guess.duetExtras = num(value, 6);
    else if (key === "commit") config.guess.duetCommit = num(value, 4);
    else if (part === "fit") {
      if (!opts.fit) throw new Error(`arm ${name}: "fit" needs --fit=<model.json>`);
      const raw = readFileSync(opts.fit, "utf8");
      checkModel(JSON.parse(raw) as DuetPickModel);
      config.guess.fit = { path: opts.fit, sha: sha(raw).slice(0, 12) };
    } else if (part === "plainsd") config.guess.suddenDeath = "plain";
    else if (part === "stopfinal") config.guess.finalTurn = "stop";
    else if (part === "duet") config.guess.duetPlaybook = true;
    else throw new Error(`arm ${name}: unknown part "${part}"`);
  }
  return config;
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** Stable JSON: keys sorted, undefined dropped — the same config always hashes the same. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.entries(v)
      .filter(([, x]) => x !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, x]) => `${JSON.stringify(k)}:${stable(x)}`)
      .join(",")}}`;
  return JSON.stringify(v);
}

/**
 * The environment that changes what an arm plays (models, AI profile, every
 * CODENAMES_ switch), so the same arm on another model is another config.
 * Before 2026-12-07 the hash left it out: f1 (Fable) and p9n (Opus) "bold"
 * shared one hash. Only the server-wide call cap is left out — it changes speed, not play.
 */
export function behaviourEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env)
      .filter(([k, v]) => v !== undefined && /^CODENAMES_|^AI_PROFILE$/.test(k))
      .filter(([k]) => k !== "CODENAMES_AI_CONCURRENCY")
      .sort(([x], [y]) => x.localeCompare(y)) as [string, string][],
  );
}

export const configHash = (c: ArmConfig, tier: string, tokens: number) =>
  sha(stable({ c, tier, tokens, env: behaviourEnv() })).slice(0, 12);

/**
 * Parses every arm and refuses two different names with one config — unless
 * they are replicas ("#n") of each other, which is what a noise-floor run is.
 */
export function parseArms(names: string[], tier: string, tokens: number, fit?: string) {
  const arms = names.map((name) => {
    const config = parseArm(name, { fit });
    return { name, config, hash: configHash(config, tier, tokens) };
  });
  for (const a of arms)
    for (const b of arms)
      if (a !== b && a.hash === b.hash && a.name.split("#")[0] !== b.name.split("#")[0])
        throw new Error(`arms ${a.name} and ${b.name} are one config (${a.hash})`);
  return arms;
}

/** The arm's clue input for a position: its own tuning, attached to its own input only. */
export function clueInputFor(s: DuetState, config: ArmConfig): ClueInput {
  const input = buildDuetClueInput(s);
  const operative = operativeOf(config);
  const tuning = { ...config.clue, ...(operative ? { operative } : {}) };
  const withTuning: ClueInput = Object.keys(tuning).length
    ? { ...input, duetTuning: tuning }
    : input;
  if (config.sharedTimer) return withTuning;
  const { totalAgentsLeft: _total, ...old } = withTuning;
  return old;
}

const models = new Map<string, DuetPickModel>();
/** The arm's guess profile on `tier`. */
export function profileFor(config: ArmConfig, tier: CodenamesAiModel): GuessProfile {
  const fit = config.guess.fit;
  let duetPick: DuetPickModel | undefined;
  if (fit) {
    duetPick = models.get(fit.path);
    if (!duetPick) {
      duetPick = checkModel(JSON.parse(readFileSync(fit.path, "utf8")) as DuetPickModel);
      models.set(fit.path, duetPick);
    }
  }
  return {
    // No stop rule of its own: the tier's Duet one, as real games play it.
    ...(operativeOf(config)
      ? withOperative(profileOf(tier), operativeOf(config))
      : duetProfileOf(tier)),
    votes: config.guess.votes,
    duetFloor: config.guess.duetFloor,
    duetExtras: config.guess.duetExtras,
    duetCommit: config.guess.duetCommit,
    suddenDeath: config.guess.suddenDeath,
    finalTurn: config.guess.finalTurn,
    duetPlaybook: config.guess.duetPlaybook,
    duetPick,
  };
}

const ROOT = (() => {
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  } catch {
    return process.cwd();
  }
})();
/** git at the repo root, so pathspecs mean the same from any package. */
const git = (...a: string[]) => {
  try {
    return execFileSync("git", a, {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
};

/** Where and how a run was made: written into every row, so no comparison is reconstructed by hand. */
export function runMeta(tier: CodenamesAiModel) {
  const dirty = git(
    "status",
    "--porcelain",
    "--",
    "packages/core/src/games/codenames",
    "packages/core/src/games/codenames-duet",
    "packages/server/src/games",
    "packages/server/src/scripts",
  );
  return {
    sha: git("rev-parse", "--short=12", "HEAD") || "unknown",
    /** Uncommitted changes under the AI and bench code: the sha alone doesn't say what ran. */
    dirty: dirty.length > 0,
    dirtyHash: dirty ? sha(git("diff", "HEAD", "--", "packages")).slice(0, 12) : null,
    startedAt: new Date().toISOString(),
    tier,
    guessModel: profileOf(tier).model,
    env: Object.fromEntries(
      Object.entries(process.env)
        .filter(([k]) => /^CODENAMES_|^AI_PROFILE$/.test(k))
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  };
}

/** `| head` closes stdout early: exit quietly instead of an unhandled EPIPE stack. */
export function quietPipe() {
  process.stdout.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EPIPE") process.exit(0);
    throw err;
  });
}

/**
 * Wald's SPRT on the discordant pairs (one arm won, the other lost): H0 the
 * new arm wins half of them, H1 it wins `p1`. Stops when the evidence for
 * either side reaches α / β.
 */
export function sprt(better: number, worse: number, p1 = 0.7, alpha = 0.05, beta = 0.05) {
  const llr = better * Math.log(p1 / 0.5) + worse * Math.log((1 - p1) / 0.5);
  const upper = Math.log((1 - beta) / alpha);
  const lower = Math.log(beta / (1 - alpha));
  const decision = llr >= upper ? "better" : llr <= lower ? "not better" : "continue";
  return { llr, upper, lower, decision } as const;
}

/** Straight wins needed to show the loss rate is under `rate` at 95 %: (1 − rate)^n ≤ 0.05. */
export const straightWinsFor = (rate: number) => Math.ceil(Math.log(0.05) / Math.log(1 - rate));

// ---------------------------------------------------------------------------
// Playing a position out (games bench: from the deal; position benches: from a replay)
// ---------------------------------------------------------------------------

/** One listed word of a guess, as the guesser saw it, with the key odds (offline evaluation). */
export interface ListedWord {
  word: string;
  /** The model's confidence. */
  c: number;
  /** Listed as an earlier clue's leftover. */
  earlier: boolean;
  /** Key odds: partner agent / assassin chance, and what it is on the guesser's own side. */
  ag: number;
  as: number;
  mine: "agent" | "bystander" | "assassin";
}
export interface GuessRecord {
  seat: number;
  sd: boolean;
  clue: string;
  count: number | string;
  turnsLeft: number;
  totalLeft: number;
  /** The whole read before the stop; absent in sudden death and for a stand-in. */
  listed?: ListedWord[];
  touched: { word: string; result: string }[];
  standIn: boolean;
}
export interface ClueRecord {
  giver: number;
  word: string;
  count: number | string;
  targets: string[];
  /** The giver's own agents still hidden, all agents hidden, tokens left. */
  sideLeft: number;
  totalLeft: number;
  tokens: number;
  considered: { word: string; count: number | string; targets: string[] }[];
  /** The clue was illegal or the model failed: the stand-in clue was given. */
  standIn: boolean;
}

/**
 * How often an AI pick at this stated confidence is NOT the partner's agent,
 * pooled over f1–f10 (2026-12-05..07, 504 Fable games, Analyst and Mastermind).
 */
const MISS_BY_CONFIDENCE: readonly (readonly [number, number])[] = [
  [0.85, 0.002],
  [0.7, 0.03],
  [0.6, 0.11],
  [0.5, 0.2],
  [0, 0.55],
];
/**
 * Raw miss × key-odds share over-predicts assassins about 4×: on f1–f10 it
 * summed to 43.2 for 11 real ones. Scaled so the score is on the scale of real losses.
 */
const EXPOSURE_SCALE = 0.25;

/**
 * A game's assassin exposure: for every word its guesser touched outside
 * sudden death, the chance it was a miss (by stated confidence) times the
 * assassin's share of that word's non-agent odds (the key, as the guesser
 * knew it), summed. A continuous risk every game has — won or lost — so
 * two arms' risk separates in far fewer games than their win rates do.
 * Rows without whole reads (v1, stand-ins) score undefined.
 */
export function assassinExposure(guesses: readonly GuessRecord[] | undefined): number | undefined {
  if (!guesses?.some((g) => g.listed)) return undefined;
  let sum = 0;
  for (const g of guesses) {
    if (g.sd || g.standIn || !g.listed) continue;
    const read = new Map(g.listed.map((l) => [l.word, l]));
    for (const t of g.touched) {
      const l = read.get(t.word);
      if (!l) continue;
      const miss = MISS_BY_CONFIDENCE.find(([at]) => l.c >= at)?.[1] ?? 0.55;
      sum += miss * Math.min(1, l.as / Math.max(1e-6, 1 - l.ag));
    }
  }
  return EXPOSURE_SCALE * sum;
}

/**
 * Plays a position to the end with one arm: its spymaster gives every clue,
 * its guesser touches. Records the clue log (`log`, the format the position
 * benches replay), every clue's candidates and every guess's whole read.
 * A fresh game is `createDuet(...)`; a position is any replayed state.
 */
export async function playOut(start: DuetState, config: ArmConfig, tier: CodenamesAiModel) {
  let s = start;
  let clues = 0;
  let foundBeforeSd = -1;
  let usd = 0;
  const sizes: string[] = [];
  const log: string[] = [];
  const guesses: GuessRecord[] = [];
  const clueNotes: ClueRecord[] = [];
  const profile = profileFor(config, tier);
  const word = (card: number) => s.words[card] ?? String(card);
  for (let step = 0; step < 80 && s.phase !== "over"; step++) {
    if (s.phase === "clue") {
      const input = clueInputFor(s, config);
      const out = await llmCodenamesAgent.giveClue(input);
      usd += out.cost?.usd ?? 0;
      const legal = clueProblemFor(s, s.giver, { word: out.word, count: out.count }) === null;
      const clue = legal
        ? { word: out.word, count: out.count }
        : (() => {
            const f = fallbackClue(input);
            return { word: f.word, count: f.count };
          })();
      sizes.push(String(clue.count));
      log.push(
        `${s.giver}: ${clue.word} ${clue.count} → ${(out.targets ?? []).map(word).join(",")}`,
      );
      clueNotes.push({
        giver: s.giver,
        word: clue.word,
        count: clue.count,
        targets: (out.targets ?? []).map(word),
        sideLeft: input.agentsLeft,
        totalLeft: 15 - agentsFound(s),
        tokens: s.tokens,
        considered: (out.considered ?? []).map((c) => ({
          word: c.word,
          count: c.count,
          targets: c.targets.map(word),
        })),
        standIn: !legal || out.standIn === true,
      });
      s = applyClue(s, s.giver, clue);
      clues++;
      continue;
    }
    if (s.phase === "sudden-death" && foundBeforeSd < 0) foundBeforeSd = agentsFound(s);
    const seat = guesserOf(s);
    const gi = buildDuetGuessInput(s);
    const g = await guessWith(gi, profile);
    usd += g.cost?.usd ?? 0;
    const phase = s.phase;
    const odds = new Map((gi.ownKey ?? []).map((k) => [k.index, k]));
    const record: GuessRecord = {
      seat,
      sd: phase === "sudden-death",
      clue: gi.clue.word,
      count: gi.clue.count,
      turnsLeft: gi.turnsLeft ?? 0,
      totalLeft: gi.totalAgentsLeft ?? 0,
      listed: g.listed?.map((l) => {
        const k = odds.get(l.index);
        return {
          word: word(l.index),
          c: l.confidence,
          earlier: l.earlier,
          ag: k?.agentChance ?? 0,
          as: k?.assassinChance ?? 0,
          mine: k?.mine ?? "bystander",
        };
      }),
      touched: [],
      standIn: g.standIn === true || g.picks.length === 0,
    };
    guesses.push(record);
    let touched = 0;
    const picks = g.picks.length > 0 ? g.picks : fallbackGuess(gi).picks;
    const conf = new Map((g.notes ?? []).map((n) => [n.card, n.confidence]));
    for (const card of picks) {
      if (s.phase !== phase || !guessableCards(s, seat).includes(card)) break;
      s = applyGuess(s, seat, card);
      const judged = s.turns.flatMap((t) => t.guesses).at(-1);
      if (judged && judged.card === card) {
        log.push(
          `   ${seat}${phase === "sudden-death" ? " SD" : ""} ${word(card)} ${judged.result}${conf.has(card) ? ` ${conf.get(card)}` : ""}`,
        );
        record.touched.push({ word: word(card), result: judged.result });
      }
      touched++;
      if (phase === "sudden-death") break;
    }
    if (touched === 0) {
      const first = guessableCards(s, seat)[0];
      if (first === undefined) break;
      s = applyGuess(s, seat, first);
      record.standIn = true;
    }
    if (s.phase === "guessing" && s.turns.at(-1)?.guesses.length) s = applyEndTurn(s, seat);
  }
  const result = s.result;
  return {
    won: result?.won === true,
    found: agentsFound(s),
    foundBeforeSd: foundBeforeSd < 0 ? agentsFound(s) : foundBeforeSd,
    tokensLeft: result?.tokensLeft ?? 0,
    assassin: result?.reason === "assassin",
    reason: result?.reason ?? "unfinished",
    log,
    clues,
    sizes: sizes.join(""),
    usd,
    guesses,
    clueNotes,
    standIns: clueNotes.filter((c) => c.standIn).length + guesses.filter((g) => g.standIn).length,
  };
}
