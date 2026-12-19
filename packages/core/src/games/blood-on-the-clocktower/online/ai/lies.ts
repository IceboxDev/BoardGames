// What a bot Storyteller may tell a drunk or poisoned player: every answer
// that could be TRUE information for that ability at this table. A lie
// outside this set gives the drunkenness away (an Empath told "5", a
// Washerwoman shown the Imp, "Player 14" at a table of seven), so the model
// picks from these options (enums in its schema) and `sanitize` holds the
// answer to the same set.

import {
  CHARACTERS,
  type CharacterId,
  type CharacterType,
  sheetOrderOf,
} from "../../characters.ts";
import { isEvilPlayer } from "../../companion.ts";
import type { InfoPayload } from "../../info.ts";
import type { CompanionPlayer, CompanionState } from "../../schema.ts";
import type { RoomSeat } from "../state.ts";
import type { LieOptions } from "./types.ts";

/** The character type a pair ability shows (Washerwoman: a Townsfolk, …). */
const PAIR_TYPE: Partial<Record<CharacterId, CharacterType>> = {
  washerwoman: "townsfolk",
  librarian: "outsider",
  investigator: "minion",
};

/** The type a single-character ability can show; absent = any non-Traveller. */
const CHARACTER_TYPE: Partial<Record<CharacterId, CharacterType>> = {
  grandmother: "townsfolk",
};

const range = (min: number, max: number): number[] =>
  Array.from({ length: Math.max(0, max - min + 1) }, (_, i) => min + i);

export interface LieContext {
  readonly state: CompanionState;
  /** The woken player's (believed) ability. */
  readonly character: CharacterId;
  /** The true answer, as `suggestedInfo` made it. */
  readonly truth: InfoPayload;
  /** Room seats of everyone still in the game (not left). */
  readonly seats: readonly RoomSeat[];
  /** The woken player(s): never one of their own pair. */
  readonly wakers: readonly RoomSeat[];
  /** What the woken player believes they are (a Drunk's Townsfolk): never shown to themselves. */
  readonly believed?: CharacterId;
}

/** The answers a drunk or poisoned player could be given, or `null` (the shape can't be bent). */
export function lieOptions(ctx: LieContext): LieOptions | null {
  const { state, character, truth } = ctx;
  const edition = state.script;
  const script = sheetOrderOf(edition).filter((c) => CHARACTERS[c].type !== "traveller");
  const ofType = (type: CharacterType | undefined) =>
    script.filter((c) => type === undefined || CHARACTERS[c].type === type);
  const names = (ids: readonly CharacterId[]) => ids.map((c) => CHARACTERS[c].name);

  switch (truth.kind) {
    case "number": {
      const values = numberRange(state, character, truth.value);
      return values.length > 1 ? { kind: "number", values } : null;
    }
    case "yes-no":
      return { kind: "yes-no" };
    case "players-character": {
      const type = PAIR_TYPE[character];
      const seats = ctx.seats.filter((s) => !ctx.wakers.includes(s));
      const characters = ofType(type).filter((c) => c !== ctx.believed);
      if (!type || seats.length < truth.seats.length || characters.length === 0) return null;
      return {
        kind: "players-character",
        count: truth.seats.length,
        seats,
        characters: names(characters),
      };
    }
    case "character": {
      const characters = ofType(CHARACTER_TYPE[character]);
      return characters.length > 1 ? { kind: "character", characters: names(characters) } : null;
    }
    default:
      return null;
  }
}

/** Every number the ability could truly show at this table. */
function numberRange(state: CompanionState, character: CharacterId, truth: number): number[] {
  const inGame = state.players.filter((p) => !p.left);
  switch (character) {
    case "empath":
    case "chambermaid":
      return range(0, 2);
    case "chef": {
      // Adjacent evil pairs: at most one fewer than the evil players (a
      // Recluse may register evil too), never more than the table allows.
      const evil = inGame.filter((p) => isEvilPlayer(p) || p.character === "recluse").length;
      return range(0, Math.max(1, Math.min(evil - 1, Math.floor(inGame.length / 2))));
    }
    case "librarian":
      // "0 Outsiders in play": the only number a Librarian is ever shown.
      return [0];
    default:
      return range(Math.max(0, truth - 2), truth + 2);
  }
}

/** Is `lie` of the truth's kind and among `options` (the right count of distinct, eligible seats)? */
export function isLegalLie(lie: InfoPayload, truth: InfoPayload, options: LieOptions): boolean {
  if (lie.kind !== truth.kind || lie.kind !== options.kind) return false;
  switch (lie.kind) {
    case "number":
      return options.kind === "number" && options.values.includes(lie.value);
    case "yes-no":
      return true;
    case "players-character":
      return (
        options.kind === "players-character" &&
        lie.seats.length === options.count &&
        new Set(lie.seats).size === lie.seats.length &&
        lie.seats.every((s) => options.seats.includes(s)) &&
        options.characters.includes(CHARACTERS[lie.character].name)
      );
    case "character":
      return (
        options.kind === "character" && options.characters.includes(CHARACTERS[lie.character].name)
      );
    default:
      return false;
  }
}

// ── Which lie: the bot Storyteller keeps the game close ─────────────────
//
// A drunk or poisoned player's information is the Storyteller's one lever on
// the balance, and the options are few and fully known, so the pick is made
// here rather than by a model (which, asked to "balance", once told a
// poisoned Empath a 2 that took in the real Imp — replay 94). Early on good
// has the numbers and the information, so the lie helps evil: it clears an
// evil player or points at good ones — all game: poisoning an information role
// is the Poisoner's job, and it matters most at the end.

export interface LieChoice extends LieContext {
  /** What may be told (`lieOptions`). */
  readonly options: LieOptions;
  /** The woken player's picks tonight, room seats (the Fortune Teller's two). */
  readonly picked?: readonly RoomSeat[];
  /** Evil players' public covers, room seat → character (from the AI players' notebooks). */
  readonly covers?: Readonly<Record<string, CharacterId>>;
  /** Seeded: the same game always tells the same lie. */
  readonly rng: () => number;
}

/** A seeded Fisher–Yates shuffle (a copy). */
function shuffle<T>(xs: readonly T[], rng: () => number): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

/** The character on the script with this name (a notebook claim), if any. */
export function characterNamed(name: string): CharacterId | undefined {
  const low = name.trim().toLowerCase();
  return (Object.keys(CHARACTERS) as CharacterId[]).find(
    (c) => CHARACTERS[c].name.toLowerCase() === low,
  );
}

/** What the drunk or poisoned player is told: a legal answer that helps evil. */
export function chooseLie(c: LieChoice): InfoPayload {
  const { truth, options } = c;
  const told = helpEvil(c);
  return isLegalLie(told, truth, options) ? told : truth;
}

function helpEvil(c: LieChoice): InfoPayload {
  const { state, truth, options, rng } = c;
  const player = (rs: RoomSeat): CompanionPlayer | undefined =>
    state.players.find((p) => !p.left && p.roomSeat === rs);
  const evil = (rs: RoomSeat) => {
    const p = player(rs);
    return p !== undefined && isEvilPlayer(p);
  };
  const typeOf = (rs: RoomSeat) => {
    const p = player(rs);
    return p ? CHARACTERS[p.character].type : undefined;
  };
  const pick = <T>(xs: readonly T[]): T | undefined => xs[Math.floor(rng() * xs.length)];
  const offered = (type: CharacterType): CharacterId[] =>
    options.kind === "players-character" || options.kind === "character"
      ? options.characters.flatMap((n) => {
          const id = characterNamed(n);
          return id && CHARACTERS[id].type === type ? [id] : [];
        })
      : [];
  const inPlay = new Set(state.players.filter((p) => !p.left).map((p) => p.character));
  /** Prefer what's in play (a Minion) or what isn't (a Townsfolk nobody really is). */
  const preferring = (ids: readonly CharacterId[], want: boolean) => {
    const preferred = ids.filter((id) => inPlay.has(id) === want);
    return pick(preferred.length > 0 ? preferred : ids);
  };
  const coverOf = (rs: RoomSeat) => c.covers?.[String(rs)];

  switch (truth.kind) {
    case "number": {
      if (options.kind !== "number") return truth;
      const values = options.values;
      if (c.character === "empath" || c.character === "chef") {
        // Evil counted: show the smallest number (clears the evil neighbour or
        // pair). Nobody evil: a 1 sends the town after good players.
        if (truth.value > 0) return { ...truth, value: Math.min(...values) };
        return { ...truth, value: values.includes(1) ? 1 : truth.value };
      }
      // Any other count: one off the truth, either way the ability allows.
      const near = values.filter((v) => Math.abs(v - truth.value) === 1);
      return { ...truth, value: pick(near) ?? truth.value };
    }
    case "yes-no": {
      if (c.character === "fortune-teller" && c.picked) {
        // A YES on good players misdirects; a NO hides the Demon.
        const demon = c.picked.some((rs) => typeOf(rs) === "demon");
        return { ...truth, value: !demon };
      }
      return { ...truth, value: !truth.value };
    }
    case "players-character": {
      if (options.kind !== "players-character") return truth;
      const goodSeats = options.seats.filter((rs) => !evil(rs));
      const evilSeats = options.seats
        .filter((rs) => evil(rs))
        .sort((a, b) => Number(typeOf(b) === "demon") - Number(typeOf(a) === "demon"));
      const count = options.count;
      const shuffled = shuffle(goodSeats, rng);
      if (c.character === "investigator") {
        // Two good players "one of whom is a Minion": the town hunts its own.
        const minion = preferring(offered("minion"), true);
        if (shuffled.length < count || !minion) return truth;
        return {
          kind: "players-character",
          seats: shuffled.slice(0, count).sort((a, b) => a - b),
          character: minion,
        };
      }
      // Washerwoman / Librarian: vouch for an evil player — as their cover
      // when it fits, else as a character nobody really is.
      const type = PAIR_TYPE[c.character];
      if (!type) return truth;
      const kinds = offered(type);
      const covered = evilSeats.find((rs) => {
        const cover = coverOf(rs);
        return cover !== undefined && kinds.includes(cover);
      });
      const target = covered ?? evilSeats[0];
      const character =
        (covered !== undefined ? coverOf(covered) : undefined) ?? preferring(kinds, false);
      if (target === undefined || !character || shuffled.length < count - 1) return truth;
      return {
        kind: "players-character",
        seats: [target, ...shuffled.slice(0, count - 1)].sort((a, b) => a - b),
        character,
      };
    }
    case "character": {
      if (options.kind !== "character") return truth;
      const subject = truth.seat;
      if (subject !== undefined && evil(subject)) {
        // An evil player is shown as their cover, or a Townsfolk nobody is.
        const cover = coverOf(subject);
        const townsfolk = offered("townsfolk");
        const character =
          cover !== undefined && options.characters.includes(CHARACTERS[cover].name)
            ? cover
            : preferring(townsfolk, false);
        return character ? { ...truth, character } : truth;
      }
      // A good player is shown as a Minion in play: the town thinks it got one.
      const minion = preferring(offered("minion"), true);
      if (minion) return { ...truth, character: minion };
      const others = options.characters
        .map((n) => characterNamed(n))
        .filter((id): id is CharacterId => id !== undefined && id !== truth.character);
      const other = pick(others);
      return other ? { ...truth, character: other } : truth;
    }
    default:
      return truth;
  }
}
