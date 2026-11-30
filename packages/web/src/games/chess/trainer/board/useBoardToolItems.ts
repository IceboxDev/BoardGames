import { useNavigate, useSearchParams } from "react-router-dom";
import type { GameMenuItem } from "../../../../components/game-layout";
import { playFromHereUrl } from "../../logic/play-line";

/** The header's Flip and ▶ Play as phone ☰ menu items (the bar's ‹ › walk the line). */
export function useBoardToolItems(ply: number, onFlip: () => void): GameMenuItem[] {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const line = (params.get("line") ?? "").split(".").filter(Boolean).slice(0, ply);
  const side = params.get("side") === "b" ? "b" : "w";
  return [
    { id: "flip", label: "⇅ Flip board", group: "view", onSelect: onFlip },
    {
      id: "play-from-here",
      label: "▶ Play from here",
      group: "export",
      hint: "Play this position against the AI",
      onSelect: () => navigate(playFromHereUrl(line, side)),
    },
  ];
}
