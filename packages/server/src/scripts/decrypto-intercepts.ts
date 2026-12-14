// Interception bench: real transmissions from the whole-game bench, guessed by
// every interceptor arm. The items are FROZEN in a versioned file
// (research/decrypto/data/intercept-items-<v>.json) with ids and a held-out
// split, so two runs months apart guess exactly the same transmissions. (Until
// 2026-12-13 the items were re-picked from games.jsonl on every run: the
// "notes" run of 2026-11-26 shared only 23 of its 160 items with i2, and its
// 77 % was never comparable to i2's 70 %.) BILLS the model.
//
//   cd packages/server
//   # freeze a set (free): v1 = exactly the 160 items i1/i2 used (void ones dropped);
//   # v2 = v1 plus a spread of the rest, 25 % held out by hash of the id
//   pnpm exec tsx src/scripts/decrypto-intercepts.ts --freeze=v1 --from-label=i2
//   pnpm exec tsx src/scripts/decrypto-intercepts.ts --freeze=v2 --items=400 --keep=v1
//
//   # run arms (resumes: only missing items are guessed; a label + arm refuses another config)
//   DECRYPTO_BENCH_VARIANTS=1 pnpm exec tsx src/scripts/decrypto-intercepts.ts --yes \
//     --set=v2 --split=tune --arms=decrypto-expert,decrypto-expert:fable --label=x1
//
//   # compare (free): paired on the items both arms guessed
//   pnpm exec tsx src/scripts/decrypto-intercepts.ts --table --set=v2 --split=tune \
//     --base=x1:decrypto-expert --vs=x1:decrypto-expert:fable
//
//   # arbiter (bills): on the items two recorded arms guessed DIFFERENTLY, one more
//   # adjudication between just their two codes, per arbiter arm → arbiter.jsonl
//   DECRYPTO_BENCH_VARIANTS=1 pnpm exec tsx src/scripts/decrypto-intercepts.ts --arbiter --yes \
//     --set=v2 --split=tune --base=x1:decrypto-expert --vs=x1:decrypto-expert:fable \
//     --arms=decrypto-expert,decrypto-expert:fable --label=a1
//
// Arms are tier strings with flags (decrypto-mastermind.ts `variantOf` /
// `armModelsOf`): "decrypto-hard:fable" = the one-call Analyst on Fable,
// "decrypto-expert:ana1" = Mastermind guessing with one assignment call,
// "x#2" = a replica of x (the noise floor). Rows append to
// research/decrypto/data/intercepts.jsonl; every row carries the run meta
// and the arm's config hash.

import "../env.ts";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { researchData } from "@boardgames/core/lib/research";
import { guessAsNoted } from "../games/decrypto-agent.ts";
import { arbitrate } from "../games/decrypto-mastermind.ts";
import { aiSpendTotals } from "../lib/ai";
import { pairedT, signTest, sprt } from "./bench-stats.ts";
import {
  eligibleItems,
  type FrozenItem,
  guessInputOf,
  type ItemSet,
  itemSetPath,
  loadItemSet,
  parseArms,
  playedAs,
  readGames,
  runMeta,
} from "./decrypto-bench-lib.ts";

const ROWS = researchData("decrypto", "intercepts.jsonl");
const args = process.argv.slice(2);
const flag = (name: string) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
};

interface Row {
  v?: number;
  label: string;
  item: string;
  round: number;
  variant: string;
  arm?: string;
  set?: string;
  split?: string;
  hash?: string;
  guess: string;
  code: string;
  hit: boolean;
  digits: number;
  void?: boolean;
  error?: string;
  ms?: number;
}

function readRows(): Row[] {
  if (!existsSync(ROWS)) return [];
  return readFileSync(ROWS, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Row);
}

const armOf = (r: Row) => r.arm ?? r.variant;

// ── Freeze ────────────────────────────────────────────────────────────────

function freeze(version: string): void {
  const path = itemSetPath(version);
  if (existsSync(path)) throw new Error(`${path} exists: a frozen set is never rewritten`);
  const all = eligibleItems(readGames());
  const byId = new Map(all.map((i) => [i.id, i]));
  let items: FrozenItem[];
  let note: string;
  const from = flag("from-label");
  const keep = flag("keep");
  if (from) {
    const ids = [
      ...new Set(
        readRows()
          .filter((r) => r.label === from)
          .map((r) => r.item),
      ),
    ];
    items = ids.flatMap((id) => (byId.has(id) ? [byId.get(id) as FrozenItem] : []));
    note = `the items label ${from} guessed (${ids.length}); ${ids.length - items.length} from void games dropped`;
  } else {
    const count = Number(flag("items") ?? 400);
    const kept = keep ? loadItemSet(keep).items : [];
    const keptIds = new Set(kept.map((i) => i.id));
    const rest = all.filter((i) => !keptIds.has(i.id));
    const want = Math.max(0, count - kept.length);
    const step = rest.length / Math.max(1, want);
    const spread = Array.from(
      { length: Math.min(want, rest.length) },
      (_, k) => rest[Math.floor(k * step)],
    ).filter((i): i is FrozenItem => i !== undefined);
    // Kept items take this set's split rule too (by hash of the id).
    items = [...kept.map((i) => byId.get(i.id) ?? i), ...spread];
    note = `${kept.length} from ${keep ?? "no set"} + ${spread.length} spread over the other ${rest.length} eligible`;
  }
  const set: ItemSet = { version, createdAt: new Date().toISOString(), note, items };
  writeFileSync(path, `${JSON.stringify(set, null, 1)}\n`);
  const rounds = new Map<number, number>();
  for (const i of items) rounds.set(i.round, (rounds.get(i.round) ?? 0) + 1);
  console.log(
    `froze ${version}: ${items.length} items (${note}); tune ${items.filter((i) => i.split === "tune").length}, holdout ${items.filter((i) => i.split === "holdout").length}; rounds ${[
      ...rounds,
    ]
      .sort()
      .map(([r, n]) => `${r}:${n}`)
      .join(" ")}`,
  );
}

// ── Table ─────────────────────────────────────────────────────────────────

function table(): void {
  const spec = (s: string | undefined) => {
    if (!s?.includes(":")) throw new Error("--base / --vs take label:arm");
    const at = s.indexOf(":");
    return { label: s.slice(0, at), arm: s.slice(at + 1) };
  };
  const base = spec(flag("base"));
  const vs = spec(flag("vs"));
  const split = flag("split");
  // Old rows carry no set or split: a frozen set decides both (and drops void items).
  const setName = flag("set");
  const inSet = setName ? new Map(loadItemSet(setName).items.map((i) => [i.id, i.split])) : null;
  const rows = readRows().filter((r) => !r.void && (!inSet || inSet.has(r.item)));
  const splitOf = (r: Row) => inSet?.get(r.item) ?? r.split;
  const pick = (s: { label: string; arm: string }) => {
    const mine = rows.filter((r) => r.label === s.label && armOf(r) === s.arm);
    if (mine.length === 0) throw new Error(`no rows for ${s.label}:${s.arm}`);
    const hashes = new Set(mine.map((r) => r.hash ?? "unrecorded"));
    if (hashes.has("unrecorded"))
      console.warn(`  ⚠ ${s.label}:${s.arm} has rows from before 2026-12-13 (no config recorded)`);
    if (hashes.size > 1)
      console.warn(`  ⚠ ${s.label}:${s.arm} mixes configs ${[...hashes].join(", ")}`);
    const m = new Map<string, Row>();
    for (const r of mine) if (!split || splitOf(r) === split) m.set(r.item, r); // newest wins
    return m;
  };
  const a = pick(base);
  const b = pick(vs);
  const common = [...a.keys()].filter((k) => b.has(k));
  if (common.length === 0) throw new Error("the two arms share no items");
  let better = 0;
  let worse = 0;
  let hitsA = 0;
  let hitsB = 0;
  const digitDiffs: number[] = [];
  const byRound = new Map<number, { n: number; a: number; b: number }>();
  for (const id of common) {
    const x = a.get(id) as Row;
    const y = b.get(id) as Row;
    hitsA += x.hit ? 1 : 0;
    hitsB += y.hit ? 1 : 0;
    if (y.hit && !x.hit) better++;
    if (x.hit && !y.hit) worse++;
    digitDiffs.push(y.digits - x.digits);
    const r = byRound.get(x.round) ?? { n: 0, a: 0, b: 0 };
    r.n++;
    r.a += x.hit ? 1 : 0;
    r.b += y.hit ? 1 : 0;
    byRound.set(x.round, r);
  }
  const n = common.length;
  const pct = (k: number, d: number) => `${((100 * k) / Math.max(1, d)).toFixed(1)}%`;
  const t = pairedT(digitDiffs);
  const test = sprt(better, worse);
  console.log(
    `${base.label}:${base.arm}  v  ${vs.label}:${vs.arm}${setName ? `  set ${setName}` : ""}${split ? `  split ${split}` : ""}`,
  );
  console.log(
    `  items ${n}  exact ${pct(hitsA, n)} → ${pct(hitsB, n)}  (Δ ${(((hitsB - hitsA) * 100) / n).toFixed(1)} points)`,
  );
  console.log(
    `  discordant: vs better ${better} / worse ${worse}, sign p ${signTest(better, worse).toFixed(4)}, SPRT ${test.decision}`,
  );
  console.log(`  digits right Δ ${t.mean.toFixed(3)} ± ${t.se.toFixed(3)} (t ${t.t.toFixed(2)})`);
  for (const [round, r] of [...byRound].sort((p, q) => p[0] - q[0])) {
    console.log(`  round ${round}: n ${r.n}  ${pct(r.a, r.n)} → ${pct(r.b, r.n)}`);
  }
}

// ── Run ───────────────────────────────────────────────────────────────────

async function run(): Promise<void> {
  if (!args.includes("--yes")) {
    console.error("This bills the model. Re-run with --yes.");
    process.exit(1);
  }
  const version = flag("set") ?? "v2";
  const split = flag("split") ?? "tune";
  const label = flag("label");
  if (!label) throw new Error("--label is required");
  const parallel = Number(flag("parallel") ?? 8);
  const set = loadItemSet(version);
  const items = set.items.filter((i) => split === "all" || i.split === split);
  const limit = Number(flag("items") ?? items.length);
  const list = items.slice(0, limit);
  const arms = parseArms((flag("arms") ?? "decrypto-expert").split(","), { set: version });
  const meta = runMeta();

  // Resume: a label + arm keeps one config; done items are skipped.
  const done = new Set<string>();
  for (const r of readRows()) {
    if (r.label !== label || r.void) continue;
    const arm = arms.find((a) => a.name === armOf(r));
    if (!arm) continue;
    if (r.hash !== arm.hash)
      throw new Error(
        `label ${label} already has ${arm.name} rows of config ${r.hash ?? "unrecorded"} (now ${arm.hash}): use a new label`,
      );
    done.add(`${arm.name}|${r.item}`);
  }
  const queue = list.flatMap((item) =>
    arms.filter((a) => !done.has(`${a.name}|${item.id}`)).map((arm) => ({ item, arm })),
  );
  console.log(
    `${label}: set ${version} (${split}) ${list.length} items × ${arms.length} arms — ${queue.length} to guess (${done.size} done)\n` +
      arms.map((a) => `  ${a.name} = ${a.hash}`).join("\n"),
  );
  const totals = new Map<string, { hits: number; digits: number; n: number; failed: number }>();
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const { item, arm } = job;
        const t = totals.get(arm.name) ?? { hits: 0, digits: 0, n: 0, failed: 0 };
        totals.set(arm.name, t);
        const started = Date.now();
        const base = {
          v: 2,
          label,
          set: version,
          split: item.split,
          item: item.id,
          round: item.round,
          variant: playedAs(arm.name),
          arm: arm.name,
          hash: arm.hash,
          code: item.code,
          meta,
        };
        try {
          const { code: guess, note } = await guessAsNoted(arm.tier, guessInputOf(item, arm.tier));
          const digits = guess.filter((d, i) => String(d) === item.code[i]).length;
          // What the guess weighed (Mastermind): its proposed codes, the verdict, the
          // averaged per-clue chances — agreement and arbiter analyses read these offline.
          const working = note
            ? {
                candidates: note.candidates.map((c) => `${c.code.join("")}:${c.from}`),
                verdict: note.verdict,
                chances: note.picks.map((p) => p.chances),
                standIn: note.standIn,
              }
            : null;
          t.n++;
          t.digits += digits;
          if (digits === 3) t.hits++;
          appendFileSync(
            ROWS,
            `${JSON.stringify({ ...base, guess: guess.join(""), hit: digits === 3, digits, working, ms: Date.now() - started })}\n`,
          );
        } catch (err) {
          // A failed guess is a void row: kept for the record, left out of every table.
          t.failed++;
          appendFileSync(
            ROWS,
            `${JSON.stringify({ ...base, guess: "", hit: false, digits: 0, void: true, error: String(err).slice(0, 200), ms: Date.now() - started })}\n`,
          );
          console.error(`${arm.name} ${item.id} failed:`, String(err).slice(0, 200));
        }
      }
    }),
  );
  console.log(`\n${label}`);
  for (const [name, t] of totals) {
    console.log(
      `  ${name}: n ${t.n}, exact ${t.hits} (${Math.round((100 * t.hits) / Math.max(1, t.n))}%), digits ${(t.digits / Math.max(1, t.n)).toFixed(2)}/3, failed ${t.failed}`,
    );
  }
  console.log("  spend:", JSON.stringify(aiSpendTotals().decrypto ?? {}));
}

/**
 * The disagreement test: where `--base` and `--vs` (two recorded label:arm)
 * guessed different codes, each arbiter arm adjudicates between just those two.
 * Prints the arbiter's accuracy on the disagreements against each arm's own,
 * and the whole set's accuracy if base had deferred to the arbiter there.
 */
async function arbiter(): Promise<void> {
  if (!args.includes("--yes")) {
    console.error("This bills the model. Re-run with --yes.");
    process.exit(1);
  }
  const label = flag("label");
  if (!label) throw new Error("--label is required");
  const version = flag("set") ?? "v2";
  const split = flag("split") ?? "tune";
  const spec = (x: string | undefined) => {
    if (!x?.includes(":")) throw new Error("--base / --vs take label:arm");
    const at = x.indexOf(":");
    return { label: x.slice(0, at), arm: x.slice(at + 1) };
  };
  const base = spec(flag("base"));
  const vs = spec(flag("vs"));
  const items = new Map(loadItemSet(version).items.map((i) => [i.id, i]));
  const rows = readRows().filter((r) => !r.void && r.set === version);
  const of = (x: { label: string; arm: string }) =>
    new Map(rows.filter((r) => r.label === x.label && armOf(r) === x.arm).map((r) => [r.item, r]));
  const a = of(base);
  const b = of(vs);
  const ids = [...a.keys()].filter((id) => {
    const item = items.get(id);
    return item && (split === "all" || item.split === split) && b.has(id);
  });
  const disagree = ids.filter((id) => a.get(id)?.guess !== b.get(id)?.guess);
  const arms = parseArms((flag("arms") ?? "decrypto-expert").split(","), {
    mode: "arbiter",
    set: version,
  });
  const meta = runMeta();
  const out = researchData("decrypto", "arbiter.jsonl");
  const done = new Set(
    (existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean) : [])
      .map((l) => JSON.parse(l) as { label: string; arm: string; item: string; void?: boolean })
      .filter((r) => r.label === label && !r.void)
      .map((r) => `${r.arm}|${r.item}`),
  );
  console.log(
    `${label}: ${ids.length} shared items, ${disagree.length} disagreements (${base.label}:${base.arm} v ${vs.label}:${vs.arm})`,
  );
  const queue = disagree.flatMap((id) =>
    arms.filter((arm) => !done.has(`${arm.name}|${id}`)).map((arm) => ({ id, arm })),
  );
  const parallel = Number(flag("parallel") ?? 8);
  const score = new Map<string, { n: number; hit: number }>();
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const item = items.get(job.id) as FrozenItem;
        const x = a.get(job.id) as Row;
        const y = b.get(job.id) as Row;
        const codes = [x.guess, y.guess];
        const row = {
          v: 2,
          label,
          set: version,
          split: item.split,
          item: job.id,
          round: item.round,
          arm: job.arm.name,
          hash: job.arm.hash,
          base: `${base.label}:${base.arm}`,
          vs: `${vs.label}:${vs.arm}`,
          codes,
          code: item.code,
          meta,
        };
        try {
          const verdict = await arbitrate(
            job.arm.tier,
            guessInputOf(item, job.arm.tier),
            codes.map((c) => c.split("").join("-")),
          );
          const pick = verdict.code.join("");
          const s = score.get(job.arm.name) ?? { n: 0, hit: 0 };
          s.n++;
          if (pick === item.code) s.hit++;
          score.set(job.arm.name, s);
          appendFileSync(
            out,
            `${JSON.stringify({ ...row, pick, hit: pick === item.code, offList: !codes.includes(pick), review: verdict.review })}\n`,
          );
        } catch (err) {
          appendFileSync(
            out,
            `${JSON.stringify({ ...row, void: true, error: String(err).slice(0, 200) })}\n`,
          );
        }
      }
    }),
  );
  // Summary over every recorded row of this label (resumed runs included).
  const all = readFileSync(out, "utf8")
    .split("\n")
    .filter(Boolean)
    .map(
      (l) =>
        JSON.parse(l) as {
          label: string;
          arm: string;
          item: string;
          hit?: boolean;
          void?: boolean;
        },
    )
    .filter((r) => r.label === label && !r.void);
  const baseHitsAll = ids.filter((id) => a.get(id)?.hit).length;
  const dA = disagree.filter((id) => a.get(id)?.hit).length;
  const dB = disagree.filter((id) => b.get(id)?.hit).length;
  console.log(
    `  on the ${disagree.length} disagreements: ${base.arm} ${dA}, ${vs.arm} ${dB}, either ${disagree.filter((id) => a.get(id)?.hit || b.get(id)?.hit).length}`,
  );
  for (const arm of arms) {
    const mine = new Map(
      all.filter((r) => r.arm === arm.name).map((r) => [r.item, r.hit === true]),
    );
    const n = disagree.filter((id) => mine.has(id)).length;
    const hit = disagree.filter((id) => mine.get(id)).length;
    let better = 0;
    let worse = 0;
    for (const id of disagree) {
      if (!mine.has(id)) continue;
      const was = a.get(id)?.hit === true;
      if (mine.get(id) && !was) better++;
      if (!mine.get(id) && was) worse++;
    }
    const projected = baseHitsAll - dA + hit;
    console.log(
      `  arbiter ${arm.name}: ${hit}/${n} on disagreements; v ${base.arm} fixed ${better} / broke ${worse} (sign p ${signTest(better, worse).toFixed(4)}); whole set ${((100 * baseHitsAll) / ids.length).toFixed(1)}% → ${((100 * projected) / ids.length).toFixed(1)}%`,
    );
  }
  console.log("  spend:", JSON.stringify(aiSpendTotals().decrypto ?? {}));
}

const frozen = flag("freeze");
if (frozen) freeze(frozen);
else if (args.includes("--arbiter")) await arbiter();
else if (args.includes("--table")) table();
else await run();
process.exit(0);
