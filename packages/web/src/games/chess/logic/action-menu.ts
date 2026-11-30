import type { ChessAction } from "@boardgames/core/games/chess/schemas";
import type { GameMenuItem } from "../../../components/game-layout";

export const has = (legal: readonly ChessAction[], kind: ChessAction["kind"]) =>
  legal.find((a) => a.kind === kind);

export const claimsOf = (legal: readonly ChessAction[]) =>
  legal.filter((a): a is Extract<ChessAction, { kind: "claim-draw" }> => a.kind === "claim-draw");

/**
 * The bar's buttons as the phone ☰ menu's items (the wide bar stays as it
 * is): offers, takebacks, claims and resign, then Flip and sound. The answers
 * to an opponent's offer are not here — they are `ChessNotice`, always in view.
 */
export function chessMenuItems({
  legal,
  send,
  onResign,
  onFlip,
  muted,
  onToggleMute,
}: {
  legal: readonly ChessAction[];
  send: (action: ChessAction) => void;
  /** Resign through the board's confirm dialog. */
  onResign: () => void;
  onFlip: () => void;
  muted: boolean;
  onToggleMute: () => void;
}): GameMenuItem[] {
  const items: GameMenuItem[] = [];
  const add = (action: ChessAction | undefined, id: string, label: string, hint?: string) => {
    if (action) items.push({ id, label, group: "game", hint, onSelect: () => send(action) });
  };
  add(has(legal, "takeback"), "takeback", "↶ Takeback", "Take back your last move");
  add(has(legal, "request-takeback"), "request-takeback", "↶ Ask takeback");
  add(has(legal, "offer-draw"), "offer-draw", "½ Offer draw");
  for (const claim of claimsOf(legal)) {
    add(
      claim,
      `claim-${claim.reason}`,
      claim.reason === "abandon" ? "Call it a draw" : "½ Claim draw",
      claim.reason === "threefold"
        ? "The position has appeared three times"
        : claim.reason === "fifty-move"
          ? "Fifty moves without a capture or pawn move"
          : "Your opponent left the game",
    );
  }
  add(has(legal, "claim-win"), "claim-win", "Claim victory", "Your opponent left the game");
  if (has(legal, "resign")) {
    items.push({
      id: "resign",
      label: "⚑ Resign",
      group: "game",
      tone: "danger",
      onSelect: onResign,
    });
  }
  items.push(
    { id: "flip", label: "⇅ Flip board", group: "view", onSelect: onFlip },
    { id: "sound", label: "Sound", group: "view", pressed: !muted, onSelect: onToggleMute },
  );
  return items;
}

const ANSWERS: readonly ChessAction["kind"][] = [
  "accept-draw",
  "decline-draw",
  "accept-takeback",
  "decline-takeback",
];

/** An opponent's offer waits for this player's answer. */
export const awaitsAnswer = (legal: readonly ChessAction[]) =>
  legal.some((a) => ANSWERS.includes(a.kind));
