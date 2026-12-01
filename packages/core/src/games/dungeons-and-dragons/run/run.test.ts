import { describe, expect, it } from "vitest";
import { TEST_PACK } from "../pack/test-pack";
import { playAutomaticTurns } from "./auto";
import { applyRunCommand, type RunCommand, replayRun } from "./commands";
import { createRun, type RunStart, type RunState } from "./state";

const pack = TEST_PACK;

function premade(id: string, control: "player" | "companion") {
  const p = pack.premades.find((x) => x.id === id);
  if (!p) throw new Error(id);
  return {
    kind: "builder" as const,
    id,
    control,
    input: { ...p.builder, persona: p.persona, portrait: null },
  };
}

const START: RunStart = {
  packId: pack.meta.id,
  packVersion: 1,
  seed: 1234,
  party: [premade("brannoc", "player"), premade("sela", "companion")],
  options: { difficulty: "standard", language: "en", narration: "standard" },
};

function apply(s: RunState, log: RunCommand[], cmd: RunCommand): RunState {
  const r = applyRunCommand(pack, s, cmd);
  if (r.refused) throw new Error(`refused: ${r.refused} (${JSON.stringify(cmd)})`);
  log.push(cmd);
  return r.state;
}

describe("a run", () => {
  it("plays the test adventure start to finish and replays exactly", () => {
    const initial = createRun(pack, START);
    const log: RunCommand[] = [];
    let s = initial;
    expect(s.world.units.brannoc?.def.level).toBe(2);
    s = apply(s, log, { type: "meet-npc", npc: "maren" });
    // Investigate the signpost; retry until the check succeeds (each try is a real roll).
    for (let i = 0; i < 10 && !s.clues.includes("wolf-count"); i++) {
      s = apply(s, log, {
        type: "check",
        who: "brannoc",
        ability: "wis",
        skill: "survival",
        dc: 12,
        advantage: "normal",
        reason: "Read the tracks",
        clue: "wolf-count",
      });
    }
    s = apply(s, log, { type: "move-party", to: "den" });
    expect(s.location).toBe("den");
    s = apply(s, log, {
      type: "start-encounter",
      encounter: "wolves",
      adhoc: [],
      surprise: "none",
    });
    expect(s.world.battle).not.toBeNull();
    // Everyone (hero included) fights with the tactics AI here.
    for (let guard = 0; guard < 50 && s.world.battle; guard++) {
      const auto = playAutomaticTurns(pack, s, []);
      log.push(...auto.commands);
      s = auto.state;
    }
    expect(s.world.battle).toBeNull();
    expect(s.encounters.wolves).toBe("won");
    expect(s.flags["wolves-gone"]).toBe(true);
    // Two heroes meet two of the module's three wolves (scaled to the party): 50 XP each.
    expect(Object.values(s.xp).every((x) => x >= 300 + 50)).toBe(true);
    s = apply(s, log, { type: "take-treasure", treasure: "shrine-coins", carrier: null });
    expect(s.cp).toBe(2500);
    for (let i = 0; i < 10 && !s.clues.includes("bell"); i++) {
      s = apply(s, log, {
        type: "check",
        who: "brannoc",
        ability: "str",
        skill: "athletics",
        dc: 10,
        advantage: "normal",
        reason: "Climb down the well",
        clue: "bell",
      });
    }
    expect(s.flags["has-bell"]).toBe(true);
    s = apply(s, log, { type: "set-flag", flag: "bell-rung", value: true });
    expect(s.quests["free-shrine"]?.done).toBe(true);
    s = apply(s, log, { type: "end-adventure", ending: "freed" });
    expect(s.status).toBe("won");
    expect(replayRun(pack, initial, log)).toEqual(s);
  });

  it("refuses what the pack doesn't allow", () => {
    const s = createRun(pack, START);
    const refused = (cmd: RunCommand) => applyRunCommand(pack, s, cmd).refused;
    expect(refused({ type: "set-flag", flag: "has-bell", value: true })).toMatch(
      /earning its clue/,
    );
    expect(refused({ type: "reveal-clue", clue: "bell" })).toMatch(/hasn't earned/);
    expect(refused({ type: "move-party", to: "nowhere" })).toMatch(/no way/);
    expect(
      refused({ type: "start-encounter", encounter: "wolves", adhoc: [], surprise: "none" }),
    ).toMatch(/doesn't happen here/);
    expect(refused({ type: "take-treasure", treasure: "shrine-coins", carrier: null })).toMatch(
      /isn't here/,
    );
    expect(refused({ type: "end-adventure", ending: "freed" })).toMatch(/needs/);
    expect(
      refused({
        type: "start-encounter",
        encounter: null,
        adhoc: [{ ref: "tarrasque-of-doom", count: 1 }],
        surprise: "none",
      }),
    ).toMatch(/stat block/);
  });

  it("rests restore what they should", () => {
    let s = createRun(pack, START);
    const log: RunCommand[] = [];
    s = apply(s, log, {
      type: "damage",
      who: "brannoc",
      dice: "10",
      damageType: "fire",
      reason: "brazier",
    });
    const hurt = s.world.units.brannoc?.st.hp ?? 0;
    s = apply(s, log, { type: "short-rest", hitDice: { brannoc: 1 } });
    expect(s.world.units.brannoc?.st.hp ?? 0).toBeGreaterThan(hurt);
    s = apply(s, log, { type: "long-rest" });
    expect(s.world.units.brannoc?.st.hp).toBe(s.world.units.brannoc?.def.maxHp);
    expect(s.time.day).toBeGreaterThanOrEqual(1);
  });

  it("levels a builder hero up when the XP is there", () => {
    let s = createRun(pack, START);
    const log: RunCommand[] = [];
    s = apply(s, log, { type: "award-xp", amount: 1200, reason: "test" });
    expect(s.levelUps).toContain("brannoc");
    const before = s.world.units.brannoc?.def.maxHp ?? 0;
    s = apply(s, log, {
      type: "level-up",
      unit: "brannoc",
      hp: "average",
      spells: [],
      cantrips: [],
    });
    expect(s.world.units.brannoc?.def.level).toBe(3);
    expect(s.world.units.brannoc?.def.maxHp).toBeGreaterThan(before);
  });
});
