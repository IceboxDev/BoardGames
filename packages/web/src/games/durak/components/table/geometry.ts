// Every coordinate of the Durak table. The table is a fixed design canvas
// scaled uniformly to its box (components/card-table): landscape from `sm`
// up, portrait on phones. Seats sit round the oval clockwise with the viewer
// at the bottom; the bout is six FIXED pair slots in the middle (a bout holds
// no more unless the attack limit is the defender's hand — then `boutLayout`
// lays that bout's slots out smaller, fixed for the bout), the stock with its trump on one side and the beaten-off pile
// on the other, so nothing on the cloth ever moves to make room.
//
// Components import from here and never inline a number.

import {
  type OvalTable,
  type Point,
  platePositions,
  type Size,
} from "../../../../components/card-table";
import { useMediaQuery } from "../../../../hooks/useMediaQuery";

export type TableOrientation = "landscape" | "portrait";

export interface DurakTableLayout extends OvalTable {
  orientation: TableOrientation;
  /** A card on the cloth. */
  card: Size;
  /** Where a pair's defence card sits relative to its attack card, and its tilt. */
  cover: { dx: number; dy: number; rotate: number };
  /** Centres of the six pair slots (the attack card's centre), in play order. */
  slots: Point[];
  /** Where slot centres may go when a bout needs more than six. */
  boutArea: { x0: number; x1: number; y0: number; y1: number };
  stock: Point;
  beaten: Point;
  /** The live status line and the bout line under it, on the cloth; null = above the table. */
  status: Point | null;
  statusWidth: number;
  /** Where the face-up trump lies under the stock, turned sideways: its offset as shares of the card's height. */
  trumpPeek: { dx: number; dy: number };
  /** A face-down card on a plate. */
  miniBack: Size;
  /** How many backs a plate fans before the count carries the rest. */
  fanMax: number;
  /** How many known cards a plate names. */
  knownMax: number;
  text: {
    name: string;
    meta: string;
    chip: string;
    status: string;
    sub: string;
    count: string;
    avatar: string;
  };
}

const LANDSCAPE: DurakTableLayout = {
  orientation: "landscape",
  canvas: { w: 1600, h: 1000 },
  centre: { x: 800, y: 500 },
  felt: { rx: 520, ry: 330 },
  rim: 20,
  plate: { w: 300, h: 120 },
  platePad: 6,
  card: { w: 112, h: 168 },
  cover: { dx: 30, dy: 34, rotate: 9 },
  slots: [
    { x: 630, y: 420 },
    { x: 800, y: 420 },
    { x: 970, y: 420 },
    { x: 630, y: 620 },
    { x: 800, y: 620 },
    { x: 970, y: 620 },
  ],
  boutArea: { x0: 570, x1: 1025, y0: 400, y1: 610 },
  stock: { x: 445, y: 500 },
  beaten: { x: 1180, y: 500 },
  status: { x: 800, y: 262 },
  statusWidth: 640,
  trumpPeek: { dx: -0.42, dy: 0 },
  miniBack: { w: 30, h: 45 },
  fanMax: 5,
  knownMax: 3,
  text: {
    name: "text-2xl font-semibold",
    meta: "text-xl",
    chip: "text-base font-bold",
    status: "text-3xl font-semibold",
    sub: "text-xl",
    count: "text-2xl font-bold",
    avatar: "h-12 w-12 text-base",
  },
};

const PORTRAIT: DurakTableLayout = {
  orientation: "portrait",
  canvas: { w: 1000, h: 1300 },
  centre: { x: 500, y: 650 },
  felt: { rx: 272, ry: 495 },
  rim: 14,
  plate: { w: 210, h: 100 },
  platePad: 4,
  card: { w: 110, h: 165 },
  cover: { dx: 28, dy: 32, rotate: 9 },
  slots: [
    { x: 415, y: 555 },
    { x: 585, y: 555 },
    { x: 415, y: 730 },
    { x: 585, y: 730 },
    { x: 415, y: 905 },
    { x: 585, y: 905 },
  ],
  boutArea: { x0: 340, x1: 630, y0: 520, y1: 930 },
  stock: { x: 425, y: 330 },
  beaten: { x: 585, y: 330 },
  // The phone's status line sits above the table, at screen size.
  status: null,
  statusWidth: 0,
  trumpPeek: { dx: 0, dy: 0.35 },
  miniBack: { w: 24, h: 36 },
  fanMax: 3,
  knownMax: 3,
  text: {
    name: "text-3xl font-semibold",
    meta: "text-2xl",
    chip: "text-xl font-bold",
    status: "text-3xl font-semibold",
    sub: "text-2xl",
    count: "text-3xl font-bold",
    avatar: "h-12 w-12 text-lg",
  },
};

export const DURAK_LAYOUTS: Record<TableOrientation, DurakTableLayout> = {
  landscape: LANDSCAPE,
  portrait: PORTRAIT,
};

/** Below `sm` the table turns portrait. */
export const LANDSCAPE_QUERY = "(min-width: 40rem)";

export function useTableOrientation(forced?: TableOrientation): TableOrientation {
  const wide = useMediaQuery(LANDSCAPE_QUERY);
  return forced ?? (wide ? "landscape" : "portrait");
}

/** Each seat's plate centre, indexed by position round the table (0 = the viewer). */
export function seatPlates(layout: DurakTableLayout, n: number): Point[] {
  return platePositions(layout, n).map((p) => p.plate);
}

/**
 * The bout's slots for `count` pairs: the six fixed ones, or — when the attack
 * limit lets a bout run past six — a grid over the same middle with smaller
 * cards, the rows chosen to keep the cards as big as they can be.
 */
export function boutLayout(layout: DurakTableLayout, count: number): DurakTableLayout {
  if (count <= layout.slots.length) return layout;
  const { x0, x1, y0, y1 } = layout.boutArea;
  const pairW = layout.card.w + layout.cover.dx;
  const pairH = layout.card.h + layout.cover.dy;
  let best = { rows: 1, cols: count, scale: 0 };
  for (let rows = 1; rows <= 6; rows++) {
    const cols = Math.ceil(count / rows);
    const sx = cols > 1 ? (x1 - x0) / (cols - 1) / pairW : 1;
    const sy = rows > 1 ? (y1 - y0) / (rows - 1) / pairH : 1;
    const scale = Math.min(1, sx * 0.95, sy * 0.95);
    if (scale > best.scale) best = { rows, cols, scale };
  }
  const { rows, cols, scale } = best;
  const slots: Point[] = [];
  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    slots.push({
      x: cols > 1 ? x0 + ((x1 - x0) * c) / (cols - 1) : (x0 + x1) / 2,
      y: rows > 1 ? y0 + ((y1 - y0) * r) / (rows - 1) : (y0 + y1) / 2,
    });
  }
  return {
    ...layout,
    slots,
    card: { w: layout.card.w * scale, h: layout.card.h * scale },
    cover: {
      dx: layout.cover.dx * scale,
      dy: layout.cover.dy * scale,
      rotate: layout.cover.rotate,
    },
  };
}
