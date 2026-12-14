import { seatColoursAt } from "@boardgames/core/games/connect-4/rules";
import type {
  Colour,
  ColourDecision,
  GameRecord,
  MoveRecord,
  Seat,
} from "@boardgames/core/games/connect-4/types";
import type { LogAction, LogBlock } from "../../components/action-log";
import { colourInk } from "./components/board/palette";
import { decisionText, endWords, seatName } from "./logic/text";

/** A seat's name in the colour it plays (the swap's opener places a Yellow disc in Yellow). */
function who(seat: Seat, colour: Colour, names: readonly string[]) {
  return { text: seatName(seat, names), bold: true, color: colourInk(colour) };
}

function decisionLine(
  decision: ColourDecision,
  firstPlayer: Seat,
  names: readonly string[],
): LogAction {
  const before = seatColoursAt({ firstPlayer }, 0)[decision.seat];
  return {
    key: "decision",
    icon: "⇄",
    variant: "neutral",
    spans: [decisionText(decision, before, names)],
  };
}

/** The game's lines: its moves with the colour choice where it came. */
function gameLines(
  moves: readonly MoveRecord[],
  decision: ColourDecision | null | undefined,
  firstPlayer: Seat,
  names: readonly string[],
): LogAction[] {
  const lines = moves.map((m, j) => moveLine(m, j, names));
  if (decision) lines.splice(decision.after, 0, decisionLine(decision, firstPlayer, names));
  return lines;
}

function moveLine(move: MoveRecord, index: number, names: readonly string[]): LogAction {
  return {
    key: index,
    icon: move.type === "drop" ? "↓" : "↑",
    variant: "action",
    spans: [
      who(move.player, move.colour, names),
      move.type === "drop"
        ? ` drops in column ${move.column + 1}`
        : ` pops column ${move.column + 1}`,
    ],
  };
}

const END_LINE: Record<GameRecord["reason"], Pick<LogAction, "icon" | "variant">> = {
  connect: { icon: "★", variant: "success" },
  resign: { icon: "⚑", variant: "warning" },
  full: { icon: "=", variant: "neutral" },
  repetition: { icon: "=", variant: "neutral" },
  stalemate: { icon: "=", variant: "neutral" },
  "move-cap": { icon: "=", variant: "neutral" },
};

function endLine(game: GameRecord, names: readonly string[]): LogAction {
  const words = endWords(game, names);
  return {
    key: "end",
    ...END_LINE[game.reason],
    spans:
      words.actor === null
        ? [words.log]
        : [who(words.actor, game.seatColour[words.actor], names), words.log],
  };
}

/**
 * The History rail: one block per game of the series, every move in order,
 * then how the game ended. The game in progress comes last.
 */
export function mapConnect4Log(
  games: readonly GameRecord[],
  current: {
    moves: readonly MoveRecord[];
    inProgress: boolean;
    decision?: ColourDecision | null;
    firstPlayer: Seat;
  },
  names: readonly string[],
): LogBlock[] {
  const blocks: LogBlock[] = games.map((game, i) => ({
    key: i,
    label: `Game ${i + 1}`,
    actions: [
      ...gameLines(game.moves, game.decision, game.firstPlayer, names),
      endLine(game, names),
    ],
  }));
  if (current.inProgress) {
    blocks.push({
      key: games.length,
      label: `Game ${games.length + 1}`,
      actions: gameLines(current.moves, current.decision, current.firstPlayer, names),
    });
  }
  return blocks;
}
