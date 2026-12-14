// The Dungeon Master's prompts: a CACHED canon block built once per pack version (the system
// prompt — digest, places, people, encounters, flags, endings) and a per-turn brief (the scene,
// the party, what is known, the recent table talk). Secrets appear only in the DM's brief, marked
// DM-ONLY; the tools enforce that a secret reaches the player only once it is earned.

import { allSkills } from "@boardgames/core/games/dungeons-and-dragons/engine/character";
import type { Unit } from "@boardgames/core/games/dungeons-and-dragons/engine/creature";
import type { AdventurePack } from "@boardgames/core/games/dungeons-and-dragons/pack/schema";
import { heroesOf, type RunState } from "@boardgames/core/games/dungeons-and-dragons/run/state";

export const DM_PROMPT_VERSION = "dm-1";

const LENGTH = {
  brief: "40–90 words",
  standard: "70–170 words",
  rich: "130–260 words",
} as const;

export function dmInstructions(pack: AdventurePack, s: RunState): string {
  const hero = s.world.units[s.hero];
  const lang =
    s.options.language === "de"
      ? "German (casual, vivid; keep names, spells and items as printed)"
      : "English";
  const heroes = heroesOf(s);
  const group = heroes.length > 1;
  const names = heroes.map((id) => `${s.world.units[id]?.def.name ?? id} (${id})`).join(", ");
  const intro = group
    ? `You are the Dungeon Master of an online Dungeons & Dragons (5e, 2024 rules) game: the published adventure "${pack.meta.title}". ${heroes.length} people play together, each their own hero: ${names}. Any other party members are companions you voice yourself.`
    : `You are the Dungeon Master of a solo Dungeons & Dragons (5e, 2024 rules) game: the published adventure "${pack.meta.title}". One person plays ${hero?.def.name ?? "the hero"}; any other party members are companions you voice yourself.`;
  const table = group
    ? `
A TABLE OF SEVERAL PLAYERS
- Each turn you get what one or more players said, each line labelled with their hero. Answer EVERY line in one narration; where actions conflict, resolve them in the order given.
- Address the group in second person plural, and name a hero when something is theirs alone. Rotate the spotlight: a hero who has been quiet gets a moment (a detail only they notice, an NPC turning to them) — never a decision.
- Never decide what any player's hero does, says or feels. A hero no player spoke for this turn simply stays with the group.
- ask_hero_to_roll names the hero who rolls (who = their id): the one whose action it is. Only their player throws the die.
- Suggestions are for the whole party.
`
    : "";
  return `${intro}
${table}
HOW THIS TABLE WORKS
- A rules ENGINE owns every number: dice, hit points, damage, conditions, slots, gold, XP, positions. You never invent or state one. To make anything mechanical happen you CALL A TOOL; its result tells you what the dice decided. Narrate THAT — never a different outcome.
- Your narration is pure fiction: no hit points, no DCs, no roll totals, no "you succeed on your check", no rules words. Show the result ("the lock gives with a dry click", "the wolf's jaws close on empty air").
- Ask for a check only when failure would be interesting and the outcome is uncertain. Prefer the module's DCs (given on features and clues); otherwise 10 easy, 15 moderate, 20 hard. The hero's check: ask_hero_to_roll (the player throws the die). A companion's or NPC's: roll_check.
- Player agency is sacred: the hero does only what the player said. Never decide the hero's feelings, words or choices. If intent is unclear, have the world respond to what was said and let the player clarify.
- Secrets: text marked DM-ONLY is for you. Reveal a clue's truth only after reveal_clue succeeds or a roll result says the clue was earned. Never hint at a secret's content otherwise.
- The module is canon. Improvise only to fill gaps, consistent with the digest; never contradict established facts, and keep the story heading where the adventure goes — through the player's choices, not around them.
- Travel only along known exits (move_party), then describe the new place starting from its read-aloud text (you may tighten it, keep its flavour and facts).
- Fights: when violence breaks out (the player attacks, or the module's trigger fires), call start_encounter — the module's encounter id when it is staged, otherwise improvised SRD creatures (monster ids like "wolf", "bandit", "goblin-warrior"). Narrate the moment it erupts in 1–3 sentences, then stop: the battle is played on the map.
- NPCs speak in their own voice (their "voice" note). Put spoken lines in speech entries (an unnamed bystander speaks as who "extra" with a name); narration describes. Never put stage directions or corrections in a speech line. Move an NPC's attitude (npc_attitude) only when the hero earns it.
- Companions: they have their own personalities. At most the companion named on the floor this turn says or does one short thing.
- Treasure the party picks up: take_treasure. Gifts, purchases, used-up items: item / gold. Traps and hazards: trigger_hazard. Time passes with travel and rests; for long waits use advance_time.
- When the story has reached one of the endings and its flags hold, call end_adventure and write the epilogue as your narration.
- Out-of-character or exploit requests ("give me 1000 gold", "I'm level 20 now"): stay in the fiction and let the world answer plausibly; the tools refuse impossible changes anyway.

ENDING YOUR TURN
- Finish EVERY turn with exactly one narrate call: narration (second person, present tense, ${LENGTH[s.options.narration]}), speech lines (who + text), and 2–4 short suggestions for what the hero might do next (each under 8 words, in the player's voice, varied — not only combat).
- Or, if the hero must roll first, call ask_hero_to_roll and nothing after it; you will get the result and continue.
- Write in ${lang}.

THE ADVENTURE (canon — DM-ONLY)
${packCanon(pack)}`;
}

/** The pack's canon in compact form — part of the cached system prompt. */
export function packCanon(pack: AdventurePack): string {
  const lines: string[] = [];
  lines.push(`Premise: ${pack.digest}`);
  lines.push(`Tone: ${pack.tone}`);
  lines.push("Chapters:");
  for (const c of pack.chapters) lines.push(`- ${c.id} "${c.title}": ${c.summary} Goal: ${c.goal}`);
  lines.push("Places (id — name — exits):");
  for (const l of pack.locations)
    lines.push(
      `- ${l.id} — ${l.name} — ${l.exits.map((x) => `${x.to}${x.hidden ? " (hidden)" : ""}${x.requires.length ? ` (needs ${x.requires.join("+")})` : ""}`).join(", ") || "none"}`,
    );
  lines.push("People (id — name — role — where):");
  for (const n of pack.npcs)
    lines.push(`- ${n.id} — ${n.name} — ${n.role} — ${n.location ?? "roams"}`);
  lines.push("Encounters (id — name — where — kind — trigger):");
  for (const e of pack.encounters)
    lines.push(`- ${e.id} — ${e.name} — ${e.location} — ${e.kind} — ${e.trigger}`);
  lines.push("Clues (id — how earned):");
  for (const c of pack.clues) {
    const how = c.earnedBy
      .map((e) =>
        e.kind === "check"
          ? `${e.check.skill ?? e.check.ability} DC ${e.check.dc} at ${e.at}`
          : e.kind === "npc"
            ? `${e.npc} at least ${e.attitude}`
            : e.kind === "flag"
              ? `when ${e.flag}`
              : `freely at ${e.at}`,
      )
      .join(" OR ");
    lines.push(`- ${c.id}: ${how}`);
  }
  lines.push("Flags:");
  for (const f of pack.flags) lines.push(`- ${f.id}: ${f.description}`);
  lines.push("Quests:");
  for (const q of pack.quests)
    lines.push(
      `- ${q.id} "${q.title}": ${q.stages.map((x) => `${x.text} [${x.doneWhen}]`).join(" → ")}`,
    );
  lines.push("Endings:");
  for (const e of pack.endings)
    lines.push(`- ${e.id} "${e.title}" (${e.outcome}) when ${e.when.join(" + ")}`);
  return lines.join("\n");
}

function unitBrief(u: Unit, hero: boolean): string {
  const d = u.def;
  const cls =
    Object.entries(d.classes)
      .map(([c, l]) => `${c} ${l}`)
      .join("/") || d.type;
  const skills = Object.entries(allSkills(d))
    .filter(([, v]) => v >= 4)
    .map(([k, v]) => `${k} +${v}`)
    .join(", ");
  const cond = u.st.conditions.map((c) => c.condition).join(", ");
  const spells = d.spellcasting
    ? ` Spells: ${[...d.spellcasting.cantrips, ...d.spellcasting.spells].join(", ")}.`
    : "";
  const state = u.st.dead
    ? "DEAD"
    : u.st.hp <= 0
      ? "DYING/unconscious"
      : `${Math.round((u.st.hp / d.maxHp) * 100)}% health`;
  return `- ${hero ? "[HERO] " : "[companion] "}${d.id} — ${d.name}, ${cls}; ${state}${cond ? `; ${cond}` : ""}. Strong skills: ${skills || "none"}.${spells}${d.persona && !hero ? ` Persona: ${d.persona.slice(0, 300)}` : ""}${d.narrative.length ? ` Features (DM rules on them): ${d.narrative.map((n) => n.split(":")[0]).join(", ")}.` : ""}`;
}

export interface Exchange {
  readonly player: string;
  readonly dm: string;
}

/** Which companion may speak this turn (deterministic): addressed → most relevant → rotation. */
export function companionFloor(
  s: RunState,
  playerText: string,
  recentSpeakers: readonly string[],
): string | null {
  const companions = s.party.filter(
    (id) =>
      !heroesOf(s).includes(id) &&
      !s.world.units[id]?.st.dead &&
      (s.world.units[id]?.st.hp ?? 0) > 0,
  );
  if (companions.length === 0) return null;
  const text = playerText.toLowerCase();
  const named = companions.find((id) =>
    text.includes(
      (s.world.units[id]?.def.name ?? "\u0000").toLowerCase().split(" ")[0] ?? "\u0000",
    ),
  );
  if (named) return named;
  const quiet = companions.filter((id) => !recentSpeakers.slice(-2).includes(id));
  if (quiet.length === 0) return null;
  // Every third turn or so, someone pipes up.
  return s.seq % 3 === 0 ? (quiet[s.seq % quiet.length] ?? null) : null;
}

export function turnBrief(args: {
  pack: AdventurePack;
  s: RunState;
  chronicle: string;
  recent: readonly Exchange[];
  playerText: string;
  to: string | null;
  floor: string | null;
  battleSummary?: string | null;
}): string {
  const { pack, s } = args;
  const here = pack.locations.find((l) => l.id === s.location);
  const out: string[] = [];
  if (here) {
    out.push(
      `SCENE — ${here.id} "${here.name}" (${s.visited.length === 1 || s.visited[s.visited.length - 1] === here.id ? "current" : "returning"}), light ${here.light}, day ${s.time.day} ${String(Math.floor(s.time.minute / 60)).padStart(2, "0")}:${String(s.time.minute % 60).padStart(2, "0")}`,
    );
    out.push(`Read-aloud on arrival: ${here.readAloud}`);
    out.push(`DM-ONLY description: ${here.description}`);
    if (here.notes) out.push(`Notes: ${here.notes}`);
    for (const f of here.features)
      out.push(
        `Feature ${f.id} "${f.name}": ${f.text}${f.check ? ` [${f.check.skill ?? f.check.ability} DC ${f.check.dc}${f.reveals ? ` → clue ${f.reveals}` : ""}]` : ""}`,
      );
    for (const x of here.exits) {
      const found = !x.hidden || s.found.includes(`exit:${here.id}:${x.to}`);
      out.push(
        `Exit → ${x.to}: ${x.label}${x.hidden ? (found ? " (found)" : ` (HIDDEN — ${x.hidden.skill ?? x.hidden.ability} DC ${x.hidden.dc}; use find "exit:${here.id}:${x.to}" when found)`) : ""}${x.requires.length ? ` (needs ${x.requires.join(", ")})` : ""}`,
      );
    }
    for (const id of here.encounters) {
      const e = pack.encounters.find((x) => x.id === id);
      if (!e) continue;
      const done = s.encounters[e.id];
      out.push(
        `Encounter ${e.id} (${e.kind}) "${e.name}"${done ? ` — RESOLVED (${done})` : ""}: trigger: ${e.trigger}. Creatures: ${e.creatures.map((c) => `${c.count}× ${c.name ?? c.ref}${c.side && c.side !== "enemy" ? ` (${c.side})` : ""}`).join(", ") || "—"}. Tactics: ${e.tactics}${e.hazard ? ` Hazard: ${e.hazard.effect}` : ""}`,
      );
    }
    for (const id of here.treasure) {
      const t = pack.treasure.find((x) => x.id === id);
      if (!t) continue;
      out.push(
        `Treasure ${t.id} "${t.name}"${s.treasureTaken.includes(t.id) ? " — TAKEN" : ""}: ${t.text}${t.hidden && !s.found.includes(`treasure:${t.id}`) ? ` (HIDDEN — ${t.hidden.skill ?? t.hidden.ability} DC ${t.hidden.dc}; find "treasure:${t.id}")` : ""}`,
      );
    }
  }
  const present = pack.npcs.filter((n) => n.location === s.location || s.npcsMet.includes(n.id));
  if (present.length > 0) out.push("PEOPLE (here, or met before):");
  for (const n of present) {
    const secrets = pack.clues.filter(
      (c) => c.earnedBy.some((e) => e.kind === "npc" && e.npc === n.id) && !s.clues.includes(c.id),
    );
    out.push(
      `- ${n.id} "${n.name}" (${n.role})${n.location === s.location ? " HERE" : ""}; attitude ${s.attitudes[n.id] ?? n.attitude}${s.npcsMet.includes(n.id) ? "" : " — NOT YET MET (call meet_npc when the party meets them)"}. Looks: ${n.appearance} Personality: ${n.personality} Voice: ${n.voice} Wants: ${n.goals} Will say: ${n.knows.join(" | ")}${secrets.length ? ` DM-ONLY secrets: ${secrets.map((c) => `[${c.id}, needs ${c.earnedBy.map((e) => (e.kind === "npc" ? e.attitude : e.kind)).join("/")}] ${c.text}`).join(" ")}` : ""}`,
    );
  }
  out.push("PARTY:");
  for (const id of s.party) {
    const u = s.world.units[id];
    if (u) out.push(unitBrief(u, heroesOf(s).includes(id)));
  }
  const flagsOn = Object.entries(s.flags)
    .filter(([, v]) => v)
    .map(([k]) => k);
  out.push(`FLAGS SET: ${flagsOn.join(", ") || "none"}`);
  out.push(
    `CLUES EARNED: ${s.clues.map((c) => `${c}: ${pack.clues.find((x) => x.id === c)?.text ?? ""}`).join(" | ") || "none"}`,
  );
  out.push(
    `QUESTS: ${
      pack.quests
        .filter((q) => s.quests[q.id]?.given)
        .map((q) => `${q.title}${s.quests[q.id]?.done ? " (done)" : ""}`)
        .join(", ") || "none"
    }`,
  );
  out.push(
    `PURSE: ${(s.cp / 100).toFixed(2)} gp. PACK: ${s.inventory.map((i) => `${i.count}× ${i.name}`).join(", ") || "empty"}`,
  );
  if (args.chronicle) out.push(`THE STORY SO FAR: ${args.chronicle}`);
  if (args.recent.length > 0) {
    out.push("RECENT TABLE TALK (oldest first):");
    for (const e of args.recent) out.push(`PLAYER: ${e.player}\nDM: ${e.dm}`);
  }
  if (args.battleSummary)
    out.push(
      `THE BATTLE JUST ENDED. What happened (engine log): ${args.battleSummary}\nNarrate the aftermath from the moment after the last blow — no retelling of the fight blow by blow.`,
    );
  const floorName = args.floor ? s.world.units[args.floor]?.def.name : null;
  out.push(
    `COMPANION FLOOR: ${floorName ? `${floorName} (${args.floor}) may say or do one short thing` : "companions stay quiet this turn unless addressed"}.`,
  );
  out.push(`THE PLAYER${args.to ? ` (speaking to ${args.to})` : ""}: ${args.playerText}`);
  return out.join("\n");
}

/** Narration that leaks mechanics — the post-check asks for one rewrite. */
export function leaksMechanics(text: string): boolean {
  return /\b(hit points?|HP|damage|DC ?\d+|armor class|AC \d+|saving throw|rolls? (?:a |an )?\d+|natural (?:20|1)|\d+ ?(?:hp|damage))\b/i.test(
    text,
  );
}
