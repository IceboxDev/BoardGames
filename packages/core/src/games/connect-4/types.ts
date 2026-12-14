import type { Connect4Config } from "./manifest";
import type { AIStrategyId } from "./strategy-info";

export type { AIStrategyId } from "./strategy-info";
export { AI_STRATEGY_DESCRIPTIONS, AI_STRATEGY_LABELS } from "./strategy-info";

/** A seat at the table: who plays, whatever colour they hold. */
export type Seat = 0 | 1;

/** A disc colour: 0 is Red (always moves first), 1 is Yellow. */
export type Colour = 0 | 1;

export const RED: Colour = 0;
export const YELLOW: Colour = 1;

/** `board[column][row]` holds a disc's colour, row 0 at the bottom. */
export type Board = (Colour | null)[][];

export interface Cell {
  column: number;
  row: number;
}

/**
 * How a game opens (RULES.md "Opening rules"): plainly, with the pie rule
 * (after Red's first disc the second seat may take Red) or the swap rule
 * (the opener places Red, Yellow, Red, then the second seat may take Red).
 */
export type OpeningRule = "none" | "pie" | "swap";

/**
 * Where a game is in its opening: the opener placing the swap rule's three
 * discs, or the second seat choosing its colour. `null` once play is open.
 */
export type OpeningStage = "placing" | "choose" | null;

export type Action =
  | { type: "drop"; column: number }
  | { type: "pop"; column: number }
  /** The choosing seat takes the other colour (pie / swap rule). */
  | { type: "switch" }
  /** The choosing seat keeps its colour. */
  | { type: "keep" }
  | { type: "resign" }
  | { type: "continue" };

/** A disc move as it happened: where a drop landed, or which column was popped. */
export interface MoveRecord {
  type: "drop" | "pop";
  column: number;
  /** The row a drop landed in; 0 for a pop. */
  row: number;
  /** The seat that made the move (in the swap rule the opener places both colours). */
  player: Seat;
  /** The colour of the disc dropped, or of the side that popped. */
  colour: Colour;
}

/** The pie / swap rule's choice: made after `after` discs, by `seat`. */
export interface ColourDecision {
  after: number;
  seat: Seat;
  switched: boolean;
}

export type EndReason =
  | "connect"
  | "full"
  | "repetition"
  | "resign"
  | "stalemate"
  /** PopOut's backstop: a game still going after `POPOUT_MOVE_CAP` moves. */
  | "move-cap";

export interface GameRecord {
  /** The seat that opened the game (it held Red until any switch). */
  firstPlayer: Seat;
  moves: MoveRecord[];
  winner: Seat | null;
  reason: EndReason;
  /** The resigning seat, for `reason: "resign"`. */
  resigned?: Seat;
  winningCells: Cell[];
  opening: OpeningRule;
  /** The colour choice, when the opening rule asked for one and it was made. */
  decision?: ColourDecision;
  /** Each seat's colour as the game ended. */
  seatColour: [Colour, Colour];
}

export type Phase = "playing" | "between-games" | "game-over";

export interface GameState {
  config: Connect4Config;
  cols: number;
  rows: number;
  seed: number;
  /** One per seat; `null` is a person. */
  strategies: (AIStrategyId | null)[];
  phase: Phase;
  /** 0-based index of the game being played (or just finished) in the series. */
  gameIndex: number;
  board: Board;
  /** The colour whose disc comes next. */
  toMove: Colour;
  /** The seat that must act now: the one holding `toMove`, or the opener while placing. */
  currentPlayer: Seat;
  /** This game's opener (held Red at the start). */
  firstPlayer: Seat;
  /** Each seat's colour in this game. */
  seatColour: [Colour, Colour];
  openingStage: OpeningStage;
  decision: ColourDecision | null;
  /** The current game's moves. */
  moves: MoveRecord[];
  /** PopOut only: how often each position (board + side to move) has occurred this game. */
  positionCounts: Record<string, number>;
  /** Discs of the four-in-a-row that ended the last game (empty while playing). */
  winningCells: Cell[];
  /** Games won per seat (draws count for nobody). */
  wins: [number, number];
  /** Finished games, the current one included once it ends. */
  games: GameRecord[];
  /** Set when the series ends: the winning seat, or `null` for a tied series. */
  seriesWinner: Seat | null;
}

export interface Connect4PlayerView {
  config: Connect4Config;
  cols: number;
  rows: number;
  phase: Phase;
  gameIndex: number;
  board: Board;
  toMove: Colour;
  currentPlayer: Seat;
  firstPlayer: Seat;
  seatColour: [Colour, Colour];
  openingStage: OpeningStage;
  decision: ColourDecision | null;
  moves: MoveRecord[];
  winningCells: Cell[];
  wins: [number, number];
  games: GameRecord[];
  seriesWinner: Seat | null;
  /** Which seats are AI, and which. */
  strategies: (AIStrategyId | null)[];
}

export interface Connect4Result {
  seriesWinner: Seat | null;
  wins: [number, number];
  gamesPlayed: number;
}

export interface AIStrategy {
  pickAction(state: GameState, legal: Action[], player: Seat): Action;
}
