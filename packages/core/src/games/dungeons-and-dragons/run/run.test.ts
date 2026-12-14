import { describe, expect, it } from "vitest";
import { nextTacticalCommand } from "../ai/tactics";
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
  controllers: {},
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

  it("runs a party of two people: each hero waits for its own player", () => {
    const initial = createRun(pack, {
      ...START,
      party: [premade("brannoc", "player"), premade("sela", "player")],
      controllers: { brannoc: "user-a", sela: "user-b" },
    });
    expect(initial.heroes).toEqual(["brannoc", "sela"]);
    expect(initial.controllers).toEqual({ brannoc: "user-a", sela: "user-b" });
    const log: RunCommand[] = [];
    let s = apply(initial, log, { type: "move-party", to: "den" });
    s = apply(s, log, {
      type: "start-encounter",
      encounter: "wolves",
      adhoc: [],
      surprise: "none",
    });
    // Automatic turns stop at whichever person's hero comes up.
    const auto = playAutomaticTurns(pack, s, ["player"]);
    log.push(...auto.commands);
    s = auto.state;
    if (s.world.battle) {
      const actor = s.world.battle.turnState.unit;
      expect(["brannoc", "sela"]).toContain(actor);
      // That player is away: the stand-in plays the turn, and the next person's turn still waits.
      const stood = playAutomaticTurns(pack, s, ["player"], 400, new Set([actor]));
      log.push(...stood.commands);
      s = stood.state;
      if (s.world.battle) expect(s.world.battle.turnState.unit).not.toBe(actor);
    }
    expect(replayRun(pack, initial, log)).toEqual(s);
  });

  it("after a lost fight the survivors come to, and dead heroes end the run", () => {
    const initial = createRun(pack, START);
    const log: RunCommand[] = [];
    let s = apply(initial, log, { type: "move-party", to: "den" });
    s = apply(s, log, {
      type: "start-encounter",
      encounter: "wolves",
      adhoc: [],
      surprise: "none",
    });
    // Knock the party down mid-fight: the hero dying and held, the companion dead.
    const hero = s.world.units.brannoc;
    const friend = s.world.units.sela;
    if (!hero || !friend) throw new Error("party");
    hero.st.hp = 0;
    hero.st.conditions.push(
      {
        condition: "unconscious",
        source: null,
        duration: null,
        roundsLeft: null,
        repeatSave: null,
        spellId: null,
        escapeDc: null,
      },
      {
        condition: "grappled",
        source: "wolf-1",
        duration: null,
        roundsLeft: null,
        repeatSave: null,
        spellId: null,
        escapeDc: 12,
      },
    );
    friend.st.hp = 0;
    friend.st.dead = true;
    for (let guard = 0; guard < 20 && s.world.battle; guard++) {
      const auto = playAutomaticTurns(pack, s, []);
      log.push(...auto.commands);
      s = auto.state;
    }
    expect(s.world.battle).toBeNull();
    expect(s.encounters.wolves).toBe("lost");
    const after = s.world.units.brannoc;
    expect(after?.st.hp).toBe(1);
    expect(after?.st.conditions.map((c) => c.condition)).toEqual([]);
    expect(s.status).toBe("active");

    // The hero dead while a companion stands: nobody is left to play.
    const lone = createRun(pack, START);
    const dead = structuredClone(lone);
    const h = dead.world.units.brannoc;
    if (!h) throw new Error("hero");
    h.st.hp = 0;
    h.st.dead = true;
    const r = applyRunCommand(pack, dead, { type: "move-party", to: "den" });
    expect(r.refused).toBeNull();
    expect(r.state.status).toBe("lost");
  });

  it("allies fight beside the party and bystanders stay out of it", () => {
    const withSides = structuredClone(pack);
    const wolves = withSides.encounters.find((e) => e.id === "wolves");
    if (!wolves) throw new Error("wolves");
    wolves.creatures = [
      { ref: "wolf", count: 2 },
      { ref: "guard", count: 1, name: "Marshal", side: "ally" },
      { ref: "commoner", count: 2, name: "Villager", side: "bystander" },
    ];
    const initial = createRun(withSides, START);
    const log: RunCommand[] = [];
    let s = initial;
    for (const cmd of [
      { type: "move-party", to: "den" },
      { type: "start-encounter", encounter: "wolves", adhoc: [], surprise: "none" },
    ] as RunCommand[]) {
      const r = applyRunCommand(withSides, s, cmd);
      if (r.refused) throw new Error(r.refused);
      log.push(cmd);
      s = r.state;
    }
    const units = Object.values(s.world.units);
    expect(units.filter((u) => u.def.name.startsWith("Marshal")).map((u) => u.side)).toEqual([
      "party",
    ]);
    expect(units.filter((u) => u.def.name.startsWith("Villager")).map((u) => u.side)).toEqual([
      "neutral",
      "neutral",
    ]);
    // Bystanders never scale with the party; enemies do (2 wolves for 2 heroes → 1).
    expect(units.filter((u) => u.side === "enemy")).toHaveLength(1);
    for (let guard = 0; guard < 50 && s.world.battle; guard++) {
      const auto = playAutomaticTurns(withSides, s, []);
      log.push(...auto.commands);
      s = auto.state;
    }
    // Nobody ever attacked a villager, and the helpers left with the fight.
    const attacks = log.filter(
      (c) => c.type === "battle" && c.cmd.type === "attack" && /villager/i.test(c.cmd.target),
    );
    expect(attacks).toEqual([]);
    expect(Object.keys(s.world.units).sort()).toEqual(["brannoc", "sela"]);
    expect(replayRun(withSides, initial, log)).toEqual(s);
  });

  it("trims a fight to the party's budget, but not in runs from before balancing", () => {
    const ogres = structuredClone(pack);
    const enc = ogres.encounters.find((e) => e.id === "wolves");
    if (!enc) throw new Error("wolves");
    enc.creatures = [{ ref: "ogre", count: 4 }];
    const count = (balance: boolean) => {
      let s: RunState = { ...createRun(ogres, START), balance };
      for (const cmd of [
        { type: "move-party", to: "den" },
        { type: "start-encounter", encounter: "wolves", adhoc: [], surprise: "none" },
      ] as RunCommand[]) {
        const r = applyRunCommand(ogres, s, cmd);
        if (r.refused) throw new Error(r.refused);
        s = r.state;
      }
      return Object.values(s.world.units).filter((u) => u.side === "enemy").length;
    };
    // Four ogres for four heroes → two for this party of two; 900 XP is past two level-2
    // heroes' moderate budget (300), so one comes off.
    expect(count(false)).toBe(2);
    expect(count(true)).toBe(1);
  });

  it("a companion with no healing steadies a dying friend beside it", () => {
    let s = applyRunCommand(pack, createRun(pack, START), { type: "move-party", to: "den" }).state;
    s = applyRunCommand(pack, s, {
      type: "start-encounter",
      encounter: "wolves",
      adhoc: [],
      surprise: "none",
    }).state;
    const w = structuredClone(s.world);
    const brannoc = w.units.brannoc;
    const sela = w.units.sela;
    if (!w.battle || !brannoc?.st.pos || !sela) throw new Error("setup");
    sela.st.hp = 0;
    sela.st.pos = { x: brannoc.st.pos.x + 1, y: brannoc.st.pos.y };
    w.battle.turnState.unit = "brannoc";
    w.battle.turnState.actionUsed = false;
    expect(nextTacticalCommand(w, "brannoc")).toEqual({
      type: "stabilize",
      unit: "brannoc",
      target: "sela",
    });
  });
});
