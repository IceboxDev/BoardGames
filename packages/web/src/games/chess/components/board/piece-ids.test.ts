import { applyMove } from "@boardgames/core/games/chess/engine/apply";
import { parseSquare } from "@boardgames/core/games/chess/engine/board";
import { parseFen, toFen } from "@boardgames/core/games/chess/engine/fen";
import type { PieceChar } from "@boardgames/core/games/chess/engine/types";
import { uciToMove } from "@boardgames/core/games/chess/engine/uci";
import { describe, expect, it } from "vitest";
import { type IdUpdate, trackIds } from "./piece-ids";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

interface Frame {
  readonly fen: string;
  readonly board: readonly (PieceChar | null)[];
  /** The move that led here. */
  readonly last: string | null;
}

/** The positions along a line of UCI moves, the start included. */
function line(moves: readonly string[], fen = START): Frame[] {
  let pos = parseFen(fen);
  const frames: Frame[] = [{ fen, board: pos.board, last: null }];
  for (const uci of moves) {
    const move = uciToMove(uci);
    if (!move) throw new Error(`bad move ${uci}`);
    pos = applyMove(pos, move);
    frames.push({ fen: toFen(pos), board: pos.board, last: uci });
  }
  return frames;
}

/** Show the frames in this order, as the board would; one update per frame. */
function show(frames: readonly Frame[]): IdUpdate[] {
  const out: IdUpdate[] = [];
  for (const f of frames) out.push(trackIds(out.at(-1) ?? null, f.fen, f.board, f.last));
  return out;
}

const at = (u: IdUpdate | undefined, sq: string) => u?.ids[parseSquare(sq) ?? -1] ?? null;

describe("trackIds forward", () => {
  it("hands the mover's id along and keeps everyone else's", () => {
    const [a, b] = show(line(["e2e4"]));
    expect(at(b, "e4")).toBe(at(a, "e2"));
    expect(at(b, "e2")).toBeNull();
    for (const sq of ["a1", "e1", "d2", "e7", "h8"]) expect(at(b, sq)).toBe(at(a, sq));
  });

  it("hands the castling rook's id with the king's", () => {
    const frames = show(line(["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "e1g1"]));
    const before = frames.at(-2);
    const after = frames.at(-1);
    expect(at(after, "g1")).toBe(at(before, "e1"));
    expect(at(after, "f1")).toBe(at(before, "h1"));
  });

  it("hands queenside castling's rook too", () => {
    const fen = "r3k3/8/8/8/8/8/8/R3K3 w Qq - 0 1";
    const [a, b] = show(line(["e1c1"], fen));
    expect(at(b, "c1")).toBe(at(a, "e1"));
    expect(at(b, "d1")).toBe(at(a, "a1"));
  });

  it("gives the promoted piece the pawn's id", () => {
    const [a, b] = show(line(["a7a8q"], "4k3/P7/8/8/8/8/8/4K3 w - - 0 1"));
    expect(at(b, "a8")).toBe(at(a, "a7"));
  });

  it("gives a dropped piece a new id and leaves the rest", () => {
    const [a] = show(line([]));
    const board = [...(a?.board ?? [])];
    board[parseSquare("e4") ?? 0] = "N";
    const b = trackIds(a ?? null, "dropped", board, "N@e4");
    const fresh = at(b, "e4");
    expect(fresh).not.toBeNull();
    expect(a?.ids).not.toContain(fresh);
    expect(at(b, "g1")).toBe(at(a, "g1"));
  });

  it("keeps an id across a jump only where the same piece stands", () => {
    const [a] = show(line([]));
    const far = line(["e2e4", "e7e5", "g1f3", "b8c6"]).at(-1);
    if (!a || !far) throw new Error("no frames");
    const b = trackIds(a, far.fen, far.board, null);
    expect(at(b, "a1")).toBe(at(a, "a1"));
    expect(at(b, "e4")).not.toBe(at(a, "e2"));
    expect(at(b, "f3")).not.toBe(at(a, "g1"));
  });
});

describe("trackIds back", () => {
  it("slides a quiet move back", () => {
    const [a, b] = line(["e2e4"]);
    if (!a || !b) throw new Error("no frames");
    const [ua, ub, uc] = show([a, b, a]);
    expect(at(uc, "e2")).toBe(at(ub, "e4"));
    expect(at(uc, "e2")).toBe(at(ua, "e2"));
  });

  it("slides the capturer back; the taken piece reappears new", () => {
    const frames = line(["e2e4", "d7d5", "e4d5"]);
    const [, , before, after] = frames;
    if (!before || !after) throw new Error("no frames");
    const ups = show([...frames, before]);
    const took = ups[3];
    const undone = ups[4];
    expect(at(undone, "e4")).toBe(at(took, "d5"));
    expect(at(undone, "d5")).not.toBeNull();
    expect(at(undone, "d5")).not.toBe(at(took, "d5"));
  });

  it("slides king and rook back after castling", () => {
    const frames = line(["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "e1g1"]);
    const before = frames.at(-2);
    if (!before) throw new Error("no frames");
    const ups = show([...frames, before]);
    const castled = ups.at(-2);
    const undone = ups.at(-1);
    expect(at(undone, "e1")).toBe(at(castled, "g1"));
    expect(at(undone, "h1")).toBe(at(castled, "f1"));
  });

  it("turns the promoted piece back into its pawn", () => {
    const frames = line(["a7a8q"], "4k3/P7/8/8/8/8/8/4K3 w - - 0 1");
    const [a] = frames;
    if (!a) throw new Error("no frames");
    const [, promoted, undone] = show([...frames, a]);
    expect(at(undone, "a7")).toBe(at(promoted, "a8"));
  });

  it("keeps one id through forward, back and forward again", () => {
    const [a, b] = line(["g1f3"]);
    if (!a || !b) throw new Error("no frames");
    const ups = show([a, b, a, b]);
    const id = at(ups[0], "g1");
    expect(at(ups[1], "f3")).toBe(id);
    expect(at(ups[2], "g1")).toBe(id);
    expect(at(ups[3], "f3")).toBe(id);
  });
});

describe("trackIds captured", () => {
  it("reports the piece a capture took", () => {
    const ups = show(line(["e2e4", "d7d5", "e4d5"]));
    const before = ups[2];
    const after = ups[3];
    expect(after?.captured).toEqual({ id: at(before, "d5"), piece: "p", sq: parseSquare("d5") });
  });

  it("reports an en passant victim beside the mover's start", () => {
    const ups = show(line(["e2e4", "a7a6", "e4e5", "d7d5", "e5d6"]));
    const before = ups.at(-2);
    const after = ups.at(-1);
    expect(after?.captured).toEqual({ id: at(before, "d5"), piece: "p", sq: parseSquare("d5") });
  });

  it("reports nothing for a quiet move or a step back", () => {
    const frames = line(["e2e4", "d7d5", "e4d5"]);
    const before = frames[2];
    if (!before) throw new Error("no frames");
    const ups = show([...frames, before]);
    expect(ups[1]?.captured).toBeNull();
    expect(ups.at(-1)?.captured).toBeNull();
  });
});
