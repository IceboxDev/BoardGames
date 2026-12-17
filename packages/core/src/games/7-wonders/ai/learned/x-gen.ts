/**
 * Behaviour-cloning data for Scholar-X (SWP3): Mason (the tuned Architect with its
 * expansion evaluation) plays every seat of Leaders / Cities / Armada games, and each
 * of its decisions with two or more policy actions is written as an RLD1 record of the
 * SWP3 features and actions — the format `sw7 rlgen` writes and train/rl_train.py reads
 * (header "RLD1", int32 XFEATS; per record int32 game, uint8 n seat age turn, float32
 * reward win logp(0), uint8 actions chosen, uint16 index[], uint16 nnz, uint16
 * feature[], float32 value[]). The C++ engine has no Mason for the expansions yet, so
 * the warm start is cloned here.
 *
 *   node x-gen.mjs --games 800 --first 0 --seed 1 --out bc-0.rld
 *
 * Each game draws its table size (3–7, weights 1 1 1 2 2 as rlgen), its expansion set
 * (one of the 7 non-empty sets of Leaders / Cities / Armada, uniformly) and Edifice
 * (50 %), from the game's own seed, so shards with distinct --first never overlap.
 */
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createRng } from "../../../../lib/rng";
import {
  applyPendingAction,
  applyReveal,
  applySelection,
  createInitialState,
} from "../../game-engine";
import { getActivePlayer, getLegalActions } from "../../rules";
import { determineWinner, scoreFinal } from "../../scoring";
import type { GameState, SevenWondersAction } from "../../types";
import { heuristicAction } from "../heuristic/choose";
import { tunedWeights } from "../heuristic/weights";
import { XFEATS, xLearnedFeatures } from "./x-features";
import { xLearnedActions, xPolicyIndex } from "./x-policy";

export interface XDeal {
  n: number;
  leaders: boolean;
  cities: boolean;
  armada: boolean;
  edifice: boolean;
  seed: number;
}

/** The deal of game `g` under `seed` (shared by the generator and the bench). */
export function xDeal(seed: number, g: number): XDeal {
  const rng = createRng(
    (Math.imul(seed, 2654435761) ^ Math.imul(g + 1, 0x9e3779b9) ^ 0x51ed5eed) >>> 0,
  );
  const w = [1, 1, 1, 2, 2];
  let u = rng() * 7;
  let n = 7;
  for (let i = 0; i < 5; i++) {
    if (u < w[i]) {
      n = 3 + i;
      break;
    }
    u -= w[i];
  }
  const flags = 1 + Math.floor(rng() * 7);
  const edifice = rng() < 0.5;
  return {
    n,
    leaders: (flags & 1) !== 0,
    cities: (flags & 2) !== 0,
    armada: (flags & 4) !== 0,
    edifice,
    seed: Math.floor(rng() * 4294967296) >>> 0,
  };
}

export function xInitial(d: XDeal): GameState {
  return createInitialState({
    playerCount: d.n,
    seed: d.seed,
    sideMode: "random",
    edifice: d.edifice,
    leaders: d.leaders,
    cities: d.cities,
    armada: d.armada,
  });
}

class Writer {
  private chunks: Buffer[] = [];
  private buf = Buffer.alloc(1 << 20);
  private at = 0;
  private ensure(k: number): void {
    if (this.at + k <= this.buf.length) return;
    this.chunks.push(this.buf.subarray(0, this.at));
    this.buf = Buffer.alloc(Math.max(1 << 20, k));
    this.at = 0;
  }
  u8(v: number): void {
    this.ensure(1);
    this.buf.writeUInt8(v, this.at++);
  }
  u16(v: number): void {
    this.ensure(2);
    this.buf.writeUInt16LE(v, this.at);
    this.at += 2;
  }
  i32(v: number): void {
    this.ensure(4);
    this.buf.writeInt32LE(v, this.at);
    this.at += 4;
  }
  f32(v: number): void {
    this.ensure(4);
    this.buf.writeFloatLE(v, this.at);
    this.at += 4;
  }
  bytes(): Buffer {
    return Buffer.concat([...this.chunks, this.buf.subarray(0, this.at)]);
  }
}

interface Rec {
  seat: number;
  age: number;
  turn: number;
  chosen: number;
  acts: number[];
  x: Float32Array;
}

function main(): void {
  const { values } = parseArgs({
    options: {
      games: { type: "string", default: "100" },
      first: { type: "string", default: "0" },
      seed: { type: "string", default: "1" },
      out: { type: "string" },
    },
  });
  if (!values.out) throw new Error("--out is required");
  const games = Number(values.games);
  const first = Number(values.first);
  const seed = Number(values.seed);
  const w = new Writer();
  w.u8(0x52);
  w.u8(0x4c);
  w.u8(0x44);
  w.u8(0x31);
  w.i32(XFEATS);
  let records = 0;
  let nnz = 0;
  const t0 = Date.now();
  for (let g = first; g < first + games; g++) {
    const deal = xDeal(seed, g);
    let st = xInitial(deal);
    const recs: Rec[] = [];
    const weights = tunedWeights(deal.n);
    const decide = (seat: number): SevenWondersAction => {
      const legal = getLegalActions(st, seat);
      const action = heuristicAction(st, seat, weights) ?? legal[0];
      const acts = xLearnedActions(st, seat, legal);
      if (acts.length >= 2) {
        const want = xPolicyIndex(action);
        const chosen = acts.findIndex((a) => a.index === want);
        if (chosen >= 0)
          recs.push({
            seat,
            age: st.age,
            turn: st.turn,
            chosen,
            acts: acts.map((a) => a.index),
            x: xLearnedFeatures(st, seat),
          });
      }
      return action;
    };
    for (let guard = 0; st.phase !== "game-over" && guard < 5000; guard++) {
      if (st.phase === "selecting") {
        for (let i = 0; i < deal.n; i++)
          if (st.selections[i] === null) st = applySelection(st, i, decide(i));
        if (st.phase === "revealing") st = applyReveal(st);
      } else if (st.phase === "revealing") {
        st = applyReveal(st);
      } else {
        const ap = getActivePlayer(st);
        st = applyPendingAction(st, ap, decide(ap));
      }
    }
    const scores = scoreFinal(st);
    const winner = determineWinner(st, scores);
    const totals = scores.map((b) => b.total);
    for (const r of recs) {
      const rank = 1 + totals.filter((t, j) => j !== r.seat && t > totals[r.seat]).length;
      const win = winner === r.seat ? 1 : 0;
      w.i32(g);
      w.u8(deal.n);
      w.u8(r.seat);
      w.u8(r.age);
      w.u8(r.turn);
      w.f32(0.5 * win + (0.5 * (deal.n - rank)) / (deal.n - 1));
      w.f32(win);
      w.f32(0);
      w.u8(r.acts.length);
      w.u8(r.chosen);
      for (const a of r.acts) w.u16(a);
      const idx: number[] = [];
      for (let f = 0; f < XFEATS; f++) if (r.x[f] !== 0) idx.push(f);
      w.u16(idx.length);
      for (const f of idx) w.u16(f);
      for (const f of idx) w.f32(r.x[f]);
      nnz += idx.length;
    }
    records += recs.length;
    if ((g - first + 1) % 50 === 0)
      console.log(
        `${g - first + 1}/${games} games, ${records} records, ${((Date.now() - t0) / 1000).toFixed(0)} s`,
      );
  }
  writeFileSync(values.out, w.bytes());
  writeFileSync(
    `${values.out}.json`,
    `${JSON.stringify({
      kind: "rld",
      format: "RLD1",
      producer: "ai/learned/x-gen.ts",
      teacher: "ts-mason (tunedWeights + expansion)",
      feats: XFEATS,
      games,
      first,
      seed,
      records,
      mean_nnz: records ? nnz / records : 0,
      seconds: (Date.now() - t0) / 1000,
      policy_view: "learner:hidden",
      deals: "xDeal: sizes 3-7 (1,1,1,2,2), 7 expansion sets uniform, Edifice 50%",
    })}\n`,
  );
  console.log(`wrote ${records} records from ${games} games -> ${values.out}`);
}

if (process.argv[1]?.match(/x-gen\.(ts|mjs|js)$/)) main();
