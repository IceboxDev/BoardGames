// Leak bench for Decrypto encryptors: frozen mid-game positions from the
// whole-game bench (real keywords, the team's real clue history, the code it
// really drew next), each encrypted by every arm and judged by the SAME fixed
// judges — the teammate decodes once, the interceptors try (by default two
// Mastermind and two Analyst guesses, every judge on the default config, so
// the yardstick never moves with the arm). Paired by position, it sees what
// 16-game whole-game runs can't (a replica pair there differed by 27 points of
// leak, m3 v m4). BILLS the model.
//
//   cd packages/server
//   pnpm exec tsx src/scripts/decrypto-positions.ts --freeze=v1 --positions=120      # free
//   DECRYPTO_BENCH_VARIANTS=1 pnpm exec tsx src/scripts/decrypto-positions.ts --yes \
//     --set=v1 --split=tune --arms=decrypto-expert,decrypto-expert:cal --label=l1
//   pnpm exec tsx src/scripts/decrypto-positions.ts --table --base=l1:decrypto-expert --vs=l1:decrypto-expert:cal
//
// Rows append to research/decrypto/data/positions.jsonl (resumable by label;
// a label + arm refuses another config). The search's trace (its estimates,
// refine, play-outs) rides along for calibration.

import "../env.ts";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import type { EncryptInput, GuessInput } from "@boardgames/core/games/decrypto/ai/agent";
import { normalizeClue } from "@boardgames/core/games/decrypto/rules";
import type { Code, Digit } from "@boardgames/core/games/decrypto/types";
import { researchData } from "@boardgames/core/lib/research";
import { guessAsNoted, openAiDecryptoAgent } from "../games/decrypto-agent.ts";
import { mastermindTraceFor } from "../games/decrypto-mastermind.ts";
import { aiSpendTotals } from "../lib/ai";
import { pairedT, signTest, sprt } from "./bench-stats.ts";
import {
  type BenchTx,
  isVoidGame,
  type JudgeRead,
  parseArms,
  playedAs,
  readGames,
  runMeta,
  softLeak,
  trueCodeChance,
} from "./decrypto-bench-lib.ts";

const ROWS = researchData("decrypto", "positions.jsonl");
const args = process.argv.slice(2);
const flag = (name: string) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
};

/** The fixed yardstick: who decodes and who intercepts every arm's clues. */
const DECODER = "decrypto-expert";
const DEFAULT_JUDGES = ["decrypto-expert", "decrypto-expert", "decrypto-hard", "decrypto-hard"];

interface Position {
  id: string;
  split: "tune" | "holdout";
  input: EncryptInput;
}
interface PositionSet {
  version: string;
  createdAt: string;
  note: string;
  positions: Position[];
}

const setPath = (v: string) => researchData("decrypto", `leak-positions-${v}.json`);

/** Rounds 2–4 of non-void games: the team's history so far and the code it really drew next. */
function eligible(): Position[] {
  const out: Position[] = [];
  const seen = new Set<string>();
  for (const g of readGames()) {
    if (isVoidGame(g) || !g.transcript || !g.keywords?.[0] || !g.keywords[1]) continue;
    const transcript = g.transcript;
    for (const team of [0, 1] as const) {
      for (const round of [2, 3, 4]) {
        const id = `${g.label}-${g.seed}-${team}-${round}`;
        if (seen.has(id)) continue;
        const tx = transcript.find((t) => t.team === team && t.round === round);
        const before = transcript.filter((t) => t.team === team && t.round < round);
        if (!tx || before.length !== round - 1 || before.some((t) => !t.clues)) continue;
        seen.add(id);
        const tableOf = (rows: BenchTx[]) =>
          rows.flatMap((t) =>
            (t.clues ?? []).map((clue, i) => ({
              round: t.round,
              clue,
              digit: Number(t.code[i]) as Digit,
            })),
          );
        const opp = transcript.filter((t) => t.team !== team && t.round < round);
        const tokens = { interceptions: 0, miscommunications: 0 };
        const oppTokens = { interceptions: 0, miscommunications: 0 };
        for (const t of before) {
          if (t.decode !== t.code) tokens.miscommunications++;
          if (t.intercept === t.code) oppTokens.interceptions++;
        }
        for (const t of opp) {
          if (t.decode !== t.code) oppTokens.miscommunications++;
          if (t.intercept === t.code) tokens.interceptions++;
        }
        const h = Number.parseInt(createHash("sha256").update(id).digest("hex").slice(0, 8), 16);
        out.push({
          id,
          split: h / 0xffffffff < 0.25 ? "holdout" : "tune",
          input: {
            model: "",
            keywords: g.keywords[team] as EncryptInput["keywords"],
            code: tx.code.split("").map(Number) as unknown as Code,
            round,
            ownRevealedClues: tableOf(before),
            oppRevealedClues: tableOf(opp),
            forbiddenClues: before.flatMap((t) => (t.clues ?? []).map(normalizeClue)),
            ownDecodeMistakes: [],
            tokens: { own: tokens, opp: oppTokens },
            variant: "standard",
            decoder: DECODER,
            interceptor: "decrypto-expert",
          },
        });
      }
    }
  }
  return out;
}

/**
 * `--freeze=<v> --from=<set> --contested=<label,label>`: the positions of an
 * existing set whose recorded rows (every arm of those labels) were neither
 * always intercepted nor never — the only ones that can tell two arms apart
 * (l1: 20 of 60 leaked 4/4 under every arm, 4 never leaked).
 */
function freezeContested(version: string, from: string, labels: string[]): void {
  const path = setPath(version);
  if (existsSync(path)) throw new Error(`${path} exists: a frozen set is never rewritten`);
  const source = JSON.parse(readFileSync(setPath(from), "utf8")) as PositionSet;
  const rows = readRows().filter((r) => !r.void && labels.includes(r.label));
  const tally = new Map<string, { hits: number; tries: number }>();
  for (const r of rows) {
    const t = tally.get(String(r.position)) ?? { hits: 0, tries: 0 };
    t.hits += r.intercepts;
    t.tries += r.tries;
    tally.set(String(r.position), t);
  }
  const positions = source.positions.filter((p) => {
    const t = tally.get(p.id);
    return t !== undefined && t.hits > 0 && t.hits < t.tries;
  });
  const screened = source.positions.filter((p) => tally.has(p.id)).length;
  const set: PositionSet = {
    version,
    createdAt: new Date().toISOString(),
    note: `${positions.length} contested of ${screened} screened in ${from} by ${labels.join(", ")} (mixed interception outcomes)`,
    positions,
  };
  writeFileSync(path, `${JSON.stringify(set, null, 1)}\n`);
  console.log(
    `froze ${version}: ${positions.length} contested of ${screened} screened; tune ${positions.filter((p) => p.split === "tune").length}, holdout ${positions.filter((p) => p.split === "holdout").length}`,
  );
}

function freeze(version: string): void {
  const path = setPath(version);
  if (existsSync(path)) throw new Error(`${path} exists: a frozen set is never rewritten`);
  const all = eligible();
  const count = Number(flag("positions") ?? 120);
  const step = all.length / Math.max(1, count);
  const positions = Array.from(
    { length: Math.min(count, all.length) },
    (_, k) => all[Math.floor(k * step)],
  ).filter((p): p is Position => p !== undefined);
  const set: PositionSet = {
    version,
    createdAt: new Date().toISOString(),
    note: `${positions.length} spread over ${all.length} eligible (rounds 2–4, non-void games)`,
    positions,
  };
  writeFileSync(path, `${JSON.stringify(set, null, 1)}\n`);
  const byRound = new Map<number, number>();
  for (const p of positions) byRound.set(p.input.round, (byRound.get(p.input.round) ?? 0) + 1);
  console.log(
    `froze ${version}: ${positions.length} positions; tune ${positions.filter((p) => p.split === "tune").length}, holdout ${positions.filter((p) => p.split === "holdout").length}; rounds ${[
      ...byRound,
    ]
      .sort()
      .map(([r, n]) => `${r}:${n}`)
      .join(" ")}`,
  );
}

function guessInput(p: EncryptInput, clues: [string, string, string], decode: boolean): GuessInput {
  return {
    model: "",
    purpose: decode ? "decode" : "intercept",
    keywords: decode ? p.keywords : null,
    currentClues: clues,
    targetRevealedClues: p.ownRevealedClues,
    pastDecodeMistakes: [],
    round: p.round,
  };
}

const same = (a: readonly number[], b: readonly number[]) => a.every((d, i) => d === b[i]);

interface Row {
  v?: number;
  label: string;
  position: number | string;
  variant: string;
  arm?: string;
  hash?: string;
  split?: string;
  round: number;
  decoded: number;
  intercepts: number;
  tries: number;
  soft?: number | null;
  judgeReads?: JudgeRead[];
  void?: boolean;
}

function readRows(): Row[] {
  if (!existsSync(ROWS)) return [];
  return readFileSync(ROWS, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Row);
}
const armOf = (r: Row) => r.arm ?? r.variant;

async function run(): Promise<void> {
  if (!args.includes("--yes")) {
    console.error("This bills the model. Re-run with --yes.");
    process.exit(1);
  }
  const version = flag("set") ?? "v1";
  const split = flag("split") ?? "tune";
  const label = flag("label");
  if (!label) throw new Error("--label is required");
  const parallel = Number(flag("parallel") ?? 4);
  const judges = (flag("judges") ?? DEFAULT_JUDGES.join(",")).split(",");
  const set = JSON.parse(readFileSync(setPath(version), "utf8")) as PositionSet;
  const list = set.positions
    .filter((p) => split === "all" || p.split === split)
    .slice(0, Number(flag("positions") ?? Number.POSITIVE_INFINITY));
  const arms = parseArms((flag("arms") ?? "decrypto-expert").split(","), {
    set: version,
    judges,
    decoder: DECODER,
  });
  const meta = runMeta();
  const done = new Set<string>();
  for (const r of readRows()) {
    if (r.label !== label || r.void) continue;
    const arm = arms.find((a) => a.name === armOf(r));
    if (!arm) continue;
    if (r.hash !== arm.hash)
      throw new Error(
        `label ${label} already has ${arm.name} rows of config ${r.hash ?? "unrecorded"} (now ${arm.hash})`,
      );
    done.add(`${arm.name}|${r.position}`);
  }
  const queue = list.flatMap((p) =>
    arms.filter((a) => !done.has(`${a.name}|${p.id}`)).map((arm) => ({ p, arm })),
  );
  console.log(
    `${label}: set ${version} (${split}) ${list.length} positions × ${arms.length} arms — ${queue.length} to play (${done.size} done); judges ${judges.join(", ")}\n` +
      arms.map((a) => `  ${a.name} = ${a.hash}`).join("\n"),
  );
  const totals = new Map<
    string,
    { decoded: number; intercepts: number; tries: number; n: number; failed: number }
  >();
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const { p, arm } = job;
        const input: EncryptInput = { ...p.input, model: arm.tier };
        const t = totals.get(arm.name) ?? { decoded: 0, intercepts: 0, tries: 0, n: 0, failed: 0 };
        totals.set(arm.name, t);
        const base = {
          v: 2,
          label,
          set: version,
          split: p.split,
          position: p.id,
          variant: playedAs(arm.name),
          arm: arm.name,
          hash: arm.hash,
          round: input.round,
          keywords: input.keywords,
          code: input.code.join(""),
          meta,
        };
        const started = Date.now();
        try {
          const { clues, note } = await openAiDecryptoAgent.encrypt(input);
          if (note.standIn) throw new Error("the encrypt fell back to the stand-in");
          const trace = mastermindTraceFor(clues);
          const [dec, ...ints] = await Promise.all([
            guessAsNoted(DECODER, guessInput(input, clues, true)),
            ...judges.map((j) => guessAsNoted(j, guessInput(input, clues, false))),
          ]);
          const reads: JudgeRead[] = ints.map((g, k) => ({
            tier: judges[k] as string,
            guess: g.code.join(""),
            hit: same(g.code, input.code),
            p: trueCodeChance(g.note, input.code),
          }));
          const s = {
            decoded: same(dec.code, input.code) ? 1 : 0,
            intercepts: reads.filter((r) => r.hit).length,
            tries: reads.length,
            judgeReads: reads,
            soft: softLeak(reads),
          };
          t.decoded += s.decoded;
          t.intercepts += s.intercepts;
          t.tries += s.tries;
          t.n++;
          appendFileSync(
            ROWS,
            `${JSON.stringify({
              ...base,
              clues,
              ...s,
              searched: trace !== undefined,
              estimate: trace
                ? {
                    firstTop: trace.firstTop,
                    picked: { decode: trace.picked.decode, intercept: trace.picked.intercept },
                    refined: trace.refined,
                    candidates: trace.candidates,
                  }
                : null,
              ms: Date.now() - started,
            })}\n`,
          );
        } catch (err) {
          t.failed++;
          appendFileSync(
            ROWS,
            `${JSON.stringify({ ...base, decoded: 0, intercepts: 0, tries: 0, void: true, error: String(err).slice(0, 200) })}\n`,
          );
          console.error(`position ${p.id} ${arm.name} failed:`, String(err).slice(0, 200));
        }
      }
    }),
  );
  console.log(`\n${label}`);
  for (const [v, t] of totals) {
    console.log(
      `  ${v}: n ${t.n}, decoded ${t.decoded}/${t.n} (${Math.round((100 * t.decoded) / Math.max(1, t.n))}%), intercepted ${t.intercepts}/${t.tries} (${Math.round((100 * t.intercepts) / Math.max(1, t.tries))}%), failed ${t.failed}`,
    );
  }
  console.log("  spend:", JSON.stringify(aiSpendTotals().decrypto ?? {}));
}

function table(): void {
  const spec = (s: string | undefined) => {
    if (!s?.includes(":")) throw new Error("--base / --vs take label:arm");
    const at = s.indexOf(":");
    return { label: s.slice(0, at), arm: s.slice(at + 1) };
  };
  const base = spec(flag("base"));
  const vs = spec(flag("vs"));
  const split = flag("split");
  // `--only=<set>`: just the positions of that set (e.g. the contested ones).
  const only = flag("only");
  const keep = only
    ? new Set(
        (JSON.parse(readFileSync(setPath(only), "utf8")) as PositionSet).positions.map((p) => p.id),
      )
    : null;
  const rows = readRows().filter(
    (r) => !r.void && (!split || r.split === split) && (!keep || keep.has(String(r.position))),
  );
  const pick = (s: { label: string; arm: string }) => {
    const mine = rows.filter((r) => r.label === s.label && armOf(r) === s.arm);
    if (mine.length === 0) throw new Error(`no rows for ${s.label}:${s.arm}`);
    const hashes = new Set(mine.map((r) => r.hash ?? "unrecorded"));
    if (hashes.size > 1 || hashes.has("unrecorded"))
      console.warn(`  ⚠ ${s.label}:${s.arm}: configs ${[...hashes].join(", ")}`);
    return new Map(mine.map((r) => [String(r.position), r]));
  };
  const a = pick(base);
  const b = pick(vs);
  const common = [...a.keys()].filter((k) => b.has(k));
  if (common.length === 0) throw new Error("no shared positions");
  const leakDiffs: number[] = [];
  let fewer = 0;
  let more = 0;
  let decA = 0;
  let decB = 0;
  let intA = 0;
  let intB = 0;
  let triesA = 0;
  let triesB = 0;
  for (const id of common) {
    const x = a.get(id) as Row;
    const y = b.get(id) as Row;
    const lx = x.intercepts / Math.max(1, x.tries);
    const ly = y.intercepts / Math.max(1, y.tries);
    leakDiffs.push(ly - lx);
    if (ly < lx) fewer++;
    if (ly > lx) more++;
    decA += x.decoded;
    decB += y.decoded;
    intA += x.intercepts;
    intB += y.intercepts;
    triesA += x.tries;
    triesB += y.tries;
  }
  const n = common.length;
  const pct = (k: number, d: number) => `${((100 * k) / Math.max(1, d)).toFixed(1)}%`;
  const t = pairedT(leakDiffs);
  console.log(
    `${base.label}:${base.arm}  v  ${vs.label}:${vs.arm}${split ? `  split ${split}` : ""}`,
  );
  console.log(`  positions ${n}`);
  console.log(
    `  leak ${pct(intA, triesA)} → ${pct(intB, triesB)}  (Δ ${(100 * t.mean).toFixed(1)} ± ${(100 * t.se).toFixed(1)} points, t ${t.t.toFixed(2)})`,
  );
  console.log(
    `  positions leaking less ${fewer} / more ${more}: sign p ${signTest(fewer, more).toFixed(4)}, SPRT ${sprt(fewer, more).decision}`,
  );
  console.log(`  decoded ${pct(decA, n)} → ${pct(decB, n)}`);
  // The soft leak (each judge's chance of the true code): less noisy than hits.
  const softDiffs = common.flatMap((id) => {
    const x = (a.get(id) as Row).soft;
    const y = (b.get(id) as Row).soft;
    return typeof x === "number" && typeof y === "number" ? [y - x] : [];
  });
  if (softDiffs.length > 0) {
    const st = pairedT(softDiffs);
    console.log(
      `  soft leak Δ ${(100 * st.mean).toFixed(1)} ± ${(100 * st.se).toFixed(1)} points (t ${st.t.toFixed(2)}, ${softDiffs.length} positions with judge chances)`,
    );
  }
  // By round: the race is decided in round 2.
  const rounds = [...new Set(common.map((id) => (a.get(id) as Row).round))].sort();
  for (const r of rounds) {
    const ids = common.filter((id) => (a.get(id) as Row).round === r);
    const leak = (m: Map<string, Row>) =>
      ids.reduce((k, id) => k + (m.get(id) as Row).intercepts, 0) /
      Math.max(
        1,
        ids.reduce((k, id) => k + (m.get(id) as Row).tries, 0),
      );
    console.log(
      `  round ${r}: n ${ids.length}  leak ${(100 * leak(a)).toFixed(1)}% → ${(100 * leak(b)).toFixed(1)}%`,
    );
  }
  // By judge tier (rows that kept their judges' reads).
  const byJudge = new Map<string, [number, number, number, number]>();
  for (const id of common) {
    for (const [side, m] of [
      [0, a],
      [1, b],
    ] as const) {
      for (const j of (m.get(id) as Row).judgeReads ?? []) {
        const t = byJudge.get(j.tier) ?? [0, 0, 0, 0];
        t[side * 2] += j.hit ? 1 : 0;
        t[side * 2 + 1] += 1;
        byJudge.set(j.tier, t);
      }
    }
  }
  for (const [tier, [ha, na, hb, nb]] of byJudge)
    console.log(`  judge ${tier}: ${pct(ha, na)} (n ${na}) → ${pct(hb, nb)} (n ${nb})`);
}

const frozen = flag("freeze");
const contested = flag("contested");
if (frozen && contested) freezeContested(frozen, flag("from") ?? "v1", contested.split(","));
else if (frozen) freeze(frozen);
else if (args.includes("--table")) table();
else await run();
process.exit(0);
