// The oval card table both card-table games sit around (Sensō's conflict
// table, Durak's green baize): a fixed design canvas scaled uniformly to its
// box, the cloth an ellipse on a wooden rim, one seat plate per player just
// outside the rim, in seat order clockwise with the viewer at the bottom.
//
// Pure numbers; components never inline a coordinate.

import type { BoardRect } from "../board";

export interface Point {
  x: number;
  y: number;
}
export interface Size {
  w: number;
  h: number;
}

/** The parts of a table layout the shared geometry reads. */
export interface OvalTable {
  canvas: Size;
  centre: Point;
  /** The cloth's half-axes. */
  felt: { rx: number; ry: number };
  /** Width of the wooden rim outside the cloth. */
  rim: number;
  /** A seat's plate, outside the rim. */
  plate: Size;
  /** Gap between the cloth edge and the plate's inner edge. */
  platePad: number;
}

/** Where `seat` sits relative to `me` (a spectator, `me === -1`, watches from seat 0). */
export function relativeSeat(seat: number, me: number, n: number): number {
  const anchor = me >= 0 ? me : 0;
  return (((seat - anchor) % n) + n) % n;
}

/** The anchor at 90° (bottom), then evenly clockwise. */
export function seatAngle(k: number, n: number): number {
  return (90 + (k * 360) / n) % 360;
}

const rad = (deg: number) => (deg * Math.PI) / 180;

/** The point on the cloth's edge at `angle`. */
export function feltPoint(layout: OvalTable, angle: number): Point {
  return {
    x: layout.centre.x + layout.felt.rx * Math.cos(rad(angle)),
    y: layout.centre.y + layout.felt.ry * Math.sin(rad(angle)),
  };
}

/** The point on an ellipse of half-axes `ring` around the centre at `angle`. */
export function ringPoint(layout: OvalTable, ring: { rx: number; ry: number }, angle: number) {
  return {
    x: Math.round(layout.centre.x + ring.rx * Math.cos(rad(angle))),
    y: Math.round(layout.centre.y + ring.ry * Math.sin(rad(angle))),
  };
}

/** The unit normal pointing out of the cloth at `angle`. */
export function outwardNormal(layout: OvalTable, angle: number): Point {
  const nx = Math.cos(rad(angle)) / layout.felt.rx;
  const ny = Math.sin(rad(angle)) / layout.felt.ry;
  const len = Math.hypot(nx, ny);
  return { x: nx / len, y: ny / len };
}

export interface PlatePosition {
  /** Position around the table, 0 = the anchor seat at the bottom. */
  k: number;
  /** Screen-space angle in degrees (y down): 90 = bottom, increasing clockwise. */
  angle: number;
  plate: Point;
}

/**
 * One plate per seat, outside the cloth: the cloth-edge point pushed along
 * the outward normal by the plate's support distance, so whatever the angle
 * the whole plate lies beyond the tangent line — a plain plate ring would cut
 * into the cloth on the diagonal seats of a five-player table.
 */
export function platePositions(layout: OvalTable, n: number): PlatePosition[] {
  return Array.from({ length: n }, (_, k) => {
    const angle = seatAngle(k, n);
    const edge = feltPoint(layout, angle);
    const normal = outwardNormal(layout, angle);
    const support =
      (layout.plate.w / 2) * Math.abs(normal.x) +
      (layout.plate.h / 2) * Math.abs(normal.y) +
      layout.platePad;
    return {
      k,
      angle,
      plate: {
        x: Math.round(edge.x + normal.x * support),
        y: Math.round(edge.y + normal.y * support),
      },
    };
  });
}

/** The rect of size `size` centred on `centre`. */
export function rectAround(centre: Point, size: Size): BoardRect {
  return { x: centre.x - size.w / 2, y: centre.y - size.h / 2, w: size.w, h: size.h };
}

/** Normalised ellipse radius of a point: < 1 inside the cloth, > 1 outside. */
export function feltRadius(layout: OvalTable, p: Point): number {
  const dx = (p.x - layout.centre.x) / layout.felt.rx;
  const dy = (p.y - layout.centre.y) / layout.felt.ry;
  return Math.hypot(dx, dy);
}

/** The largest uniform scale at which the canvas fits the box. */
export function fitScale(box: Size, canvas: Size): number {
  if (box.w <= 0 || box.h <= 0) return 1;
  return Math.min(box.w / canvas.w, box.h / canvas.h);
}
