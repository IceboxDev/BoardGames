/**
 * Position evaluation and move grading for hints, the evaluation bar,
 * post-game analysis and the Perfect bot. Exact wherever the solver finishes
 * inside its budget: the whole of 6×5 and 7×6 (their opening books cover the
 * start), 8×7 from the middle game on. PopOut is never solved — its positions
 * can repeat, which the solver can't model — so it gets the deep search's
 * suggestion with no verdict.
 */

import { createRng, type Rng } from "../../../lib/rng";
import { searchBestMove } from "../search/alphabeta";
import { SearchBoard, WIN_SCORE } from "../search/board";
import type { Board, Colour, MoveRecord, Seat } from "../types";
import { BIG_WIN, type BigEngine, needsBigEngine, sharedBigEngine } from "./big-engine";
import { BitSolver, BudgetExceeded, discsToWin } from "./bitboard-solver";
import { bookDepth, openingBook } from "./book";
import { wasmEngine } from "./wasm-engine";

export interface PositionInput {
  cols: number;
  rows: number;
  popOut: boolean;
  board: Board;
  /** The colour to move. */
  toMove: Colour;
}

/** What the evaluation knows about a position, from the side to move's view. */
export type Verdict =
  | { kind: "win"; discs: number } // the side to move wins with its `discs`-th disc from now (0 = not counted)
  | { kind: "loss"; discs: number } // the opponent wins with its `discs`-th disc from now (0 = not counted)
  | { kind: "draw" }
  /**
   * Not solved, but searched: the side to move's advantage, -1 (lost) … +1
   * (won), from the search's evaluation (big boards before the endgame,
   * PopOut, 8×7's opening).
   */
  | { kind: "estimate"; advantage: number }
  | { kind: "unknown" };

/** Why a position has no verdict. */
export type UnsolvedReason =
  /** PopOut: positions can repeat, so the solver doesn't apply. */
  | "popout"
  /** Earlier than the solver can reach on this board (8×7's opening). */
  | "too-early"
  /** In reach, but this position outran the node budget. */
  | "budget";

export interface SolverMove {
  type: "drop" | "pop";
  column: number;
}

export type PositionEval =
  | {
      solved: true;
      verdict: Verdict;
      /** True when the verdict counts discs; false when it is only win / draw / loss. */
      exact: boolean;
      /** Every move that keeps the verdict. */
      best: SolverMove[];
    }
  | {
      solved: false;
      reason: UnsolvedReason;
      /** The deep search's suggestion (empty when no search was asked for). */
      best: SolverMove[];
      /** The search's advantage for the side to move (-1 … +1), when it searched. */
      advantage: number | null;
    };

const solvers = new Map<string, BitSolver>();

/**
 * One solver per board size, its table kept warm from position to position,
 * searching on the WebAssembly engine where it runs (its own table then does
 * the work; the JS one only serves the book's depths).
 */
export function solverFor(cols: number, rows: number): BitSolver {
  const key = `${cols}x${rows}`;
  let solver = solvers.get(key);
  if (!solver) {
    const engine = wasmEngine(cols, rows);
    solver = new BitSolver(cols, rows, engine ? 16 : 22);
    solver.attachEngine(engine);
    solvers.set(key, solver);
  }
  // A book may have finished loading since the solver was made.
  solver.attachBook(openingBook(cols, rows), bookDepth(cols, rows));
  return solver;
}

/**
 * Discs on the board from which the solver usually finishes inside a
 * decision's budget with no book (measured, ~4M nodes a second). Before
 * this, and past the board's book, it isn't tried.
 */
const SEARCH_REACH: Record<string, number> = { "6x5": 0, "7x6": 8, "8x7": 14 };

/**
 * On the big boards (`needsBigEngine`), the exact solver is tried once this
 * few cells are empty (measured on self-play positions: 36 empty solve in
 * well under a second, 42 about half the time inside 4M nodes).
 */
export const BIG_EXACT_EMPTY = 38;

/** The disc count from which a board is solved exactly (before it: estimates). */
export function searchReach(cols: number, rows: number): number {
  if (needsBigEngine(cols, rows)) return cols * rows - BIG_EXACT_EMPTY;
  return SEARCH_REACH[`${cols}x${rows}`] ?? 0;
}

export function solverInReach(cols: number, rows: number, discs: number): boolean {
  if (needsBigEngine(cols, rows)) return cols * rows - discs <= BIG_EXACT_EMPTY;
  return discs <= bookDepth(cols, rows) || discs >= searchReach(cols, rows);
}

/** Whether (and why not) the solver can answer a position with `discs` discs. */
export function solverSupport(
  cols: number,
  rows: number,
  popOut: boolean,
  discs: number,
): "ok" | Exclude<UnsolvedReason, "budget"> {
  if (popOut) return "popout";
  return solverInReach(cols, rows, discs) ? "ok" : "too-early";
}

function discCount(board: Board): number {
  let n = 0;
  for (const col of board) for (const v of col) if (v !== null) n++;
  return n;
}

function verdictOf(score: number, exact: boolean, cells: number, moves: number): Verdict {
  if (score === 0) return { kind: "draw" };
  if (!exact) return score > 0 ? { kind: "win", discs: 0 } : { kind: "loss", discs: 0 };
  const discs = discsToWin(score, cells, moves) ?? 0;
  return score > 0 ? { kind: "win", discs } : { kind: "loss", discs };
}

/** The loaded position's score: exact inside `budget / 2` nodes, else win/draw/loss inside `budget`. */
function solveLoaded(
  solver: BitSolver,
  budget: number,
  modes: readonly boolean[],
): { score: number; weak: boolean } | null {
  const position = [
    solver.posLo,
    solver.posHi,
    solver.maskLo,
    solver.maskHi,
    solver.moves,
  ] as const;
  for (const weak of modes) {
    [solver.posLo, solver.posHi, solver.maskLo, solver.maskHi, solver.moves] = position;
    solver.nodes = 0;
    solver.nodeBudget = weak ? budget : budget / 2;
    try {
      return { score: solver.solve(weak), weak };
    } catch (err) {
      if (!(err instanceof BudgetExceeded)) throw err;
    }
  }
  return null;
}

/** The columns keeping `score`, inside a fresh `budget` (null if it runs out). */
function bestColumnsWithin(
  solver: BitSolver,
  score: number,
  weak: boolean,
  budget: number,
): number[] | null {
  solver.nodes = 0;
  solver.nodeBudget = budget;
  try {
    return solver.bestColumns(score, weak);
  } catch (err) {
    if (!(err instanceof BudgetExceeded)) throw err;
    return null;
  }
}

/** The columns reaching `target`, inside a fresh `budget` (null if it runs out). */
function columnsReachingWithin(solver: BitSolver, target: number, budget: number): number[] | null {
  solver.nodes = 0;
  solver.nodeBudget = budget;
  try {
    return solver.columnsReaching(target);
  } catch (err) {
    if (!(err instanceof BudgetExceeded)) throw err;
    return null;
  }
}

/**
 * The best columns for a solved score: exact if the budget allows, else the
 * columns that keep the result (win / draw) — far cheaper, since a book can
 * answer a position instantly whose children still need a real search.
 */
function bestColumnsFor(solver: BitSolver, solved: Solved, budget: number): number[] | null {
  const exact = solved.weak ? null : bestColumnsWithin(solver, solved.score, false, budget);
  return exact ?? bestColumnsWithin(solver, Math.sign(solved.score), true, budget);
}

/** A search score → advantage in -1 … +1 (`scale` is the score of a clear edge). */
export function advantageOf(score: number, win: number, scale: number): number {
  if (score >= win / 2) return 1;
  if (score <= -win / 2) return -1;
  return Math.tanh(score / scale);
}

/** How big a clear edge is in each search's scores. */
const JS_EDGE = 60;
const BIG_EDGE = 220;

interface Suggestion {
  best: SolverMove[];
  advantage: number | null;
}

/** The node-budgeted search's move, for when the solver can't name one (none without a search). */
function suggest(
  input: PositionInput,
  search: { nodeBudget: number; rng: Rng } | null,
): Suggestion {
  if (search === null) return { best: [], advantage: null };
  const { cols, rows, popOut, board, toMove } = input;
  if (!popOut && needsBigEngine(cols, rows)) {
    const engine = sharedBigEngine(cols, rows);
    if (engine) {
      engine.load(board, toMove, rootOrder(cols, search.rng));
      const found = engine.search(BIG_MAX_DEPTH, search.nodeBudget);
      if (found.column < 0) return { best: [], advantage: 0 };
      return {
        best: [{ type: "drop", column: found.column }],
        advantage: advantageOf(found.score, BIG_WIN, BIG_EDGE),
      };
    }
  }
  const sb = new SearchBoard(cols, rows, popOut, toMove);
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows && board[c][r] !== null; r++) {
      sb.cells[c * rows + r] = board[c][r] as Colour;
      sb.heights[c] = r + 1;
    }
  }
  if (sb.moves(new Int32Array(cols * 2)) === 0) return { best: [], advantage: 0 };
  const result = searchBestMove(sb, { maxDepth: 20, ...search });
  const move = result.move;
  return {
    best: [move < cols ? { type: "drop", column: move } : { type: "pop", column: move - cols }],
    advantage: advantageOf(result.score, WIN_SCORE, JS_EDGE),
  };
}

/** The heuristic search's deepest iteration on the big boards. */
const BIG_MAX_DEPTH = 40;

/** Columns, centre first, equally central ones in a seeded order (variety between games). */
function rootOrder(cols: number, rng: Rng): number[] {
  const centre = (cols - 1) / 2;
  return Array.from({ length: cols }, (_, c) => ({ c, d: Math.abs(c - centre), r: rng() }))
    .sort((a, b) => a.d - b.d || a.r - b.r)
    .map((x) => x.c);
}

const DEFAULT_SEARCH = { nodeBudget: 600_000, rng: createRng(1) };

/**
 * Evaluate a position within `nodeBudget` solver nodes: exact first, then
 * win/draw/loss (`weakOnly` skips the exact attempt — a quick first answer).
 * When the solver can't answer, or can't name its best columns in budget,
 * `search` (if given) suggests a move — so with a search, `best` is never
 * empty while a move is legal.
 */
export function evaluatePosition(
  input: PositionInput,
  nodeBudget: number,
  search: { nodeBudget: number; rng: Rng } | null = DEFAULT_SEARCH,
  weakOnly = false,
): PositionEval {
  const { cols, rows, popOut, board, toMove } = input;
  const support = solverSupport(cols, rows, popOut, discCount(board));
  if (support === "ok" && needsBigEngine(cols, rows)) {
    const solved = bigSolve(input, nodeBudget);
    if (solved) return solved;
  }
  if (support === "ok" && !needsBigEngine(cols, rows)) {
    const solver = solverFor(cols, rows);
    solver.setBoard(board, toMove);
    const solved = solveLoaded(solver, nodeBudget, weakOnly ? [true] : [false, true]);
    if (solved) {
      const columns = bestColumnsFor(solver, solved, nodeBudget);
      return {
        solved: true,
        verdict: verdictOf(solved.score, !solved.weak, cols * rows, solver.moves),
        exact: !solved.weak,
        best: columns?.map((column) => ({ type: "drop", column })) ?? suggest(input, search).best,
      };
    }
  }
  const reason = support === "ok" ? "budget" : support;
  const suggestion = suggest(input, search);
  const proven = provenBySearch(input, suggestion);
  if (proven) return proven;
  return { solved: false, reason, ...suggestion };
}

/**
 * A big-board search that found a forced result (a win or a loss inside its
 * horizon) proves it: report it as solved, win / loss counted in discs.
 */
function provenBySearch(input: PositionInput, suggestion: Suggestion): PositionEval | null {
  if (input.popOut || !needsBigEngine(input.cols, input.rows)) return null;
  const engine = sharedBigEngine(input.cols, input.rows);
  if (!engine || suggestion.advantage === null || Math.abs(suggestion.advantage) < 1) return null;
  engine.load(input.board, input.toMove);
  const found = engine.search(BIG_MAX_DEPTH, PROOF_NODES);
  if (Math.abs(found.score) < BIG_WIN / 2 || found.column < 0) return null;
  const plies = BIG_WIN - Math.abs(found.score);
  const discs = Math.ceil(plies / 2);
  return {
    solved: true,
    verdict: found.score > 0 ? { kind: "win", discs } : { kind: "loss", discs },
    exact: false,
    best: [{ type: "drop", column: found.column }],
  };
}

const PROOF_NODES = 200_000;

/** The big engine's exact answer for a position in its reach (null past the budget). */
function bigSolve(input: PositionInput, nodeBudget: number): PositionEval | null {
  const engine = sharedBigEngine(input.cols, input.rows);
  if (!engine) return null;
  engine.load(input.board, input.toMove);
  const score = engine.exact(nodeBudget / 2);
  if (score === null) return null;
  const cells = input.cols * input.rows;
  const columns = bigColumnsReaching(engine, input, score, nodeBudget);
  return {
    solved: true,
    verdict: verdictOf(score, true, cells, engine.discs),
    exact: true,
    best: (columns ?? []).map((column) => ({ type: "drop", column })),
  };
}

/** The big engine's columns scoring at least `target` (the side to move's view), or null. */
function bigColumnsReaching(
  engine: BigEngine,
  input: PositionInput,
  target: number,
  budget: number,
): number[] | null {
  const cells = input.cols * input.rows;
  const out: number[] = [];
  for (let c = 0; c < input.cols; c++) {
    engine.load(input.board, input.toMove);
    if (!engine.canPlay(c)) continue;
    const nb = engine.discs;
    if (engine.isWinningMove(c)) {
      if ((cells + 1 - nb) >> 1 >= target) out.push(c);
      continue;
    }
    engine.play(c);
    if (engine.discs >= cells) {
      if (0 >= target) out.push(c);
      continue;
    }
    const bound = -target;
    const r = engine.exactWindow(bound, bound + 1, budget);
    if (r === null) return null;
    if (r <= bound) out.push(c);
  }
  return out;
}

/** Within this many discs of the result, only the best move will do. */
export const SURE_DISCS = 2;
/**
 * The Oracle slips a disc only while its win is further off than this: each
 * slip is measured from the position in front of it, so slips add up, and an
 * unbounded run of them would drag a won game out to its last cells.
 */
export const SLIP_DISCS = 6;

/**
 * Is a move scoring `score` as good as the best (`best`, the position's own
 * score)? The best itself, or one point (one disc) below it — a win a disc
 * later, a defence a disc shorter — unless the result is `SURE_DISCS` discs
 * away or nearer (`discs`). Never a change of result. The Perfect bot plays
 * by it (`nearBestMoves`) and grading forgives by it (`gradeFromScores`).
 */
export function nearBest(best: number, score: number, discs: number): boolean {
  if (score === best) return true;
  return (
    best !== 0 && discs > SURE_DISCS && score === best - 1 && Math.sign(score) === Math.sign(best)
  );
}

/**
 * The moves a player who never misplays might pick. Winning with more than
 * `SLIP_DISCS` to go: every move that wins at most one disc later. Otherwise
 * (a near win, a draw, a loss) only the best: the fastest win, every drawing
 * move, the longest defence. Never a move that changes the result. Where the
 * solver can't be that precise, `evaluatePosition`'s best moves (and its
 * search's suggestion).
 */
export function nearBestMoves(
  input: PositionInput,
  nodeBudget: number,
  search: { nodeBudget: number; rng: Rng } | null = DEFAULT_SEARCH,
): SolverMove[] {
  const { cols, rows, popOut, board, toMove } = input;
  if (needsBigEngine(cols, rows) && !popOut) {
    return evaluatePosition(input, nodeBudget, search).best;
  }
  if (solverSupport(cols, rows, popOut, discCount(board)) === "ok") {
    const solver = solverFor(cols, rows);
    solver.setBoard(board, toMove);
    const solved = solveLoaded(solver, nodeBudget, [false]);
    const discs = solved ? (discsToWin(solved.score, cols * rows, solver.moves) ?? 0) : 0;
    if (solved && solved.score > 0 && discs > SLIP_DISCS) {
      // A disc slower is one point lower (never below a win).
      const target = Math.max(1, solved.score - 1);
      const columns = columnsReachingWithin(solver, target, nodeBudget);
      if (columns && columns.length > 0) return columns.map((column) => ({ type: "drop", column }));
    }
  }
  return evaluatePosition(input, nodeBudget, search).best;
}

/**
 * What dropping in each column leads to, from the mover's view (a win counts
 * the mover's discs from now, the drop included), or null for a full column.
 * Each column gets its own `nodeBudget`: exact if it fits, else win / draw /
 * loss, else unknown. `onColumn` hears each column as it is answered (one can
 * take a second just past a book). Drop-only boards; a position out of the
 * solver's reach answers unknown for every open column. `only` limits it to
 * some columns (the others stay holes in the result): a page's background
 * work asks one column at a time, so a request for what's on screen never
 * waits behind a whole position.
 */
export function evaluateColumns(
  input: PositionInput,
  nodeBudget: number,
  onColumn?: (column: number, verdict: Verdict | null) => void,
  only?: readonly number[],
): (Verdict | null)[] {
  const { cols, rows, popOut, board, toMove } = input;
  if (!popOut && needsBigEngine(cols, rows)) return bigColumns(input, nodeBudget, onColumn, only);
  const cells = cols * rows;
  const discs = discCount(board);
  const solver = solverFor(cols, rows);
  solver.setBoard(board, toMove);
  const parent = [solver.posLo, solver.posHi, solver.maskLo, solver.maskHi, solver.moves] as const;
  const inReach = !popOut && solverInReach(cols, rows, discs + 1);
  const out: (Verdict | null)[] = [];
  const answer = (column: number, verdict: Verdict | null) => {
    out[column] = verdict;
    onColumn?.(column, verdict);
  };
  for (let c = 0; c < cols; c++) {
    if (only && !only.includes(c)) continue;
    [solver.posLo, solver.posHi, solver.maskLo, solver.maskHi, solver.moves] = parent;
    if (!solver.canPlay(c)) {
      answer(c, null);
      continue;
    }
    if (!popOut && solver.isWinningMove(c)) {
      answer(c, verdictOf((cells + 1 - discs) >> 1, true, cells, discs));
      continue;
    }
    if (!inReach) {
      answer(c, { kind: "unknown" });
      continue;
    }
    solver.playColumn(c);
    const child =
      solver.moves >= cells
        ? { score: 0, weak: false }
        : solveLoaded(solver, nodeBudget, [false, true]);
    answer(c, child ? verdictOf(-child.score, !child.weak, cells, discs) : { kind: "unknown" });
  }
  [solver.posLo, solver.posHi, solver.maskLo, solver.maskHi, solver.moves] = parent;
  return out;
}

/** `evaluateColumns` on a big board: exact in the endgame, else the search's estimate. */
function bigColumns(
  input: PositionInput,
  nodeBudget: number,
  onColumn?: (column: number, verdict: Verdict | null) => void,
  only?: readonly number[],
): (Verdict | null)[] {
  const { cols, rows, board, toMove } = input;
  const cells = cols * rows;
  const engine = sharedBigEngine(cols, rows);
  const out: (Verdict | null)[] = [];
  const answer = (column: number, verdict: Verdict | null) => {
    out[column] = verdict;
    onColumn?.(column, verdict);
  };
  for (let c = 0; c < cols; c++) {
    if (only && !only.includes(c)) continue;
    if (!engine) {
      answer(c, board[c][rows - 1] === null ? { kind: "unknown" } : null);
      continue;
    }
    engine.load(board, toMove);
    if (!engine.canPlay(c)) {
      answer(c, null);
      continue;
    }
    const discs = engine.discs;
    if (engine.isWinningMove(c)) {
      answer(c, verdictOf((cells + 1 - discs) >> 1, true, cells, discs));
      continue;
    }
    engine.play(c);
    if (engine.discs >= cells) {
      answer(c, { kind: "draw" });
      continue;
    }
    if (cells - engine.discs <= BIG_EXACT_EMPTY) {
      const score = engine.exact(nodeBudget);
      if (score !== null) {
        answer(c, verdictOf(-score, true, cells, discs));
        continue;
      }
    }
    answer(c, searchedVerdict(engine.search(BIG_MAX_DEPTH, nodeBudget).score));
  }
  return out;
}

/**
 * A big-board search score of the position after a move (its side to move
 * is the mover's opponent) as the mover's verdict: a forced result inside the
 * horizon as a win / loss counted in discs, else the estimate.
 */
function searchedVerdict(childScore: number): Verdict {
  if (Math.abs(childScore) >= BIG_WIN / 2) {
    const plies = BIG_WIN - Math.abs(childScore);
    return childScore < 0
      ? { kind: "win", discs: 1 + Math.floor(plies / 2) }
      : { kind: "loss", discs: Math.ceil(plies / 2) };
  }
  return { kind: "estimate", advantage: -advantageOf(childScore, BIG_WIN, BIG_EDGE) };
}

// ── Grading ─────────────────────────────────────────────────────────────────

export type Grade = "best" | "good" | "inaccuracy" | "mistake" | "blunder" | "unknown";

export interface MoveGrade {
  /** Index into the game's moves. */
  index: number;
  /** The seat that made the move. */
  player: Seat;
  /** The colour it played: the side every verdict here is told from. */
  colour: Colour;
  column: number;
  grade: Grade;
  /** The verdict before the move and after it, both from the mover's view. */
  before: Verdict;
  after: Verdict;
  /** The columns that were best (empty when unknown). */
  bestColumns: number[];
  /** Graded on the search's estimates, not on solved results. */
  estimated?: boolean;
}

/** A solved score of a position (side to move's view). */
interface Solved {
  score: number;
  weak: boolean;
}

/**
 * Grade a move from the score before it and the score it left (both the
 * mover's view): losing the result class is a blunder (win → loss) or a
 * mistake (win → draw, draw → loss). Keeping it is best; good when one disc
 * off the best (`nearBest`, given `discs` to the result before the move) or
 * when only the result is known; an inaccuracy for a win slower, or a loss
 * sooner, by more.
 */
export function gradeFromScores(before: Solved, after: Solved, discs = 0): Grade {
  if (Math.sign(after.score) === Math.sign(before.score)) {
    if (before.weak || after.weak) return "good";
    if (after.score === before.score) return "best";
    return nearBest(before.score, after.score, discs) ? "good" : "inaccuracy";
  }
  const drop = Math.sign(before.score) - Math.sign(after.score);
  if (drop >= 2) return "blunder";
  if (drop === 1) return "mistake";
  return "inaccuracy";
}

/**
 * Grade every move of a finished drop-only game, last move first (late
 * positions solve fastest and warm the table for earlier ones). Each
 * position is solved once: the score a move left is the next position's
 * score, negated. `onGrade` hears each grade as it lands; returns them all
 * in move order.
 *
 * `range` grades only moves `from` (inclusive) to `to` (exclusive), so a
 * caller can grade a long game in slices and answer other questions in
 * between; each slice solves position `to` once more (its table is warm).
 */
export function gradeGame(
  cols: number,
  rows: number,
  moves: readonly MoveRecord[],
  nodeBudget: number,
  onGrade?: (grade: MoveGrade) => void,
  range: { from: number; to: number } = { from: 0, to: moves.length },
): MoveGrade[] {
  if (moves.some((m) => m.type !== "drop")) throw new Error("Only drop-only games can be graded");
  if (needsBigEngine(cols, rows))
    return gradeBigGame(cols, rows, moves, nodeBudget, onGrade, range);
  const cells = cols * rows;
  const solver = solverFor(cols, rows);
  const solveAt = (discs: number): Solved | null => {
    if (!solverInReach(cols, rows, discs)) return null;
    solver.setMoves(moves.slice(0, discs).map((m) => m.column));
    return solveLoaded(solver, nodeBudget, [false, true]);
  };

  // The score after the slice's last move. At the game's end: it ended
  // there (four, a full board), or it was resigned with play still open.
  const n = moves.length;
  const from = Math.max(0, range.from);
  const to = Math.min(n, range.to);
  let next: Solved | null = null;
  if (to < n) next = solveAt(to);
  else if (n > 0) {
    if (endsWithFour(solver, moves)) next = { score: -((cells + 1 - (n - 1)) >> 1), weak: false };
    else if (n >= cells) next = { score: 0, weak: false };
    else next = solveAt(n);
  }

  const grades: MoveGrade[] = [];
  for (let i = to - 1; i >= from; i--) {
    const move = moves[i];
    const before = solveAt(i);
    // The mover's view of what the move left: the next position's score, negated.
    const after = next === null ? null : { score: -next.score, weak: next.weak };
    let grade: MoveGrade = {
      index: i,
      player: move.player,
      colour: move.colour,
      column: move.column,
      grade: "unknown",
      before: { kind: "unknown" },
      after: { kind: "unknown" },
      bestColumns: [],
    };
    if (before !== null) {
      // `solveAt` left the solver on this position.
      grade = {
        ...grade,
        before: verdictOf(before.score, !before.weak, cells, i),
        bestColumns: bestColumnsFor(solver, before, nodeBudget) ?? [],
      };
      if (after !== null) {
        grade = {
          ...grade,
          grade: gradeFromScores(before, after, discsToWin(before.score, cells, i) ?? 0),
          after: verdictOf(after.score, !after.weak, cells, i),
        };
      }
    }
    grades.unshift(grade);
    onGrade?.(grade);
    next = before;
  }
  return grades;
}

/** Did the game's last drop complete four? (Loads the position before it.) */
function endsWithFour(solver: BitSolver, moves: readonly MoveRecord[]): boolean {
  solver.setMoves(moves.slice(0, -1).map((m) => m.column));
  return solver.isWinningMove(moves[moves.length - 1].column);
}

// ── Grading on the big boards ───────────────────────────────────────────────

/** A position's value for its side to move: a solved score, or the search's advantage. */
type Value =
  | { kind: "solved"; score: number; exact: boolean }
  | { kind: "estimate"; advantage: number };

function evalValue(evaluation: PositionEval, cells: number, discs: number): Value {
  if (evaluation.solved) {
    const v = evaluation.verdict;
    if (v.kind === "draw") return { kind: "solved", score: 0, exact: evaluation.exact };
    if (v.kind === "win" || v.kind === "loss") {
      // Back to Pons' scale: a win with the side's n-th disc from now.
      const own = discs >> 1;
      const theirs = discs - own;
      const score =
        v.kind === "win" ? cells / 2 + 1 - (own + v.discs) : -(cells / 2 + 1 - (theirs + v.discs));
      return { kind: "solved", score, exact: evaluation.exact };
    }
  }
  return { kind: "estimate", advantage: evaluation.solved ? 0 : (evaluation.advantage ?? 0) };
}

function advantageOfValue(value: Value): number {
  return value.kind === "solved" ? Math.sign(value.score) : value.advantage;
}

/** How far a move's estimate fell below the best's (both the mover's view) → a grade. */
function gradeFromDrop(drop: number): Grade {
  if (drop <= 0.04) return "best";
  if (drop <= 0.12) return "good";
  if (drop <= 0.25) return "inaccuracy";
  if (drop <= 0.5) return "mistake";
  return "blunder";
}

function verdictOfValue(value: Value, cells: number, discs: number): Verdict {
  return value.kind === "solved"
    ? verdictOf(value.score, value.exact, cells, discs)
    : { kind: "estimate", advantage: value.advantage };
}

/**
 * `gradeGame` on a big board: solved positions are graded as on the small
 * boards; the rest by how much the move's estimate fell below the
 * position's (`gradeFromDrop`), marked `estimated`.
 */
function gradeBigGame(
  cols: number,
  rows: number,
  moves: readonly MoveRecord[],
  nodeBudget: number,
  onGrade: ((grade: MoveGrade) => void) | undefined,
  range: { from: number; to: number },
): MoveGrade[] {
  const cells = cols * rows;
  const search = { nodeBudget, rng: createRng(1) };
  const n = moves.length;
  const from = Math.max(0, range.from);
  const to = Math.min(n, range.to);
  const evalAt = (discs: number): { value: Value; best: number[] } | null => {
    const prefix = moves.slice(0, discs);
    const board = boardOfMoves(cols, rows, prefix);
    const last = prefix.at(-1);
    const toMove = (last ? 1 - last.colour : 0) as Colour;
    const evaluation = evaluatePosition(
      { cols, rows, popOut: false, board, toMove },
      nodeBudget,
      search,
    );
    return {
      value: evalValue(evaluation, cells, discs),
      best: evaluation.best.flatMap((m) => (m.type === "drop" ? [m.column] : [])),
    };
  };
  const endedInFour = (): boolean => {
    if (n === 0) return false;
    const board = boardOfMoves(cols, rows, moves);
    const last = moves[n - 1];
    return lineThrough(board, last.column, last.row);
  };

  let next: Value | null;
  if (to < n) next = evalAt(to)?.value ?? null;
  else if (n > 0 && endedInFour())
    next = { kind: "solved", score: -((cells + 1 - (n - 1)) >> 1), exact: true };
  else if (n >= cells) next = { kind: "solved", score: 0, exact: true };
  else next = n > 0 ? (evalAt(n)?.value ?? null) : null;

  const grades: MoveGrade[] = [];
  for (let i = to - 1; i >= from; i--) {
    const move = moves[i];
    const here = evalAt(i);
    let grade: MoveGrade = {
      index: i,
      player: move.player,
      colour: move.colour,
      column: move.column,
      grade: "unknown",
      before: { kind: "unknown" },
      after: { kind: "unknown" },
      bestColumns: [],
    };
    if (here && next) {
      const before = here.value;
      const after: Value =
        next.kind === "solved"
          ? { kind: "solved", score: -next.score, exact: next.exact }
          : { kind: "estimate", advantage: -next.advantage };
      const bothSolved = before.kind === "solved" && after.kind === "solved";
      const label =
        bothSolved && before.kind === "solved" && after.kind === "solved"
          ? gradeFromScores(
              { score: before.score, weak: !before.exact },
              { score: after.score, weak: !after.exact },
              discsToWin(before.score, cells, i) ?? 0,
            )
          : gradeFromDrop(advantageOfValue(before) - advantageOfValue(after));
      grade = {
        ...grade,
        grade: label,
        before: verdictOfValue(before, cells, i),
        after: verdictOfValue(after, cells, i),
        bestColumns: here.best,
        ...(bothSolved ? {} : { estimated: true }),
      };
    }
    grades.unshift(grade);
    onGrade?.(grade);
    next = here?.value ?? null;
  }
  return grades;
}

function boardOfMoves(cols: number, rows: number, moves: readonly MoveRecord[]): Board {
  const board: Board = Array.from({ length: cols }, () => Array<Colour | null>(rows).fill(null));
  for (const m of moves) board[m.column][board[m.column].indexOf(null)] = m.colour;
  return board;
}

function lineThrough(board: Board, column: number, row: number): boolean {
  const who = board[column][row];
  for (const [dc, dr] of [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ]) {
    let run = 1;
    for (const sign of [1, -1]) {
      let c = column + dc * sign;
      let r = row + dr * sign;
      while (board[c]?.[r] === who) {
        run++;
        c += dc * sign;
        r += dr * sign;
      }
    }
    if (run >= 4) return true;
  }
  return false;
}
