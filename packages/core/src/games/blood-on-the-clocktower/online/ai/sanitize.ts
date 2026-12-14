// A model's raw answer, held to the request it answers. Anything the rules
// wouldn't take — a seat outside the prompt, a character not on the script,
// a lie of the wrong shape — comes back `null`, and the stand-in answers.

import { CHARACTERS, type CharacterId, type Edition, sheetOrderOf } from "../../characters.ts";
import type { InfoPayload } from "../../info.ts";
import type { RoomSeat } from "../state.ts";
import { isLegalLie } from "./lies.ts";
import {
  type AgentRequest,
  type Answer,
  type BotMind,
  type LieOptions,
  type PlayerBrief,
  RawFloorSchema,
  RawNightSchema,
  RawNominateSchema,
  RawStHeirSchema,
  RawStInfoSchema,
  RawVoteSchema,
  RawWhisperReplySchema,
} from "./types.ts";

/** Longest line a bot may say (the square takes 500). */
const MAX_LINE = 400;
/** A floor line is one or two sentences: anything longer is cut here. */
const FLOOR_LINE = 300;

/** A character named in a model's words ("Fortune Teller", "fortune-teller") → its id. */
export function characterIdOf(
  name: string | null | undefined,
  edition: Edition,
): CharacterId | null {
  if (!name) return null;
  const want = name
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/[^a-z]/g, "");
  for (const id of sheetOrderOf(edition)) {
    const c = CHARACTERS[id];
    if (
      c.id.replace(/[^a-z]/g, "") === want ||
      c.name.toLowerCase().replace(/[^a-z]/g, "") === want
    ) {
      return id;
    }
  }
  return null;
}

/**
 * A public claim as the notebook keeps it: the character's name when the
 * model's words name one ("I'm claiming Chef" → "Chef"), else its words
 * trimmed to fit.
 */
function claimOf(text: string | null | undefined, edition: Edition): string | undefined {
  const words = line(text);
  if (!words) return undefined;
  const id =
    characterIdOf(words, edition) ??
    sheetOrderOf(edition).find((c) => new RegExp(`\\b${CHARACTERS[c].name}\\b`, "i").test(words));
  return id ? CHARACTERS[id].name : words.slice(0, 40);
}

/**
 * `text` cut to `max` characters where a reader won't notice: after the last
 * whole sentence that fits, else at a word, with an ellipsis.
 */
export function clip(text: string | null, max: number): string | null {
  if (text === null || text.length <= max) return text;
  const head = text.slice(0, max);
  const sentence = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  if (sentence >= max / 2) return head.slice(0, sentence + 1);
  const word = head.lastIndexOf(" ");
  return `${head.slice(0, word > 0 ? word : max - 1).trimEnd()}…`;
}

function line(text: string | null | undefined): string | null {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  return t.length === 0 ? null : t.slice(0, MAX_LINE);
}

/** Ways of saying "I am evil" (English and German); a bot's own character name is checked apart. */
const CONFESSIONS: readonly RegExp[] = [
  /\b(i'?m|i am|i was|we'?re|we are)\s+(the\s+|a\s+|an\s+|on the\s+|one of the\s+)?(evil|minion|minions|demon|bad guys?)\b/i,
  /\b(my|our)\s+(fellow\s+)?(demon|minions?|evil team|team of evil)\b/i,
  /\bfellow\s+(minion|evil)\b/i,
  /\bas\s+(a|an|the|your)\s+(minion|demon|evil player)\b/i,
  /\bich\s+bin\s+(der\s+|die\s+|ein\s+|eine\s+)?(böse|dämon|minion)/i,
  /\b(mein|meine|unser|unsere)\s+(dämon|demon|minions?)\b/i,
];

/**
 * Would these words, heard by someone outside the evil team, give an evil
 * bot away? Naming its own (evil) character at all, or saying it is evil.
 * A good bot's words are never held back.
 */
export function givesAwayEvil(text: string, brief: PlayerBrief): boolean {
  if (brief.you.alignment !== "evil") return false;
  const own = brief.you.characterType === "minion" || brief.you.characterType === "demon";
  if (own && brief.you.character && namesWord(text, brief.you.character)) return true;
  return CONFESSIONS.some((r) => r.test(text));
}

function namesWord(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}])${escaped}([^\\p{L}]|$)`, "iu").test(text);
}

/**
 * Players go by name at the table: "seat 4" (or "seats 4 and 6") in a bot's
 * words becomes the player's name.
 */
export function seatsToNames(text: string, brief: PlayerBrief): string {
  const nameAt = (n: string) => brief.town.find((t) => t.seat === Number(n))?.name;
  return text
    .replace(
      /\b[Ss]eats (\d+) (and|or|und|oder) (\d+)\b/g,
      (m, a: string, j: string, b: string) => {
        const x = nameAt(a);
        const y = nameAt(b);
        return x && y ? `${x} ${j} ${y}` : m;
      },
    )
    .replace(/\b(?:[Ss]eat|[Pp]latz|[Ss]itz) (\d+)\b/g, (m, n: string) => nameAt(n) ?? m);
}

function wordsOf(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}']+/u)
      .filter((w) => w.length > 2),
  );
}

/** The bot's own earlier square lines, from its brief (`you: "…"`). */
function ownLines(brief: PlayerBrief): string[] {
  return brief.square.flatMap((l) => {
    if (!l.startsWith("you: ")) return [];
    try {
      const t: unknown = JSON.parse(l.slice(5));
      return typeof t === "string" ? [t] : [];
    } catch {
      return [];
    }
  });
}

/** Says (nearly) the same as one of its own earlier lines: most of its words again. */
export function repeatsItself(text: string, brief: PlayerBrief): boolean {
  const words = wordsOf(text);
  if (words.size === 0) return false;
  return ownLines(brief).some((old) => {
    const before = wordsOf(old);
    let shared = 0;
    for (const w of words) if (before.has(w)) shared++;
    return shared / Math.max(words.size, before.size) >= 0.7;
  });
}

/** A seat on this bot's evil team (whispering to them is safe). */
function teammate(brief: PlayerBrief, seat: RoomSeat): boolean {
  const team = brief.evilTeam;
  if (!team) return false;
  const name = brief.town.find((t) => t.seat === seat)?.name;
  return name !== undefined && (team.demon === name || team.minions.includes(name));
}

function seatsIn(seats: readonly number[], allowed: readonly RoomSeat[]): boolean {
  return seats.every((s) => allowed.includes(s)) && new Set(seats).size === seats.length;
}

/**
 * The lie as it will be sent: the truth's shape with the model's values,
 * when they are among the answers that could be true here (`lieOptions`).
 */
function legalLie(lie: InfoPayload, truth: InfoPayload, options: LieOptions): InfoPayload | null {
  if (!isLegalLie(lie, truth, options)) return null;
  switch (lie.kind) {
    case "number":
      return truth.kind === "number" ? { ...truth, value: lie.value } : null;
    case "yes-no":
      return truth.kind === "yes-no" ? { ...truth, value: lie.value } : null;
    case "players-character":
      return lie;
    case "character":
      return truth.kind === "character"
        ? {
            kind: "character",
            character: lie.character,
            ...(truth.seat !== undefined ? { seat: truth.seat } : {}),
          }
        : null;
    default:
      return null;
  }
}

/** The sanitized answer and the notebook the model wrote, or `null` (use the stand-in). */
export function sanitize(
  request: AgentRequest,
  raw: unknown,
): { answer: Answer; mind: BotMind | null } | null {
  const mindOf = (r: { notes?: string | null; claim?: string | null }): BotMind | null => {
    if (r.notes == null && r.claim == null) return null;
    const prev = request.role === "player" ? request.brief.mind : { notes: request.brief.notes };
    let said = claimOf(r.claim, request.brief.editionId);
    // An evil player's public claim is a good character: never its real one.
    if (said && request.role === "player" && request.brief.you.alignment === "evil") {
      const id = characterIdOf(said, request.brief.editionId);
      const type = id ? CHARACTERS[id].type : null;
      if (type === "minion" || type === "demon") said = undefined;
    }
    const claim = said ?? prev.claim;
    return {
      notes: (r.notes ?? prev.notes).slice(0, 2000),
      ...(claim ? { claim } : {}),
    };
  };

  if (request.role === "storyteller") {
    const ask = request.ask;
    if (ask.kind === "st-heir") {
      const r = RawStHeirSchema.safeParse(raw);
      if (!r.success || r.data.option < 0 || r.data.option >= ask.options.length) return null;
      return { answer: { kind: "st-heir", option: r.data.option }, mind: mindOf(r.data) };
    }
    const r = RawStInfoSchema.safeParse(raw);
    if (!r.success) return null;
    const payload = legalLie(r.data.payload, ask.truthPayload, ask.options);
    return payload ? { answer: { kind: "st-info", payload }, mind: mindOf(r.data) } : null;
  }

  const ask = request.ask;
  const edition = request.brief.editionId;
  switch (ask.kind) {
    case "night": {
      const r = RawNightSchema.safeParse(raw);
      if (!r.success) return null;
      const p = ask.prompt;
      const mind = mindOf(r.data);
      if (p.kind === "players") {
        const seats = r.data.seats;
        if (seats.length < p.min || seats.length > p.max || !seatsIn(seats, p.candidates))
          return null;
        return { answer: { kind: "night", seats }, mind };
      }
      const character = characterIdOf(r.data.character, edition);
      if (!character) return null;
      if (p.kind === "character") {
        if (!p.candidates.includes(CHARACTERS[character].name)) return null;
        return { answer: { kind: "night", seats: [], character }, mind };
      }
      const seats = r.data.seats.slice(0, 1);
      if (seats.length !== 1 || !seatsIn(seats, p.candidates)) return null;
      if (!p.characters.includes(CHARACTERS[character].name)) return null;
      return { answer: { kind: "night", seats, character }, mind };
    }
    case "vote": {
      const r = RawVoteSchema.safeParse(raw);
      return r.success
        ? { answer: { kind: "vote", raise: r.data.raise }, mind: mindOf(r.data) }
        : null;
    }
    case "nominate": {
      const r = RawNominateSchema.safeParse(raw);
      if (!r.success) return null;
      const nominee = r.data.nominee;
      if (nominee !== null && !ask.candidates.includes(nominee)) return null;
      const typed = line(r.data.accusation);
      const said = typed && seatsToNames(typed, request.brief);
      const accusation = said && !givesAwayEvil(said, request.brief) ? said : null;
      return {
        answer: {
          kind: "nominate",
          nominee,
          ...(nominee !== null && accusation ? { accusation } : {}),
        },
        mind: mindOf(r.data),
      };
    }
    case "floor": {
      const r = RawFloorSchema.safeParse(raw);
      if (!r.success) return null;
      const brief = request.brief;
      const town = brief.town.map((t) => t.seat);
      const told = line(r.data.say);
      const spoken = clip(told && seatsToNames(told, brief), FLOOR_LINE);
      const say =
        spoken && !givesAwayEvil(spoken, brief) && !repeatsItself(spoken, brief) ? spoken : null;
      const w = r.data.whisper;
      const typed = line(w?.text);
      const written = typed && seatsToNames(typed, brief);
      const whisperText =
        written && w && (teammate(brief, w.to) || !givesAwayEvil(written, brief)) ? written : null;
      // One whisper, to someone at the table (or the Storyteller), when it may start one.
      const whisper =
        ask.canWhisper &&
        w &&
        whisperText &&
        w.to !== request.seat &&
        (w.to === 0 || town.includes(w.to))
          ? { to: w.to, text: whisperText }
          : null;
      const shoot =
        ask.canShoot &&
        r.data.shootAt != null &&
        town.includes(r.data.shootAt) &&
        r.data.shootAt !== request.seat
          ? r.data.shootAt
          : undefined;
      return {
        answer: {
          kind: "talk",
          messages: [...(say ? [{ to: null, text: say }] : []), ...(whisper ? [whisper] : [])],
          ...(shoot !== undefined ? { shoot } : {}),
        },
        mind: mindOf(r.data),
      };
    }
    case "whisper-reply": {
      const r = RawWhisperReplySchema.safeParse(raw);
      if (!r.success) return null;
      const written = line(r.data.reply);
      const reply =
        written && (teammate(request.brief, ask.from) || !givesAwayEvil(written, request.brief))
          ? written
          : null;
      return {
        answer: { kind: "talk", messages: reply ? [{ to: ask.from, text: reply }] : [] },
        mind: mindOf(r.data),
      };
    }
  }
}
