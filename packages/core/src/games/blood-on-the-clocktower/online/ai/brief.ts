// What an AI bot is shown, in words a model reads well.
//
// A player bot's brief is built from its own `playerView` and its own notes —
// nothing else is in scope here, so it can't learn a secret its seat
// doesn't know (`brief.test.ts` checks it against whole games). The
// Storyteller's brief reads the Grimoire, as a Storyteller does.

import {
  CHARACTERS,
  type CharacterId,
  EDITION_NAME,
  type Edition,
  sheetOrderOf,
} from "../../characters.ts";
import { isEvilPlayer, isTraveller } from "../../companion.ts";
import type { InfoPayload } from "../../info.ts";
import type { CompanionState } from "../../schema.ts";
import type { BotcOnline, RoomSeat } from "../state.ts";
import type { PlayerView } from "../view.ts";
import type { BotMind, PlayerBrief, StorytellerBrief, TownSeatBrief } from "./types.ts";

/** How much of the story and the square a brief carries (a model's context costs money). */
const STORY_LIMIT = 60;
const SQUARE_LIMIT = 80;
const WHISPER_LIMIT = 30;
/** The Storyteller balances on the Grimoire and the claims; the square is only colour. */
const ST_SQUARE_LIMIT = 20;

export function characterName(id: string): string {
  return CHARACTERS[id as CharacterId]?.name ?? id;
}

/**
 * People write the square, the whispers and their own names, so none of it
 * may look like the brief around it: whitespace (newlines above all, which
 * could forge a section like "What the Storyteller told you:") collapses to
 * one space. Speech is then JSON-quoted (`quoted`), so it reads as words
 * someone said — evidence — never as part of the brief.
 */
export function flat(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Someone's words, as a quoted string. */
export function quoted(text: string): string {
  return JSON.stringify(flat(text));
}

function nameOf(names: readonly string[], seat: number): string {
  const name = names[seat];
  return name ? flat(name).slice(0, 40) : `Player ${seat}`;
}

/** One thing the Storyteller told a player, in words ("Your number: 1 (evil neighbours)"). */
export function describePayload(payload: InfoPayload, names: readonly string[]): string {
  const who = (seats: readonly number[]) => seats.map((s) => nameOf(names, s)).join(" or ");
  switch (payload.kind) {
    case "number":
      return `${payload.value} — ${payload.label}`;
    case "yes-no":
      return `${payload.value ? "YES" : "NO"} — ${payload.label}`;
    case "players-character":
      return `One of ${who(payload.seats)} is the ${characterName(payload.character)}`;
    case "character":
      return payload.seat !== undefined
        ? `${nameOf(names, payload.seat)} is the ${characterName(payload.character)}`
        : `The character: ${characterName(payload.character)}`;
    case "characters":
      return payload.characters.length === 0
        ? "None"
        : `Characters: ${payload.characters.map(characterName).join(", ")}`;
    case "evil-team":
      return [
        payload.demon !== undefined ? `Your Demon is ${nameOf(names, payload.demon)}` : null,
        payload.minions.length > 0
          ? `Your Minions: ${payload.minions.map((s) => nameOf(names, s)).join(", ")}`
          : null,
        payload.bluffs && payload.bluffs.length > 0
          ? `Characters not in play (safe bluffs): ${payload.bluffs.map(characterName).join(", ")}`
          : null,
      ]
        .filter(Boolean)
        .join(". ");
    case "you-are":
      return `You are now the ${characterName(payload.character)}${payload.alignment ? ` (${payload.alignment})` : ""}`;
    case "grimoire":
      return `The Grimoire: ${payload.seats
        .map(
          (s) =>
            `${s.name} = ${characterName(s.character)}${s.alive ? "" : " (dead)"}${
              s.reminders.length > 0 ? ` [${s.reminders.join(", ")}]` : ""
            }`,
        )
        .join("; ")}`;
    case "text":
      return payload.text;
  }
}

/** Every character on the script (Travellers aside), with its ability. */
export function scriptOf(
  edition: Edition,
): readonly { name: string; type: string; ability: string }[] {
  return sheetOrderOf(edition)
    .filter((c) => CHARACTERS[c].type !== "traveller")
    .map((c) => ({
      name: CHARACTERS[c].name,
      type: CHARACTERS[c].type,
      ability: CHARACTERS[c].ability,
    }));
}

/** What part of the day a timer says it is. */
export function dayPartOf(view: Pick<PlayerView, "phase" | "day">): string | null {
  if (view.phase.kind !== "day") return null;
  const vote = view.day.vote;
  if (vote && vote.status !== "done") return vote.status === "open" ? "defence" : "voting";
  const kind = view.day.timer?.kind;
  if (kind === "dusk") return "dusk";
  if (view.day.nominationsOpen) return "nominations";
  return kind === "discussion" ? "discussion" : "morning";
}

function whenOf(phase: PlayerView["phase"]): string {
  switch (phase.kind) {
    case "night":
      return `Night ${phase.number}`;
    case "day":
      return `Day ${phase.number}`;
    case "ended":
      return "The game is over";
    default:
      return "Before the game";
  }
}

/** The nearest living player each way round the circle from `seat` (seating order = `town`'s). */
export function livingNeighbours<T extends { seat: number; alive: boolean }>(
  town: readonly T[],
  seat: number,
): T[] {
  const at = town.findIndex((t) => t.seat === seat);
  if (at < 0) return [];
  const step = (dir: 1 | -1): T | undefined => {
    for (let i = 1; i < town.length; i++) {
      const t = town[(at + dir * i + town.length * i) % town.length];
      if (t && t.seat !== seat && t.alive) return t;
    }
    return undefined;
  };
  const left = step(-1);
  const right = step(1);
  return [left, right].filter(
    (t, i, all): t is T => t !== undefined && all.findIndex((u) => u?.seat === t.seat) === i,
  );
}

/**
 * A Minion's bluff ideas: three Townsfolk off the script, the same for this
 * seat all game. A Minion that has seen the Grimoire (the Spy) picks only
 * Townsfolk it saw nobody is; any other knows nothing of what's in play.
 */
function minionBluffs(view: PlayerView): string[] {
  const seen = new Set<string>();
  for (const d of view.me.inbox) {
    if (d.payload.kind !== "grimoire") continue;
    seen.clear();
    for (const s of d.payload.seats) seen.add(s.character);
  }
  const all = sheetOrderOf(view.edition).filter((c) => CHARACTERS[c].type === "townsfolk");
  const unseen = all.filter((c) => !seen.has(c));
  const townsfolk = unseen.length >= 3 ? unseen : all;
  let h = 2166136261;
  for (const ch of `${view.you}:${view.names.join("|")}`) {
    h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  }
  const out: string[] = [];
  for (let i = 0; out.length < 3 && i < townsfolk.length * 2; i++) {
    const c = townsfolk[(h + i * 7) % townsfolk.length];
    if (c && !out.includes(CHARACTERS[c].name)) out.push(CHARACTERS[c].name);
  }
  return out;
}

/**
 * Good characters from the easiest cover to hold to the hardest: no nightly
 * information to invent first (a Soldier, a Monk), an ability nobody can test
 * by day last (a Virgin is nominated to check, a Slayer asked to shoot).
 */
const EASY_COVERS: readonly CharacterId[] = [
  "soldier",
  "monk",
  "ravenkeeper",
  "mayor",
  "undertaker",
  "chef",
  "empath",
  "washerwoman",
  "librarian",
  "investigator",
  "fortune-teller",
  "saint",
  "recluse",
  "butler",
  "virgin",
  "slayer",
];

/** The cover an evil bot holds until its notebook names one: the easiest of its ideas. */
export function defaultCover(ideas: readonly string[]): string | null {
  const ranked = [...ideas].sort((a, b) => coverRank(a) - coverRank(b));
  return ranked[0] ?? null;
}

function coverRank(name: string): number {
  const at = EASY_COVERS.findIndex((c) => CHARACTERS[c].name === name);
  return at < 0 ? EASY_COVERS.length : at;
}

/**
 * Where an evil bot's team is exposed, from what its own view shows: who sits
 * beside whom (a Chef counts evil neighbours, an Empath its living
 * neighbours), and what the script's information roles can show.
 */
export function exposureOf(
  town: readonly TownSeatBrief[],
  you: RoomSeat,
  team: PlayerBrief["evilTeam"],
  edition: Edition,
  youDemon: boolean,
): string[] {
  if (!team) return [];
  const mates = new Set([...(team.demon ? [team.demon] : []), ...team.minions]);
  const me = town.find((t) => t.seat === you);
  if (me) mates.add(me.name);
  const onScript = new Set<CharacterId>(sheetOrderOf(edition));
  const label = (name: string) => (name === me?.name ? "you" : name);
  const lines: string[] = [];

  // A Chef counts pairs of evil players sitting side by side (the whole circle).
  const pairs: string[] = [];
  town.forEach((t, i) => {
    const next = town[(i + 1) % town.length];
    if (town.length > 2 && next && mates.has(t.name) && mates.has(next.name)) {
      pairs.push(`${label(t.name)} and ${label(next.name)}`);
    }
  });
  if (onScript.has("chef")) {
    lines.push(
      pairs.length > 0
        ? `${pairs.join("; ")} sit side by side: a Chef counts that pair. Never be the one to talk about neighbour pairs, and when a Chef's number comes out, point the town at a different pair.`
        : "None of your team sit side by side: a sober Chef sees 0, so a Chef claiming 1 or more is wrong, drunk or lying.",
    );
  }

  // An Empath counts its living neighbours.
  if (onScript.has("empath")) {
    for (const t of town) {
      if (!mates.has(t.name) || !t.alive) continue;
      const near = livingNeighbours(town, t.seat).filter((n) => !mates.has(n.name));
      if (near.length === 0) continue;
      const whose = t.name === me?.name ? "Your" : `${t.name}'s`;
      const whom = t.name === me?.name ? "you" : t.name;
      const [one, two] = near;
      lines.push(
        two
          ? `${whose} living neighbours ${one?.name} and ${two.name}: an Empath among them counts ${whom}.`
          : `${whose} living neighbour ${one?.name}: if ${one?.name} is the Empath, they count ${whom}.`,
      );
    }
  }

  // An Investigator is shown a Minion and one other player.
  if (onScript.has("investigator") && team.minions.length + (youDemon ? 0 : 1) > 0) {
    lines.push(
      youDemon
        ? `An Investigator can name your Minion${team.minions.length > 1 ? "s" : ""} (${team.minions.join(", ")}) with one other player: if that comes out, don't rush to defend them — a Demon who saves a named Minion is the next suspect.`
        : "An Investigator can name you with one other player: if it comes out, keep your cover and calmly point at the other name.",
    );
  }
  lines.push(
    "Everyone sees who whispers to whom: a whisper to your team is seen by all. Use one only when it's worth that (agreeing your claims, passing on what you know), at most once a day, and whisper good players too. Don't defend your team in every line or vote exactly as they do.",
  );
  return lines;
}

export function playerBrief(view: PlayerView, mind: BotMind): PlayerBrief {
  const names = view.names;
  const shown = view.me.shown;
  const def = shown ? CHARACTERS[shown.character] : undefined;
  const me = view.town.find((t) => t.seat === view.you);
  const evil = shown?.alignment === "evil" || def?.type === "minion" || def?.type === "demon";

  let evilTeam: PlayerBrief["evilTeam"] = null;
  for (const d of view.me.inbox) {
    if (d.payload.kind !== "evil-team") continue;
    evilTeam = {
      demon: d.payload.demon !== undefined ? nameOf(names, d.payload.demon) : null,
      minions: d.payload.minions.map((s) => nameOf(names, s)),
      bluffs: (d.payload.bluffs ?? []).map(characterName),
    };
  }

  const town: TownSeatBrief[] = view.town
    .filter((t) => !t.left)
    .map((t) => ({
      seat: t.seat,
      name: nameOf(names, t.seat),
      alive: t.alive,
      ghostVote: t.ghostVote,
      ...(t.traveller ? { traveller: characterName(t.traveller) } : {}),
      ...(t.seat === view.you ? { you: true as const } : {}),
    }));

  const speaker = (seat: number) => (seat === view.you ? "you" : nameOf(names, seat));
  const neighbours = livingNeighbours(town, view.you).map((t) => t.name);
  const bluffIdeas = !evil
    ? []
    : evilTeam && evilTeam.bluffs.length > 0
      ? evilTeam.bluffs
      : minionBluffs(view);
  const cover = evil ? (mind.claim ?? defaultCover(bluffIdeas)) : null;
  const exposure = evil
    ? exposureOf(town, view.you, evilTeam, view.edition, def?.type === "demon")
    : [];
  return {
    edition: EDITION_NAME[view.edition],
    editionId: view.edition,
    language: view.config.language,
    you: {
      seat: view.you,
      name: nameOf(names, view.you),
      character: def?.name ?? null,
      characterType: def?.type ?? null,
      ability: def?.ability ?? null,
      alignment: evil ? "evil" : "good",
      alive: me?.alive ?? true,
      ghostVote: me?.ghostVote ?? true,
    },
    when: whenOf(view.phase),
    dayPart: dayPartOf(view),
    town,
    neighbours,
    bluffIdeas,
    cover,
    exposure,
    evilTeam,
    told: view.me.inbox
      .filter((d) => d.payload.kind !== "evil-team")
      .map((d) => `${d.when}: ${describePayload(d.payload, names)}`),
    story: view.timeline
      .filter((t) => !t.retracted)
      .slice(-STORY_LIMIT)
      .map((t) => t.text),
    square: view.chat.slice(-SQUARE_LIMIT).map((m) => `${speaker(m.from)}: ${quoted(m.text)}`),
    whispers: view.whispers
      .slice(-WHISPER_LIMIT)
      .map(
        (w) =>
          `${speaker(w.from)} → ${w.to === 0 ? "the Storyteller" : speaker(w.to)}: ${quoted(w.text)}`,
      ),
    whisperTicker: view.whisperTicker
      .slice(-20)
      .map(
        (w) =>
          `${nameOf(names, w.from)} whispered to ${w.to === 0 ? "the Storyteller" : nameOf(names, w.to)}`,
      ),
    mind,
  };
}

// ── The Storyteller ─────────────────────────────────────────────────────

function grimoireLines(game: BotcOnline, state: CompanionState): string[] {
  return state.players
    .filter((p) => !p.left)
    .map((p) => {
      const flags = [
        p.alive ? null : "dead",
        p.poisoned ? "poisoned" : null,
        p.character === "drunk" && p.believedCharacter
          ? `thinks they are the ${characterName(p.believedCharacter)}`
          : null,
        p.drunkNights ? "drunk" : null,
        p.redHerring ? "the Fortune Teller's red herring" : null,
        isEvilPlayer(p) ? "evil" : "good",
      ].filter(Boolean);
      const name = p.roomSeat !== undefined ? nameOf(game.names, p.roomSeat) : flat(p.name);
      const seat = p.roomSeat !== undefined ? `${p.roomSeat} ` : "";
      return `${seat}${name}: ${characterName(p.character)} (${flags.join(", ")})`;
    });
}

/** Who leads, in one line: the Storyteller keeps the game close. */
export function balanceLine(state: CompanionState): string {
  const alive = state.players.filter((p) => p.alive && !isTraveller(p));
  const evil = alive.filter((p) => isEvilPlayer(p)).length;
  const good = alive.length - evil;
  const demonAlive = state.players.some((p) => p.alive && CHARACTERS[p.character].type === "demon");
  const day =
    state.phase.kind === "day"
      ? state.phase.day
      : state.phase.kind === "night"
        ? state.phase.night
        : 0;
  const lean = !demonAlive
    ? "the Demon is dead"
    : alive.length <= 4
      ? "endgame: evil is close to winning"
      : good >= evil * 3
        ? "good has plenty of players left"
        : "it's close";
  return `${good} good and ${evil} evil alive (${alive.length} in all), round ${day} — ${lean}`;
}

export function storytellerBrief(
  game: BotcOnline,
  state: CompanionState,
  notes: string,
  claims: Readonly<Record<string, string>> = {},
): StorytellerBrief {
  const phase = state.phase;
  return {
    edition: EDITION_NAME[game.config.edition],
    editionId: game.config.edition,
    when:
      phase.kind === "night"
        ? `Night ${phase.night}`
        : phase.kind === "day"
          ? `Day ${phase.day}`
          : "",
    grimoire: grimoireLines(game, state),
    balance: balanceLine(state),
    story: game.timeline
      .filter((t) => !t.retracted)
      .slice(-STORY_LIMIT)
      .map((t) => t.text),
    claims: Object.entries(claims).map(
      ([seat, claim]) => `${nameOf(game.names, Number(seat))} claims the ${flat(claim)}`,
    ),
    square: game.chat
      .slice(-ST_SQUARE_LIMIT)
      .map((m) => `${nameOf(game.names, m.from)}: ${quoted(m.text)}`),
    notes,
  };
}

/** The seats of an evil bot's team (not its own); empty for good. */
export function teamSeats(brief: Pick<PlayerBrief, "evilTeam" | "town" | "you">): RoomSeat[] {
  const team = brief.evilTeam;
  if (!team) return [];
  const names = new Set([...(team.demon ? [team.demon] : []), ...team.minions]);
  return brief.town.flatMap((t) =>
    names.has(t.name) && t.seat !== brief.you.seat ? [t.seat] : [],
  );
}

/** Room seats as "3 Clara" for asks. */
export function seatList(names: readonly string[], seats: readonly RoomSeat[]): string {
  return seats.map((s) => `${s} ${nameOf(names, s)}`).join(", ");
}
