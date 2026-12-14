/**
 * The big boards' engine (native/c4big.h as WebAssembly): Connect 4 on boards
 * whose bitboard needs more than 64 bits — BGA's 9×8, 8×9, 9×9 and 10×10.
 * Two searches on one loaded position:
 *
 *   - `exact`: the exact score (Pons' scale, as `BitSolver.solve`), for the
 *     endgame — `null` when the node budget runs out;
 *   - `search`: an iterative-deepening alpha-beta with a threat-parity
 *     evaluation, for everything before: a score on `BIG_WIN`'s scale (a win
 *     is `BIG_WIN` minus the plies to it) and its best column.
 *
 * Every budget is a node count, so a seeded game replays move for move.
 * Where WebAssembly can't run, `bigEngine` is null and callers fall back to
 * the JS search (`search/alphabeta.ts`), which handles any size.
 */

import type { Board, Colour } from "../types";
import { C4BIG_WASM_BASE64 } from "./wasm/c4big-wasm.gen";

// See wasm-engine.ts: the WebAssembly slice used here, typed without the DOM lib.
declare namespace WebAssembly {
  class Module {
    constructor(bytes: Uint8Array);
  }
  class Instance {
    constructor(module: Module, imports: Record<string, Record<string, unknown>>);
    readonly exports: Record<string, unknown>;
  }
  class Memory {
    readonly buffer: ArrayBuffer;
  }
}

/** A win's score in `search` (less the plies to it). */
export const BIG_WIN = 100_000;
/** What the engine returns when a budget ran out (no score is ever this big). */
const ABORTED = 1_000_000;

interface Exports {
  memory: WebAssembly.Memory;
  init(cols: number, rows: number): number;
  clear(): void;
  cells_ptr(): number;
  order_ptr(): number;
  load(toMove: number, ordered: number): number;
  can_play(col: number): number;
  is_winning(col: number): number;
  play(col: number): void;
  exact(budget: number): number;
  exact_window(alpha: number, beta: number, budget: number): number;
  search(maxDepth: number, budget: number): number;
  best_col(): number;
  depth(): number;
  nodes(): number;
}

export interface SearchOutcome {
  /** The side to move's score (`BIG_WIN` scale). */
  score: number;
  /** The best column, or -1 when no move is legal. */
  column: number;
  /** The deepest iteration finished. */
  depth: number;
  nodes: number;
}

/** One board size's engine, with its own tables (kept warm between positions). */
export interface BigEngine {
  readonly cols: number;
  readonly rows: number;
  /** Load `board` with `toMove` to play; `order` is the root's column order (else centre first). */
  load(board: Board, toMove: Colour, order?: readonly number[]): void;
  canPlay(column: number): boolean;
  isWinningMove(column: number): boolean;
  /** Drop for the side to move (the loaded position moves on). */
  play(column: number): void;
  /** Discs on the loaded position. */
  readonly discs: number;
  exact(budget: number): number | null;
  /** The side to move's bound on `[alpha, beta]`, or null when the budget ran out. */
  exactWindow(alpha: number, beta: number, budget: number): number | null;
  search(maxDepth: number, budget: number): SearchOutcome;
  nodes(): number;
  clear(): void;
}

let compiled: WebAssembly.Module | null | undefined;

function module(): WebAssembly.Module | null {
  if (compiled === undefined) {
    try {
      const bin = atob(C4BIG_WASM_BASE64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      compiled = new WebAssembly.Module(bytes);
    } catch {
      compiled = null;
    }
  }
  return compiled;
}

/** Does `cols × rows` need the big engine (more than the 64-bit solver holds)? */
export function needsBigEngine(cols: number, rows: number): boolean {
  return (rows + 1) * cols > 64;
}

/** A fresh engine for a board, or null where WebAssembly can't run it. */
export function bigEngine(cols: number, rows: number): BigEngine | null {
  const mod = typeof WebAssembly === "undefined" ? null : module();
  if (!mod) return null;
  let raw: Exports;
  try {
    raw = new WebAssembly.Instance(mod, {}).exports as unknown as Exports;
  } catch {
    return null;
  }
  if (!raw.init(cols, rows)) return null;
  let discs = 0;
  return {
    cols,
    rows,
    load(board, toMove, order) {
      const cells = new Uint8Array(raw.memory.buffer, raw.cells_ptr(), cols * rows);
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          const v = board[c][r];
          cells[c * rows + r] = v === null ? 0 : v + 1;
        }
      }
      if (order) {
        const out = new Uint8Array(raw.memory.buffer, raw.order_ptr(), cols);
        order.forEach((c, i) => {
          out[i] = c;
        });
      }
      discs = raw.load(toMove, order ? 1 : 0);
    },
    canPlay: (column) => raw.can_play(column) === 1,
    isWinningMove: (column) => raw.is_winning(column) === 1,
    play(column) {
      raw.play(column);
      discs++;
    },
    get discs() {
      return discs;
    },
    exact(budget) {
      const s = raw.exact(budget);
      return s === ABORTED ? null : s;
    },
    exactWindow(alpha, beta, budget) {
      const s = raw.exact_window(alpha, beta, budget);
      return s === ABORTED ? null : s;
    },
    search(maxDepth, budget) {
      const score = raw.search(maxDepth, budget);
      return { score, column: raw.best_col(), depth: raw.depth(), nodes: raw.nodes() };
    },
    nodes: () => raw.nodes(),
    clear: () => raw.clear(),
  };
}

const engines = new Map<string, BigEngine | null>();

/** The page's (or thread's) one engine per board size, its tables kept warm. */
export function sharedBigEngine(cols: number, rows: number): BigEngine | null {
  const key = `${cols}x${rows}`;
  if (!engines.has(key)) engines.set(key, bigEngine(cols, rows));
  return engines.get(key) ?? null;
}
