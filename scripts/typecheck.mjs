#!/usr/bin/env node
// ── Typecheck, one package at a time, each only once there is room ──────────
//
// usage: node scripts/typecheck.mjs [core server web]   (default: all three)
//
// `pnpm -r typecheck` ran server and web side by side once core was done —
// ~3.5 GB of compilers at once, which on a busy laptop swapped until one was
// OOM-killed. Here they run one after another, each waiting for its measured
// peak to be free (`waitForMemory`). Exit code = the first failure's.

import { spawnSync } from "node:child_process";
import { TYPECHECK_MB, waitForMemory } from "./lib/test-resources.mjs";

const pkgs = process.argv.slice(2);
const targets = pkgs.length > 0 ? pkgs : ["core", "server", "web"];
for (const pkg of targets) {
  await waitForMemory(TYPECHECK_MB[pkg] ?? 2000, `typecheck ${pkg}`);
  const started = Date.now();
  const res = spawnSync("pnpm", ["--filter", `@boardgames/${pkg}`, "typecheck"], {
    stdio: "inherit",
  });
  if (res.status !== 0) {
    console.error(`typecheck: ${pkg} failed`);
    process.exit(res.status ?? 1);
  }
  console.log(`typecheck: ${pkg} ok (${((Date.now() - started) / 1000).toFixed(0)} s)`);
}
