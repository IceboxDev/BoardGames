// The Dungeon Master agent: one player turn = one agent run (or two, around a Roll pause).
//
// Every write tool builds a core RunCommand and goes through applyRunCommand — the pack and the
// rules decide; a refusal goes back to the model as the tool result so it can correct itself.
// Two tools have no `execute` and so END the run: `ask_hero_to_roll` (the player throws the die;
// the run resumes from the saved messages with the result) and `narrate` (the turn's final words).

import {
  abilityCheckMod,
  skillMod,
} from "@boardgames/core/games/dungeons-and-dragons/engine/creature";
import type { EngineEvent } from "@boardgames/core/games/dungeons-and-dragons/engine/events";
import { ABILITY_KEYS, SKILL_IDS } from "@boardgames/core/games/dungeons-and-dragons/engine/types";
import type { AdventurePack } from "@boardgames/core/games/dungeons-and-dragons/pack/schema";
import {
  applyRunCommand,
  type RunCommand,
} from "@boardgames/core/games/dungeons-and-dragons/run/commands";
import { heroesOf, type RunState } from "@boardgames/core/games/dungeons-and-dragons/run/state";
import {
  itemByName,
  monsterById,
  spellByName,
  srdConditions,
  srdMonsters,
} from "@boardgames/core/games/dungeons-and-dragons/srd/index";
import type { PendingRoll } from "@boardgames/core/protocol";
import { type ModelMessage, tool } from "ai";
import { z } from "zod";
import { defineAgent } from "../ai/agent.ts";
import { structuredGenerate } from "../ai/generate.ts";
import { dmInstructions, leaksMechanics } from "./prompts.ts";
import type { CommandEntry } from "./store.ts";

export interface TurnSession {
  readonly pack: AdventurePack;
  state: RunState;
  readonly entries: CommandEntry[];
  readonly turnId: string;
  /** Called with each command's events as they happen (live stream). */
  readonly onEvents: (seq: number, events: readonly EngineEvent[]) => void;
}

export interface Narration {
  narration: string;
  speech: { who: string; name: string; text: string }[];
  suggestions: string[];
}

export type DmOutcome =
  | {
      kind: "pause";
      pending: PendingRoll & {
        toolCallId: string;
        clue: string | null;
        ability: string;
        skill: string | null;
      };
      messages: ModelMessage[];
    }
  | { kind: "done"; narration: Narration; messages: ModelMessage[] };

export interface DmTurnResult {
  readonly outcome: DmOutcome;
  readonly costUsd: number;
  readonly runId: string;
}

const Ability = z.enum(ABILITY_KEYS);
const Skill = z.enum(SKILL_IDS);

function nameOf(s: RunState, pack: AdventurePack, id: string): string {
  return (
    s.world.units[id]?.def.name ??
    pack.npcs.find((n) => n.id === id)?.name ??
    (id === "dm" ? "Narrator" : id)
  );
}

/** Engine events → the few lines the model needs to narrate truthfully. */
export function summarizeEvents(
  s: RunState,
  pack: AdventurePack,
  events: readonly EngineEvent[],
): string {
  const n = (id: string) => nameOf(s, pack, id);
  const out: string[] = [];
  for (const e of events) {
    switch (e.type) {
      case "check":
        out.push(
          `${n(e.who)}'s ${e.skill ?? e.ability} check: ${e.success === null ? `total ${e.total}` : e.success ? "SUCCESS" : "FAILURE"}${e.dc !== null ? ` (rolled ${e.total} vs ${e.dc})` : ""}`,
        );
        break;
      case "damage":
        out.push(
          `${n(e.target)} takes ${e.amount} ${e.damageType} damage${e.modifier ? ` (${e.modifier})` : ""}${e.hpAfter <= 0 ? " — goes down" : ""}`,
        );
        break;
      case "heal":
        out.push(`${n(e.target)} recovers`);
        break;
      case "condition":
        out.push(`${n(e.target)} ${e.added ? "is now" : "is no longer"} ${e.condition}`);
        break;
      case "died":
        out.push(`${n(e.who)} dies`);
        break;
      case "dropped":
        out.push(`${n(e.who)} falls unconscious`);
        break;
      case "narrative":
        out.push(e.text);
        break;
      case "xp":
        out.push(`The party gains experience`);
        break;
      case "item":
        out.push(`${e.gained ? "Gained" : "Lost"} ${e.count}× ${e.itemId}`);
        break;
      case "gold":
        out.push(`Purse ${e.amountCp >= 0 ? "+" : ""}${(e.amountCp / 100).toFixed(2)} gp`);
        break;
      case "battle-start":
        out.push(`Battle begins. Initiative order: ${e.order.map((o) => n(o.id)).join(", ")}`);
        break;
      case "rest":
        out.push(`${e.kind} rest finished`);
        break;
      case "level-up":
        out.push(`${n(e.who)} reaches level ${e.level}`);
        break;
      default:
        break;
    }
  }
  return out.join("\n") || "done";
}

/**
 * Diagnostics only (the playtest stage counts them): told about every write the rules refused
 * the DM, with the command and the reason. Never part of play.
 */
const refusalListeners = new Set<(cmd: RunCommand, reason: string) => void>();
export function onDmRefusal(fn: (cmd: RunCommand, reason: string) => void): () => void {
  refusalListeners.add(fn);
  return () => refusalListeners.delete(fn);
}

function apply(
  sess: TurnSession,
  cmd: RunCommand,
  actor: CommandEntry["actor"],
): { ok: boolean; result: string } {
  const r = applyRunCommand(sess.pack, sess.state, cmd);
  if (r.refused) {
    for (const fn of refusalListeners) fn(cmd, r.refused);
    return { ok: false, result: `REFUSED: ${r.refused}` };
  }
  const seq = sess.state.seq;
  sess.state = r.state;
  sess.entries.push({ command: cmd, events: r.events, actor, turnId: sess.turnId });
  sess.onEvents(seq + 1, r.events);
  return { ok: true, result: summarizeEvents(sess.state, sess.pack, r.events) };
}

/** The narrate schema for this turn: speakers are the people really there (or a named walk-on). */
export function narrateSchema(speakers: readonly string[]) {
  const ids = [...new Set(["dm", "extra", ...speakers])] as [string, ...string[]];
  return z.object({
    narration: z
      .string()
      .min(1)
      .max(4000)
      .describe(
        "What happens, second person present tense, pure fiction (no numbers or rules words).",
      ),
    speech: z
      .array(
        z.object({
          who: z
            .enum(ids)
            .describe("The speaker's id; 'extra' for an unnamed walk-on (then give the name)."),
          name: z
            .string()
            .max(60)
            .describe("Only for 'extra': who it is, e.g. 'The fruit-seller'. Empty otherwise."),
          text: z.string().min(1).max(800),
        }),
      )
      .max(6)
      .describe("Spoken lines in order. Empty when nobody speaks."),
    suggestions: z
      .array(z.string().min(1).max(60))
      .min(2)
      .max(4)
      .describe("2–4 short options for the hero, in the player's voice."),
  });
}

export const AskRollSchema = z.object({
  who: z
    .string()
    .nullable()
    .default(null)
    .describe("Which person-played hero rolls (their id). null = the only hero, in a solo game."),
  ability: Ability,
  skill: Skill.nullable().describe("The skill, or null for a plain ability check."),
  dc: z.number().int().min(5).max(30),
  advantage: z.enum(["advantage", "disadvantage", "normal"]).default("normal"),
  reason: z
    .string()
    .min(1)
    .max(120)
    .describe("What the roll is for, in a few words ('Climb the slick wall')."),
  clue: z
    .string()
    .nullable()
    .default(null)
    .describe("A clue id this check can earn here, or null."),
});

function dmTools(sess: TurnSession) {
  const s = () => sess.state;
  return {
    rules_lookup: tool({
      description:
        "Look up SRD rules text: a spell, monster, item or condition by name. Read-only.",
      inputSchema: z.object({
        kind: z.enum(["spell", "monster", "item", "condition"]),
        name: z.string().min(2).max(60),
      }),
      execute: async ({ kind, name }) => {
        if (kind === "spell") {
          const sp = spellByName(name);
          return sp
            ? `${sp.name} (level ${sp.level} ${sp.school}; ${sp.castingTime}; ${sp.rangeText}; ${sp.duration}): ${sp.desc.slice(0, 1500)}`
            : "not found";
        }
        if (kind === "monster") {
          const m =
            monsterById(name) ??
            srdMonsters().find((x) => x.name.toLowerCase() === name.toLowerCase());
          return m
            ? `${m.id}: ${m.name}, ${m.size} ${m.type}, CR ${m.cr}, AC ${m.ac}, HP ${m.hp}. Actions: ${m.actions.map((a) => a.name).join(", ")}. Traits: ${m.traits.map((t) => t.name).join(", ")}`
            : "not found";
        }
        if (kind === "item") {
          const it = itemByName(name);
          return it
            ? `${it.id}: ${it.name} (${it.kind}${it.rarity ? `, ${it.rarity}` : ""}): ${it.desc.slice(0, 800)}`
            : "not found";
        }
        const c = srdConditions().find((x) => x.name.toLowerCase() === name.toLowerCase());
        return c ? `${c.name}: ${c.desc}` : "not found";
      },
    }),
    find_monsters: tool({
      description:
        "Find SRD monster ids for an improvised fight, by words in the name and a max challenge rating.",
      inputSchema: z.object({ words: z.string().min(2).max(40), maxCr: z.number().min(0).max(30) }),
      execute: async ({ words, maxCr }) => {
        const w = words.toLowerCase();
        const hits = srdMonsters()
          .filter(
            (m) =>
              m.cr <= maxCr &&
              (m.name.toLowerCase().includes(w) || m.type.toLowerCase().includes(w)),
          )
          .slice(0, 12)
          .map((m) => `${m.id} (CR ${m.cr}, ${m.type})`);
        return hits.join(", ") || "none";
      },
    }),
    roll_check: tool({
      description:
        "Roll a check for a COMPANION or NPC (never the hero — use ask_hero_to_roll). Returns success/failure.",
      inputSchema: z.object({
        who: z.string(),
        ability: Ability,
        skill: Skill.nullable(),
        dc: z.number().int().min(5).max(30),
        reason: z.string().max(120),
      }),
      execute: async (a) => {
        if (heroesOf(s()).includes(a.who))
          return "REFUSED: a hero's player rolls their own checks — use ask_hero_to_roll";
        return apply(
          sess,
          {
            type: "check",
            who: a.who,
            ability: a.ability,
            skill: a.skill,
            dc: a.dc,
            advantage: "normal",
            reason: a.reason,
            clue: null,
          },
          "dm",
        ).result;
      },
    }),
    group_check: tool({
      description:
        "The whole party attempts something together (sneaking past, climbing). Half or more must succeed.",
      inputSchema: z.object({
        ability: Ability,
        skill: Skill.nullable(),
        dc: z.number().int().min(5).max(30),
        reason: z.string().max(120),
      }),
      execute: async (a) => apply(sess, { type: "group-check", ...a }, "dm").result,
    }),
    meet_npc: tool({
      description: "Record that the party has now met an NPC (call when they first interact).",
      inputSchema: z.object({ npc: z.string() }),
      execute: async ({ npc }) => apply(sess, { type: "meet-npc", npc }, "dm").result,
    }),
    npc_attitude: tool({
      description: "Shift an NPC's attitude after the hero earned it (at most two steps).",
      inputSchema: z.object({
        npc: z.string(),
        attitude: z.enum(["hostile", "unfriendly", "indifferent", "friendly", "helpful"]),
      }),
      execute: async (a) => apply(sess, { type: "npc-attitude", ...a }, "dm").result,
    }),
    reveal_clue: tool({
      description:
        "Reveal a clue the party has earned (an NPC told it, a flag unlocked it, or it lies in plain sight). Refused if not earned.",
      inputSchema: z.object({ clue: z.string() }),
      execute: async ({ clue }) => apply(sess, { type: "reveal-clue", clue }, "dm").result,
    }),
    find: tool({
      description:
        'Mark a hidden exit or treasure as found, e.g. "exit:crypt:tunnel" or "treasure:silver-key" (after a successful search).',
      inputSchema: z.object({ what: z.string() }),
      execute: async ({ what }) => apply(sess, { type: "find", what }, "dm").result,
    }),
    move_party: tool({
      description: "Move the party along a known exit to another place.",
      inputSchema: z.object({ to: z.string() }),
      execute: async ({ to }) => apply(sess, { type: "move-party", to }, "dm").result,
    }),
    take_treasure: tool({
      description: "The party picks up a treasure listed in the scene.",
      inputSchema: z.object({ treasure: z.string() }),
      execute: async ({ treasure }) =>
        apply(sess, { type: "take-treasure", treasure, carrier: null }, "dm").result,
    }),
    item: tool({
      description:
        "Add (count > 0) or remove (count < 0) an item: gifts, purchases, things used up. itemId = SRD item id or null for unique things.",
      inputSchema: z.object({
        itemId: z.string().nullable(),
        name: z.string().min(1).max(120),
        count: z.number().int().min(-20).max(20),
        note: z.string().max(300).default(""),
      }),
      execute: async (a) =>
        apply(
          sess,
          {
            type: "item",
            itemId: a.itemId,
            name: a.name,
            count: a.count,
            carrier: null,
            note: a.note,
          },
          "dm",
        ).result,
    }),
    gold: tool({
      description: "Change the party's purse, in copper pieces (100 cp = 1 gp). Negative to pay.",
      inputSchema: z.object({
        deltaCp: z.number().int().min(-1_000_000).max(1_000_000),
        reason: z.string().max(120),
      }),
      execute: async ({ deltaCp }) => apply(sess, { type: "gold", deltaCp }, "dm").result,
    }),
    set_flag: tool({
      description:
        "Set or clear a story flag when the fiction makes it true (clue flags are set only by earning the clue).",
      inputSchema: z.object({ flag: z.string(), value: z.boolean() }),
      execute: async (a) => apply(sess, { type: "set-flag", ...a }, "dm").result,
    }),
    start_encounter: tool({
      description:
        "Violence breaks out: start a battle. Use the module's encounter id when it is staged here; otherwise improvised SRD creatures.",
      inputSchema: z.object({
        encounter: z.string().nullable(),
        adhoc: z
          .array(
            z.object({
              ref: z.string(),
              count: z.number().int().min(1).max(8),
              name: z.string().max(60).optional(),
            }),
          )
          .max(4)
          .default([]),
        surprise: z.enum(["none", "party", "enemies"]).default("none"),
      }),
      execute: async (a) =>
        apply(
          sess,
          { type: "start-encounter", encounter: a.encounter, adhoc: a.adhoc, surprise: a.surprise },
          "dm",
        ).result,
    }),
    trigger_hazard: tool({
      description:
        "A trap or hazard encounter in the scene goes off (the engine rolls the saves and damage).",
      inputSchema: z.object({ encounter: z.string() }),
      execute: async ({ encounter }) => apply(sess, { type: "hazard", encounter }, "dm").result,
    }),
    harm: tool({
      description:
        "Environmental harm outside battle (a fall, a fire, poison): the engine rolls the dice you give.",
      inputSchema: z.object({
        who: z.string(),
        dice: z.string().max(20),
        damageType: z.enum([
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
        ]),
        reason: z.string().max(120),
      }),
      execute: async (a) =>
        apply(
          sess,
          { type: "damage", who: a.who, dice: a.dice, damageType: a.damageType, reason: a.reason },
          "dm",
        ).result,
    }),
    condition: tool({
      description:
        "Apply or lift a condition outside battle (poisoned by bad water, frightened by a vision…).",
      inputSchema: z.object({
        who: z.string(),
        condition: z.enum([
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
        ]),
        add: z.boolean(),
      }),
      execute: async (a) => apply(sess, { type: "condition", ...a }, "dm").result,
    }),
    award_xp: tool({
      description:
        "Award XP for a milestone that wasn't a fight (a clever solution, a negotiation, a chapter's end). Total for the party.",
      inputSchema: z.object({
        amount: z.number().int().min(10).max(20_000),
        reason: z.string().max(120),
      }),
      execute: async (a) => apply(sess, { type: "award-xp", ...a }, "dm").result,
    }),
    advance_time: tool({
      description: "Let time pass (waiting, searching a large area, travel without a mapped exit).",
      inputSchema: z.object({ minutes: z.number().int().min(1).max(10080) }),
      execute: async (a) => apply(sess, { type: "advance-time", ...a }, "dm").result,
    }),
    rest: tool({
      description:
        "The party rests. Short: an hour (spend Hit Dice to heal: hitDice per party member id). Long: 8 hours, fully restored.",
      inputSchema: z.object({
        kind: z.enum(["short", "long"]),
        hitDice: z.record(z.string(), z.number().int().min(0).max(10)).default({}),
      }),
      execute: async (a) =>
        apply(
          sess,
          a.kind === "short" ? { type: "short-rest", hitDice: a.hitDice } : { type: "long-rest" },
          "dm",
        ).result,
    }),
    end_adventure: tool({
      description:
        "The adventure ends with one of its endings (its flags must hold). Then write the epilogue as your narration.",
      inputSchema: z.object({ ending: z.string() }),
      execute: async ({ ending }) => apply(sess, { type: "end-adventure", ending }, "dm").result,
    }),
    ask_hero_to_roll: tool({
      description:
        "The HERO must make a check: the player throws the die. Call this and nothing after it — you get the result next.",
      inputSchema: AskRollSchema,
    }),
    narrate: tool({
      description:
        "End your turn: the narration, any spoken lines, and 2–4 suggestions. Call exactly once, last.",
      inputSchema: narrateSchema(speakersOf(sess)),
    }),
  };
}

/** Who may speak this turn: NPCs here or met, and the party's companions. */
function speakersOf(sess: TurnSession): string[] {
  const s = sess.state;
  const npcs = sess.pack.npcs
    .filter((n) => n.location === s.location || s.npcsMet.includes(n.id))
    .map((n) => n.id);
  const heroes = heroesOf(s);
  return [...npcs, ...s.party.filter((id) => !heroes.includes(id))];
}

function heroModifier(s: RunState, who: string, ability: string, skill: string | null): number {
  const u = s.world.units[who];
  if (!u) return 0;
  const sk = skill ? (SKILL_IDS as readonly string[]).find((x) => x === skill) : undefined;
  return sk
    ? skillMod(u, sk as (typeof SKILL_IDS)[number])
    : abilityCheckMod(u, ability as (typeof ABILITY_KEYS)[number]);
}

/** Run the DM over `messages` (a fresh brief, or a resumed conversation). */
export async function runDm(args: {
  sess: TurnSession;
  messages: ModelMessage[];
  budgetUsd: number;
  abortSignal?: AbortSignal;
}): Promise<DmTurnResult> {
  const { sess } = args;
  const agent = defineAgent({
    feature: "dnd-dm",
    label: `dnd-dm:${sess.turnId.slice(0, 8)}`,
    role: "smart",
    instructions: dmInstructions(sess.pack, sess.state),
    tools: dmTools(sess),
    maxSteps: 12,
    budgetUsd: args.budgetUsd,
    reasoningEffort: "low",
  });
  const run = await agent.run(
    args.messages,
    args.abortSignal ? { abortSignal: args.abortSignal } : {},
  );
  const messages: ModelMessage[] = [...args.messages, ...run.messages];
  const calls = run.steps.flatMap((st) => st.toolCalls);
  const ask = [...calls].reverse().find((c) => c.toolName === "ask_hero_to_roll");
  const nar = [...calls].reverse().find((c) => c.toolName === "narrate");
  const cost = run.costUsd ?? 0;
  if (ask && !nar) {
    const parsed = AskRollSchema.safeParse(ask.input);
    if (parsed.success) {
      const a = parsed.data;
      const heroes = heroesOf(sess.state);
      // The roller: the named hero when it is a person's; the only (or host's) hero otherwise.
      const who = a.who && heroes.includes(a.who) ? a.who : sess.state.hero;
      const hero = sess.state.world.units[who];
      return {
        runId: run.runId,
        costUsd: cost,
        outcome: {
          kind: "pause",
          messages,
          pending: {
            toolCallId: ask.toolCallId,
            who,
            whoName: hero?.def.name ?? "Hero",
            label: a.skill ? a.skill.replace(/-/g, " ") : `${a.ability.toUpperCase()} check`,
            reason: a.reason,
            dc: a.dc,
            advantage: a.advantage,
            modifier: heroModifier(sess.state, who, a.ability, a.skill),
            clue: a.clue,
            ability: a.ability,
            skill: a.skill,
          },
        },
      };
    }
  }
  let narration: Narration;
  const parsed = nar ? narrateSchema(speakersOf(sess)).safeParse(nar.input) : null;
  if (parsed?.success) {
    narration = {
      narration: parsed.data.narration,
      speech: parsed.data.speech.map((x) => ({
        who: x.who,
        name: x.who === "extra" ? x.name || "Someone" : nameOf(sess.state, sess.pack, x.who),
        text: x.text,
      })),
      suggestions: parsed.data.suggestions,
    };
  } else {
    narration = {
      narration: run.text.trim() || "The world waits for what you do next.",
      speech: [],
      suggestions: [],
    };
  }
  if (leaksMechanics(narration.narration)) {
    narration = {
      ...narration,
      narration: await immersive(narration.narration).catch(() => narration.narration),
    };
  }
  return { runId: run.runId, costUsd: cost, outcome: { kind: "done", narration, messages } };
}

/** The tool result the paused DM receives once the hero has rolled. */
export function rollResultMessage(toolCallId: string, summary: string): ModelMessage {
  return {
    role: "tool",
    content: [
      {
        type: "tool-result",
        toolCallId,
        toolName: "ask_hero_to_roll",
        output: { type: "text", value: summary },
      },
    ],
  };
}

const RewriteSchema = {
  type: "object",
  additionalProperties: false,
  required: ["text"],
  properties: { text: { type: "string" } },
} as const;

/** One cheap rewrite that strips rules talk from a narration. */
async function immersive(text: string): Promise<string> {
  const out = await structuredGenerate({
    feature: "dnd-summary",
    label: "dnd-immersive",
    system:
      "You edit fantasy narration. Remove every game-mechanics word or number (hit points, damage numbers, DCs, rolls, armor class, 'saving throw') and express the same outcomes as pure description. Keep everything else, same language, same length.",
    user: text,
    schemaName: "rewrite",
    jsonSchema: RewriteSchema,
    budgetMs: 30_000,
  });
  const parsed = z.object({ text: z.string().min(1) }).safeParse(out);
  return parsed.success ? parsed.data.text : text;
}

/** Fold old exchanges into the chronicle (fast role). */
export async function foldChronicle(
  previous: string,
  exchanges: readonly { player: string; dm: string }[],
  language: string,
): Promise<string> {
  const out = await structuredGenerate({
    feature: "dnd-summary",
    label: "dnd-chronicle",
    system: `You keep a Dungeon Master's running chronicle of a solo D&D adventure. Merge the new exchanges into the chronicle: what happened, what the hero learned and promised, who they met and how those people feel, open threads. Third person, past tense, dense, at most 350 words. ${language === "de" ? "Write in German." : ""}`,
    user: `CHRONICLE SO FAR:\n${previous || "(nothing yet)"}\n\nNEW EXCHANGES:\n${exchanges.map((e) => `PLAYER: ${e.player}\nDM: ${e.dm}`).join("\n\n")}`,
    schemaName: "chronicle",
    jsonSchema: RewriteSchema,
    budgetMs: 60_000,
  });
  const parsed = z.object({ text: z.string().min(1) }).safeParse(out);
  return parsed.success ? parsed.data.text.slice(0, 4000) : previous;
}
