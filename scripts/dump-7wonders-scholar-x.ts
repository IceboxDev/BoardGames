/**
 * Parity fixture for Scholar in Leaders / Cities / Armada games (SWP3):
 * cpp/seven-wonders/tests/fixtures/scholar-x.txt, replayed by tests/xpolicy_test.cpp.
 *
 *   pnpm tsx scripts/dump-7wonders-scholar-x.ts
 *
 * Every combination of the three expansions (± Edifice) at 3–7 seats. At every decision
 * of every seat it records the features' hash (FNV-1a over the float32 bits), the
 * policy's actions (index, and the position of its representative move in the legal
 * list), the action a fixed pseudo-random SWP3 net (`testNetBytes`, built the same way
 * in the C++ test) would play, and the legal move the game went on with: that net's
 * choice or, one decision in three, a random legal move, so the games reach odd corners.
 * Per game: seed flags edifice n decisions, then per decision
 *   seat hash nacts (index pos)×nacts argmax pick
 * and the final totals.
 */
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyPendingAction,
  applyReveal,
  applySelection,
  createInitialState,
} from "../packages/core/src/games/7-wonders/game-engine.ts";
import { getActivePlayer, getLegalActions } from "../packages/core/src/games/7-wonders/rules.ts";
import { scoreFinal } from "../packages/core/src/games/7-wonders/scoring.ts";
import type { GameState, SevenWondersAction } from "../packages/core/src/games/7-wonders/types.ts";
import { decodeXPolicyNet, forward } from "../packages/core/src/games/7-wonders/ai/learned/net.ts";
import {
  XFEATS,
  xLearnedFeatures,
} from "../packages/core/src/games/7-wonders/ai/learned/x-features.ts";
import { xLearnedActions } from "../packages/core/src/games/7-wonders/ai/learned/x-policy.ts";
import { testNetBytes } from "../packages/core/src/games/7-wonders/ai/learned/x-test-net.ts";
import { createRng } from "../packages/core/src/lib/rng.ts";

const OUT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../cpp/seven-wonders/tests/fixtures/scholar-x.txt",
);
const net = decodeXPolicyNet(testNetBytes());

function fnvFloats(x: Float32Array): number {
  const u = new Uint32Array(x.buffer, x.byteOffset, x.length);
  let h = 0x811c9dc5;
  for (let i = 0; i < u.length; i++) {
    h = Math.imul(h ^ (u[i] & 0xff), 0x01000193) >>> 0;
    h = Math.imul(h ^ ((u[i] >>> 8) & 0xff), 0x01000193) >>> 0;
    h = Math.imul(h ^ ((u[i] >>> 16) & 0xff), 0x01000193) >>> 0;
    h = Math.imul(h ^ (u[i] >>> 24), 0x01000193) >>> 0;
  }
  return h >>> 0;
}

const lines: string[] = [];
let games = 0;
let decisionsTotal = 0;
for (let flags = 1; flags <= 7; flags++) {
  for (let k = 0; k < 4; k++) {
    const n = 3 + ((flags + k) % 5);
    const edifice = k % 2 === 1;
    const seed = (flags * 7919 + k * 104729 + 12345) >>> 0;
    let st: GameState = createInitialState({
      playerCount: n,
      seed,
      sideMode: "random",
      edifice,
      leaders: (flags & 1) !== 0,
      cities: (flags & 2) !== 0,
      armada: (flags & 4) !== 0,
    });
    const rng = createRng((seed ^ 0x9e3779b9) >>> 0);
    const rec: number[] = [];
    let dcount = 0;
    const decide = (seat: number): SevenWondersAction => {
      const legal = getLegalActions(st, seat);
      const x = xLearnedFeatures(st, seat);
      if (x.length !== XFEATS) throw new Error("feature length");
      const acts = xLearnedActions(st, seat, legal);
      const logits = forward(net, x);
      let best = 0;
      for (let j = 1; j < acts.length; j++)
        if (logits[acts[j].index] > logits[acts[best].index]) best = j;
      const pos = (a: SevenWondersAction) => legal.indexOf(a);
      const pick = rng() < 1 / 3 ? Math.floor(rng() * legal.length) : pos(acts[best].action);
      rec.push(seat, fnvFloats(x), acts.length);
      for (const a of acts) rec.push(a.index, pos(a.action));
      rec.push(acts.length ? best : -1, pick);
      dcount++;
      return legal[pick];
    };
    while (st.phase !== "game-over") {
      if (st.phase === "selecting") {
        for (let i = 0; i < n; i++)
          if (st.selections[i] === null) st = applySelection(st, i, decide(i));
        if (st.phase === "revealing") st = applyReveal(st);
      } else if (st.phase === "revealing") {
        st = applyReveal(st);
      } else {
        const ap = getActivePlayer(st);
        st = applyPendingAction(st, ap, decide(ap));
      }
    }
    lines.push(
      [seed, flags, edifice ? 1 : 0, n, dcount, ...rec, ...scoreFinal(st).map((b) => b.total)].join(
        " ",
      ),
    );
    games++;
    decisionsTotal += dcount;
  }
}
writeFileSync(OUT, `${games}\n${lines.join("\n")}\n`);
console.log(`wrote ${games} games, ${decisionsTotal} decisions -> ${OUT}`);
