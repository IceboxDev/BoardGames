// Whole-game bench for Blood on the Clocktower's AI bots: an all-AI town
// (Storyteller included) plays Trouble Brewing through the server's agent on
// a fake clock (core online/ai/driver.ts), so a game takes as long as its
// model calls, not its day timers. BILLS the model on every decision.
//
//   cd packages/server
//   pnpm exec tsx src/scripts/botc-bench.ts --yes --tier=botc-regular --players=7,10 --games=2
//
// Flags: --tier (one for the whole table), --players (comma list), --games
// (per size), --seed0, --parallel (games at once, default 2), --label, --resume (keep this
// label's finished games in games.jsonl, replay only the missing and timeout-hit ones),
// --language=de (a German table), --arm (the tuning this run plays, e.g.
// `evil:plain,lies:model` for botc-7's evil brief and model lies, `talk:watched` for a
// watched town's pace; default
// `evil:aware,lies:policy,talk:auto`). Arms run with the same --seed0 play the same deals
// (seed = seed0 + players·100 + game), so two runs compare paired.
// Reports good's win rate with its 95 % confidence interval (the stand-in
// bots: ~7 %), how often — and how soon — the Demon died (P(dead by the end
// of day 1), by execution or a Slayer), how often evil whispered evil (the
// ticker everyone reads), the share of stand-in answers and why (timeout /
// error / refused), cost and latency. A rate means little under ~30 games a
// size: the interval says how little.
// Per-game lines append to research/blood-on-the-clocktower/data/games.jsonl, and each game's
// square and story to research/blood-on-the-clocktower/data/<label>/<seed>.txt for reading.

import "../env.ts";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { CHARACTERS } from "@boardgames/core/games/blood-on-the-clocktower/characters";
import { BotcConfigSchema } from "@boardgames/core/games/blood-on-the-clocktower/manifest";
import { driveGame } from "@boardgames/core/games/blood-on-the-clocktower/online/ai/driver";
import { evilMetrics } from "@boardgames/core/games/blood-on-the-clocktower/online/ai/metrics";
import {
  type BotcAiAgent,
  isBotcTier,
  parseTuning,
} from "@boardgames/core/games/blood-on-the-clocktower/online/ai/types";
import { BOT_NAMES } from "@boardgames/core/games/blood-on-the-clocktower/online/bots";
import { createOnlineGame } from "@boardgames/core/games/blood-on-the-clocktower/online/create";
import { gitStamp, researchData } from "@boardgames/core/lib/research";
import { llmBotcAgent } from "../games/botc-agent.ts";
import { BOTC_PROMPT_VERSION } from "../games/botc-prompts.ts";
import { aiAvailable } from "../lib/ai";

/** The code these rows were made with (sha, +dirty). */
const GIT = gitStamp();

const OUT_DIR = researchData("blood-on-the-clocktower");
const args = process.argv.slice(2);
const flag = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const tier = flag("tier") ?? "botc-regular";
const sizes = (flag("players") ?? "7").split(",").map(Number);
const games = Number(flag("games") ?? 1);
const seed0 = Number(flag("seed0") ?? 9001);
const parallel = Number(flag("parallel") ?? 2);
const label = flag("label") ?? `${tier}-${Date.now()}`;
const language = flag("language") === "de" ? "de" : "en";
const armText = flag("arm") ?? "";
const tuning = parseTuning(armText);
const arm = `evil:${tuning.evil},lies:${tuning.lies},talk:${tuning.talk}`;

if (!args.includes("--yes")) {
  console.log("Bills the model on every bot decision. Re-run with --yes.");
  process.exit(0);
}
if (!aiAvailable()) {
  console.error("No AI key for the active profile.");
  process.exit(1);
}
if (!isBotcTier(tier)) {
  console.error(`--tier must be botc-novice, botc-regular or botc-veteran (got ${tier})`);
  process.exit(1);
}

interface GameLine {
  label: string;
  tier: string;
  players: number;
  seed: number;
  winner: string | null;
  reason: string | null;
  days: number;
  decisions: number;
  standIns: number;
  costUsd: number;
  meanMs: number;
  byKind: Record<string, { n: number; standIns: number }>;
  /** Why the stand-in answered, when it did. */
  reasons: { timeout: number; error: number; refused: number };
  demonExecuted: boolean;
  /** The first Demon death: its day, how, and how far into that day (core ai/metrics.ts). */
  demonDeath: { day: number; cause: string; msIntoDay: number } | null;
  /** Player-to-player whispers, and those between two evil players (everyone sees the ticker). */
  whispers: number;
  evilPairWhispers: number;
  arm: string;
  prompt: string;
}

async function playOne(players: number, seed: number): Promise<GameLine> {
  const names = Array.from({ length: players + 1 }, (_, i) => BOT_NAMES[i] ?? `P${i}`);
  const start = createOnlineGame({ names, config: BotcConfigSchema.parse({ language }), seed });
  const bots = names.map((_, i) => i);
  let costUsd = 0;
  let totalMs = 0;
  let timed = 0;
  const timedAgent: BotcAiAgent = {
    async decide(request, call) {
      const t0 = Date.now();
      try {
        const raw = await llmBotcAgent.decide(request, call);
        const c = (raw as { costUsd?: number } | null)?.costUsd;
        if (typeof c === "number") costUsd += c;
        return raw;
      } finally {
        totalMs += Date.now() - t0;
        timed += 1;
      }
    },
  };
  const byKind: GameLine["byKind"] = {};
  const reasons: GameLine["reasons"] = { timeout: 0, error: 0, refused: 0 };
  const result = await driveGame(start, {
    bots,
    tiers: Object.fromEntries(bots.map((i) => [String(i), tier])),
    agent: timedAgent,
    tuning,
    onThought: (thought, decision) => {
      const kind = decision.request.ask.kind;
      const k = byKind[kind] ?? { n: 0, standIns: 0 };
      k.n += 1;
      if (thought.standIn) k.standIns += 1;
      if (thought.reason) reasons[thought.reason] += 1;
      byKind[kind] = k;
    },
  });
  const game = result.game;
  const phase = game.companion?.phase;
  const demonExecuted = game.timeline.some((t) => {
    if (t.kind !== "execution") return false;
    const demon = game.companion?.players.find((p) => CHARACTERS[p.character].type === "demon");
    return (
      demon?.roomSeat !== undefined && t.text.startsWith(`${names[demon.roomSeat]} is executed`)
    );
  });

  const metrics = evilMetrics(game);

  // The game, for reading: who was what, the story and the square.
  const dir = resolve(OUT_DIR, label);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    resolve(dir, `${players}p-${seed}.txt`),
    [
      (game.companion?.players ?? [])
        .map((p) => `${names[p.roomSeat ?? 0]}: ${CHARACTERS[p.character].name}`)
        .join(" · "),
      "",
      ...game.timeline.map((t) => `[${t.kind}] ${t.text}`),
      "",
      "--- square ---",
      ...game.chat.map((m) => `${names[m.from]}: ${m.text}`),
      "",
      "--- whispers ---",
      ...game.whispers.map((w) => `${names[w.from]} → ${names[w.to]}: ${w.text}`),
      "",
      "--- notebooks ---",
      ...Object.entries(result.memory.minds).map(
        ([s, m]) => `${names[Number(s)]} (${m.claim ?? "no claim"}): ${m.notes}`,
      ),
    ].join("\n"),
  );

  return {
    label,
    tier,
    players,
    seed,
    winner: phase?.kind === "ended" ? phase.winner : null,
    reason: phase?.kind === "ended" ? phase.reason : null,
    days: game.timeline.filter((t) => / dawns\.$/.test(t.text)).length,
    decisions: result.decisions,
    standIns: result.standIns,
    costUsd,
    meanMs: timed === 0 ? 0 : Math.round(totalMs / timed),
    byKind,
    reasons,
    demonExecuted,
    demonDeath: metrics.demonDeath,
    whispers: metrics.whispers,
    evilPairWhispers: metrics.evilPairWhispers,
    arm,
    prompt: BOTC_PROMPT_VERSION,
  };
}

/** Wilson score interval for k of n (95 %): how sure a win rate is from n games. */
function wilson(k: number, n: number): [number, number] {
  if (n === 0) return [0, 1];
  const z = 1.96;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [(c - m) / d, (c + m) / d];
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const jobs = sizes.flatMap((players) =>
    Array.from({ length: games }, (_, g) => ({ players, seed: seed0 + players * 100 + g })),
  );
  // --resume: games already in games.jsonl under this label are kept, not replayed —
  // except one a timeout stand-in played (the provider stalled, not the bot).
  const lines: GameLine[] = [];
  if (args.includes("--resume") && existsSync(resolve(OUT_DIR, "games.jsonl"))) {
    const kept = new Map<string, GameLine>();
    for (const row of readFileSync(resolve(OUT_DIR, "games.jsonl"), "utf8").split("\n")) {
      if (!row.trim()) continue;
      const l = JSON.parse(row) as GameLine;
      if (l.label === label && l.reasons.timeout === 0) kept.set(`${l.players}:${l.seed}`, l);
    }
    const todo = jobs.filter((j) => !kept.has(`${j.players}:${j.seed}`));
    for (const j of jobs) {
      const l = kept.get(`${j.players}:${j.seed}`);
      if (l) lines.push(l);
    }
    console.log(`resume: ${lines.length} kept, ${todo.length} to play`);
    jobs.splice(0, jobs.length, ...todo);
  }
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, parallel) }, async () => {
      while (next < jobs.length) {
        const job = jobs[next++];
        if (!job) break;
        const line = await playOne(job.players, job.seed);
        lines.push(line);
        appendFileSync(
          resolve(OUT_DIR, "games.jsonl"),
          `${JSON.stringify({ ...line, git: GIT })}\n`,
        );
        const death = line.demonDeath
          ? `Demon died day ${line.demonDeath.day} (${line.demonDeath.cause}, ${Math.round(line.demonDeath.msIntoDay / 1000)} s in)`
          : "Demon lived";
        console.log(
          `${job.players}p seed ${job.seed}: ${line.winner ?? "unfinished"} (${line.reason}) in ${line.days} days · ${death} · evil↔evil whispers ${line.evilPairWhispers}/${line.whispers} · ${line.decisions} decisions, ${line.standIns} stand-in (timeout ${line.reasons.timeout}, error ${line.reasons.error}, refused ${line.reasons.refused}) · $${line.costUsd.toFixed(3)} · ${line.meanMs} ms/call`,
        );
      }
    }),
  );
  const done = lines.filter((l) => l.winner);
  const good = done.filter((l) => l.winner === "good").length;
  const decisions = lines.reduce((s, l) => s + l.decisions, 0);
  const standIns = lines.reduce((s, l) => s + l.standIns, 0);
  const cost = lines.reduce((s, l) => s + l.costUsd, 0);
  const [lo, hi] = wilson(good, done.length);
  const pct = (k: number, n: number) => {
    const [a, b] = wilson(k, n);
    return `${k}/${n} (${n ? Math.round((100 * k) / n) : 0} %, 95 % CI ${Math.round(100 * a)}–${Math.round(100 * b)} %)`;
  };
  const day1 = lines.filter((l) => l.demonDeath && l.demonDeath.day <= 1).length;
  const day2 = lines.filter((l) => l.demonDeath && l.demonDeath.day <= 2).length;
  const shot = lines.filter((l) => l.demonDeath?.cause === "slayer").length;
  const whispers = lines.reduce((s, l) => s + l.whispers, 0);
  const evilPair = lines.reduce((s, l) => s + l.evilPairWhispers, 0);
  console.log(
    `\n${label} [${arm}, ${BOTC_PROMPT_VERSION}]: Demon dead by the end of day 1 ${pct(day1, lines.length)} · by day 2 ${pct(day2, lines.length)} · shot by a Slayer ${shot} · evil↔evil whispers ${evilPair}/${whispers}`,
  );
  console.log(
    `${label}: ${done.length}/${lines.length} finished · good won ${good}/${done.length} (${done.length ? Math.round((100 * good) / done.length) : 0} %, 95 % CI ${Math.round(100 * lo)}–${Math.round(100 * hi)} %) · Demon executed in ${lines.filter((l) => l.demonExecuted).length} · stand-in answers ${decisions ? ((100 * standIns) / decisions).toFixed(1) : 0} % · $${cost.toFixed(2)} total, $${(cost / Math.max(1, lines.length)).toFixed(2)}/game`,
  );
}

await main();
