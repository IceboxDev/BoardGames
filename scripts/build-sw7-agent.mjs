#!/usr/bin/env node
// Builds the 7 Wonders search binary (cpp/seven-wonders/build/sw7, `make deploy`) as part of
// the server build, so the Hard AI (Oracle) runs wherever the server is built with a C++
// compiler — on Railway via railpack.json's build packages. Without a compiler it skips:
// the server still builds, and Oracle seats play as Scholar (core ai/agent.ts).
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dir = resolve(dirname(fileURLToPath(import.meta.url)), "../cpp/seven-wonders");
const cxx = process.env.CXX ?? "g++";
// Railway passes its RAILWAY_* variables to the build.
const onRailway = Object.keys(process.env).some((k) => k.startsWith("RAILWAY_"));
if (spawnSync(cxx, ["--version"], { stdio: "ignore" }).status !== 0) {
  const msg = `[sw7] no C++ compiler (${cxx}): skipping the search binary — Oracle seats play as Scholar`;
  if (onRailway) console.warn(`WARNING ${msg}`);
  else console.log(msg);
  process.exit(0);
}
if (!onRailway && process.env.SW7_BUILD !== "1") {
  console.log("[sw7] not on Railway: build it yourself with `make -C cpp/seven-wonders agent` (or SW7_BUILD=1)");
  process.exit(0);
}
const t0 = Date.now();
const make = (extra) => spawnSync("make", ["-C", dir, "deploy", `CXX=${cxx}`, ...extra], { stdio: "inherit" });
// The C++ runtime linked in where the compiler has its static archives (Debian's g++ does);
// else the image's own libstdc++ (Node itself needs one).
if (make([]).status !== 0 && make(["STATIC="]).status !== 0) {
  console.warn("WARNING [sw7] the search binary did not build — Oracle seats play as Scholar");
  process.exit(0);
}
// The binary must start in this image (static C++ runtime, portable ISA); its answer to an
// empty position is the "no move" sentinel, which is fine — only a crash is not.
const run = spawnSync(resolve(dir, "build/sw7"), ["move"], { input: "", encoding: "utf8" });
if (run.error || run.signal) {
  console.warn(`WARNING [sw7] the built binary does not run here: ${run.error ?? run.signal}`);
} else {
  console.log(`[sw7] built in ${((Date.now() - t0) / 1000).toFixed(0)} s (runs: exit ${run.status})`);
}
