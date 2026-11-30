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
import type { CompanionState } from "../../schema.ts";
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
