/**
 * The battle grid: 5-foot squares, terrain, line of sight, cover, areas of
 * effect and movement. Pure geometry — creatures are passed in as footprints.
 *
 * Distances follow the 2024 rules: every square entered costs 5 feet,
 * diagonals included (so distance = Chebyshev squares × 5); difficult terrain
 * costs 5 extra feet per square.
 */
import { z } from "zod";
import type { Area } from "./effects";
import { SIZE_SQUARES, type Size } from "./types";

/**
 * Terrain per cell, one character each:
 *  `.` floor · `#` wall (blocks movement and sight) · `~` difficult terrain ·
 *  `w` shallow water (difficult) · `W` deep water (swim only) ·
 *  `D` closed door (blocks until opened) · `d` open door ·
 *  `o` low obstacle (half cover, difficult) · `O` high obstacle (three-quarters cover, impassable) ·
 *  `T` tree / pillar (half cover, impassable) · `^` hazard (difficult; the pack says what it does) ·
 *  ` ` void (off the map).
 */
export const TERRAIN = [".", "#", "~", "w", "W", "D", "d", "o", "O", "T", "^", " "] as const;
export type Terrain = (typeof TERRAIN)[number];

export const PointSchema = z.object({ x: z.number().int(), y: z.number().int() });
export type Point = z.infer<typeof PointSchema>;

export const GridMapSchema = z.object({
  width: z.number().int().min(1).max(80),
  height: z.number().int().min(1).max(80),
  /** `height` rows of `width` terrain characters. */
  rows: z.array(z.string()),
  /** Cells that are dim (disadvantage on Perception by sight) / dark (heavily obscured). */
  light: z.array(z.string()).optional(),
});
export type GridMap = z.infer<typeof GridMapSchema>;

export function terrainAt(map: GridMap, p: Point): Terrain {
  if (p.x < 0 || p.y < 0 || p.x >= map.width || p.y >= map.height) return " ";
  const ch = map.rows[p.y]?.[p.x] ?? " ";
  return (TERRAIN as readonly string[]).includes(ch) ? (ch as Terrain) : ".";
}

export function withTerrain(map: GridMap, p: Point, t: Terrain): GridMap {
  const rows = map.rows.map((r, y) => (y === p.y ? r.slice(0, p.x) + t + r.slice(p.x + 1) : r));
  return { ...map, rows };
}

/** Light level: "bright" | "dim" | "dark" (the `light` layer uses `.`, `-`, `#`). */
export function lightAt(map: GridMap, p: Point): "bright" | "dim" | "dark" {
  const ch = map.light?.[p.y]?.[p.x];
  return ch === "#" ? "dark" : ch === "-" ? "dim" : "bright";
}

export function blocksSight(t: Terrain): boolean {
  return t === "#" || t === "D" || t === " ";
}

export function walkable(t: Terrain): boolean {
  return t === "." || t === "~" || t === "w" || t === "d" || t === "o" || t === "^";
}

export function difficult(t: Terrain): boolean {
  return t === "~" || t === "w" || t === "o" || t === "^";
}

/** Squares a creature of `size` covers when its top-left corner is at `p`. */
export function footprint(p: Point, size: Size): Point[] {
  const n = SIZE_SQUARES[size];
  const out: Point[] = [];
  for (let dy = 0; dy < n; dy++)
    for (let dx = 0; dx < n; dx++) out.push({ x: p.x + dx, y: p.y + dy });
  return out;
}

/** Squares between two single cells (Chebyshev). */
export function cellDistance(a: Point, b: Point): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

/** Feet between the nearest squares of two footprints. */
export function feetBetween(a: Point, aSize: Size, b: Point, bSize: Size): number {
  let best = Number.POSITIVE_INFINITY;
  for (const pa of footprint(a, aSize)) {
    for (const pb of footprint(b, bSize)) best = Math.min(best, cellDistance(pa, pb));
  }
  return best * 5;
}

/** Every cell a straight line from `a`'s centre to `b`'s centre passes through (supercover). */
export function lineCells(a: Point, b: Point): Point[] {
  const out: Point[] = [];
  const x0 = a.x + 0.5;
  const y0 = a.y + 0.5;
  const x1 = b.x + 0.5;
  const y1 = b.y + 0.5;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 4));
  let last = "";
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = Math.floor(x0 + (x1 - x0) * t);
    const y = Math.floor(y0 + (y1 - y0) * t);
    const key = `${x},${y}`;
    if (key !== last) {
      out.push({ x, y });
      last = key;
    }
  }
  return out;
}

/** True when nothing blocking sight lies strictly between two cells. */
export function lineOfSight(map: GridMap, a: Point, b: Point): boolean {
  const cells = lineCells(a, b);
  for (let i = 1; i < cells.length - 1; i++) {
    const c = cells[i];
    if (c && blocksSight(terrainAt(map, c))) return false;
  }
  return true;
}

/** Any square of `a`'s footprint sees any square of `b`'s. */
export function canSee(map: GridMap, a: Point, aSize: Size, b: Point, bSize: Size): boolean {
  for (const pa of footprint(a, aSize)) {
    for (const pb of footprint(b, bSize)) if (lineOfSight(map, pa, pb)) return true;
  }
  return false;
}

export type Cover = "none" | "half" | "three-quarters" | "total";

/**
 * Cover between an attacker and a target: the best line from any attacker
 * square to any target square decides (the attacker picks the clearest shot).
 * Obstacles and other creatures in between grant cover.
 */
export function coverBetween(
  map: GridMap,
  from: Point,
  fromSize: Size,
  to: Point,
  toSize: Size,
  occupied: ReadonlySet<string> = new Set(),
): Cover {
  const rank: Record<Cover, number> = { none: 0, half: 1, "three-quarters": 2, total: 3 };
  let best: Cover = "total";
  const own = new Set([...footprint(from, fromSize), ...footprint(to, toSize)].map(key));
  for (const pa of footprint(from, fromSize)) {
    for (const pb of footprint(to, toSize)) {
      const cells = lineCells(pa, pb);
      let c: Cover = "none";
      for (let i = 1; i < cells.length - 1; i++) {
        const cell = cells[i];
        if (!cell) continue;
        const t = terrainAt(map, cell);
        let here: Cover = "none";
        if (blocksSight(t)) here = "total";
        else if (t === "O") here = "three-quarters";
        else if (t === "o" || t === "T") here = "half";
        else if (occupied.has(key(cell)) && !own.has(key(cell))) here = "half";
        if (rank[here] > rank[c]) c = here;
      }
      if (rank[c] < rank[best]) best = c;
      if (best === "none") return best;
    }
  }
  return best;
}

export function coverBonus(c: Cover): number {
  return c === "half" ? 2 : c === "three-quarters" ? 5 : 0;
}

export function key(p: Point): string {
  return `${p.x},${p.y}`;
}

/* ------------------------------------------------------------- movement */

export interface MoveContext {
  readonly map: GridMap;
  readonly size: Size;
  /** Squares hostile creatures stand on (can't be entered unless 2+ sizes apart — caller decides). */
  readonly blocked: ReadonlySet<string>;
  /** Squares allies stand on (can be passed through, never ended on). */
  readonly passable: ReadonlySet<string>;
  readonly canSwim?: boolean;
  /** Ignore difficult terrain (e.g. a flying creature). */
  readonly ignoreDifficult?: boolean;
}

function cellCost(ctx: MoveContext, p: Point): number | null {
  let cost = 5;
  for (const c of footprint(p, ctx.size)) {
    const t = terrainAt(ctx.map, c);
    if (t === "W") {
      if (!ctx.canSwim) cost = Math.max(cost, 10);
    } else if (!walkable(t)) return null;
    if (ctx.blocked.has(key(c))) return null;
    if (!ctx.ignoreDifficult && difficult(t)) cost = Math.max(cost, 10);
  }
  return cost;
}

function canEnd(ctx: MoveContext, p: Point): boolean {
  return footprint(p, ctx.size).every((c) => !ctx.passable.has(key(c)) && !ctx.blocked.has(key(c)));
}

const STEPS: readonly Point[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
  { x: 1, y: 1 },
  { x: 1, y: -1 },
  { x: -1, y: 1 },
  { x: -1, y: -1 },
];

/**
 * Every square reachable within `budget` feet, with its cost and the path
 * there (Dijkstra; deterministic tie-break by step order).
 */
export function reachable(
  ctx: MoveContext,
  start: Point,
  budget: number,
): Map<string, { cost: number; path: Point[] }> {
  const best = new Map<string, { cost: number; path: Point[] }>();
  best.set(key(start), { cost: 0, path: [start] });
  const frontier: { p: Point; cost: number }[] = [{ p: start, cost: 0 }];
  while (frontier.length > 0) {
    frontier.sort((a, b) => a.cost - b.cost || a.p.y - b.p.y || a.p.x - b.p.x);
    const cur = frontier.shift();
    if (!cur) break;
    const curBest = best.get(key(cur.p));
    if (!curBest || curBest.cost < cur.cost) continue;
    for (const s of STEPS) {
      const next = { x: cur.p.x + s.x, y: cur.p.y + s.y };
      const step = cellCost(ctx, next);
      if (step === null) continue;
      const cost = cur.cost + step;
      if (cost > budget) continue;
      const k = key(next);
      const prev = best.get(k);
      if (prev && prev.cost <= cost) continue;
      best.set(k, { cost, path: [...curBest.path, next] });
      frontier.push({ p: next, cost });
    }
  }
  for (const [k, v] of best) {
    const last = v.path[v.path.length - 1];
    if (last && k !== key(start) && !canEnd(ctx, last)) best.delete(k);
  }
  return best;
}

/** Cost of walking an explicit path (each step must be adjacent), or null when illegal. */
export function pathCost(ctx: MoveContext, path: readonly Point[]): number | null {
  let cost = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    if (!a || !b || cellDistance(a, b) !== 1) return null;
    const step = cellCost(ctx, b);
    if (step === null) return null;
    cost += step;
  }
  const end = path[path.length - 1];
  if (path.length > 1 && end && !canEnd(ctx, end)) return null;
  return cost;
}

/** Shortest path to any square from which `goal` is within `withinFeet` (for AI approach). */
export function pathToward(
  ctx: MoveContext,
  start: Point,
  goal: Point,
  goalSize: Size,
  withinFeet: number,
  budget: number,
): Point[] | null {
  const all = reachable(ctx, start, Math.max(budget, 400));
  let bestPath: Point[] | null = null;
  let bestCost = Number.POSITIVE_INFINITY;
  for (const v of all.values()) {
    const end = v.path[v.path.length - 1];
    if (!end) continue;
    if (feetBetween(end, ctx.size, goal, goalSize) <= withinFeet && v.cost < bestCost) {
      bestCost = v.cost;
      bestPath = v.path;
    }
  }
  if (!bestPath) return null;
  // Truncate to what this turn's budget allows (still a legal stopping square).
  let cut: Point[] = [bestPath[0] as Point];
  let spent = 0;
  for (let i = 1; i < bestPath.length; i++) {
    const p = bestPath[i] as Point;
    const step = cellCost(ctx, p) ?? 5;
    if (spent + step > budget) break;
    spent += step;
    cut = bestPath.slice(0, i + 1);
  }
  while (cut.length > 1 && !canEnd(ctx, cut[cut.length - 1] as Point)) cut = cut.slice(0, -1);
  return cut;
}

/* ---------------------------------------------------------------- areas */

/**
 * Cells an area covers. `origin` is the point of origin cell; `toward` aims a
 * cone or line. Spheres/cylinders/emanations use Chebyshev radius (the 2024
 * grid rule), cubes extend from the origin toward `toward`.
 */
export function areaCells(
  map: GridMap,
  area: Area,
  origin: Point,
  toward: Point = origin,
): Point[] {
  const out: Point[] = [];
  const r = Math.max(1, Math.round(area.size / 5));
  const inMap = (p: Point) => p.x >= 0 && p.y >= 0 && p.x < map.width && p.y < map.height;
  if (area.shape === "sphere" || area.shape === "cylinder" || area.shape === "emanation") {
    for (let y = origin.y - r; y <= origin.y + r; y++) {
      for (let x = origin.x - r; x <= origin.x + r; x++) {
        const p = { x, y };
        if (
          inMap(p) &&
          cellDistance(p, origin) <= r &&
          (area.shape === "emanation" || lineOfSight(map, origin, p))
        )
          out.push(p);
      }
    }
    return out;
  }
  const dx = Math.sign(toward.x - origin.x);
  const dy = Math.sign(toward.y - origin.y);
  if (area.shape === "cube") {
    const sx = dx < 0 ? -r : dx > 0 ? 1 : -Math.floor(r / 2);
    const sy = dy < 0 ? -r : dy > 0 ? 1 : -Math.floor(r / 2);
    for (let y = 0; y < r; y++) {
      for (let x = 0; x < r; x++) {
        const p = { x: origin.x + sx + x, y: origin.y + sy + y };
        if (inMap(p)) out.push(p);
      }
    }
    return out;
  }
  const ang = Math.atan2(toward.y - origin.y, toward.x - origin.x);
  if (area.shape === "line") {
    const w = Math.max(1, Math.round((area.width ?? 5) / 5));
    const seen = new Set<string>();
    for (let i = 1; i <= r; i++) {
      for (let j = -Math.floor((w - 1) / 2); j <= Math.ceil((w - 1) / 2); j++) {
        const x = Math.round(origin.x + Math.cos(ang) * i - Math.sin(ang) * j);
        const y = Math.round(origin.y + Math.sin(ang) * i + Math.cos(ang) * j);
        const p = { x, y };
        if (!inMap(p) || seen.has(key(p))) continue;
        if (blocksSight(terrainAt(map, p))) break;
        seen.add(key(p));
        out.push(p);
      }
    }
    return out;
  }
  // Cone: a 53° spread (width at distance d = d), length r squares.
  for (let y = origin.y - r; y <= origin.y + r; y++) {
    for (let x = origin.x - r; x <= origin.x + r; x++) {
      const p = { x, y };
      if (!inMap(p) || (x === origin.x && y === origin.y)) continue;
      const d = Math.hypot(x - origin.x, y - origin.y);
      if (d > r + 0.5) continue;
      let diff = Math.abs(Math.atan2(y - origin.y, x - origin.x) - ang);
      if (diff > Math.PI) diff = 2 * Math.PI - diff;
      if (diff <= 0.4637 + 1e-9 && lineOfSight(map, origin, p)) out.push(p);
    }
  }
  return out;
}

/** Parse a map from rows, padding short rows with floor. */
export function makeMap(rows: readonly string[], light?: readonly string[]): GridMap {
  const width = Math.max(...rows.map((r) => r.length));
  return {
    width,
    height: rows.length,
    rows: rows.map((r) => r.padEnd(width, ".")),
    ...(light ? { light: [...light] } : {}),
  };
}
