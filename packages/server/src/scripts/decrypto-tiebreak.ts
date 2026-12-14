// Keyword-tiebreak bench: frozen end-of-game tables from the whole-game bench
// (the rival's real clues, column by column), each named by every arm's
// `nameKeywords`; scored by the rulebook's own matcher (`keywordsNamed`). A
// level game — 35 % of AI-v-AI games on 2026-11-22/23 — is decided here.
// BILLS the model (one call a state for the default, up to four for kwjudge).
//
//   cd packages/server
//   pnpm exec tsx src/scripts/decrypto-tiebreak.ts --freeze=v1                         # free
//   DECRYPTO_BENCH_VARIANTS=1 pnpm exec tsx src/scripts/decrypto-tiebreak.ts --yes \
//     --set=v1 --split=tune --arms=decrypto-expert,decrypto-expert:kwjudge --label=k1
//   pnpm exec tsx src/scripts/decrypto-tiebreak.ts --table --base=k1:decrypto-expert --vs=k1:decrypto-expert:kwjudge
//
// Rows append to research/decrypto/data/tiebreak.jsonl (resumable by label;
// a label + arm refuses another config; a failed call is a void row).

import "../env.ts";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import type { NameKeywordsInput, RevealedClue } from "@boardgames/core/games/decrypto/ai/agent";
import { keywordsNamed } from "@boardgames/core/games/decrypto/rules";
import type { Digit } from "@boardgames/core/games/decrypto/types";
import { researchData } from "@boardgames/core/lib/research";
import { nameKeywords } from "../games/decrypto-agent.ts";
import { aiSpendTotals } from "../lib/ai";
import { pairedT, signTest, sprt } from "./bench-stats.ts";
import { isVoidGame, parseArms, playedAs, readGames, runMeta } from "./decrypto-bench-lib.ts";

const ROWS = researchData("decrypto", "tiebreak.jsonl");
const args = process.argv.slice(2);
const flag = (name: string) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
};

export interface TiebreakState {
  /** `${label}-${seed}-${white}-${team}`: the naming team's view of one finished game. */
  id: string;
  /** The same game seen by the other team (both exist for every game). */
  game: string;
  split: "tune" | "holdout";
  /** The game ended level: the tiebreak really decided it. */
  level: boolean;
  rounds: number;
  /** The keywords to name (the RIVAL's) — never shown to an arm. */
  answer: string[];
  rivalRevealedClues: RevealedClue[];
}
interface StateSet {
  version: string;
  createdAt: string;
  note: string;
  states: TiebreakState[];
}

const setPath = (v: string) => researchData("decrypto", `tiebreak-states-${v}.json`);

/** Every non-void game, both teams: the rival's whole revealed clue table at the end. */
export function eligibleStates(): TiebreakState[] {
  const out: TiebreakState[] = [];
  const seen = new Set<string>();
  for (const g of readGames()) {
    if (isVoidGame(g) || !g.transcript || !g.keywords?.[0] || !g.keywords[1]) continue;
    const game = `${g.label}-${g.seed}-${g.white ?? "?"}`;
    // The game's hash decides the split, so both teams of a game land together.
    const h = Number.parseInt(createHash("sha256").update(game).digest("hex").slice(0, 8), 16);
    for (const team of [0, 1] as const) {
      const id = `${game}-${team}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const rival = (1 - team) as 0 | 1;
      const rivalRevealedClues = g.transcript
        .filter((t) => t.team === rival && t.clues)
        .flatMap((t) =>
          (t.clues ?? []).map((clue, i) => ({
            round: t.round,
            clue,
            digit: Number(t.code[i]) as Digit,
          })),
        );
      out.push({
        id,
        game,
        split: h / 0xffffffff < 0.25 ? "holdout" : "tune",
        level: g.reason === "shared",
        rounds: g.rounds ?? Math.max(...g.transcript.map((t) => t.round)),
        answer: g.keywords[rival] as string[],
        rivalRevealedClues,
      });
    }
  }
  return out;
}

function freeze(version: string): void {
  const path = setPath(version);
  if (existsSync(path)) throw new Error(`${path} exists: a frozen set is never rewritten`);
  const states = eligibleStates();
  const set: StateSet = {
    version,
    createdAt: new Date().toISOString(),
    note: `${states.length} states (both teams of every non-void bench game); no column reads (the 11-22/23 games kept no notes)`,
    states,
  };
  writeFileSync(path, `${JSON.stringify(set, null, 1)}\n`);
  const count = (f: (s: TiebreakState) => boolean) => states.filter(f).length;
  console.log(
    `froze ${version}: ${states.length} states; tune ${count((s) => s.split === "tune")} (level ${count((s) => s.split === "tune" && s.level)}), holdout ${count((s) => s.split === "holdout")} (level ${count((s) => s.split === "holdout" && s.level)})`,
  );
}

interface Row {
  label: string;
  state: string;
  game: string;
  arm: string;
  hash?: string;
  split: string;
  level: boolean;
  named: string[];
  correct: number;
  void?: boolean;
}

function readRows(): Row[] {
  if (!existsSync(ROWS)) return [];
  return readFileSync(ROWS, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Row);
}

async function run(): Promise<void> {
  if (!args.includes("--yes")) {
    console.error("This bills the model. Re-run with --yes.");
    process.exit(1);
  }
  const version = flag("set") ?? "v1";
  const split = flag("split") ?? "tune";
  const label = flag("label");
  if (!label) throw new Error("--label is required");
  const parallel = Number(flag("parallel") ?? 12);
  const set = JSON.parse(readFileSync(setPath(version), "utf8")) as StateSet;
  const list = set.states
    .filter((s) => split === "all" || s.split === split)
    .slice(0, Number(flag("states") ?? Number.POSITIVE_INFINITY));
  const arms = parseArms((flag("arms") ?? "decrypto-expert").split(","), { set: version });
  const meta = runMeta();
  const done = new Set<string>();
  for (const r of readRows()) {
    if (r.label !== label || r.void) continue;
    const arm = arms.find((a) => a.name === r.arm);
    if (!arm) continue;
    if (r.hash !== arm.hash)
      throw new Error(`label ${label} already has ${arm.name} rows of config ${r.hash}`);
    done.add(`${arm.name}|${r.state}`);
  }
  const queue = list.flatMap((s) =>
    arms.filter((a) => !done.has(`${a.name}|${s.id}`)).map((arm) => ({ s, arm })),
  );
  console.log(
    `${label}: set ${version} (${split}) ${list.length} states × ${arms.length} arms — ${queue.length} to name (${done.size} done)\n` +
      arms.map((a) => `  ${a.name} = ${a.hash}`).join("\n"),
  );
  const totals = new Map<string, { n: number; correct: number; failed: number }>();
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const { s, arm } = job;
        const t = totals.get(arm.name) ?? { n: 0, correct: 0, failed: 0 };
        totals.set(arm.name, t);
        const base = {
          v: 2,
          label,
          set: version,
          split: s.split,
          state: s.id,
          game: s.game,
          level: s.level,
          rounds: s.rounds,
          variant: playedAs(arm.name),
          arm: arm.name,
          hash: arm.hash,
          meta,
        };
        const input: NameKeywordsInput = {
          model: arm.tier,
          rivalRevealedClues: s.rivalRevealedClues,
          columnReads: [null, null, null, null],
        };
        const started = Date.now();
        try {
          const named = await nameKeywords(input);
          const correct = keywordsNamed(named, s.answer);
          t.n++;
          t.correct += correct;
          appendFileSync(
            ROWS,
            `${JSON.stringify({ ...base, named, answer: s.answer, correct, ms: Date.now() - started })}\n`,
          );
        } catch (err) {
          t.failed++;
          appendFileSync(
            ROWS,
            `${JSON.stringify({ ...base, named: [], correct: 0, void: true, error: String(err).slice(0, 200) })}\n`,
          );
          console.error(`state ${s.id} ${arm.name} failed:`, String(err).slice(0, 200));
        }
      }
    }),
  );
  console.log(`\n${label}`);
  for (const [name, t] of totals)
    console.log(
      `  ${name}: n ${t.n}, named ${t.correct}/${4 * t.n} (${((100 * t.correct) / Math.max(1, 4 * t.n)).toFixed(1)}%), failed ${t.failed}`,
    );
  console.log("  spend:", JSON.stringify(aiSpendTotals().decrypto ?? {}));
}

/**
 * Paired by state: keywords named right per state, then the game-level read —
 * for each level game, the vs arm naming for one team against the base arm for
 * the other, both ways round: how often the vs arm takes the tiebreak.
 */
function table(): void {
  const spec = (s: string | undefined) => {
    if (!s?.includes(":")) throw new Error("--base / --vs take label:arm");
    const at = s.indexOf(":");
    return { label: s.slice(0, at), arm: s.slice(at + 1) };
  };
  const base = spec(flag("base"));
  const vs = spec(flag("vs"));
  const split = flag("split");
  const rows = readRows().filter((r) => !r.void && (!split || r.split === split));
  const pick = (s: { label: string; arm: string }) => {
    const mine = rows.filter((r) => r.label === s.label && r.arm === s.arm);
    if (mine.length === 0) throw new Error(`no rows for ${s.label}:${s.arm}`);
    const hashes = new Set(mine.map((r) => r.hash ?? "unrecorded"));
    if (hashes.size > 1) console.warn(`  ⚠ ${s.label}:${s.arm}: configs ${[...hashes].join(", ")}`);
    return new Map(mine.map((r) => [r.state, r]));
  };
  const a = pick(base);
  const b = pick(vs);
  const common = [...a.keys()].filter((k) => b.has(k));
  if (common.length === 0) throw new Error("no shared states");
  const diffs: number[] = [];
  let better = 0;
  let worse = 0;
  let sumA = 0;
  let sumB = 0;
  let fourA = 0;
  let fourB = 0;
  for (const id of common) {
    const x = a.get(id) as Row;
    const y = b.get(id) as Row;
    diffs.push(y.correct - x.correct);
    if (y.correct > x.correct) better++;
    if (y.correct < x.correct) worse++;
    sumA += x.correct;
    sumB += y.correct;
    if (x.correct === 4) fourA++;
    if (y.correct === 4) fourB++;
  }
  const n = common.length;
  const t = pairedT(diffs);
  const pct = (k: number, d: number) => `${((100 * k) / Math.max(1, d)).toFixed(1)}%`;
  console.log(
    `${base.label}:${base.arm}  v  ${vs.label}:${vs.arm}${split ? `  split ${split}` : ""}`,
  );
  console.log(
    `  states ${n}: named ${pct(sumA, 4 * n)} → ${pct(sumB, 4 * n)}  (Δ ${t.mean.toFixed(3)} ± ${t.se.toFixed(3)} keywords a state, t ${t.t.toFixed(2)})`,
  );
  console.log(
    `  states better ${better} / worse ${worse}: sign p ${signTest(better, worse).toFixed(4)}, SPRT ${sprt(better, worse).decision}; all four ${pct(fourA, n)} → ${pct(fourB, n)}`,
  );
  // Tiebreaks: the vs arm on one team's state against the base arm on the other's.
  const byGame = new Map<string, string[]>();
  for (const id of common) {
    const g = (a.get(id) as Row).game;
    byGame.set(g, [...(byGame.get(g) ?? []), id]);
  }
  let wins = 0;
  let losses = 0;
  let ties = 0;
  let levelGames = 0;
  for (const ids of byGame.values()) {
    const [s0, s1] = ids;
    if (!s0 || !s1 || !(a.get(s0) as Row).level) continue;
    levelGames++;
    for (const [mine, theirs] of [
      [s0, s1],
      [s1, s0],
    ] as const) {
      const m = (b.get(mine) as Row).correct;
      const o = (a.get(theirs) as Row).correct;
      if (m > o) wins++;
      else if (m < o) losses++;
      else ties++;
    }
  }
  if (levelGames > 0)
    console.log(
      `  level games ${levelGames}: ${vs.arm} v ${base.arm} in the tiebreak — won ${wins}, lost ${losses}, still shared ${ties} (sign p ${signTest(wins, losses).toFixed(4)})`,
    );
}

const frozen = flag("freeze");
if (frozen) freeze(frozen);
else if (args.includes("--table")) table();
else await run();
process.exit(0);
