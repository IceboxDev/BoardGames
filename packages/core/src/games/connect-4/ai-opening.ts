/**
 * The bots' pie and swap rule play (RULES.md "Opening rules"). The opener
 * wants the position it hands over to be as level as it can make it — the
 * chooser takes whichever colour is better, so the opener ends up with the
 * worse one — and the chooser takes the colour its evaluation prefers.
 *
 * How well a bot judges a position is its tier: Sentry glances (a shallow
 * search), Tactician searches, Oracle solves where the solver reaches and
 * searches deep elsewhere. Every random choice comes from `rng`, so a seeded
 * game replays move for move.
 */

import type { Rng } from "../../lib/rng";
import { OPENING_DISCS, other } from "./rules";
import { searchBestMove } from "./search/alphabeta";
import { SearchBoard, WIN_SCORE } from "./search/board";
import { evaluatePosition, type PositionInput } from "./solver/analysis";
import type { Action, AIStrategyId, Board, Colour, GameState } from "./types";

/** How hard a tier looks at one candidate position. */
interface Judge {
  /** Use the exact solver where it reaches. */
  exact: boolean;
  search: { maxDepth: number; nodeBudget: number };
}

const JUDGES: Record<AIStrategyId, Judge> = {
  blocker: { exact: false, search: { maxDepth: 2, nodeBudget: 2_000 } },
  lookahead: { exact: false, search: { maxDepth: 5, nodeBudget: 8_000 } },
  deep: { exact: false, search: { maxDepth: 8, nodeBudget: 20_000 } },
  perfect: { exact: true, search: { maxDepth: 10, nodeBudget: 30_000 } },
};

/** Exact scores are placed past any heuristic one, so a solved result outranks a guess. */
const SOLVED_BASE = WIN_SCORE / 2;
/** Sentry switches only when the colour on offer looks at least this much better. */
const SENTRY_SWITCH_MARGIN = 40;
const EXACT_NODES = 400_000;

function searchBoardOf(input: PositionInput): SearchBoard {
  const { cols, rows, popOut, board, toMove } = input;
  const sb = new SearchBoard(cols, rows, popOut, toMove);
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows && board[c][r] !== null; r++) {
      sb.cells[c * rows + r] = board[c][r] as Colour;
      sb.heights[c] = r + 1;
    }
  }
  return sb;
}

/**
 * The position's value for its side to move: a solved score placed beyond
 * every heuristic one (win > anything searched > draw-ish > … > loss), else
 * the tier's search score.
 */
export function judgePosition(input: PositionInput, tier: AIStrategyId, rng: Rng): number {
  const judge = JUDGES[tier];
  if (judge.exact) {
    const solved = evaluatePosition(input, EXACT_NODES, null);
    if (solved.solved) {
      const v = solved.verdict;
      if (v.kind === "draw") return 0;
      if (v.kind === "win") return SOLVED_BASE - v.discs;
      if (v.kind === "loss") return -(SOLVED_BASE - v.discs);
    }
  }
  const board = searchBoardOf(input);
  if (board.moves(new Int32Array(board.cols * 2)) === 0) return 0;
  return searchBestMove(board, { ...judge.search, rng }).score;
}

function inputOf(state: GameState, board: Board, toMove: Colour): PositionInput {
  return { cols: state.cols, rows: state.rows, popOut: state.config.popOut, board, toMove };
}

/** Columns that can take `n` more discs in turn, from `board` (with a copy per line). */
function* lines(board: Board, rows: number, n: number): Generator<number[]> {
  if (n === 0) {
    yield [];
    return;
  }
  for (let c = 0; c < board.length; c++) {
    const h = board[c].indexOf(null);
    if (h === -1 || h >= rows) continue;
    for (const rest of lines(board, rows, n - 1)) yield [c, ...rest];
  }
}

function dropAll(board: Board, columns: readonly number[], first: Colour): Board {
  const next = board.map((col) => [...col]);
  let colour = first;
  for (const c of columns) {
    next[c][next[c].indexOf(null)] = colour;
    colour = other(colour);
  }
  return next;
}

/** A board's key, the same for it and its mirror image (both judge alike). */
function boardKey(board: Board): string {
  const cols = board.map((col) => col.map((v) => (v === null ? "." : v)).join(""));
  const key = cols.join("/");
  const mirrored = [...cols].reverse().join("/");
  return key < mirrored ? key : mirrored;
}

/**
 * The opener's next disc: the first disc of the most level line of the discs
 * still to place before the chooser decides. Lines are judged by the
 * position they leave (transpositions judged once); ties are broken at random.
 */
function levelPlacement(state: GameState, tier: AIStrategyId, rng: Rng): Action {
  const left = OPENING_DISCS[state.config.opening] - state.moves.length;
  const after = left % 2 === 0 ? state.toMove : other(state.toMove);
  const judged = new Map<string, number>();
  let best: number[][] = [];
  let bestBalance = Number.POSITIVE_INFINITY;
  for (const line of lines(state.board, state.rows, left)) {
    const board = dropAll(state.board, line, state.toMove);
    const key = boardKey(board);
    let value = judged.get(key);
    if (value === undefined) {
      value = judgePosition(inputOf(state, board, after), tier, rng);
      judged.set(key, value);
    }
    const balance = Math.abs(value);
    if (balance < bestBalance) {
      bestBalance = balance;
      best = [line];
    } else if (balance === bestBalance) best.push(line);
  }
  const pick = best[Math.floor(rng() * best.length)] ?? [0];
  return { type: "drop", column: pick[0] };
}

/** Sentry's placement: a random column, leaning to the centre. */
function casualPlacement(state: GameState, rng: Rng): Action {
  const centre = (state.cols - 1) / 2;
  const open = Array.from({ length: state.cols }, (_, c) => c).filter(
    (c) => state.board[c].indexOf(null) !== -1,
  );
  const weights = open.map((c) => state.cols - Math.abs(c - centre));
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < open.length; i++) {
    r -= weights[i];
    if (r <= 0) return { type: "drop", column: open[i] };
  }
  return { type: "drop", column: open[open.length - 1] };
}

/**
 * Switch or keep: the chooser holds the colour to move. A value below zero
 * means the other colour is better — take it. Sentry only switches when the
 * difference is plain.
 */
function chooseColour(state: GameState, tier: AIStrategyId, rng: Rng): Action {
  const value = judgePosition(inputOf(state, state.board, state.toMove), tier, rng);
  const margin = tier === "blocker" ? SENTRY_SWITCH_MARGIN : 0;
  return value < -margin ? { type: "switch" } : { type: "keep" };
}

/** Is the AI to act in the opening rule's part of the game (placing for it, or choosing)? */
export function inOpening(state: GameState): boolean {
  if (state.openingStage !== null) return true;
  // The pie rule's one disc is placed before any stage starts.
  return state.config.opening === "pie" && state.moves.length === 0;
}

/** The opening move of an AI seat (see `inOpening`). */
export function pickOpeningAction(state: GameState, tier: AIStrategyId, rng: Rng): Action {
  if (state.openingStage === "choose") return chooseColour(state, tier, rng);
  return tier === "blocker" ? casualPlacement(state, rng) : levelPlacement(state, tier, rng);
}
