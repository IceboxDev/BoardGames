/**
 * Board Game Arena's Connect Four, folded from the bridge's raw events (one
 * `gamedatas` checkpoint + the notification stream, `bga/envelope.ts`) into
 * our own game record: the moves in order with their colours, the pie / swap
 * choice, who won and how. The analysis board takes it from there.
 *
 * BGA's format, from a real capture (`fixtures/real-capture.jsonl`, 2026-12-12,
 * a 7×6 game with no opening rule):
 * - a disc is `playDisc {player_id, x, y}`: `x` is the column counted from 1,
 *   `y` the row counted from 1 at the TOP (we take the row from gravity);
 * - `gamedatas.board` is `[{x, y, player}]` with the same numbering,
 *   `board_size` is rows then columns as digits ("67" = 6 rows × 7 columns,
 *   "1010"), and the current state's `possibleMoves` is a column → row grid,
 *   so its shape is the board's; seats follow `playerorder`; Red is `ff0000`
 *   and moves first;
 * - a four ends with `won {player_id, win1…3}` and state 99 (`gameEnd`);
 * - the table id is in each packet's channel, `/table/t<id>`.
 * - the opening rule is table option 101 (1 none, 2 pie, 3 swap; option 100 is
 *   the board size), sent in `tableInfosChanged`; the choice is state 13
 *   `playerTurnOrSwap`, whose actions are `playDisc` (keep) and `swapPieces`.
 * Still PROVISIONAL: the switch's own notification (any type saying swap /
 * switch) and a resignation — read defensively until a capture has them. Whatever isn't understood is listed in
 * `unknownTypes`, and every disc is replayed through our rules — a mismatch
 * lands in `problems`, never silently in the record.
 */

import { asRecord, type BgaBridgeEvent, extractNotifs, num } from "../../../bga/envelope";
import { colourAfter, linesThrough, OPENING_DISCS, seatOf } from "../rules";
import type {
  Board,
  Cell,
  Colour,
  ColourDecision,
  EndReason,
  GameRecord,
  MoveRecord,
  OpeningRule,
  Seat,
} from "../types";

export interface BgaConnect4Player {
  id: string;
  name: string;
}

export interface BgaConnect4View {
  tableId: string | null;
  cols: number;
  rows: number;
  opening: OpeningRule;
  /** Seat order = BGA's player order. */
  players: BgaConnect4Player[];
  /** The seat that held Red at the start (it moved first). */
  firstPlayer: Seat;
  moves: MoveRecord[];
  decision: ColourDecision | null;
  /** Each seat's colour now. */
  seatColour: [Colour, Colour];
  toMove: Colour;
  finished: boolean;
  winner: Seat | null;
  reason: EndReason | null;
  winningCells: Cell[];
  /** The first moves' order was guessed (the bridge joined mid-game): don't grade them. */
  reconstructed: number;
  /** BGA's clocks: each seat's seconds left at `at` (epoch ms), the running one counting down. */
  clock: BgaClock | null;
  /** Anything that didn't replay through our rules. */
  problems: string[];
  unknownTypes: string[];
}

export interface BgaClock {
  remaining: [number, number];
  at: number;
  /** The seat whose clock runs now (null between turns and after the game). */
  running: Seat | null;
}

/** Seconds a seat has left at `now` (the running clock counts down from its snapshot). */
export function clockLeft(clock: BgaClock, seat: Seat, now: number): number {
  const base = clock.remaining[seat];
  return clock.running === seat ? Math.max(0, base - (now - clock.at) / 1000) : base;
}

export interface BgaConnect4Fold {
  view: BgaConnect4View | null;
  seenUids: Set<string>;
  /** Player id → seat. */
  seats: Map<string, Seat>;
  scores: Map<string, number>;
}

export function initConnect4Fold(): BgaConnect4Fold {
  return { view: null, seenUids: new Set(), seats: new Map(), scores: new Map() };
}

// ── Readers (provisional: see the header) ───────────────────────────────────

const pick = (rec: Record<string, unknown>, keys: readonly string[]): unknown => {
  for (const key of keys) if (rec[key] !== undefined) return rec[key];
  return undefined;
};

/** BGA numbers columns from 1. */
const COLUMN_KEYS = ["x", "col", "column"] as const;
const columnOf = (rec: Record<string, unknown>): number | null => {
  const x = num(pick(rec, COLUMN_KEYS));
  return x === null ? null : x - 1;
};
const PLAYER_KEYS = ["player_id", "playerId", "player"] as const;
const SWITCH_TYPE = /swap|switch|pie|exchange/i;
const KEEP_TYPE = /keep|noswap|no_swap|decline|refuse/i;

/** A BGA colour hex as Red or Yellow (null when it is neither). */
export function colourOfHex(hex: unknown): Colour | null {
  if (typeof hex !== "string") return null;
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return null;
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => Number.parseInt(h, 16));
  if (r > 160 && g < 110 && b < 110) return 0;
  if (r > 160 && g > 150 && b < 120) return 1;
  return null;
}

/** "8x9" / { rows, cols } / width+height, anywhere obvious in gamedatas: columns × rows. */
function readSize(gd: Record<string, unknown>): { cols: number; rows: number } {
  // The legal-moves grid is the board itself: column → row → playable.
  const grid = asRecord(asRecord(asRecord(gd.gamestate).args).possibleMoves);
  const gridCols = Object.keys(grid).length;
  const gridRows = Object.keys(asRecord(Object.values(grid)[0])).length;
  if (gridCols >= 4 && gridRows >= 4) return { cols: gridCols, rows: gridRows };
  const digits = gd.board_size;
  if (typeof digits === "string" && /^\d+$/.test(digits)) {
    if (digits.length === 2) return { rows: Number(digits[0]), cols: Number(digits[1]) };
    if (digits.length === 4) {
      return { rows: Number(digits.slice(0, 2)), cols: Number(digits.slice(2)) };
    }
  }
  const cols = num(pick(gd, ["cols", "columns", "width", "nb_cols", "board_width"]));
  const rows = num(pick(gd, ["rows", "height", "nb_rows", "board_height"]));
  if (cols && rows) return { cols, rows };
  const name = pick(gd, ["board_size", "boardSize", "size"]);
  if (typeof name === "string") {
    const m = /(\d+)\s*x\s*(\d+)/i.exec(name);
    // BGA names rows × columns ("6x7" is the classic 7 wide, 6 high).
    if (m) return { cols: Number(m[2]), rows: Number(m[1]) };
  }
  const board = gd.board;
  if (Array.isArray(board) && Array.isArray(board[0])) {
    return { cols: board.length, rows: (board[0] as unknown[]).length };
  }
  return { cols: 7, rows: 6 };
}

function readOpening(gd: Record<string, unknown>): OpeningRule {
  const text = JSON.stringify(
    pick(gd, ["opening", "opening_rule", "options", "game_options"]) ?? "",
  );
  if (/swap/i.test(text)) return "swap";
  if (/pie/i.test(text)) return "pie";
  return "none";
}

/** Every occupied cell of a gamedatas board: as [column][row] or as {x, y, player} records. */
function readCells(
  gd: Record<string, unknown>,
  rows: number,
): { column: number; y: number; owner: string }[] {
  const out: { column: number; y: number; owner: string }[] = [];
  const board = gd.board;
  if (Array.isArray(board) && Array.isArray(board[0])) {
    board.forEach((col, column) => {
      (col as unknown[]).forEach((v, y) => {
        if (v !== null && v !== undefined && v !== "" && v !== 0 && v !== "0") {
          out.push({ column, y, owner: String(v) });
        }
      });
    });
    return out;
  }
  for (const value of Object.values(asRecord(board ?? gd.discs ?? gd.tokens))) {
    const rec = asRecord(value);
    const column = columnOf(rec);
    const y = num(pick(rec, ["y", "row"]));
    const owner = pick(rec, ["player", "player_id", "owner", "color", "colour"]);
    if (column !== null && y !== null && owner !== undefined && owner !== null) {
      // BGA counts rows from 1 at the top: turn it into a height from the bottom.
      out.push({ column, y: rows - y, owner: String(owner) });
    }
  }
  return out;
}

// ── The fold ────────────────────────────────────────────────────────────────

function emptyBoard(cols: number, rows: number): Board {
  return Array.from({ length: cols }, () => Array<Colour | null>(rows).fill(null));
}

function boardOf(view: BgaConnect4View): Board {
  const board = emptyBoard(view.cols, view.rows);
  for (const m of view.moves) board[m.column][m.row] = m.colour;
  return board;
}

/**
 * BGA's `reflexion.total` (player id → seconds left, numbers or strings) as a
 * clock snapshot taken at `ts`; null when it names neither seat.
 */
function readClock(
  fold: BgaConnect4Fold,
  reflexion: Record<string, unknown>,
  active: unknown,
  ts: number,
): BgaClock | null {
  const total = asRecord(reflexion.total);
  const remaining: [number, number] = [Number.NaN, Number.NaN];
  for (const [id, value] of Object.entries(total)) {
    const seat = fold.seats.get(id);
    const seconds = num(value);
    if (seat !== undefined && seconds !== null) remaining[seat] = seconds;
  }
  if (Number.isNaN(remaining[0]) && Number.isNaN(remaining[1])) return null;
  const previous = fold.view?.clock?.remaining;
  for (const seat of [0, 1] as const) {
    if (Number.isNaN(remaining[seat])) remaining[seat] = previous?.[seat] ?? 0;
  }
  const running = active != null ? (fold.seats.get(String(active)) ?? null) : null;
  return { remaining, at: ts, running };
}

function applyGamedatas(fold: BgaConnect4Fold, payload: unknown, ts: number): void {
  const gd = asRecord(payload);
  const { cols, rows } = readSize(gd);
  const seatOrder = Array.isArray(gd.playerorder) ? gd.playerorder.map(String) : [];
  const players = Object.entries(asRecord(gd.players))
    .map(([id, p]) => {
      const rec = asRecord(p);
      const pid = String(rec.id ?? id);
      const at = seatOrder.indexOf(pid);
      return {
        id: pid,
        name: String(rec.name ?? rec.player_name ?? id),
        no: at >= 0 ? at : (num(rec.no ?? rec.player_no) ?? 0),
        colour: colourOfHex(rec.color ?? rec.player_color),
      };
    })
    .sort((a, b) => a.no - b.no)
    .slice(0, 2);
  fold.seats = new Map(players.map((p, i) => [p.id, i as Seat]));
  // The colours now (a checkpoint after a switch shows the switched colours).
  const red = players.findIndex((p) => p.colour === 0);
  const redSeat: Seat = red === 1 ? 1 : 0;
  const seatColour: [Colour, Colour] = redSeat === 0 ? [0, 1] : [1, 0];
  const gamestate = asRecord(gd.gamestate);
  const clock = readClock(
    fold,
    asRecord(gamestate.reflexion ?? asRecord(gamestate.args).reflexion),
    gamestate.type === "activeplayer" ? gamestate.active_player : null,
    ts,
  );
  const view: BgaConnect4View = {
    tableId: gd.table_id != null ? String(gd.table_id) : (fold.view?.tableId ?? null),
    cols,
    rows,
    opening: readOpening(gd),
    players: players.map(({ id, name }) => ({ id, name })),
    firstPlayer: redSeat,
    moves: [],
    decision: null,
    seatColour,
    toMove: 0,
    finished: false,
    winner: null,
    reason: null,
    winningCells: [],
    reconstructed: 0,
    clock,
    problems: [],
    unknownTypes: [],
  };
  // Discs already down: their order is guessed (any order the rules allow).
  const colourOfOwner = (owner: string): Colour | null => {
    const seat = fold.seats.get(owner);
    if (seat !== undefined) return seatColour[seat];
    const hex = colourOfHex(owner);
    if (hex !== null) return hex;
    if (owner === "1") return 0;
    if (owner === "2") return 1;
    return null;
  };
  const columns: Colour[][] = Array.from({ length: cols }, () => []);
  const cells = readCells(gd, rows).filter((cell) => {
    const readable = colourOfOwner(cell.owner) !== null && cell.column >= 0 && cell.column < cols;
    if (!readable)
      view.problems.push(`An unreadable disc in the checkpoint: ${JSON.stringify(cell)}`);
    return readable;
  });
  // Stack each column from the bottom up.
  for (let c = 0; c < cols; c++) {
    const own = cells.filter((cell) => cell.column === c).sort((a, b) => a.y - b.y);
    columns[c] = own.flatMap((cell) => {
      const colour = colourOfOwner(cell.owner);
      return colour === null ? [] : [colour];
    });
  }
  // A checkpoint after a page reload: keep the order already known when it still fits.
  const prior = fold.view;
  const known =
    prior && prior.cols === cols && prior.rows === rows && fitsUnder(prior.moves, columns)
      ? prior.moves.map((m) => m.column)
      : (readHistory(gd, cols) ?? []);
  const start = fitsUnder(known.map(columnMove), columns) ? known : [];
  const order = reconstructOrder(columns, rows, start);
  if (order === null && cells.length > 0) {
    view.problems.push("The checkpoint's discs can't come from a legal game.");
  }
  const fromPrior = prior !== null && start.length > 0 && start === known && known.length > 0;
  if (fromPrior && prior) {
    view.decision = prior.decision;
    view.opening = prior.opening === "none" ? view.opening : prior.opening;
    view.firstPlayer = prior.firstPlayer;
    view.seatColour = prior.seatColour;
  }
  // While guessed discs go down, nothing is inferred from them (a kept colour, say).
  view.reconstructed = Number.POSITIVE_INFINITY;
  for (const column of order ?? []) applyDisc(view, column, null);
  if (fromPrior && prior) {
    prior.moves.forEach((m, i) => {
      if (view.moves[i]) view.moves[i].player = m.player;
    });
  }
  view.reconstructed =
    start.length === 0 ? view.moves.length : fromPrior ? (prior?.reconstructed ?? 0) : 0;
  // Red then Yellow: two discs or fewer can only have come in one order.
  if (start.length === 0 && view.moves.length <= 2) view.reconstructed = 0;
  // A checkpoint taken while the second player chooses names the rule.
  if (num(asRecord(gd.gamestate).id) === CHOOSE_STATE) enterChoice(view);
  const missed = view.moves.length - start.length;
  if (start.length > 0 && missed > 0) {
    view.problems.push(
      `${missed} disc${missed === 1 ? " was" : "s were"} missed during a reload; their order is a guess.`,
    );
  }
  fold.view = view;
}

/**
 * An order the discs could have been played in: colours alternate from Red,
 * each column bottom up, no four before the last disc. Depth-first; null when
 * there is none.
 */
export function reconstructOrder(
  columns: readonly Colour[][],
  rows: number,
  /** Moves known to have come first, as columns. */
  start: readonly number[] = [],
): number[] | null {
  const total = columns.reduce((n, c) => n + c.length, 0);
  const reds = columns.reduce((n, c) => n + c.filter((v) => v === 0).length, 0);
  if (reds !== total - reds && reds !== total - reds + 1) return null;
  const board = emptyBoard(columns.length, rows);
  const height = columns.map(() => 0);
  const order: number[] = [];
  for (const c of start) {
    board[c][height[c]] = columns[c][height[c]];
    height[c]++;
    order.push(c);
  }
  const seen = new Set<string>();
  const dfs = (colour: Colour): boolean => {
    if (order.length === total) return true;
    const key = height.join(",");
    if (seen.has(key)) return false;
    for (let c = 0; c < columns.length; c++) {
      if (height[c] >= columns[c].length || columns[c][height[c]] !== colour) continue;
      const row = height[c];
      board[c][row] = colour;
      height[c]++;
      order.push(c);
      const four = linesThrough(board, c, row).length > 0;
      if ((!four || order.length === total) && dfs(colour === 0 ? 1 : 0)) return true;
      order.pop();
      height[c]--;
      board[c][row] = null;
    }
    seen.add(key);
    return false;
  };
  return dfs(start.length % 2 === 0 ? 0 : 1) ? order : null;
}

/** A column as a bare move, for `fitsUnder`. */
const columnMove = (column: number, i: number): Pick<MoveRecord, "column" | "colour"> => ({
  column,
  colour: (i % 2) as Colour,
});

/** Do these moves, stacked, sit at the bottom of the checkpoint's columns (same colours)? */
function fitsUnder(
  moves: readonly Pick<MoveRecord, "column" | "colour">[],
  columns: readonly Colour[][],
): boolean {
  const height = columns.map(() => 0);
  for (const m of moves) {
    const col = columns[m.column];
    if (!col || col[height[m.column]] !== m.colour) return false;
    height[m.column]++;
  }
  return true;
}

/** A move list in gamedatas, if the game keeps one: the columns in order. */
function readHistory(gd: Record<string, unknown>, cols: number): number[] | null {
  const list = pick(gd, ["moves", "history", "move_history", "log"]);
  if (!Array.isArray(list)) return null;
  const out: number[] = [];
  for (const entry of list) {
    const column = columnOf(asRecord(entry));
    if (column === null || column < 0 || column >= cols) return null;
    out.push(column);
  }
  return out;
}

function seatOfPlayer(fold: BgaConnect4Fold, args: Record<string, unknown>): Seat | null {
  const id = pick(args, PLAYER_KEYS);
  return id === undefined ? null : (fold.seats.get(String(id)) ?? null);
}

/** One disc into `column`: its colour alternates; the row comes from gravity. */
function applyDisc(view: BgaConnect4View, column: number, placer: Seat | null): void {
  if (view.finished) {
    view.problems.push(`A disc in column ${column + 1} after the game ended.`);
    return;
  }
  const board = boardOf(view);
  const row = board[column]?.indexOf(null) ?? -1;
  if (column < 0 || column >= view.cols || row < 0) {
    view.problems.push(`Column ${column + 1} can't take a disc.`);
    return;
  }
  const colour = colourAfter(view.moves);
  // The chooser played on without a switch notification: they kept their colour.
  const discs = OPENING_DISCS[view.opening];
  if (discs > 0 && !view.decision && view.moves.length === discs && view.reconstructed <= discs) {
    view.decision = { after: discs, seat: (1 - view.firstPlayer) as Seat, switched: false };
  }
  const player = placer ?? seatOf(view.seatColour, colour);
  board[column][row] = colour;
  view.moves.push({ type: "drop", column, row, colour, player });
  view.toMove = colour === 0 ? 1 : 0;
  const four = linesThrough(board, column, row);
  if (four.length > 0) {
    view.finished = true;
    view.reason = "connect";
    view.winner = seatOf(view.seatColour, colour);
    view.winningCells = four;
  } else if (view.moves.length >= view.cols * view.rows) {
    view.finished = true;
    view.reason = "full";
  }
}

function applySwitch(view: BgaConnect4View, seat: Seat | null, switched: boolean): void {
  if (view.decision) return;
  const after = view.moves.length;
  if (view.opening === "none") view.opening = after >= 3 ? "swap" : "pie";
  const chooser = seat ?? ((1 - view.firstPlayer) as Seat);
  view.decision = { after, seat: chooser, switched };
  if (switched) view.seatColour = [view.seatColour[1], view.seatColour[0]];
}

function applyNotif(
  fold: BgaConnect4Fold,
  type: string,
  args: Record<string, unknown>,
  ts: number,
): void {
  const view = fold.view;
  if (!view) return;
  const seat = seatOfPlayer(fold, args);
  const score = num(pick(args, ["score", "new_score", "player_score"]));
  if (seat !== null && score !== null) fold.scores.set(String(pick(args, PLAYER_KEYS)), score);

  if (SWITCH_TYPE.test(type) && !KEEP_TYPE.test(type)) {
    applySwitch(view, seat, true);
    return;
  }
  if (KEEP_TYPE.test(type)) {
    applySwitch(view, seat, false);
    return;
  }
  if (type === "playDisc" || (seat !== null && /disc|token|drop/i.test(type))) {
    const column = columnOf(args);
    if (column !== null) applyDisc(view, column, seat);
    return;
  }
  if (type === "won") {
    // Our rules found the four already; this only confirms the winner.
    if (!view.finished) {
      view.finished = true;
      view.reason = "connect";
      view.winner = seat;
    } else if (view.winner !== seat) {
      view.problems.push("BGA named a different winner than the board shows.");
    }
    return;
  }
  if (type === "tableInfosChanged") {
    const rule = num(asRecord(asRecord(asRecord(args).options)["101"]).value);
    const opening: OpeningRule | null = rule === 2 ? "pie" : rule === 3 ? "swap" : null;
    if (opening && view.opening === "none" && !view.decision) view.opening = opening;
    // The final result ranks the players: it names the winner of a game that
    // ended without a four (a resignation or the clock).
    const result = asRecord(asRecord(args).result);
    if (view.finished && view.reason === "resign" && Array.isArray(result.player)) {
      const first = result.player.map(asRecord).find((r) => num(r.gamerank) === 1);
      const winner = first ? fold.seats.get(String(first.player_id)) : undefined;
      const tie = result.player.map(asRecord).every((r) => num(r.gamerank) === 1);
      if (winner !== undefined && !tie) view.winner = winner;
    }
    return;
  }
  if (type === "gameStateChange") {
    const state = asRecord(args);
    if (num(state.id) === CHOOSE_STATE) enterChoice(view);
    const over = state.name === "gameEnd" || num(state.id) === 99;
    // Every state change carries the clocks; a player's clock runs on their turn.
    const active = state.type === "activeplayer" && !over ? state.active_player : null;
    const clock = readClock(fold, asRecord(state.reflexion), active, ts);
    if (clock) view.clock = clock;
    else if (view.clock) view.clock = { ...view.clock, running: null };
    if (over && !view.finished) endWithoutFour(fold, view);
    if (over && view.clock) view.clock = { ...view.clock, running: null };
    return;
  }
  if (type === "updateReflexionTime") {
    // The time a move earns (capped at `max`); the next state change re-snapshots anyway.
    const delta = num(args.delta);
    const max = num(args.max);
    if (view.clock && seat !== null && delta !== null) {
      const remaining: [number, number] = [...view.clock.remaining];
      remaining[seat] =
        max !== null ? Math.min(max, remaining[seat] + delta) : remaining[seat] + delta;
      view.clock = { ...view.clock, remaining };
    }
    return;
  }
  if (!IGNORED.has(type) && !view.unknownTypes.includes(type)) view.unknownTypes.push(type);
}

/** BGA's `playerTurnOrSwap`: the second player keeps (plays a disc) or swaps. */
const CHOOSE_STATE = 13;

/** The choice comes after one disc (pie) or three (swap): that names the rule. */
function enterChoice(view: BgaConnect4View): void {
  if (view.opening !== "none" || view.decision) return;
  if (view.moves.length === 1) view.opening = "pie";
  else if (view.moves.length === 3) view.opening = "swap";
}

/** BGA's framework notifications that say nothing about the board. */
const IGNORED = new Set([
  "simpleNote",
  "simpleNode",
  "message",
  "gameStateMultipleActiveUpdate",
  "yourturnack",
  "wouldlikethink",
  "updateSpectatorList",
  "infomsg",
  "updatePlayerTableStatus",
  "resultsAvailable",
  "proposeRematch",
  "updateReputation",
]);

/** The game ended with no four and room on the board: someone resigned or ran out of time. */
function endWithoutFour(fold: BgaConnect4Fold, view: BgaConnect4View): void {
  view.finished = true;
  view.reason = "resign";
  const [a, b] = view.players.map((p) => fold.scores.get(p.id) ?? null);
  if (a !== null && b !== null && a !== b) view.winner = a > b ? 0 : 1;
}

/** Folds one bridge event in (a checkpoint replaces everything). */
export function applyConnect4Event(fold: BgaConnect4Fold, event: BgaBridgeEvent): BgaConnect4Fold {
  if (event.kind === "gamedatas") {
    applyGamedatas(fold, event.payload, event.ts ?? 0);
    return fold;
  }
  if (!fold.view) return fold;
  // Each packet names its table in its channel ("/table/t962082581").
  if (fold.view.tableId === null) {
    const table = /\/table\/t(\d+)/.exec(JSON.stringify(event.payload) ?? "");
    if (table) fold.view.tableId = table[1];
  }
  for (const notif of extractNotifs(event.payload)) {
    // Every notification here moves the game on, so each is applied exactly once.
    if (notif.uid) {
      if (fold.seenUids.has(notif.uid)) continue;
      fold.seenUids.add(notif.uid);
    }
    applyNotif(fold, notif.type, notif.args, event.ts ?? 0);
  }
  return fold;
}

/** Folds a whole event list from scratch. */
export function foldConnect4Events(events: readonly BgaBridgeEvent[]): BgaConnect4View | null {
  const fold = initConnect4Fold();
  for (const event of events) applyConnect4Event(fold, event);
  return fold.view;
}

/** The table as one of our game records, for the analysis board and Match History. */
export function toConnect4Record(view: BgaConnect4View): GameRecord {
  return {
    firstPlayer: view.firstPlayer,
    moves: view.moves,
    winner: view.winner,
    reason: view.reason ?? "resign",
    resigned:
      view.reason === "resign" && view.winner !== null ? ((1 - view.winner) as Seat) : undefined,
    winningCells: view.winningCells,
    opening: view.opening,
    decision: view.decision ?? undefined,
    seatColour: view.seatColour,
  };
}

/** Moves the analysis shouldn't grade: the opening rule's placed discs, or a guessed order. */
export function ungradedMoves(view: BgaConnect4View): number {
  return Math.max(view.reconstructed, OPENING_DISCS[view.opening]);
}
