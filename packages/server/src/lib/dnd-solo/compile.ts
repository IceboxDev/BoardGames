// Compile a stored adventure module (PDF) into an AdventurePack draft — offline, admin-run
// (scripts/dnd-pack-compile.ts). Seven strict-schema passes over the PDF, each given what the
// earlier passes produced and what the DM tool already curated (waypoints with their read-aloud
// arrival text, the boxed-text templates, NPC cards, danger tables), so the compiler aligns with
// the hand-checked material instead of re-guessing it. Each pass retries once on a failed call
// or schema; the assembled pack is validated (packProblems) and its problems are saved with the
// draft for the curator — re-run the compile or fix the draft before publishing.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type GridMap,
  makeMap,
  type Point,
  terrainAt,
  walkable,
} from "@boardgames/core/games/dungeons-and-dragons/engine/grid";
import {
  type PackPass,
  type PackProblem,
  packProblems,
} from "@boardgames/core/games/dungeons-and-dragons/pack/problems";
import {
  type AdventurePack,
  AdventurePackSchema,
  PACK_FORMAT,
} from "@boardgames/core/games/dungeons-and-dragons/pack/schema";
import {
  monsterById,
  srdBackgrounds,
  srdClasses,
  srdSpecies,
} from "@boardgames/core/games/dungeons-and-dragons/srd/index";
import { parseActionDesc } from "@boardgames/core/games/dungeons-and-dragons/srd/parse";
import type { Monster } from "@boardgames/core/games/dungeons-and-dragons/srd/schema";
import { z } from "zod";
import { structuredGenerateTraced } from "../ai/generate.ts";

const PDF_BUDGET_MS = 15 * 60_000;

/** zod → a strict JSON Schema (every property required, no extras) the providers accept. */
export function strictSchema(schema: z.ZodType): Record<string, unknown> {
  const js = z.toJSONSchema(schema, { target: "draft-7", io: "input" }) as Record<string, unknown>;
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const n = node as Record<string, unknown>;
    // Providers' strict modes reject most constraint keywords; zod re-checks the answer anyway.
    for (const k of [
      "$schema",
      "pattern",
      "format",
      "minimum",
      "maximum",
      "exclusiveMinimum",
      "exclusiveMaximum",
      "minLength",
      "maxLength",
      "minItems",
      "maxItems",
    ])
      delete n[k];
    if (n.type === "object" && n.properties && typeof n.properties === "object") {
      n.additionalProperties = false;
      n.required = Object.keys(n.properties as object);
    }
    for (const v of Object.values(n)) {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") walk(v);
    }
  };
  walk(js);
  return js;
}

/* ------------------------------------------------------------ raw passes */

const Check = z.object({
  skill: z.string().nullable(),
  ability: z.enum(["str", "dex", "con", "int", "wis", "cha"]),
  dc: z.number().int(),
});

const StructurePass = z.object({
  meta: z.object({
    title: z.string(),
    tagline: z.string(),
    blurb: z.string(),
    kind: z.enum(["one-shot", "campaign"]),
    levelMin: z.number().int(),
    levelMax: z.number().int(),
    startLevel: z.number().int(),
  }),
  digest: z
    .string()
    .describe(
      "DM canon in ≤ 900 words: premise, the truth behind events, factions, key secrets, how it can end.",
    ),
  tone: z.string(),
  chapters: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      summary: z.string(),
      start: z.string(),
      goal: z.string(),
    }),
  ),
  start: z.string(),
  locations: z.array(
    z.object({
      id: z.string().describe("kebab-case, stable"),
      name: z.string(),
      chapter: z.string(),
      readAloud: z.string().describe("The module's boxed text for arriving, VERBATIM."),
      description: z.string().describe("DM-only: what is really here."),
      exits: z.array(
        z.object({
          to: z.string(),
          label: z.string(),
          hidden: Check.nullable(),
          requiresFlag: z.string().nullable(),
          minutes: z.number().int(),
        }),
      ),
      light: z.enum(["bright", "dim", "dark"]),
      notes: z.string(),
    }),
  ),
});

const PeoplePass = z.object({
  npcs: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      role: z.string(),
      appearance: z.string(),
      personality: z.string(),
      voice: z.string(),
      goals: z.string(),
      knows: z.array(z.string()),
      attitude: z.enum(["hostile", "unfriendly", "indifferent", "friendly", "helpful"]),
      statblock: z
        .string()
        .describe(
          "An SRD 5.2 monster id (e.g. commoner, guard, priest-acolyte, mage, veteran) or the id of a custom stat block below.",
        ),
      location: z.string().nullable(),
    }),
  ),
  customMonsters: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      size: z.enum(["tiny", "small", "medium", "large", "huge", "gargantuan"]),
      type: z.string(),
      ac: z.number().int(),
      hp: z.number().int(),
      hitDice: z.string(),
      speed: z.number().int(),
      abilities: z.object({
        str: z.number().int(),
        dex: z.number().int(),
        con: z.number().int(),
        int: z.number().int(),
        wis: z.number().int(),
        cha: z.number().int(),
      }),
      cr: z.number(),
      xp: z.number().int(),
      resist: z.array(z.string()),
      immune: z.array(z.string()),
      vulnerable: z.array(z.string()),
      conditionImmune: z.array(z.string()),
      darkvision: z.number().int(),
      passivePerception: z.number().int(),
      traits: z.array(z.object({ name: z.string(), desc: z.string() })),
      actions: z.array(
        z.object({
          name: z.string(),
          desc: z
            .string()
            .describe(
              'Rewritten in the 2024 SRD register exactly: "Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Piercing damage." or "Dexterity Saving Throw: DC 13, each creature in a 15-foot Cone. Failure: 10 (3d6) Fire damage. Success: Half damage." Multiattack: "The X makes two Bite attacks."',
            ),
          recharge: z.number().int().nullable(),
        }),
      ),
    }),
  ),
});

const EncountersPass = z.object({
  flags: z.array(z.object({ id: z.string(), description: z.string() })),
  encounters: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      location: z.string(),
      kind: z.enum(["combat", "social", "hazard", "trap"]),
      creatures: z.array(
        z.object({
          ref: z.string(),
          count: z.number().int(),
          name: z.string().nullable(),
          side: z.enum(["enemy", "ally", "bystander"]),
        }),
      ),
      trigger: z.string(),
      tactics: z.string(),
      tacticFlags: z.array(z.string()),
      dangerTable: z
        .object({
          die: z.string(),
          when: z.string(),
          entries: z.array(
            z.object({
              min: z.number().int(),
              max: z.number().int(),
              text: z.string(),
              creatures: z.array(z.object({ ref: z.string(), count: z.number().int() })),
            }),
          ),
        })
        .nullable(),
      winFlag: z.string().nullable(),
      fleeable: z.boolean(),
      surprise: z.enum(["none", "party", "enemies"]),
      hazard: z
        .object({
          detect: Check.nullable(),
          avoid: Check.nullable(),
          effect: z.string(),
          damageDice: z.string().nullable(),
          damageType: z.string().nullable(),
        })
        .nullable(),
      requires: z.array(z.string()),
    }),
  ),
});

const CluesPass = z.object({
  features: z.array(
    z.object({
      location: z.string(),
      id: z.string(),
      name: z.string(),
      text: z.string(),
      check: Check.nullable(),
      reveals: z.string().nullable(),
    }),
  ),
  clues: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      flag: z.string(),
      earnedBy: z.array(
        z.object({
          kind: z.enum(["check", "npc", "flag", "free"]),
          skill: z.string().describe("For check: the skill (or empty)."),
          ability: z
            .enum(["str", "dex", "con", "int", "wis", "cha"])
            .describe("For check: the ability."),
          dc: z.number().int().describe("For check: the DC (0 otherwise)."),
          place: z
            .string()
            .describe("check/free: location or NPC id; npc: the NPC id; flag: the flag id."),
          attitude: z
            .enum(["hostile", "unfriendly", "indifferent", "friendly", "helpful"])
            .describe("For npc: the attitude needed."),
        }),
      ),
    }),
  ),
});

const RewardsPass = z.object({
  treasure: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      itemId: z.string().nullable(),
      text: z.string(),
      valueGp: z.number(),
      count: z.number().int(),
      location: z.string(),
      hidden: Check.nullable(),
      requires: z.array(z.string()),
    }),
  ),
  quests: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      summary: z.string(),
      stages: z.array(z.object({ id: z.string(), text: z.string(), doneWhen: z.string() })),
      xp: z.number().int(),
      gp: z.number(),
      startsWhen: z.string().nullable(),
    }),
  ),
  endings: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      when: z.array(z.string()),
      epilogue: z.string(),
      outcome: z.enum(["triumph", "victory", "mixed", "defeat"]),
    }),
  ),
  extraFlags: z.array(z.object({ id: z.string(), description: z.string() })),
});

const MapsPass = z.object({
  maps: z.array(
    z.object({
      location: z.string(),
      rows: z
        .array(z.string())
        .describe(
          "Grid rows of equal length (12–24 wide, 8–18 tall). Characters: . floor, # wall, ~ difficult, w shallow water, W deep water, D closed door, d open door, o low obstacle (half cover), O high obstacle, T tree/pillar, ^ hazard.",
        ),
      party: z.array(z.object({ x: z.number().int(), y: z.number().int() })),
      enemies: z.array(z.object({ x: z.number().int(), y: z.number().int() })),
    }),
  ),
});

const PremadesPass = z.object({
  premades: z.array(
    z.object({
      id: z.string(),
      role: z.enum(["frontline", "healer", "scout", "arcane", "support"]),
      persona: z.string(),
      name: z.string(),
      speciesId: z.string(),
      classId: z.string(),
      backgroundId: z.string(),
      abilities: z.object({
        str: z.number().int(),
        dex: z.number().int(),
        con: z.number().int(),
        int: z.number().int(),
        wis: z.number().int(),
        cha: z.number().int(),
      }),
      skills: z.array(z.string()),
      equipment: z.array(z.string()),
      cantrips: z.array(z.string()),
      spells: z.array(z.string()),
      fightingStyle: z.string().nullable(),
    }),
  ),
});

/* ---------------------------------------------------------------- runner */

/** Bumped when any pass's prompt or schema changes: a cached answer from another version is never reused. */
export const PASS_VERSION = "p1";
/** Per-pass bumps on top of it, so one changed pass doesn't re-run (and re-bill) all seven. */
export const PASS_VERSIONS: Readonly<Record<string, string>> = {
  encounters: "p2", // creatures' side (2026-12-14)
};
export const passVersion = (name: string) => PASS_VERSIONS[name] ?? PASS_VERSION;

export interface CompileInput {
  readonly packId: string;
  /** sha256 of the module PDF — part of every pass's cache key. */
  readonly pdfSha?: string;
  /** The fix stage: per pass, the problems its last answer caused (re-runs that pass with them). */
  readonly fixes?: Partial<Record<PackPass, string>>;
  /** Passes that must be re-asked even when cached (a fixed pass and every pass after it). */
  readonly fresh?: ReadonlySet<string>;
  /** Where the pre-pipeline compile cached passes as `<packId>.<pass>.json` (read-only fallback). */
  readonly legacyCacheDir?: string;
  readonly pdfDataUri: string;
  readonly filename: string;
  readonly sourceCampaignId: string | null;
  /** What the DM tool already curated, as text (waypoints, templates, NPC cards, danger tables). */
  readonly curated: string;
  readonly log?: (line: string) => void;
  /** Where each pass's raw answer is cached; a re-run reuses finished passes. */
  readonly cacheDir?: string;
}

export interface CompileResult {
  readonly pack: AdventurePack;
  readonly problems: PackProblem[];
  readonly costUsd: number;
  readonly passes: Record<string, { ms: number; costUsd: number; attempts: number }>;
}

const SHARED = `You are converting a published Dungeons & Dragons adventure (the attached PDF) into structured data for a solo digital game where an AI runs the adventure. Be faithful to the module: its places, people, secrets, encounters, DCs, treasure and endings. Use the module's own words for boxed read-aloud text. Ids are short kebab-case and must match across sections. Prefer SRD 5.2 monster ids for stock creatures (wolf, bandit, goblin-warrior, guard, commoner, priest-acolyte, mage, veteran, …); anything unique gets a custom stat block.`;

async function pass<T extends z.ZodType>(
  name: string,
  schema: T,
  instructions: string,
  input: CompileInput,
  context: string,
  cost: { usd: number },
  passes: CompileResult["passes"],
  fix: string | null,
): Promise<z.infer<T>> {
  const started = Date.now();
  const cacheFile = input.cacheDir
    ? join(
        input.cacheDir,
        `${name}.${(input.pdfSha ?? "nosha").slice(0, 12)}.${passVersion(name)}.json`,
      )
    : null;
  // Passes build on the ones before them: once one has run afresh, a later pass's cached answer
  // was made from the old one (ids, flags), so it runs again too.
  const upstreamFresh = Object.keys(passes).length > 0;
  if (!fix && !input.fresh?.has(name) && !upstreamFresh) {
    const candidates = [
      cacheFile,
      input.legacyCacheDir ? join(input.legacyCacheDir, `${input.packId}.${name}.json`) : null,
    ].filter((f): f is string => f !== null);
    for (const file of candidates) {
      if (!existsSync(file)) continue;
      const cached = schema.safeParse(JSON.parse(readFileSync(file, "utf8")));
      if (cached.success) {
        input.log?.(`[compile] ${name}: cached`);
        return cached.data;
      }
    }
  }
  let attempts = 0;
  let lastErr: unknown = null;
  for (let i = 0; i < 2; i++) {
    attempts += 1;
    try {
      const { output, call } = await structuredGenerateTraced({
        feature: "dnd-extract",
        label: `dnd-compile:${name}`,
        system: SHARED,
        user: [
          {
            type: "text",
            text: `${instructions}\n\n${context}${fix ? `\n\nFIX THESE PROBLEMS FROM THE LAST ATTEMPT:\n${fix}` : ""}`,
          },
          {
            type: "file",
            mediaType: "application/pdf",
            filename: input.filename,
            dataUri: input.pdfDataUri,
          },
        ],
        schemaName: `pack_${name}`,
        jsonSchema: strictSchema(schema),
        budgetMs: PDF_BUDGET_MS,
        meta: { pack: input.packId, pass: name },
      });
      cost.usd += call.usage.costUsd ?? 0;
      const parsed = schema.parse(output);
      if (cacheFile && input.cacheDir) {
        mkdirSync(input.cacheDir, { recursive: true });
        writeFileSync(cacheFile, JSON.stringify(output));
      }
      passes[name] = {
        ms: Date.now() - started,
        costUsd: (passes[name]?.costUsd ?? 0) + (call.usage.costUsd ?? 0),
        attempts,
      };
      input.log?.(
        `[compile] ${name}: ok (${Math.round((Date.now() - started) / 1000)} s, $${(call.usage.costUsd ?? 0).toFixed(3)})`,
      );
      return parsed;
    } catch (err) {
      lastErr = err;
      input.log?.(`[compile] ${name}: attempt ${attempts} failed — ${String(err).slice(0, 300)}`);
    }
  }
  throw lastErr;
}

function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[’']/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "x"
  );
}

function skillOrNull(s: string | null) {
  const id = s ? slugify(s) : null;
  return id &&
    [
      "acrobatics",
      "animal-handling",
      "arcana",
      "athletics",
      "deception",
      "history",
      "insight",
      "intimidation",
      "investigation",
      "medicine",
      "nature",
      "perception",
      "performance",
      "persuasion",
      "religion",
      "sleight-of-hand",
      "stealth",
      "survival",
    ].includes(id)
    ? (id as "athletics")
    : null;
}

function check(c: z.infer<typeof Check> | null) {
  return c
    ? { skill: skillOrNull(c.skill), ability: c.ability, dc: Math.max(1, Math.min(35, c.dc)) }
    : null;
}

const DAMAGE = new Set([
  "acid",
  "bludgeoning",
  "cold",
  "fire",
  "force",
  "lightning",
  "necrotic",
  "piercing",
  "poison",
  "psychic",
  "radiant",
  "slashing",
  "thunder",
]);
const CONDITIONS = new Set([
  "blinded",
  "charmed",
  "deafened",
  "exhaustion",
  "frightened",
  "grappled",
  "incapacitated",
  "invisible",
  "paralyzed",
  "petrified",
  "poisoned",
  "prone",
  "restrained",
  "stunned",
  "unconscious",
]);

function toMonster(raw: z.infer<typeof PeoplePass>["customMonsters"][number]): Monster {
  const id = slugify(raw.id);
  const actions = raw.actions.map((a) => ({
    id: slugify(a.name),
    name: a.name,
    cost: "action" as const,
    desc: a.desc,
    effects: parseActionDesc(a.desc),
    ...(a.recharge ? { usage: { recharge: Math.max(2, Math.min(6, a.recharge)) } } : {}),
  }));
  // Multiattack prose → structured, using this monster's action names.
  for (const a of actions) {
    if (!/^multiattack$/i.test(a.name)) continue;
    const m = /makes (\w+) (\w[\w ]*?) attacks?/i.exec(a.desc);
    const target = m
      ? actions.find(
          (x) =>
            x.name.toLowerCase() === (m[2] ?? "").toLowerCase() ||
            x.name.toLowerCase() === (m[2] ?? "").toLowerCase().replace(/s$/, ""),
        )
      : null;
    if (m && target) {
      const n = { one: 1, two: 2, three: 3, four: 4 }[(m[1] ?? "").toLowerCase()] ?? 2;
      a.effects = [{ kind: "multiattack", routines: [[{ actionId: target.id, count: n }]] }];
    }
  }
  const pb = raw.cr >= 5 ? 2 + Math.floor((raw.cr - 1) / 4) : 2;
  return {
    id,
    name: raw.name,
    size: raw.size,
    type: raw.type,
    alignment: "unaligned",
    ac: raw.ac,
    hp: raw.hp,
    hitDice: raw.hitDice.replace(/\s+/g, "") || "1d8",
    speed: { walk: raw.speed },
    abilities: raw.abilities,
    saves: {},
    skills: {},
    resist: raw.resist
      .map((x) => x.toLowerCase())
      .filter((x) => DAMAGE.has(x)) as Monster["resist"],
    vulnerable: raw.vulnerable
      .map((x) => x.toLowerCase())
      .filter((x) => DAMAGE.has(x)) as Monster["resist"],
    immune: raw.immune
      .map((x) => x.toLowerCase())
      .filter((x) => DAMAGE.has(x)) as Monster["resist"],
    conditionImmune: raw.conditionImmune
      .map((x) => x.toLowerCase())
      .filter((x) => CONDITIONS.has(x)) as Monster["conditionImmune"],
    senses: {
      passivePerception: raw.passivePerception,
      ...(raw.darkvision > 0 ? { darkvision: raw.darkvision } : {}),
    },
    languages: "",
    cr: raw.cr,
    xp: raw.xp,
    proficiency: pb,
    traits: raw.traits.map((t) => ({
      id: slugify(t.name),
      name: t.name,
      desc: t.desc,
      hooks:
        /regain/i.test(t.desc) && /start of (each of )?its turn/i.test(t.desc)
          ? ["regeneration"]
          : [],
    })),
    actions,
    bonusActions: [],
    reactions: [],
    legendaryActions: [],
    legendaryPerRound: 0,
  };
}

/**
 * Start squares on a wall or off the map are a drawing slip, not a design: move each to the
 * nearest free walkable square (ring by ring), so no fix round is spent on it. Each move is
 * reported as a warning.
 */
export function snapSpawns(
  map: GridMap,
  party: readonly Point[],
  enemies: readonly Point[],
  where: string,
  repairs: PackProblem[],
): { party: Point[]; enemies: Point[] } {
  const taken = new Set<string>();
  const key = (p: Point) => `${p.x},${p.y}`;
  const ok = (p: Point) =>
    p.x >= 0 &&
    p.y >= 0 &&
    p.x < map.width &&
    p.y < map.height &&
    walkable(terrainAt(map, p)) &&
    !taken.has(key(p));
  const place = (p: Point): Point | null => {
    if (ok(p)) {
      taken.add(key(p));
      return p;
    }
    const max = Math.max(map.width, map.height);
    for (let r = 1; r < max; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const q = { x: p.x + dx, y: p.y + dy };
          if (ok(q)) {
            taken.add(key(q));
            repairs.push({
              severity: "warning",
              where: `location ${where}`,
              message: `spawn square ${p.x},${p.y} isn't walkable — moved to ${q.x},${q.y}`,
              pass: "maps",
            });
            return q;
          }
        }
    return null;
  };
  const snap = (list: readonly Point[]) => list.map(place).filter((p): p is Point => p !== null);
  return { party: snap(party), enemies: snap(enemies) };
}

/** Run every pass and assemble the pack. */
export async function compilePack(input: CompileInput): Promise<CompileResult> {
  const cost = { usd: 0 };
  const passes: CompileResult["passes"] = {};
  const srdHint = `SRD species ids: ${srdSpecies()
    .map((s) => s.id)
    .join(", ")}. SRD class ids: ${srdClasses()
    .map((c) => c.id)
    .join(", ")}. SRD background ids: ${srdBackgrounds()
    .map((b) => b.id)
    .join(", ")}.`;

  const structure = await pass(
    "structure",
    StructurePass,
    "PASS 1 — STRUCTURE. The adventure's meta, a DM digest, tone, chapters, and EVERY place as a location (one per module area/scene, in module order), with exits between them (hidden exits carry the check to find them; a locked way names the flag that opens it, which you'll declare later). Use the DM tool's curated waypoints below as the backbone: their arrival texts are the read-aloud texts.",
    input,
    `CURATED BY THE DM TOOL:\n${input.curated}`,
    cost,
    passes,
    input.fixes?.structure ?? null,
  );
  const locIds = structure.locations.map((l) => l.id).join(", ");
  const people = await pass(
    "people",
    PeoplePass,
    "PASS 2 — PEOPLE AND STAT BLOCKS. Every NPC (role, look, personality, voice, goals, what they freely say, starting attitude, stat block, where they are) and a custom stat block for every creature the module defines that is not in the SRD.",
    input,
    `Location ids: ${locIds}\n\nCURATED NPC CARDS:\n${input.curated}`,
    cost,
    passes,
    input.fixes?.people ?? null,
  );
  const custom = people.customMonsters.map(toMonster);
  const statIds = [...custom.map((m) => m.id), "(any SRD id)"].join(", ");
  const encounters = await pass(
    "encounters",
    EncountersPass,
    "PASS 3 — ENCOUNTERS. Every fight, social scene, hazard and trap: where, who (SRD id or custom id + count, and each group's side: enemy = fights the party; ally = an NPC who fights beside the party; bystander = people caught in it who take no part, e.g. townsfolk to protect — never list allies or bystanders as enemies), the trigger in the module's terms, how they fight, escalation tables, the flag set when it is resolved, whether the party may flee, surprise. Declare every flag you use.",
    input,
    `Location ids: ${locIds}\nCustom stat block ids: ${statIds}\nNPC ids: ${people.npcs.map((n) => n.id).join(", ")}`,
    cost,
    passes,
    input.fixes?.encounters ?? null,
  );
  const flagIds = encounters.flags.map((f) => f.id).join(", ");
  const lists = `Location ids: ${locIds}\nNPC ids: ${people.npcs.map((n) => n.id).join(", ")}\nFlags so far: ${flagIds}\nEncounters: ${encounters.encounters.map((e) => `${e.id}→${e.winFlag ?? "-"}`).join(", ")}`;
  const cluesPass = await pass(
    "clues",
    CluesPass,
    "PASS 4 — FEATURES AND CLUES. Features worth investigating per location (with the module's DCs and the clue each reveals), and every secret as a clue with every way to earn it (a check at a place, an NPC at some attitude, a flag, or freely at a place). Clue flags are new flag ids.",
    input,
    lists,
    cost,
    passes,
    input.fixes?.clues ?? null,
  );
  const rewards = await pass(
    "rewards",
    RewardsPass,
    "PASS 5 — TREASURE, QUESTS, ENDINGS. All treasure (SRD item id when it is a standard item), the quests with stages tied to flags, and every ending (the flags that must all hold + the epilogue). Declare any flag not listed in extraFlags.",
    input,
    `${lists}\nClue flags: ${cluesPass.clues.map((c) => c.flag).join(", ")}`,
    cost,
    passes,
    input.fixes?.rewards ?? null,
  );
  const story = {
    features: cluesPass.features,
    clues: cluesPass.clues.map((c) => ({
      ...c,
      earnedBy: c.earnedBy.map((e) => ({
        kind: e.kind,
        check: e.kind === "check" ? { skill: e.skill || null, ability: e.ability, dc: e.dc } : null,
        at: e.kind === "check" || e.kind === "free" ? e.place : null,
        npc: e.kind === "npc" ? e.place : null,
        attitude: e.attitude,
        flag: e.kind === "flag" ? e.place : null,
      })),
    })),
    ...rewards,
  };
  const fightLocs = [
    ...new Set(encounters.encounters.filter((e) => e.kind === "combat").map((e) => e.location)),
  ];
  const maps = fightLocs.length
    ? await pass(
        "maps",
        MapsPass,
        `PASS 6 — BATTLE MAPS for these locations: ${fightLocs.join(", ")}. Draw each as a top-down grid from the module's description (and its maps if the PDF has them): walls, doors, cover, difficult ground. Give 4+ party start squares and enemy start squares (walkable, inside the map).`,
        input,
        `Encounters: ${encounters.encounters
          .filter((e) => e.kind === "combat")
          .map(
            (e) =>
              `${e.id} @ ${e.location}: ${e.creatures.map((c) => `${c.count}× ${c.ref}`).join(", ")}`,
          )
          .join("\n")}`,
        cost,
        passes,
        input.fixes?.maps ?? null,
      )
    : { maps: [] };
  const premades = await pass(
    "premades",
    PremadesPass,
    `PASS 7 — PREMADE COMPANIONS. Three original adventurers (not the module's NPCs) who suit this adventure at level ${structure.meta.startLevel}, covering frontline, healer and a scout or arcane role, each with a short persona. Use only SRD ids. Ability scores from the standard array (15,14,13,12,10,8) plus background increases. Equipment as SRD item ids.`,
    input,
    srdHint,
    cost,
    passes,
    input.fixes?.premades ?? null,
  );

  const spawnRepairs: PackProblem[] = [];
  const assemble = (): ReturnType<typeof fitToSchema> => {
    const allFlags = new Map<string, string>();
    for (const f of [...encounters.flags, ...story.extraFlags])
      allFlags.set(slugify(f.id), f.description);
    const need = (f: string | null) => {
      if (f && !allFlags.has(slugify(f))) allFlags.set(slugify(f), "(declared by the compiler)");
      return f ? slugify(f) : null;
    };
    const mapFor = (loc: string) => maps.maps.find((m) => slugify(m.location) === loc);
    const pack: AdventurePack = {
      format: PACK_FORMAT,
      meta: {
        id: input.packId,
        title: structure.meta.title,
        tagline: structure.meta.tagline,
        blurb: structure.meta.blurb,
        kind: structure.meta.kind,
        levelRange: {
          min: structure.meta.levelMin,
          max: Math.max(structure.meta.levelMin, structure.meta.levelMax),
        },
        startLevel: structure.meta.startLevel,
        sourceCampaignId: input.sourceCampaignId,
        art: null,
      },
      digest: structure.digest.slice(0, 8000),
      tone: structure.tone.slice(0, 1000),
      chapters: structure.chapters.map((c) => ({
        id: slugify(c.id),
        title: c.title,
        summary: c.summary.slice(0, 1500),
        start: slugify(c.start),
        goal: c.goal.slice(0, 600),
      })),
      start: slugify(structure.start),
      locations: structure.locations.map((l) => {
        const id = slugify(l.id);
        const m = mapFor(id);
        // A battle has no "open the door" action (it is a free interaction in the rules), so a
        // closed door on a battle map would wall the fight in two: draw them open.
        const grid = m ? makeMap(m.rows.map((r) => r.replaceAll("D", "d"))) : null;
        return {
          id,
          name: l.name,
          chapter: slugify(l.chapter),
          readAloud: l.readAloud.slice(0, 4000),
          description: l.description.slice(0, 4000),
          exits: l.exits.map((x) => ({
            to: slugify(x.to),
            label: x.label,
            hidden: check(x.hidden),
            requires: x.requiresFlag ? [need(x.requiresFlag) as string] : [],
            minutes: Math.max(0, x.minutes),
          })),
          features: story.features
            .filter((f) => slugify(f.location) === id)
            .map((f) => ({
              id: slugify(f.id),
              name: f.name,
              text: f.text.slice(0, 1000),
              check: check(f.check),
              reveals: f.reveals ? slugify(f.reveals) : null,
            })),
          npcs: people.npcs
            .filter((n) => n.location && slugify(n.location) === id)
            .map((n) => slugify(n.id)),
          encounters: encounters.encounters
            .filter((e) => slugify(e.location) === id)
            .map((e) => slugify(e.id)),
          treasure: story.treasure
            .filter((t) => slugify(t.location) === id)
            .map((t) => slugify(t.id)),
          map: grid,
          mapArt: null,
          scene: null,
          spawn: grid
            ? snapSpawns(grid, m?.party ?? [], m?.enemies ?? [], id, spawnRepairs)
            : { party: m?.party ?? [], enemies: m?.enemies ?? [] },
          light: l.light,
          notes: l.notes.slice(0, 1500),
        };
      }),
      npcs: people.npcs.map((n) => ({
        id: slugify(n.id),
        name: n.name,
        role: n.role,
        appearance: n.appearance.slice(0, 600),
        personality: n.personality.slice(0, 800),
        voice: n.voice.slice(0, 400),
        goals: n.goals.slice(0, 600),
        knows: n.knows.slice(0, 20).map((k) => k.slice(0, 500)),
        attitude: n.attitude,
        statblock: custom.some((m) => m.id === slugify(n.statblock))
          ? slugify(n.statblock)
          : monsterById(slugify(n.statblock))
            ? slugify(n.statblock)
            : "commoner",
        location: n.location ? slugify(n.location) : null,
        portrait: null,
      })),
      encounters: encounters.encounters.map((e) => ({
        id: slugify(e.id),
        name: e.name,
        location: slugify(e.location),
        kind: e.kind,
        creatures: e.creatures.map((c) => ({
          ref: slugify(c.ref),
          count: Math.max(1, c.count),
          ...(c.name ? { name: c.name } : {}),
          ...(c.side && c.side !== "enemy" ? { side: c.side } : {}),
        })),
        trigger: e.trigger.slice(0, 800),
        tactics: e.tactics.slice(0, 1200),
        tacticFlags: e.tacticFlags.slice(0, 10),
        dangerTable: e.dangerTable
          ? {
              die: e.dangerTable.die.replace(/\s+/g, ""),
              when: e.dangerTable.when,
              entries: e.dangerTable.entries.map((d) => ({
                min: d.min,
                max: Math.max(d.min, d.max),
                text: d.text,
                creatures: d.creatures.map((c) => ({
                  ref: slugify(c.ref),
                  count: Math.max(1, c.count),
                })),
              })),
            }
          : null,
        winFlag: need(e.winFlag),
        fleeable: e.fleeable,
        surprise: e.surprise,
        hazard: e.hazard
          ? {
              detect: check(e.hazard.detect),
              avoid: check(e.hazard.avoid),
              effect: e.hazard.effect,
              damage:
                e.hazard.damageDice &&
                e.hazard.damageType &&
                DAMAGE.has(e.hazard.damageType.toLowerCase())
                  ? {
                      dice: e.hazard.damageDice.replace(/\s+/g, ""),
                      type: e.hazard.damageType.toLowerCase() as "fire",
                    }
                  : null,
              condition: null,
            }
          : null,
        requires: e.requires.map((f) => need(f) as string),
      })),
      clues: story.clues.map((c) => ({
        id: slugify(c.id),
        text: c.text.slice(0, 1200),
        flag: need(c.flag) as string,
        earnedBy: c.earnedBy.flatMap((e): AdventurePack["clues"][number]["earnedBy"] => {
          if (e.kind === "check" && e.check && e.at)
            return [
              {
                kind: "check" as const,
                check: check(e.check) as NonNullable<ReturnType<typeof check>>,
                at: slugify(e.at),
              },
            ];
          if (e.kind === "npc" && e.npc)
            return [
              { kind: "npc" as const, npc: slugify(e.npc), attitude: e.attitude ?? "friendly" },
            ];
          if (e.kind === "flag" && e.flag)
            return [{ kind: "flag" as const, flag: need(e.flag) as string }];
          if (e.kind === "free" && e.at) return [{ kind: "free" as const, at: slugify(e.at) }];
          return [];
        }),
      })),
      treasure: story.treasure.map((t) => ({
        id: slugify(t.id),
        name: t.name,
        itemId: t.itemId,
        text: t.text.slice(0, 800),
        valueCp: Math.round(t.valueGp * 100),
        count: Math.max(1, t.count),
        location: slugify(t.location),
        hidden: check(t.hidden),
        requires: t.requires.map((f) => need(f) as string),
      })),
      quests: story.quests.map((q) => ({
        id: slugify(q.id),
        title: q.title,
        summary: q.summary,
        stages: q.stages.map((s) => ({
          id: slugify(s.id),
          text: s.text,
          doneWhen: need(s.doneWhen) as string,
        })),
        rewards: { xp: q.xp, cp: Math.round(q.gp * 100), items: [] },
        startsWhen: need(q.startsWhen),
      })),
      flags: [],
      endings: story.endings.map((e) => ({
        id: slugify(e.id),
        title: e.title,
        when: e.when.map((f) => need(f) as string),
        epilogue: e.epilogue.slice(0, 4000),
        outcome: e.outcome,
      })),
      customMonsters: custom,
      premades: premades.premades.map((p) => ({
        id: slugify(p.id),
        builder: {
          name: p.name,
          speciesId: p.speciesId,
          classId: p.classId,
          subclassId: null,
          backgroundId: p.backgroundId,
          abilities: p.abilities,
          skills: p.skills.map(skillOrNull).filter((x): x is "athletics" => x !== null),
          expertise: [],
          equipment: p.equipment,
          cantrips: p.cantrips,
          spells: p.spells,
          fightingStyle: p.fightingStyle,
        },
        persona: p.persona.slice(0, 2000),
        portrait: null,
        role: p.role,
      })),
      conditionsUsed: [],
    };
    pack.flags = [...allFlags].map(([id, description]) => ({
      id,
      description: description.slice(0, 300),
      initial: false,
    }));
    return fitToSchema(pack, input.log);
  };

  const fitted = assemble();
  const pack = fitted.pack;
  const problems = [...spawnRepairs, ...fitted.repairs, ...packProblems(pack)];
  return { pack, problems, costUsd: cost.usd, passes };
}

/** Every pass schema, for the strict-schema size guard (compile.test.ts). */
export const PASS_SCHEMAS = {
  structure: StructurePass,
  people: PeoplePass,
  encounters: EncountersPass,
  clues: CluesPass,
  rewards: RewardsPass,
  maps: MapsPass,
  premades: PremadesPass,
} as const;

/**
 * The passes answer through strict schemas, which carry no min/max (Anthropic's strict mode
 * rejects them), so a value can come back out of range anywhere: 40 rats in one encounter, a
 * 900-character tagline. Clamp numbers, cut strings and lists at the exact path Zod reports, and
 * keep each repair as a warning; anything else that doesn't parse is a real error and throws.
 */
export function fitToSchema(
  raw: unknown,
  log?: (line: string) => void,
): { pack: AdventurePack; repairs: PackProblem[] } {
  const value = structuredClone(raw) as Record<string, unknown>;
  const repairs: PackProblem[] = [];
  for (let round = 0; round < 50; round++) {
    const r = AdventurePackSchema.safeParse(value);
    if (r.success) return { pack: r.data, repairs };
    let fixed = 0;
    for (const issue of r.error.issues) {
      const path = issue.path.map((k) => (typeof k === "symbol" ? String(k) : k));
      const key = path[path.length - 1];
      let parent: unknown = value;
      for (const k of path.slice(0, -1))
        parent = (parent as Record<string | number, unknown>)?.[k as string | number];
      if (parent === null || typeof parent !== "object" || key === undefined) continue;
      const holder = parent as Record<string | number, unknown>;
      const cur = holder[key as string | number];
      const limit =
        "maximum" in issue
          ? Number(issue.maximum)
          : "minimum" in issue
            ? Number(issue.minimum)
            : null;
      if (limit === null || !Number.isFinite(limit)) continue;
      let next: unknown = cur;
      if (typeof cur === "number")
        next = issue.code === "too_big" ? limit : issue.code === "too_small" ? limit : cur;
      else if (typeof cur === "string" && issue.code === "too_big") next = cur.slice(0, limit);
      else if (Array.isArray(cur) && issue.code === "too_big") next = cur.slice(0, limit);
      if (next === cur) continue;
      holder[key as string | number] = next;
      fixed += 1;
      const where = path.join(".");
      const what = typeof cur === "number" ? `${cur} → ${String(next)}` : `cut to ${limit}`;
      repairs.push({
        severity: "warning",
        where,
        message: `out of range, repaired (${what})`,
        pass: passOfPath(path),
      });
      log?.(`[compile] repaired ${where}: ${what}`);
    }
    if (fixed === 0) throw r.error;
  }
  return { pack: AdventurePackSchema.parse(value), repairs };
}

/** Which pass wrote the value at a pack path (for the fix stage). */
function passOfPath(path: readonly (string | number)[]): PackPass {
  const top = String(path[0] ?? "");
  if (top === "locations") return path.includes("map") ? "maps" : "structure";
  const map: Record<string, PackPass> = {
    npcs: "people",
    customMonsters: "people",
    encounters: "encounters",
    flags: "encounters",
    clues: "clues",
    treasure: "rewards",
    quests: "rewards",
    endings: "rewards",
    premades: "premades",
  };
  return map[top] ?? "structure";
}
