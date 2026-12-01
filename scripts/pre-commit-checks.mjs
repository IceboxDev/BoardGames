#!/usr/bin/env node
// ── Pre-commit: typecheck + tests, in two lanes, only what the commit touches ──
//
// usage: node scripts/pre-commit-checks.mjs <staged files…>   (lefthook passes them)
//
// The hook used to start the three test suites and the three typechecks all at
// once. Each vitest spawns a worker per core (web's each with a jsdom), so on a
// 14-core / 15 GB laptop that was ~40 workers and three compilers: free memory
// fell from ~8 GB to ~2 GB, tests timed out and a compiler died silently.
//
// Now there are two lanes side by side, each running ONE job at a time: the
// typechecks in one, the test suites in the other — never more than one
// compiler and one suite at once. Measured on a change to core (the worst
// case, every package): 125 s and never below ~3.8 GB free, against 117 s and
// ~2 GB before. A failure in either lane stops the other.
//
// And only the packages the staged files can break: web and server both build
// on core, so a core change (or a root config — lockfile, base tsconfig,
// biome…) checks all three; a web-only change checks web alone (~65 s).
//
// The tests go through scripts/test-run.mjs: workers sized to the memory free
// right now, and a failure only counts if it reproduces with the file run
// alone — a busy laptop makes the hook slower, never red (docs/testing.md).

import { spawn } from "node:child_process";
import { availableMb, HEADROOM_MB, suiteMb, TYPECHECK_MB } from "./lib/test-resources.mjs";

const PACKAGES = ["core", "server", "web"];
/** Who builds on whom: a change to the key can break each listed package. */
const AFFECTS = { core: ["core", "server", "web"], server: ["server"], web: ["web"] };

const staged = process.argv.slice(2);
const affected = new Set();
for (const file of staged) {
  const pkg = /^packages\/([^/]+)\//.exec(file)?.[1];
  if (pkg && pkg in AFFECTS) for (const p of AFFECTS[pkg]) affected.add(p);
  // Outside the packages: scripts, docs, assets don't feed a build — but a
  // root config (package.json, lockfile, tsconfig*, biome.json…) feeds them all.
  else if (!pkg && /^[^/]+\.(json|ya?ml|ts|mjs|cjs|js)$/.test(file)) {
    for (const p of PACKAGES) affected.add(p);
  }
}

const targets = PACKAGES.filter((p) => affected.has(p));
if (targets.length === 0) {
  console.log("pre-commit: no package code staged — skipping typecheck and tests");
  process.exit(0);
}
console.log(`pre-commit: checking ${targets.join(", ")}`);

const running = new Set();
let failed = false;

/** The command for one job: the typecheck script, or the arbitrated test run. */
const COMMANDS = {
  typecheck: (pkg) => ["nice", "-n", "10", "node", "scripts/typecheck.mjs", pkg],
  test: (pkg) => ["node", "scripts/test-run.mjs", pkg],
};

/** One job; resolves to its exit code. `quiet` buffers the output for a failure. */
function run(script, pkg, { quiet }) {
  return new Promise((resolve) => {
    const started = Date.now();
    const [cmd, ...args] = COMMANDS[script](pkg);
    const child = spawn(cmd, args, { stdio: quiet ? ["ignore", "pipe", "pipe"] : "inherit" });
    let output = "";
    child.stdout?.on("data", (d) => (output += d));
    child.stderr?.on("data", (d) => (output += d));
    running.add(child);
    child.on("close", (code) => {
      running.delete(child);
      const secs = ((Date.now() - started) / 1000).toFixed(0);
      if (code === 0) console.log(`pre-commit: ${script} ${pkg} ok (${secs} s)`);
      else if (!failed) {
        if (quiet) process.stderr.write(output);
        console.error(`\npre-commit: ${script} ${pkg} failed`);
      }
      resolve(code ?? 1);
    });
  });
}

/** A lane: its jobs one after another; the first failure stops both lanes. */
async function lane(script, quiet) {
  for (const pkg of targets) {
    if (failed) return;
    const code = await run(script, pkg, { quiet });
    if (code !== 0 && !failed) {
      failed = true;
      for (const child of running) child.kill();
    }
  }
}

// Typecheck output is held back (printed on failure) so the test lane's
// output reads cleanly. Side by side only when the biggest typecheck and the
// biggest suite fit in memory together; otherwise one lane after the other
// (each job also waits for its own room — `waitForMemory`).
const bothMb =
  Math.max(...targets.map((p) => TYPECHECK_MB[p] ?? 2000)) +
  Math.max(...targets.map((p) => suiteMb(p))) +
  HEADROOM_MB;
if (process.env.CI || availableMb() >= bothMb) {
  await Promise.all([lane("typecheck", true), lane("test", false)]);
} else {
  console.log(
    `pre-commit: ${availableMb()} MB free, under the ${bothMb} MB both lanes need — typechecks first, then tests`,
  );
  await lane("typecheck", true);
  await lane("test", false);
}
process.exit(failed ? 1 : 0);
