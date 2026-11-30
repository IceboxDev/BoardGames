import type { Color } from "@boardgames/core/games/chess/engine/types";
import { ChessConfigSchema } from "@boardgames/core/games/chess/manifest";
import { useNavigate } from "react-router-dom";
import type { GameMenuItem } from "../../../components/game-layout";
import { playFromHereUrl } from "./play-line";

/**
 * "Play from here" as a phone ☰ menu item builder: `(moves, side, before?)
 * => item`, or `null` where the button would be hidden.
 */
export function usePlayFromHereItem(): (
  moves: readonly string[],
  side: Color,
  before?: () => void,
) => GameMenuItem | null {
  const navigate = useNavigate();
  return (moves, side, before) =>
    ChessConfigSchema.shape.openingMoves.safeParse(moves).success
      ? {
          id: "play-from-here",
          label: "▶ Play from here",
          group: "export",
          hint: "Play this position against the AI",
          onSelect: () => {
            before?.();
            navigate(playFromHereUrl(moves, side), { replace: true });
          },
        }
      : null;
}
