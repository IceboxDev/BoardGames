import { describe, expect, it } from "vitest";
import { rngStateFromSeed } from "../../../lib/rng";
import { battleOutcome, beginBattle } from "../engine/commands";
import { creatureFromMonster, freshState, type Unit } from "../engine/creature";
import type { EngineEvent } from "../engine/events";
import { makeMap } from "../engine/grid";
import type { World } from "../engine/world";
import { monsterById } from "../srd";
import { playTacticalTurn } from "./tactics";

function unit(monster: string, id: string, side: Unit["side"]): Unit {
  const m = monsterById(monster);
  if (!m) throw new Error(monster);
  const def = creatureFromMonster(m, id);
  return { def, st: freshState(def), side, control: "ai" };
}

const FOREST = makeMap([
  "....................",
  "....T.......~~......",
  "............~~..T...",
  "......o.............",
  "....................",
  "...T.........o......",
  "....................",
  "....................",
]);

function skirmish(seed: number, enemies: [string, number][], heroes: [string, number][]) {
  const units: Record<string, Unit> = {};
  const placements: { id: string; pos: { x: number; y: number } }[] = [];
  let i = 0;
  for (const [m, n] of heroes) {
    for (let k = 0; k < n; k++, i++) {
      const id = `${m}-h${k}`;
      units[id] = unit(m, id, "party");
      placements.push({ id, pos: { x: 1, y: 1 + i * 2 } });
    }
  }
  i = 0;
  for (const [m, n] of enemies) {
    for (let k = 0; k < n; k++, i++) {
      const id = `${m}-e${k}`;
      units[id] = unit(m, id, "enemy");
      placements.push({ id, pos: { x: 17, y: 1 + i * 2 } });
    }
  }
  const world: World = { units, battle: null, rngState: rngStateFromSeed(seed) };
  let w = beginBattle(world, { id: "b1", encounterId: null, map: FOREST, placements }).world;
  const events: EngineEvent[] = [];
  let turns = 0;
  while (battleOutcome(w) === null && turns < 400) {
    const r = playTacticalTurn(w);
    events.push(...r.events);
    w = r.world;
    turns++;
    for (const u of Object.values(w.units)) {
      expect(u.st.hp).toBeGreaterThanOrEqual(0);
      expect(u.st.hp).toBeLessThanOrEqual(u.def.maxHp);
    }
  }
  return { w, events, turns, outcome: battleOutcome(w) };
}

describe("tactics AI", () => {
  it("finishes a fight between knights and a wolf pack", () => {
    const r = skirmish(1, [["wolf", 4]], [["knight", 2]]);
    expect(r.outcome).not.toBeNull();
    expect(r.events.some((e) => e.type === "attack")).toBe(true);
    expect(r.events.some((e) => e.type === "refused")).toBe(false);
  });

  it("replays exactly from the seed", () => {
    const a = skirmish(
      42,
      [["goblin-warrior", 4]],
      [
        ["warrior-veteran", 1],
        ["priest", 1],
      ],
    );
    const b = skirmish(
      42,
      [["goblin-warrior", 4]],
      [
        ["warrior-veteran", 1],
        ["priest", 1],
      ],
    );
    expect(a.events).toEqual(b.events);
    expect(a.w).toEqual(b.w);
  });

  it("dragons breathe on clustered foes", () => {
    const units: Record<string, Unit> = {
      d: unit("young-red-dragon", "d", "enemy"),
      a: unit("knight", "a", "party"),
      b: unit("knight", "b", "party"),
      c: unit("scout", "c", "party"),
    };
    const world: World = { units, battle: null, rngState: rngStateFromSeed(5) };
    let w = beginBattle(world, {
      id: "b",
      encounterId: null,
      map: FOREST,
      placements: [
        { id: "d", pos: { x: 12, y: 3 } },
        { id: "a", pos: { x: 7, y: 3 } },
        { id: "b", pos: { x: 7, y: 4 } },
        { id: "c", pos: { x: 6, y: 3 } },
      ],
    }).world;
    const seen: EngineEvent[] = [];
    for (let i = 0; i < 6 && w.battle; i++) {
      const isDragon = w.battle.turnState.unit === "d";
      const r = playTacticalTurn(w);
      w = r.world;
      if (isDragon) {
        seen.push(...r.events);
        break;
      }
    }
    expect(seen.some((e) => e.type === "action" && /breath/i.test(e.action))).toBe(true);
    expect(
      seen.filter((e) => e.type === "roll" && e.purpose === "save").length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("many seeds, many match-ups, no crashes", () => {
    const fights: [string, number][][] = [
      [["giant-spider", 2]],
      [["ogre", 1]],
      [
        ["bandit", 3],
        ["bandit-captain", 1],
      ],
      [["owlbear", 1]],
      [["skeleton", 4]],
      [["zombie", 3]],
    ];
    for (let seed = 1; seed <= 6; seed++) {
      for (const f of fights) {
        const r = skirmish(seed, f, [
          ["knight", 2],
          ["priest", 1],
        ]);
        expect(r.outcome, `${seed} ${JSON.stringify(f)}`).not.toBeNull();
      }
    }
  });
});

describe("tactics AI — spells", () => {
  it("a cleric heals a downed ally before attacking", async () => {
    const { quickHero } = await import("../run/quick-hero");
    const { memberDef } = await import("../run/state");
    const cleric = memberDef(
      quickHero({
        id: "c",
        name: "Orla",
        speciesId: "human",
        classId: "cleric",
        backgroundId: "acolyte",
        control: "companion",
      }),
      3,
    );
    const fighter = memberDef(
      quickHero({
        id: "f",
        name: "Bram",
        speciesId: "human",
        classId: "fighter",
        backgroundId: "soldier",
        control: "companion",
      }),
      3,
    );
    const units: Record<string, Unit> = {
      c: { def: cleric, st: freshState(cleric), side: "party", control: "companion" },
      f: {
        def: fighter,
        st: { ...freshState(fighter), hp: 0, stable: true },
        side: "party",
        control: "companion",
      },
      w: unit("wolf", "w", "enemy"),
    };
    let w = beginBattle(
      { units, battle: null, rngState: rngStateFromSeed(2) },
      {
        id: "b",
        encounterId: null,
        map: FOREST,
        placements: [
          { id: "c", pos: { x: 2, y: 2 } },
          { id: "f", pos: { x: 3, y: 2 } },
          { id: "w", pos: { x: 15, y: 2 } },
        ],
      },
    ).world;
    for (let i = 0; i < 4 && w.battle?.turnState.unit !== "c"; i++) w = playTacticalTurn(w).world;
    const r = playTacticalTurn(w);
    expect(r.commands.some((c) => c.type === "cast" && c.targets.includes("f"))).toBe(true);
    expect(r.world.units.f?.st.hp).toBeGreaterThan(0);
  });
});
