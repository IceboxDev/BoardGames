/**
 * Arrows and rings on the chess board, drawn by lichess's rules (chessground's
 * `svg.ts` / `state.ts` / `chessground.base.css`; the numbers only — our own
 * SVG). One lichess square is 64 "line units"; ours is `SQUARE` px, so a width
 * of `w` units is `w / 64 * SQUARE`.
 *
 * - Every shape sits over the pieces in one layer at 0.6 opacity, and each
 *   brush multiplies its own opacity on top.
 * - An arrow is a line from the moving piece's centre (round cap) that stops
 *   10 units short of the target's centre — 20 when another arrow comes into
 *   the same square within 67.5° — with a triangular head 4 line-widths wide
 *   and 3 long, its tip ~0.95 widths past the line's end.
 * - The arrow being drawn is 0.85× as wide, 0.9× as opaque and never shortened.
 */
import { BOARD_COLORS, SQUARE } from "./palette";

export type BrushKey = "green" | "red" | "blue" | "yellow" | "paleBlue" | "paleGreen" | "paleGrey";

export interface Brush {
  readonly color: string;
  readonly opacity: number;
  /** Line width in lichess's units (1/64 of a square). */
  readonly lineWidth: number;
}

/** chessground's default brushes. */
export const BRUSHES: Record<BrushKey, Brush> = {
  green: { color: BOARD_COLORS.arrowGreen, opacity: 1, lineWidth: 10 },
  red: { color: BOARD_COLORS.arrowRed, opacity: 1, lineWidth: 10 },
  blue: { color: BOARD_COLORS.arrowBlue, opacity: 1, lineWidth: 10 },
  yellow: { color: BOARD_COLORS.arrowYellow, opacity: 1, lineWidth: 10 },
  paleBlue: { color: BOARD_COLORS.arrowBlue, opacity: 0.4, lineWidth: 15 },
  paleGreen: { color: BOARD_COLORS.arrowGreen, opacity: 0.4, lineWidth: 15 },
  paleGrey: { color: BOARD_COLORS.arrowGrey, opacity: 0.35, lineWidth: 15 },
};

/** The whole shapes layer's opacity (`.cg-shapes`). */
export const SHAPES_OPACITY = 0.6;

/** lichess line units → board px. */
export const units = (n: number): number => (n / 64) * SQUARE;

/** The in-progress shape: a touch thinner and lighter. */
export const CURRENT_WIDTH = 0.85;
export const CURRENT_OPACITY = 0.9;

interface Point {
  readonly x: number;
  readonly y: number;
}

export interface ArrowGeometry {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  /** The head triangle as SVG `points`. */
  readonly head: string;
}

/**
 * The line and head of an arrow from `from` to `to` (square centres, px).
 * `width` is the stroke width in px; `short` takes the longer margin used when
 * arrows crowd into one square.
 */
export function arrowGeometry(
  from: Point,
  to: Point,
  width: number,
  short: boolean,
): ArrowGeometry {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const ux = len === 0 ? 0 : dx / len;
  const uy = len === 0 ? 0 : dy / len;
  const margin = units(short ? 20 : 10);
  const x2 = to.x - ux * margin;
  const y2 = to.y - uy * margin;
  // The head as chessground's marker draws it, in line widths from the end:
  // base 2.05 back and 2 either side, tip 0.95 ahead.
  const bx = x2 - ux * 2.05 * width;
  const by = y2 - uy * 2.05 * width;
  const px = -uy * 2 * width;
  const py = ux * 2 * width;
  const tx = x2 + ux * 0.95 * width;
  const ty = y2 + uy * 0.95 * width;
  const pt = (x: number, y: number) => `${x.toFixed(2)},${y.toFixed(2)}`;
  return {
    x1: from.x,
    y1: from.y,
    x2,
    y2,
    head: [pt(bx + px, by + py), pt(tx, ty), pt(bx - px, by - py)].join(" "),
  };
}

/** A ring round one square: its radius and stroke width, px. */
export function ringGeometry(current: boolean): { r: number; strokeWidth: number } {
  return { r: SQUARE / 2 - units(4) / 2, strokeWidth: units(current ? 3 : 4) };
}

// The 16 compass slots of 22.5°.
function slotOf(from: Point, to: Point): number {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  return ((Math.round(angle / (Math.PI / 8)) % 16) + 16) % 16;
}

/**
 * The target squares whose arrows take the longer margin: two arrows come into
 * them from directions within three slots (67.5°) of each other.
 */
export function shortTargets<K>(
  arrows: readonly { readonly to: K; readonly fromPt: Point; readonly toPt: Point }[],
): Set<K> {
  const slots = new Map<K, Set<number>>();
  for (const a of arrows) {
    if (a.fromPt.x === a.toPt.x && a.fromPt.y === a.toPt.y) continue;
    const set = slots.get(a.to) ?? new Set<number>();
    set.add(slotOf(a.fromPt, a.toPt));
    slots.set(a.to, set);
  }
  const short = new Set<K>();
  for (const [to, set] of slots) {
    const crowded = [...set].some((s) =>
      [-3, -2, -1, 1, 2, 3].some((d) => set.has((((s + d) % 16) + 16) % 16)),
    );
    if (crowded) short.add(to);
  }
  return short;
}

/** The brush a right-drag draws with: Shift/Ctrl red, Alt/Meta blue, both yellow. */
export function brushFor(e: {
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
}): BrushKey {
  const mod = (e.shiftKey || e.ctrlKey ? 1 : 0) + (e.altKey || e.metaKey ? 2 : 0);
  return (["green", "red", "blue", "yellow"] as const)[mod] ?? "green";
}
