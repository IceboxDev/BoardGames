// Whole-game bench for The Resistance's LLM operatives: an all-AI table plays
// through the machine with the server's agent, talk included (with no person
// at the table every discussion gets its floor lines on its own). BILLS the
// model on every decision.
//
//   cd packages/server
//   pnpm exec tsx src/scripts/resistance-bench.ts --yes --tier=res-operative --players=5,7,10 --games=4
//
// Flags: --tier (one for the whole table), --players (comma list), --games (per size),
// --seed0, --parallel (games at once, default 2), --label, --modules (comma list of
// module ids, e.g. `plot,trapper,assassin` — `plot` = The Plot Thickens), --arm (the
// tuning: `teamTalk:3,missionTalk:2,solver:facts,temper:on`;
// `solver:odds,temper:off` is prompt res-1), --language=de.
// Seeds are seed0 + players·100 + game, so two arms with one --seed0 play the same deals.
// Reports the Resistance's win rate with its 95 % Wilson interval, the win reasons, how often
// votes split and how often the Resistance seats split among themselves (they hold nearly the
// same evidence: 0 % = a hivemind), stand-in answers and why, lines said per game, cost and time. A rate means little under ~30 games
// a size: the interval says how little.
// Per-game rows append to research/the-resistance/data/games.jsonl, and each game's table
// talk and history to research/the-resistance/data/<label>/<seed>.txt for reading.

import "../env.ts";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { aiCostOf, aiRecordOf } from "@boardgames/core/games/the-resistance/ai/brain";
import { historyOf } from "@boardgames/core/games/the-resistance/ai/brief";
import { temperamentsOf } from "@boardgames/core/games/the-resistance/ai/temperament";
import { isResistanceTier, parseTuning } from "@boardgames/core/games/the-resistance/ai/types";
import { CHARACTERS } from "@boardgames/core/games/the-resistance/characters";
import { resistanceSpec, withResistanceAgent } from "@boardgames/core/games/the-resistance/machine";
import { ResistanceConfigSchema } from "@boardgames/core/games/the-resistance/manifest";
import { buildPlayerView } from "@boardgames/core/games/the-resistance/player-view";
import type { ResistanceRecord } from "@boardgames/core/games/the-resistance/record";
import { gitStamp, researchData } from "@boardgames/core/lib/research";
import { createActor } from "xstate";
import { llmResistanceAgent, standInSummary } from "../games/resistance-agent.ts";
import { RESISTANCE_PROMPT_VERSION } from "../games/resistance-prompts.ts";
import { aiAvailable } from "../lib/ai";

const GIT = gitStamp();
const OUT_DIR = researchData("the-resistance");
const args = process.argv.slice(2);
const flag = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const tier = flag("tier") ?? "res-operative";
const sizes = (flag("players") ?? "7").split(",").map(Number);
const games = Number(flag("games") ?? 1);
const seed0 = Number(flag("seed0") ?? 7001);
const parallel = Number(flag("parallel") ?? 2);
const label = flag("label") ?? `${tier}-${Date.now()}`;
const language = flag("language") === "de" ? "de" : "en";
const tuning = parseTuning(flag("arm") ?? "");
const moduleList = (flag("modules") ?? "").split(",").filter(Boolean);
const GAME_TIMEOUT_MS = 45 * 60_000;

function configFor(): ReturnType<typeof ResistanceConfigSchema.parse> {
  const modules: Record<string, unknown> = {};
  for (const m of moduleList) {
    if (m === "plot") continue;
    if (m === "trapper" || m === "sergeant" || m === "inquisitor") modules[m] = true;
    else if (m === "assassin") modules[m] = {};
    else if (m === "defector") modules[m] = {};
    else if (m === "rogue" || m === "reverser") modules[m] = {};
    else if (m === "hunter") modules[m] = {};
    else throw new Error(`unknown module ${m}`);
  }
  return ResistanceConfigSchema.parse({
    plotCards: moduleList.includes("plot"),
    modules,
    language,
    liveSolver: false,
  });
}

/** Wilson 95 % interval for k of n. */
function wilson(k: number, n: number): [number, number] {
  if (n === 0) return [0, 1];
  const z = 1.96;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const r = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [(c - r) / d, (c + r) / d];
}

interface Row {
  label: string;
  seed: number;
  players: number;
  tier: string;
  modules: string[];
  arm: string;
  winner: string | null;
  winReason: string | null;
  lines: number;
  /** Teams voted on; those not unanimous; those the Resistance seats alone split over. */
  votes: number;
  split: number;
  resSplit: number;
  calls: number;
  usd: number;
  standIns: string;
  ms: number;
  timedOut: boolean;
  prompt: string;
  git: string;
}

/** How often the table, and the Resistance seats alone, disagreed on a team. */
function splits(record: ResistanceRecord | undefined) {
  const teams = (record?.rounds ?? [])
    .flatMap((r) => r.proposals)
    .flatMap((p) => (p.votes?.every((v) => v !== null) ? [p.votes] : []));
  const differ = (v: readonly unknown[]) => new Set(v).size > 1;
  return {
    votes: teams.length,
    split: teams.filter(differ).length,
    resSplit: teams.filter((v) => differ(v.filter((_, s) => record?.roles?.[s] === "resistance")))
      .length,
  };
}

async function playOne(players: number, game: number): Promise<Row> {
  const seed = seed0 + players * 100 + game;
  const t0 = Date.now();
  const actor = createActor(withResistanceAgent(llmResistanceAgent, { budgetUsd: 20 })).start();
  actor.send({
    ...resistanceSpec.buildStart({
      seats: Array.from({ length: players }, () => ({ kind: "ai" as const, strategy: tier })),
      config: configFor(),
      seed,
    }),
    tuning,
  } as Parameters<typeof actor.send>[0]);
  const timedOut = await new Promise<boolean>((done) => {
    const timer = setTimeout(() => done(true), GAME_TIMEOUT_MS);
    const sub = actor.subscribe((s) => {
      if (s.matches("gameOver")) {
        clearTimeout(timer);
        sub.unsubscribe();
        done(false);
      }
    });
  });
  const ctx = actor.getSnapshot().context;
  actor.stop();
  const gs = ctx.gameState;
  const record = gs?.record;
  const cost = aiCostOf(ctx.memory);
  const ai = aiRecordOf(ctx.memory);
  const row: Row = {
    label,
    seed,
    players,
    tier,
    modules: moduleList,
    arm: `teamTalk:${tuning.teamTalk},missionTalk:${tuning.missionTalk},solver:${tuning.solver},temper:${tuning.temper}`,
    winner: record?.winner ?? null,
    winReason: record?.winReason ?? null,
    lines: record?.talk?.length ?? 0,
    ...splits(record),
    calls: cost.calls,
    usd: Number(cost.usd.toFixed(4)),
    standIns: standInSummary(ai),
    ms: Date.now() - t0,
    timedOut,
    prompt: RESISTANCE_PROMPT_VERSION,
    git: GIT,
  };
  appendFileSync(resolve(OUT_DIR, "games.jsonl"), `${JSON.stringify(row)}\n`);
  if (gs && record) {
    const names = record.names ?? [];
    const tempers = tuning.temper === "on" ? temperamentsOf(players, seed) : [];
    const view = buildPlayerView(gs, -1, false);
    const who = (s: number) => names[s] ?? `P${s + 1}`;
    const text = [
      `# ${label} · seed ${seed} · ${players}p · ${tier} · ${record.winner ?? "?"} (${record.winReason ?? "?"})`,
      "",
      "## Characters",
      ...gs.characters.map((c, s) => {
        const t = tempers[s];
        const temper = t ? ` · ${t.trust}, ${t.voice}, reads ${t.weighs}, ${t.loyalty}` : "";
        return `- ${who(s)}: ${CHARACTERS[c].label} (${record.roles[s]})${temper}`;
      }),
      "",
      "## History",
      ...historyOf(view),
      "",
      "## Talk",
      ...(record.talk ?? []).map((t) => `${who(t.seat)}: ${t.text}`),
      "",
      "## Notebooks",
      ...Object.entries(ai.minds).map(([s, m]) => `### ${who(Number(s))}\n${m.notes}`),
    ].join("\n");
    mkdirSync(resolve(OUT_DIR, label), { recursive: true });
    writeFileSync(resolve(OUT_DIR, label, `${players}p-${seed}.txt`), text);
  }
  console.log(
    `${players}p seed ${seed}: ${row.winner ?? "?"} (${row.winReason ?? "?"}) · ${row.lines} lines · ${row.calls} calls · $${row.usd} · ${Math.round(row.ms / 1000)} s${timedOut ? " · TIMED OUT" : ""} · ${row.standIns}`,
  );
  return row;
}

function share(rows: readonly Row[], key: "split" | "resSplit"): string {
  const votes = rows.reduce((a, r) => a + r.votes, 0);
  const k = rows.reduce((a, r) => a + r[key], 0);
  return `${k}/${votes} = ${((100 * k) / Math.max(1, votes)).toFixed(0)} %`;
}

async function main() {
  if (!args.includes("--yes")) {
    console.error("This bills the model on every decision: pass --yes.");
    process.exit(1);
  }
  if (!isResistanceTier(tier)) throw new Error(`unknown tier ${tier}`);
  if (!aiAvailable()) throw new Error("no AI provider key: every seat would be the stand-in");
  configFor();
  mkdirSync(OUT_DIR, { recursive: true });
  const jobs = sizes.flatMap((p) => Array.from({ length: games }, (_, g) => [p, g] as const));
  const rows: Row[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, parallel) }, async () => {
      while (next < jobs.length) {
        const job = jobs[next++];
        if (job) rows.push(await playOne(job[0], job[1]));
      }
    }),
  );
  for (const p of sizes) {
    const mine = rows.filter((r) => r.players === p && !r.timedOut);
    const res = mine.filter((r) => r.winner === "resistance").length;
    const [lo, hi] = wilson(res, mine.length);
    const reasons = new Map<string, number>();
    for (const r of mine)
      reasons.set(r.winReason ?? "?", (reasons.get(r.winReason ?? "?") ?? 0) + 1);
    const usd = mine.reduce((a, r) => a + r.usd, 0);
    console.log(
      `\n${p}p · ${mine.length} games · Resistance ${res}/${mine.length} = ${((100 * res) / Math.max(1, mine.length)).toFixed(0)} % [${(100 * lo).toFixed(0)}–${(100 * hi).toFixed(0)} %] · ${[...reasons].map(([k, v]) => `${k} ${v}`).join(", ")} · split votes ${share(mine, "split")}, among the Resistance ${share(mine, "resSplit")} · $${(usd / Math.max(1, mine.length)).toFixed(3)}/game · ${(mine.reduce((a, r) => a + r.lines, 0) / Math.max(1, mine.length)).toFixed(0)} lines/game`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
