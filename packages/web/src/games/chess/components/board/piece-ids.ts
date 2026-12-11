import { fileOf, parseSquare, rankOf } from "@boardgames/core/games/chess/engine/board";
import type { PieceChar } from "@boardgames/core/games/chess/engine/types";

let nextPieceId = 1;

export interface IdState {
  readonly fen: string;
  readonly board: readonly (PieceChar | null)[];
  readonly ids: readonly (number | null)[];
  /** The move that led to `board` (the caller's `lastMove`), kept to undo it on a step back. */
  readonly lastMove: string | null;
}

export interface Captured {
  readonly id: number;
  readonly piece: PieceChar;
  readonly sq: number;
}

export interface IdUpdate extends IdState {
  /** The piece the last move took, still to be drawn while the mover travels. */
  readonly captured: Captured | null;
}

const isWhite = (p: PieceChar) => p === p.toUpperCase();
const isPawn = (p: PieceChar) => p === "P" || p === "p";
const isKing = (p: PieceChar) => p === "K" || p === "k";

/** The squares of a plain (non-drop) UCI move, or null. */
function squaresOf(uci: string | null): { from: number; to: number; promo: boolean } | null {
  if (!uci || uci.includes("@")) return null;
  const from = parseSquare(uci.slice(0, 2));
  const to = parseSquare(uci.slice(2, 4));
  return from === null || to === null ? null : { from, to, promo: uci.length > 4 };
}

/** The castling rook's squares when `from`→`to` is a king's two-file step. */
const rookOf = (from: number, to: number) =>
  to > from ? { rookFrom: from + 3, rookTo: from + 1 } : { rookFrom: from - 4, rookTo: from - 1 };

/**
 * Stable ids for the pieces, so a moved piece SLIDES rather than one vanishing
 * and another appearing. A piece keeps its id while its square keeps its
 * letter. A step forward hands the mover's id from `from` to `to` along the new
 * position's last move (and the castling rook's with it); a step back hands
 * it back along the move being undone. The piece a forward move took comes
 * back as `captured`, so it can stay on the board until the mover lands.
 */
export function trackIds(
  prev: IdState | null,
  fen: string,
  board: readonly (PieceChar | null)[],
  lastMove: string | null,
): IdUpdate {
  const ids: (number | null)[] = board.map((p, sq) =>
    p && prev && prev.board[sq] === p ? (prev.ids[sq] ?? null) : null,
  );
  let captured: Captured | null = null;
  const stepped = prev !== null && lastMove !== prev.lastMove;

  // Forward: the new position's last move was just played from `prev`.
  const fwd = stepped ? squaresOf(lastMove) : null;
  const mover = fwd && prev ? prev.board[fwd.from] : null;
  const arrived = fwd ? board[fwd.to] : null;
  const forward =
    !!fwd &&
    !!prev &&
    !!mover &&
    !!arrived &&
    prev.ids[fwd.from] != null &&
    (arrived === mover || (fwd.promo && isPawn(mover) && isWhite(mover) === isWhite(arrived)));
  if (forward && fwd && prev && mover) {
    ids[fwd.to] = prev.ids[fwd.from] ?? null;
    if (isKing(mover) && Math.abs(fwd.to - fwd.from) === 2) {
      const { rookFrom, rookTo } = rookOf(fwd.from, fwd.to);
      if (prev.ids[rookFrom] != null) ids[rookTo] = prev.ids[rookFrom] ?? null;
    }
    const taken = prev.board[fwd.to];
    const takenId = prev.ids[fwd.to];
    if (taken && takenId != null && isWhite(taken) !== isWhite(mover)) {
      captured = { id: takenId, piece: taken, sq: fwd.to };
    } else if (!taken && isPawn(mover) && fileOf(fwd.from) !== fileOf(fwd.to)) {
      // En passant: the pawn taken stands beside the mover's start.
      const sq = rankOf(fwd.from) * 8 + fileOf(fwd.to);
      const victim = prev.board[sq];
      const victimId = prev.ids[sq];
      if (victim && victimId != null && !board[sq]) captured = { id: victimId, piece: victim, sq };
    }
  }

  // Back: `prev`'s last move was undone.
  const back = stepped && !forward && prev ? squaresOf(prev.lastMove) : null;
  if (back && prev) {
    const moved = prev.board[back.to];
    const home = board[back.from];
    const movedId = prev.ids[back.to];
    const same =
      !!moved &&
      !!home &&
      (home === moved || (back.promo && isPawn(home) && isWhite(home) === isWhite(moved)));
    if (same && movedId != null && ids[back.from] == null) {
      ids[back.from] = movedId;
      if (moved && isKing(moved) && Math.abs(back.to - back.from) === 2) {
        const { rookFrom, rookTo } = rookOf(back.from, back.to);
        const rookId = prev.ids[rookTo];
        if (rookId != null && board[rookFrom] && ids[rookFrom] == null) ids[rookFrom] = rookId;
      }
    }
  }

  return {
    fen,
    board,
    ids: ids.map((id, sq) => (board[sq] ? (id ?? nextPieceId++) : null)),
    lastMove,
    captured,
  };
}
