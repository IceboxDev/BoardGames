// Duet position benches: real positions from logged whole games
// (`codenames-duet-games-bench.ts`, its `log` field), frozen, and played out
// by each arm — paired per position, so the shared part of the game is
// identical and only the arm's own decisions differ. Three modes:
//
//   (default)  sudden death — each game replayed with fewer timer tokens, so
//              it enters sudden death where it really stood after that many
//              turns (1–3 agents hidden). Metric: sudden deaths won.
//   --endgame  the start of the FINAL turn (one token left, ≤ 6 hidden). One
//              clue per position and sample, shared by the arms, then each
//              arm's guesses and sudden death. Metric: games won.
//   --clue     the spymaster: a clue phase with `--at=` tokens left (2,3,4 by
//              default, ≥ 2 agents hidden), each arm giving every clue from
//              there to the end with its own guesser. Arms here should differ
//              in their spymaster parts only (timer/clue parts of the name).
//              Metric: games won, agents found.
//
// Arms are `codenames-duet-arms.ts` names; the old names still work:
// plain = pace-plainsd, owed = pace, stop = pace-stopfinal, push = pace.
//
//   cd packages/server
//   pnpm exec tsx src/scripts/codenames-duet-sd-bench.ts --yes --from=p9 --label=sd1 --samples=2
//   pnpm exec tsx src/scripts/codenames-duet-sd-bench.ts --clue --from=p9v --label=c1 --arms=bold,bold-read
//   pnpm exec tsx src/scripts/codenames-duet-sd-bench.ts --table --label=c1 --base=bold --vs=bold-read
//   --tokens: timer tokens of v1 source rows (v2 rows carry their own)

import "../env.ts";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fallbackGuess } from "@boardgames/core/games/codenames/ai/fallback";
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
  createDuet,
  guessableCards,
  guesserOf,
} from "@boardgames/core/games/codenames-duet/rules";
import type { DuetState } from "@boardgames/core/games/codenames-duet/types";
import { guessWith, llmCodenamesAgent } from "../games/codenames-agent.ts";
import {
  type ArmConfig,
  parseArms,
  playOut,
  profileFor,
  quietPipe,
  runMeta,
  sprt,
} from "./codenames-duet-arms.ts";

quietPipe();
const HERE = dirname(fileURLToPath(import.meta.url));
const GAMES = resolve(HERE, "../../../../scratch/bench/codenames/duet-games.jsonl");
const OUT = resolve(HERE, "../../../../scratch/bench/codenames/duet-sd.jsonl");
const args = process.argv.slice(2);
const flag = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const ENDGAME = args.includes("--endgame");
const CLUE_MODE = args.includes("--clue");
const MODE = CLUE_MODE ? "clue" : ENDGAME ? "endgame" : "sd";
const label = flag("label") ?? "sd";
const sources = (flag("from") ?? "p9").split(",");
const samples = Number(flag("samples") ?? 2);
const parallel = Number(flag("parallel") ?? 8);
const TIER = (flag("tier") ?? "codenames-hard") as CodenamesAiModel;
const V1_TOKENS = Number(flag("tokens") ?? 9);
const AT = (flag("at") ?? "2,3,4").split(",").map(Number);
const DEFAULT_ARMS = { sd: "plain,owed", endgame: "stop,push", clue: "pace,bold" }[MODE];
const ARMS = (flag("arms") ?? DEFAULT_ARMS).split(",");
const BASE = flag("base") ?? ARMS[0] ?? "plain";
const VS = flag("vs") ?? ARMS[1] ?? "owed";
const PER_GAME = Number(flag("per-game") ?? 2);

/** The names this bench used before the shared arm grammar. */
const LEGACY: Record<string, string> = {
  plain: "pace-plainsd",
  owed: "pace",
  stop: "pace-stopfinal",
  push: "pace",
};

interface Logged {
  label: string;
  seed: number;
  arm: string;
  tokens?: number;
  log?: string[];
}

const CLUE = /^([01]): (\S+) (\S+) →/;
const GUESS = /^ {3}([01])( SD)? (.+?) (agent|bystander|assassin)( [\d.]+)?$/;

type Stop = (s: DuetState) => boolean;

/**
 * The game replayed with `tokens` timer tokens until `stop` holds at a clue
 * phase or sudden death (null if it never does, or the replay leaves the log).
 */
function replayTo(game: Logged, tokens: number, stop: Stop): DuetState | null {
  let s = createDuet({
    seed: game.seed,
    ai: [TIER, TIER],
    language: "en",
    timerTokens: tokens,
    clueTimerSec: 0,
    guessTimerSec: 0,
  });
  for (const line of game.log ?? []) {
    if (stop(s)) return s;
    if (s.phase === "over") return null;
    const clue = CLUE.exec(line);
    if (clue) {
      if (s.phase === "guessing") s = applyEndTurn(s, guesserOf(s));
      if (stop(s)) return s;
      if (s.phase !== "clue") return null;
      const count = Number(clue[3]);
      s = applyClue(s, s.giver, {
        word: clue[2] ?? "",
        count: (Number.isFinite(count) ? count : "unlimited") as never,
      });
      continue;
    }
    const guess = GUESS.exec(line);
    if (!guess) continue;
    // A guess the game made in its own sudden death: the replay with fewer
    // tokens would have stopped earlier, so this game gives no position here.
    if (guess[2]) return null;
    const card = s.words.indexOf(guess[3] ?? "");
    if (card < 0 || s.phase !== "guessing") return null;
    s = applyGuess(s, guesserOf(s), card);
  }
  if (s.phase === "guessing") s = applyEndTurn(s, guesserOf(s));
  return stop(s) ? s : null;
}

const left = (s: DuetState) => 15 - agentsFound(s);

function positions(): { id: string; state: DuetState }[] {
  if (!existsSync(GAMES)) return [];
  const games = readFileSync(GAMES, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Logged)
    .filter((g) => sources.includes(g.label) && g.log && g.log.length > 0);
  const out: { id: string; state: DuetState }[] = [];
  for (const g of games) {
    const real = g.tokens ?? V1_TOKENS;
    let taken = 0;
    if (MODE === "clue") {
      // The real game's own tokens; a clue phase with `at` tokens left.
      for (const at of AT) {
        if (taken >= PER_GAME) break;
        const s = replayTo(g, real, (x) => x.phase === "clue" && x.tokens === at);
        if (!s || left(s) < 2) continue;
        out.push({ id: `${g.label}:${g.seed}:${g.arm}:at${at}`, state: s });
        taken++;
      }
      continue;
    }
    for (let tokens = ENDGAME ? real + 1 : real; tokens >= 4 && taken < PER_GAME; tokens--) {
      const s = ENDGAME
        ? replayTo(g, tokens, (x) => x.phase === "clue" && x.tokens === 1)
        : replayTo(g, tokens, (x) => x.phase === "sudden-death");
      if (!s) continue;
      if (left(s) < 1 || left(s) > (ENDGAME ? 6 : 3)) continue;
      out.push({ id: `${g.label}:${g.seed}:${g.arm}:${tokens}`, state: s });
      taken++;
    }
  }
  return out;
}

/** The final clue for a position and sample, given once and shared by every arm (endgame mode). */
const clues = new Map<string, Promise<{ word: string; count: number; usd: number }>>();
function finalClue(id: string, sample: number, s: DuetState) {
  const key = `${id}|${sample}`;
  let c = clues.get(key);
  if (!c) {
    c = llmCodenamesAgent.giveClue(buildDuetClueInput(s)).then((out) => ({
      word: out.word,
      count: out.count as number,
      usd: out.cost?.usd ?? 0,
    }));
    clues.set(key, c);
  }
  return c;
}

/** Endgame and sudden-death modes: the arm's guesser from the position on. */
async function guessOut(start: DuetState, config: ArmConfig, id: string, sample: number) {
  const profile = profileFor(config, TIER);
  let s = start;
  let usd = 0;
  const picks: string[] = [];
  if (ENDGAME && s.phase === "clue") {
    const clue = await finalClue(id, sample, s);
    if (clueProblemFor(s, s.giver, clue) !== null) throw new Error(`illegal clue ${clue.word}`);
    s = applyClue(s, s.giver, { word: clue.word, count: clue.count });
    picks.push(`[${clue.word} ${clue.count}]`);
    const seat = guesserOf(s);
    const g = await guessWith(buildDuetGuessInput(s), profile);
    usd += g.cost?.usd ?? 0;
    for (const card of g.picks) {
      if (s.phase !== "guessing" || !guessableCards(s, seat).includes(card)) break;
      s = applyGuess(s, seat, card);
      picks.push(`${s.words[card]}:${s.turns.flatMap((t) => t.guesses).at(-1)?.result ?? "?"}`);
    }
    if (s.phase === "guessing") s = applyEndTurn(s, seat);
    picks.push("|");
  }
  for (let i = 0; i < 12 && s.phase === "sudden-death"; i++) {
    const gi = buildDuetGuessInput(s);
    const g = await guessWith(gi, profile);
    usd += g.cost?.usd ?? 0;
    const card = g.picks[0] ?? fallbackGuess(gi).picks[0];
    if (card === undefined) break;
    s = applyGuess(s, guesserOf(s), card);
    picks.push(`${s.words[card]}:${s.turns.flatMap((t) => t.guesses).at(-1)?.result ?? "?"}`);
  }
  return { won: s.result?.won === true, found: agentsFound(s), picks, usd };
}

/** Clue mode: the arm's spymaster and guesser from the position to the end. */
async function clueOut(start: DuetState, config: ArmConfig) {
  const r = await playOut(start, config, TIER);
  return { won: r.won, found: r.found, picks: r.log, usd: r.usd, standIns: r.standIns };
}

type Row = {
  label: string;
  id: string;
  arm: string;
  sample: number;
  left: number;
  won: boolean;
  found?: number;
  usd: number;
  hash?: string;
  mode?: string;
  standIns?: number;
};

/**
 * The label's countable rows. A play-out the AI stand-in played part of
 * (provider outage, deadline) measured the fallback, not the arm: it is void,
 * left out and played again by the next run (`--keep-void` counts it).
 */
function load(): Row[] {
  if (!existsSync(OUT)) return [];
  const kept = new Map<string, Row>();
  let voided = 0;
  for (const line of readFileSync(OUT, "utf8").split("\n")) {
    if (!line) continue;
    const r = JSON.parse(line) as Row;
    if (r.label !== label) continue;
    if (!args.includes("--keep-void") && (r.standIns ?? 0) > 0) voided++;
    else kept.set(`${r.id}|${r.arm}|${r.sample}`, r);
  }
  if (voided > 0 && !voidNoted) {
    voidNoted = true;
    console.log(`${voided} void play-out(s) left out (a stand-in played; --keep-void counts them)`);
  }
  return [...kept.values()];
}
let voidNoted = false;

function table() {
  const rows = load();
  const ids = [...new Set(rows.map((r) => r.id))];
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
  const of = (id: string, arm: string) => rows.filter((r) => r.id === id && r.arm === arm);
  const pairs = ids
    .map((id) => [of(id, BASE), of(id, VS)] as const)
    .filter(([a, b]) => a.length > 0 && b.length > 0)
    .map(([a, b]) => ({
      won: [mean(a.map((r) => (r.won ? 1 : 0))), mean(b.map((r) => (r.won ? 1 : 0)))] as const,
      found: [mean(a.map((r) => r.found ?? Number.NaN)), mean(b.map((r) => r.found ?? Number.NaN))],
    }));
  const n = pairs.length;
  if (n === 0) {
    console.log(`no paired positions for ${BASE} / ${VS} in label ${label}`);
    return;
  }
  const d = pairs.map((p) => p.won[1] - p.won[0]);
  const m = mean(d);
  const sd = Math.sqrt(d.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, n - 1));
  const t = sd > 0 ? m / (sd / Math.sqrt(n)) : 0;
  // Sign test on positions where the arms differ (exact).
  const better = d.filter((x) => x > 0).length;
  const worse = d.filter((x) => x < 0).length;
  const k = Math.min(better, worse);
  let tail = 0;
  let c = 1;
  for (let i = 0; i <= better + worse; i++) {
    if (i <= k) tail += c;
    c = (c * (better + worse - i)) / (i + 1);
  }
  const pSign = Math.min(1, (2 * tail) / 2 ** (better + worse));
  const usd = (a: string) => rows.filter((r) => r.arm === a).reduce((s, r) => s + r.usd, 0);
  const found = pairs.filter((p) => p.found.every(Number.isFinite));
  const foundNote = found.length
    ? `; agents found ${mean(found.map((p) => p.found[0] ?? 0)).toFixed(2)} v ${mean(found.map((p) => p.found[1] ?? 0)).toFixed(2)}`
    : "";
  const test = sprt(better, worse);
  console.log(
    `${n} positions, label ${label}: won ${BASE} ${(100 * mean(pairs.map((p) => p.won[0]))).toFixed(1)} % v ${VS} ${(100 * mean(pairs.map((p) => p.won[1]))).toFixed(1)} % — Δ ${(100 * m).toFixed(1)} ± ${((196 * sd) / Math.sqrt(n)).toFixed(1)} pts (95 %), paired t ${t.toFixed(2)}; positions better ${better} / worse ${worse}, sign p ${pSign.toFixed(4)}, SPRT ${test.decision}${foundNote}; $ ${usd(BASE).toFixed(2)} v ${usd(VS).toFixed(2)}`,
  );
}

if (args.includes("--table")) {
  table();
} else {
  const arms = parseArms(
    ARMS.map((a) => LEGACY[a] ?? a),
    TIER,
    V1_TOKENS,
    flag("fit"),
  ).map((a, i) => ({ ...a, name: ARMS[i] ?? a.name }));
  for (const a of arms) console.log(`${a.name} ${a.hash} ${JSON.stringify(a.config)}`);
  const all = positions();
  console.log(`${all.length} ${MODE} positions from ${sources.join(",")}`);
  if (!args.includes("--yes")) process.exit(0);
  const meta = runMeta(TIER);
  const existing = load();
  for (const a of arms) {
    const h = [...new Set(existing.filter((r) => r.arm === a.name).map((r) => r.hash ?? "v1"))];
    if (h.length > 0 && (h.length > 1 || h[0] !== a.hash))
      throw new Error(
        `label ${label} already has ${a.name} rows from config ${h.join(", ")}, this run is ${a.hash}`,
      );
  }
  const done = new Set(existing.map((r) => `${r.id}|${r.arm}|${r.sample}`));
  const queue = all.flatMap((p) =>
    arms.flatMap((arm) =>
      Array.from({ length: samples }, (_, sample) => ({ p, arm, sample })).filter(
        (j) => !done.has(`${p.id}|${j.arm.name}|${j.sample}`),
      ),
    ),
  );
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        try {
          const r =
            MODE === "clue"
              ? await clueOut(job.p.state, job.arm.config)
              : await guessOut(job.p.state, job.arm.config, job.p.id, job.sample);
          appendFileSync(
            OUT,
            `${JSON.stringify({
              v: 2,
              label,
              mode: MODE,
              id: job.p.id,
              arm: job.arm.name,
              hash: job.arm.hash,
              config: job.arm.config,
              meta,
              sample: job.sample,
              left: left(job.p.state),
              tokensAt: job.p.state.tokens,
              ...r,
            })}\n`,
          );
          const stood = Number("standIns" in r ? r.standIns : 0) > 0;
          console.log(
            `${job.p.id} ${job.arm.name} ${stood ? "VOID" : r.won ? "WON " : "lost"} found ${r.found}`,
          );
        } catch (err) {
          console.error(`${job.p.id} ${job.arm.name} failed:`, err);
        }
      }
    }),
  );
  table();
}
