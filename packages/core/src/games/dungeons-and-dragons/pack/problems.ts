/**
 * What is wrong with a pack. The compiler retries a pass with this list, the
 * Adventure desk shows it, and publishing is refused while any `error`
 * remains (warnings are the curator's call).
 */
import { buildCharacter } from "../engine/character";
import { creatureFromMonster } from "../engine/creature";
import { reachable, terrainAt, walkable } from "../engine/grid";
import { backgroundById, classById, monsterById, speciesById } from "../srd";
import type { AdventurePack } from "./schema";

export interface PackProblem {
  readonly severity: "error" | "warning";
  readonly where: string;
  readonly message: string;
  /** The compile pass to re-run for it (set by packProblems). */
  readonly pass?: PackPass;
}

/** 2024 DMG XP budget per character, by level: [low, moderate, high]. */
export const XP_BUDGET: readonly (readonly [number, number, number])[] = [
  [50, 75, 100],
  [100, 150, 200],
  [150, 225, 400],
  [250, 375, 500],
  [500, 750, 1100],
  [600, 1000, 1400],
  [750, 1300, 1700],
  [1000, 1700, 2100],
  [1300, 2000, 2600],
  [1600, 2300, 3100],
  [1900, 2900, 4100],
  [2200, 3700, 4700],
  [2600, 4200, 5400],
  [2900, 4900, 6200],
  [3300, 5400, 7800],
  [3800, 6100, 9800],
  [4500, 7200, 11700],
  [5000, 8700, 14200],
  [5500, 10700, 17200],
  [6400, 13200, 22000],
];

export function encounterBudget(
  level: number,
  partySize: number,
): { low: number; moderate: number; high: number } {
  const row = XP_BUDGET[Math.max(1, Math.min(20, level)) - 1] ?? [50, 75, 100];
  return { low: row[0] * partySize, moderate: row[1] * partySize, high: row[2] * partySize };
}

export function creatureXp(pack: AdventurePack, ref: string): number | null {
  const custom = pack.customMonsters.find((m) => m.id === ref);
  if (custom) return custom.xp;
  return monsterById(ref)?.xp ?? null;
}

export type Difficulty = "trivial" | "low" | "moderate" | "high" | "deadly";

export function encounterDifficulty(
  pack: AdventurePack,
  encounterId: string,
  level: number,
  partySize: number,
  /** Count creatures as play does: groups scale to the party (run/commands.ts startEncounter). */
  scaled = false,
): { xp: number; difficulty: Difficulty } {
  const enc = pack.encounters.find((e) => e.id === encounterId);
  if (!enc) return { xp: 0, difficulty: "trivial" };
  const count = (n: number) =>
    scaled && n >= 2 ? Math.max(1, Math.round((n * partySize) / 4)) : n;
  const xp = enc.creatures
    .filter((c) => (c.side ?? "enemy") === "enemy")
    .reduce((s, c) => s + (creatureXp(pack, c.ref) ?? 0) * count(c.count), 0);
  const b = encounterBudget(level, partySize);
  const difficulty: Difficulty =
    xp > b.high * 1.5
      ? "deadly"
      : xp > b.moderate
        ? "high"
        : xp > b.low
          ? "moderate"
          : xp > b.low / 3
            ? "low"
            : "trivial";
  return { xp, difficulty };
}

function dupes(kind: string, ids: readonly string[], out: PackProblem[]): void {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id))
      out.push({ severity: "error", where: kind, message: `duplicate ${kind} id "${id}"` });
    seen.add(id);
  }
}

export function packProblems(pack: AdventurePack, partySize = 4): PackProblem[] {
  const out: PackProblem[] = [];
  const err = (where: string, message: string) => out.push({ severity: "error", where, message });
  const warn = (where: string, message: string) =>
    out.push({ severity: "warning", where, message });

  dupes(
    "location",
    pack.locations.map((l) => l.id),
    out,
  );
  dupes(
    "npc",
    pack.npcs.map((n) => n.id),
    out,
  );
  dupes(
    "encounter",
    pack.encounters.map((e) => e.id),
    out,
  );
  dupes(
    "clue",
    pack.clues.map((c) => c.id),
    out,
  );
  dupes(
    "treasure",
    pack.treasure.map((t) => t.id),
    out,
  );
  dupes(
    "flag",
    pack.flags.map((f) => f.id),
    out,
  );
  dupes(
    "chapter",
    pack.chapters.map((c) => c.id),
    out,
  );

  const loc = new Set(pack.locations.map((l) => l.id));
  const npc = new Set(pack.npcs.map((n) => n.id));
  const enc = new Set(pack.encounters.map((e) => e.id));
  const tre = new Set(pack.treasure.map((t) => t.id));
  const flag = new Set(pack.flags.map((f) => f.id));
  const chap = new Set(pack.chapters.map((c) => c.id));
  const custom = new Set(pack.customMonsters.map((m) => m.id));
  const statblock = (ref: string) => custom.has(ref) || monsterById(ref) !== undefined;
  const needFlag = (where: string, f: string) => {
    if (!flag.has(f)) err(where, `flag "${f}" is not declared`);
  };

  if (!loc.has(pack.start)) err("start", `start location "${pack.start}" does not exist`);
  if (pack.meta.levelRange.min > pack.meta.levelRange.max) err("meta", "level range is inverted");
  if (
    pack.meta.startLevel < pack.meta.levelRange.min ||
    pack.meta.startLevel > pack.meta.levelRange.max
  ) {
    warn("meta", "start level is outside the level range");
  }
  for (const c of pack.chapters)
    if (!loc.has(c.start)) err(`chapter ${c.id}`, `start "${c.start}" does not exist`);

  for (const l of pack.locations) {
    const w = `location ${l.id}`;
    if (!chap.has(l.chapter)) err(w, `chapter "${l.chapter}" does not exist`);
    if (l.readAloud.trim() === "" && l.description.trim() === "") warn(w, "has no text at all");
    for (const x of l.exits) {
      if (!loc.has(x.to)) err(w, `exit to unknown location "${x.to}"`);
      for (const f of x.requires) needFlag(w, f);
    }
    for (const n of l.npcs) if (!npc.has(n)) err(w, `unknown npc "${n}"`);
    for (const e of l.encounters) if (!enc.has(e)) err(w, `unknown encounter "${e}"`);
    for (const t of l.treasure) if (!tre.has(t)) err(w, `unknown treasure "${t}"`);
    for (const f of l.features)
      if (f.reveals && !pack.clues.some((c) => c.id === f.reveals))
        err(w, `feature ${f.id} reveals unknown clue "${f.reveals}"`);
    if (l.map) {
      const m = l.map;
      if (m.rows.length !== m.height || m.rows.some((r) => r.length !== m.width))
        err(w, "map rows don't match its width/height");
      if (l.spawn.party.length === 0) err(w, "map has no party spawn squares");
      for (const p of [...l.spawn.party, ...l.spawn.enemies]) {
        if (!walkable(terrainAt(m, p))) err(w, `spawn square ${p.x},${p.y} is not walkable`);
      }
      // Every party start square must have a way to the enemy (doors and obstacles allowed).
      const to = l.spawn.enemies[0];
      if (to) {
        for (const from of l.spawn.party) {
          const r = reachable(
            { map: m, size: "medium", blocked: new Set(), passable: new Set() },
            from,
            2000,
          );
          const near = [...r.values()].some((v) => {
            const e = v.path[v.path.length - 1];
            return e !== undefined && Math.max(Math.abs(e.x - to.x), Math.abs(e.y - to.y)) <= 1;
          });
          if (!near) {
            warn(w, `map: party square ${from.x},${from.y} can't reach the enemy spawn on foot`);
            break;
          }
        }
      }
    } else if (
      l.encounters.some((e) => pack.encounters.find((x) => x.id === e)?.kind === "combat")
    ) {
      warn(w, "a combat encounter here but no battle map (one will be improvised)");
    }
  }

  // Reachability from the start (hidden and locked exits count — they can be found/opened).
  const seen = new Set<string>([pack.start]);
  const queue = [pack.start];
  while (queue.length > 0) {
    const cur = queue.shift() as string;
    for (const x of pack.locations.find((l) => l.id === cur)?.exits ?? []) {
      if (!seen.has(x.to)) {
        seen.add(x.to);
        queue.push(x.to);
      }
    }
  }
  const starts = new Set(pack.chapters.map((c) => c.start));
  for (const l of pack.locations) {
    if (!seen.has(l.id) && !starts.has(l.id))
      warn(`location ${l.id}`, "can't be reached from the start");
  }

  for (const n of pack.npcs) {
    if (!statblock(n.statblock))
      err(`npc ${n.id}`, `stat block "${n.statblock}" is neither SRD nor custom`);
    if (n.location && !loc.has(n.location))
      err(`npc ${n.id}`, `location "${n.location}" does not exist`);
  }

  for (const e of pack.encounters) {
    const w = `encounter ${e.id}`;
    if (!loc.has(e.location)) err(w, `location "${e.location}" does not exist`);
    if (e.kind === "combat" && e.creatures.length === 0 && !e.dangerTable)
      err(w, "a combat with no creatures (and no table to roll them on)");
    for (const c of e.creatures)
      if (!statblock(c.ref)) err(w, `creature "${c.ref}" has no stat block`);
    for (const d of e.dangerTable?.entries ?? [])
      for (const c of d.creatures)
        if (!statblock(c.ref)) err(w, `danger-table creature "${c.ref}" has no stat block`);
    if (e.winFlag) needFlag(w, e.winFlag);
    for (const f of e.requires) needFlag(w, f);
    if (e.kind === "combat") {
      const { xp, difficulty } = encounterDifficulty(pack, e.id, pack.meta.startLevel, partySize);
      if (difficulty === "deadly")
        warn(w, `deadly for ${partySize} level-${pack.meta.startLevel} heroes (${xp} XP)`);
    }
  }

  for (const c of pack.clues) {
    const w = `clue ${c.id}`;
    needFlag(w, c.flag);
    if (c.earnedBy.length === 0) err(w, "can never be earned");
    for (const e of c.earnedBy) {
      if (e.kind === "check" && !loc.has(e.at) && !npc.has(e.at))
        err(w, `check at unknown place "${e.at}"`);
      if (e.kind === "npc" && !npc.has(e.npc)) err(w, `unknown npc "${e.npc}"`);
      if (e.kind === "flag") needFlag(w, e.flag);
      if (e.kind === "free" && !loc.has(e.at)) err(w, `unknown location "${e.at}"`);
    }
  }

  for (const t of pack.treasure) {
    if (!loc.has(t.location)) err(`treasure ${t.id}`, `location "${t.location}" does not exist`);
    for (const f of t.requires) needFlag(`treasure ${t.id}`, f);
  }
  for (const q of pack.quests) {
    for (const s of q.stages) needFlag(`quest ${q.id}`, s.doneWhen);
    if (q.startsWhen) needFlag(`quest ${q.id}`, q.startsWhen);
  }
  for (const e of pack.endings) for (const f of e.when) needFlag(`ending ${e.id}`, f);

  // A flag nothing can set is a dead end (the DM may still set it, so a warning).
  const settable = new Set<string>([
    ...pack.encounters.flatMap((e) => (e.winFlag ? [e.winFlag] : [])),
    ...pack.clues.map((c) => c.flag),
  ]);
  for (const e of pack.endings) {
    for (const f of e.when)
      if (!settable.has(f))
        warn(`ending ${e.id}`, `flag "${f}" is only ever set by the DM's judgement`);
  }

  for (const p of pack.premades) {
    const w = `premade ${p.id}`;
    if (!speciesById(p.builder.speciesId)) err(w, `unknown species "${p.builder.speciesId}"`);
    if (!classById(p.builder.classId)) err(w, `unknown class "${p.builder.classId}"`);
    if (!backgroundById(p.builder.backgroundId))
      err(w, `unknown background "${p.builder.backgroundId}"`);
    if (!speciesById(p.builder.speciesId) || !classById(p.builder.classId)) continue;
    try {
      const def = buildCharacter({ id: p.id, ...p.builder, level: pack.meta.startLevel });
      if (!def.actions.some((a) => a.attackAction && a.id !== "unarmed-strike")) {
        warn(w, "has no weapon attack (only an unarmed strike)");
      }
    } catch (e) {
      err(w, `can't be built: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  for (const m of pack.customMonsters) {
    try {
      const def = creatureFromMonster(m, m.id);
      if (def.actions.length === 0) warn(`npc ${m.id}`, "custom stat block has no actions");
    } catch (e) {
      err(
        `npc ${m.id}`,
        `custom stat block can't be used: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }
  return out.map((p) => ({ ...p, pass: blamedPass(p) }));
}

/** The compile pass that produced what a problem is about — the one the fix stage re-runs. */
export const PACK_PASSES = [
  "structure",
  "people",
  "encounters",
  "clues",
  "rewards",
  "maps",
  "premades",
] as const;
export type PackPass = (typeof PACK_PASSES)[number];

export function blamedPass(p: Pick<PackProblem, "where" | "message">): PackPass {
  const kind = p.where.split(" ")[0] ?? "";
  if (kind === "location" && /^map|spawn|map rows/.test(p.message)) return "maps";
  if (/spawn square|map rows|battle map/.test(p.message)) return "maps";
  switch (kind) {
    case "npc":
      return "people";
    case "encounter":
    case "flag":
      return "encounters";
    case "clue":
      return "clues";
    case "treasure":
    case "quest":
    case "ending":
      return "rewards";
    case "premade":
      return "premades";
    default:
      return "structure";
  }
}

export function publishable(problems: readonly PackProblem[]): boolean {
  return problems.every((p) => p.severity !== "error");
}
