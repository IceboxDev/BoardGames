// The AI seam for the online game's bots: what a bot is asked, what it may
// answer, and the agent that answers. Browser-safe and provider-free — the
// server injects the real agent (`withBotcAgent`, server/games/botc-agent.ts).
//
// A bot is asked one DECISION at a time (a night pick, a vote, a nomination,
// something to say; for the Storyteller a lie for a drunk player or the Imp's
// heir). Each decision carries everything the agent may see — for a player,
// only what its own `playerView` shows plus its own notes — and a FALLBACK
// answer (the stand-in's), used when the agent is slow, throws, or answers
// something the rules won't take.

import { z } from "zod";
import type { Edition } from "../../characters.ts";
import { type InfoPayload, InfoPayloadSchema } from "../../info.ts";
import type { RoomSeat } from "../state.ts";

// ── Tiers ───────────────────────────────────────────────────────────────

/** The AI ladder (manifest strategy ids). The model per tier is the server's choice. */
export const BOTC_TIERS = ["botc-novice", "botc-regular", "botc-veteran"] as const;
export type BotcTier = (typeof BOTC_TIERS)[number];

export function isBotcTier(id: string | undefined): id is BotcTier {
  return (BOTC_TIERS as readonly string[]).includes(id ?? "");
}

// ── Tuning: what a bench arm may switch (never a module global) ─────────

/**
 * Behaviour a bench compares, carried by the brain into every request: an
 * arm's settings travel with the game they play, never in module state.
 */
export interface BotcTuning {
  /**
   * Evil's brief: `aware` (botc-8) fixes the cover in the brief, says where
   * the seating exposes the team, and gives evil day tips; `plain` is botc-7's.
   */
  readonly evil: "aware" | "plain";
  /**
   * A drunk or poisoned player's information from the bot Storyteller:
   * `policy` = chosen in code (`lies.ts` `chooseLie`), helping evil all game;
   * `model` = asked of the model (botc-7).
   */
  readonly lies: "policy" | "model";
  /**
   * The floor's pace: `auto` = by who's in the circle (a person → 6 lines a bot a
   * day, else 2); `watched` = a watched town's 6 lines a day, still spoken on their
   * own. Bench-only.
   */
  readonly talk: "auto" | "watched";
}

export const DEFAULT_TUNING: BotcTuning = {
  evil: "aware",
  lies: "policy",
  talk: "auto",
};

/** "evil:plain,lies:model" → a tuning (unnamed parts keep the default); throws on anything else. */
export function parseTuning(text: string): BotcTuning {
  const out: {
    evil: BotcTuning["evil"];
    lies: BotcTuning["lies"];
    talk: BotcTuning["talk"];
  } = { ...DEFAULT_TUNING };
  for (const part of text
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)) {
    const [k, v] = part.split(":");
    if (k === "evil" && (v === "aware" || v === "plain")) out.evil = v;
    else if (k === "lies" && (v === "policy" || v === "model")) out.lies = v;
    else if (k === "talk" && (v === "auto" || v === "watched")) out.talk = v;
    else
      throw new Error(
        `unknown tuning part "${part}" (evil:aware|plain, lies:policy|model, talk:auto|watched)`,
      );
  }
  return out;
}

// ── A bot's memory ──────────────────────────────────────────────────────

/** A bot's private notebook, rewritten by the model with each answer it gives. */
export const BotMindSchema = z.object({
  /** The character it says it is in public (a bluff for evil). */
  claim: z.string().max(40).optional(),
  /** Suspicions, plans, what it has told whom. */
  notes: z.string().max(2000),
});
export type BotMind = z.infer<typeof BotMindSchema>;

export const EMPTY_MIND: BotMind = { notes: "" };

// ── What a player bot sees ──────────────────────────────────────────────

export interface TownSeatBrief {
  readonly seat: RoomSeat;
  readonly name: string;
  readonly alive: boolean;
  /** A dead player who still has their one vote. */
  readonly ghostVote: boolean;
  /** A Traveller's public character. */
  readonly traveller?: string;
  /** This seat is you. */
  readonly you?: true;
}

/** Everything a player bot knows, from its own view (never the Grimoire). */
export interface PlayerBrief {
  /** The script's name ("Trouble Brewing"). */
  readonly edition: string;
  /** The script, as an id: its characters go in the (cached) system prompt, not the brief. */
  readonly editionId: Edition;
  /** The language the bot talks in (the table's `language` option). */
  readonly language: "en" | "de";
  readonly you: {
    readonly seat: RoomSeat;
    readonly name: string;
    /** The character you were told you are (a Drunk believes a Townsfolk). */
    readonly character: string | null;
    readonly characterType: string | null;
    readonly ability: string | null;
    readonly alignment: "good" | "evil";
    readonly alive: boolean;
    readonly ghostVote: boolean;
  };
  /** "Day 2", "Night 3". */
  readonly when: string;
  /** What part of the day it is ("discussion", "nominations", …), or null at night. */
  readonly dayPart: string | null;
  /** Everyone at the table, in seating order (clockwise round the circle). */
  readonly town: readonly TownSeatBrief[];
  /** Your nearest living neighbours, one each side (names; one or none in a tiny town). */
  readonly neighbours: readonly string[];
  /**
   * Evil only: good characters you might claim. The Demon's are the ones not
   * in play; a Minion, who isn't told those, gets a few Townsfolk off the script.
   */
  readonly bluffIdeas: readonly string[];
  /**
   * Evil only: the good character you claim in public — your notebook's claim,
   * else the easiest to hold of your bluff ideas (chosen for you, so you have
   * one from the first word). Null for good.
   */
  readonly cover: string | null;
  /**
   * Evil only: where the seating and the script expose your team — evil
   * neighbours a Chef counts, the seats an Empath would count you from, what
   * an Investigator can show. Facts from your own view, in words.
   */
  readonly exposure: readonly string[];
  /** Your team, if you're evil and were shown it. */
  readonly evilTeam: {
    readonly demon: string | null;
    readonly minions: readonly string[];
    readonly bluffs: readonly string[];
  } | null;
  /** What the Storyteller told you, oldest first ("Night 1: …"). */
  readonly told: readonly string[];
  /** The town's public story (deaths, nominations, votes), oldest first. */
  readonly story: readonly string[];
  /** The town square, oldest first, the words JSON-quoted (`Ada: "I'm the Chef, I got 1."`). */
  readonly square: readonly string[];
  /** Your own whispers, oldest first ("Ada → you: …"). */
  readonly whispers: readonly string[];
  /** Who whispered to whom (not what), recent first-to-last. */
  readonly whisperTicker: readonly string[];
  /** Your notebook from earlier answers. */
  readonly mind: BotMind;
}

// ── Requests ────────────────────────────────────────────────────────────

export type PlayerAsk =
  | {
      readonly kind: "night";
      /** Who you may point at, in seats. */
      readonly prompt:
        | {
            readonly kind: "players";
            readonly min: number;
            readonly max: number;
            readonly candidates: readonly RoomSeat[];
          }
        | { readonly kind: "character"; readonly candidates: readonly string[] }
        | {
            readonly kind: "player-and-character";
            readonly candidates: readonly RoomSeat[];
            readonly characters: readonly string[];
          };
    }
  | {
      readonly kind: "vote";
      readonly nominee: RoomSeat;
      readonly nominator: RoomSeat;
      readonly exile: boolean;
      /** Voting costs your one ghost vote. */
      readonly ghost: boolean;
      /** Living players (the threshold is half of them, rounded up). */
      readonly alive: number;
      /** Votes this nomination needs to put the nominee on the block. */
      readonly needed: number;
      /** Votes it needs to take the block from today's leader (= needed when nobody is on it). */
      readonly toBeat: number;
      /** Today's verdict line for whoever is on the block, if anyone. */
      readonly onTheBlock: string | null;
    }
  | {
      readonly kind: "nominate";
      readonly candidates: readonly RoomSeat[];
      /** Today's verdict line for whoever is on the block, if anyone. */
      readonly onTheBlock: string | null;
    }
  | {
      /** It's your turn to speak in the square (the floor, floor.ts). */
      readonly kind: "floor";
      /** Square lines since you last spoke there, quoted ("Ada: \"…\""), oldest first. */
      readonly sinceYouSpoke: readonly string[];
      /** You may also start one whisper (at most one a day). */
      readonly canWhisper: boolean;
      /** You may publicly claim a Slayer shot (anyone may; only a real Slayer's works). */
      readonly canShoot: boolean;
    }
  | {
      /** Someone whispered to you: answer them (or not), privately. */
      readonly kind: "whisper-reply";
      readonly from: RoomSeat;
      /** What they whispered, quoted. */
      readonly said: string;
    };

export type StorytellerAsk =
  | {
      readonly kind: "st-info";
      /** The woken player, their character, and what is true tonight. */
      readonly player: string;
      readonly character: string;
      readonly truth: string;
      readonly truthPayload: InfoPayload;
      readonly why: string;
      /** Every answer that could be true for this ability here (lies.ts). */
      readonly options: LieOptions;
    }
  | {
      readonly kind: "st-heir";
      /** The options, in words (index = answer). */
      readonly options: readonly string[];
    };

/** What a drunk or poisoned player may be told: answers that could be true here (lies.ts). */
export type LieOptions =
  | { readonly kind: "number"; readonly values: readonly number[] }
  | { readonly kind: "yes-no" }
  | {
      readonly kind: "players-character";
      /** How many players are shown (the truth's count). */
      readonly count: number;
      readonly seats: readonly RoomSeat[];
      /** Character names of the type the ability shows. */
      readonly characters: readonly string[];
    }
  | { readonly kind: "character"; readonly characters: readonly string[] };

/** The Storyteller's view of the table, for balancing calls. */
export interface StorytellerBrief {
  readonly edition: string;
  readonly editionId: Edition;
  readonly when: string;
  /** Every chair still in the game: room seat, name, true character, alive, drunk/poisoned. */
  readonly grimoire: readonly string[];
  /** "good 5 alive · evil 2 alive · day 3". */
  readonly balance: string;
  readonly story: readonly string[];
  /** The AI players' public claims, from their notebooks ("Ada claims the Chef"). */
  readonly claims: readonly string[];
  /** The town square (recent), each line's words JSON-quoted. */
  readonly square: readonly string[];
  readonly notes: string;
}

export type AgentRequest =
  | {
      readonly role: "player";
      readonly tier: BotcTier;
      readonly seat: RoomSeat;
      readonly brief: PlayerBrief;
      readonly ask: PlayerAsk;
      /** The arm this game plays (absent = `DEFAULT_TUNING`). */
      readonly tuning?: BotcTuning;
    }
  | {
      readonly role: "storyteller";
      readonly tier: BotcTier;
      readonly brief: StorytellerBrief;
      readonly ask: StorytellerAsk;
      readonly tuning?: BotcTuning;
    };

// ── Answers (sanitized) ─────────────────────────────────────────────────

export type Answer =
  | { readonly kind: "night"; readonly seats: readonly RoomSeat[]; readonly character?: string }
  | { readonly kind: "vote"; readonly raise: boolean }
  | { readonly kind: "nominate"; readonly nominee: RoomSeat | null; readonly accusation?: string }
  | {
      readonly kind: "talk";
      readonly messages: readonly { readonly to: RoomSeat | null; readonly text: string }[];
      readonly shoot?: RoomSeat;
    }
  | { readonly kind: "st-info"; readonly payload: InfoPayload }
  | { readonly kind: "st-heir"; readonly option: number };

/** Why the stand-in answered instead of the model. */
export type StandInReason =
  /** No answer by the deadline (the call was aborted then). */
  | "timeout"
  /** The agent threw (provider error, out of budget, no key…). */
  | "error"
  /** It answered something the rules won't take. */
  | "refused";

/** An answer as the machine keeps it. */
export interface StoredAnswer {
  /** The room seat that decided (0 = the Storyteller). */
  readonly seat: RoomSeat;
  readonly answer: Answer;
  /** Epoch ms it arrived. */
  readonly at: number;
  /** It came from the stand-in (slow, failed or refused agent), not the model. */
  readonly standIn: boolean;
  /** The model call's billed cost, when known. */
  readonly costUsd?: number;
  /** Why the stand-in answered (timeout / error / refused), when it did. */
  readonly reason?: StandInReason;
  /** The AI ledger's id for the call, when known. */
  readonly callId?: string;
  /** How long the decision took, ms. */
  readonly ms?: number;
}

/** One decision to put to the agent — serializable (it is a spawned actor's input). */
export interface Decision {
  /** The game it belongs to (its seed — the replay's and the match record's too). */
  readonly game: number;
  readonly key: string;
  /** Room seat (0 = the Storyteller). */
  readonly seat: RoomSeat;
  readonly request: AgentRequest;
  readonly fallback: Answer;
  readonly deadlineMs: number;
}

/** How one request is put to the agent: its deadline, its abort signal, and what it is for. */
export interface AgentCall {
  /**
   * Aborted the moment the game stops waiting — at the deadline, or when the
   * game or session ends. Stop the model call then: its answer is dead.
   */
  readonly signal: AbortSignal;
  /** Wall-clock ms (epoch) after which an answer is no longer used. */
  readonly deadlineAt: number;
  /** For the AI ledger: which game (its seed), which decision, which seat. */
  readonly trace: { readonly game: number; readonly key: string; readonly seat: RoomSeat };
}

/**
 * The agent's whole job: answer one request. Raw output; core sanitizes it.
 * It may put `costUsd` (number) and `callId` (string) beside the answer —
 * core keeps them with the decision.
 */
export interface BotcAiAgent {
  decide(request: AgentRequest, call: AgentCall): Promise<unknown>;
}

// ── Raw answer shapes (what a model returns) ────────────────────────────

// Free text carries no length limit here: an over-long claim or line is
// trimmed by `sanitize`, never a reason to throw the whole answer away (a
// 99-character claim once cost a nomination its answer).
const Notes = z.string().nullable().optional();
const Claim = z.string().nullable().optional();

export const RawNightSchema = z.object({
  seats: z.array(z.number().int()),
  character: z.string().nullable().optional(),
  notes: Notes,
  claim: Claim,
});
export const RawVoteSchema = z.object({ raise: z.boolean(), notes: Notes, claim: Claim });
export const RawNominateSchema = z.object({
  nominee: z.number().int().nullable(),
  accusation: z.string().nullable().optional(),
  notes: Notes,
  claim: Claim,
});
/** The floor: one square line (or null to pass), maybe one whisper, maybe a Slayer shot. */
export const RawFloorSchema = z.object({
  say: z.string().nullable(),
  whisper: z.object({ to: z.number().int(), text: z.string() }).nullable().optional(),
  shootAt: z.number().int().nullable().optional(),
  notes: Notes,
  claim: Claim,
});
/** A whisper back (or null: no reply). */
export const RawWhisperReplySchema = z.object({
  reply: z.string().nullable(),
  notes: Notes,
  claim: Claim,
});
export const RawStInfoSchema = z.object({ payload: InfoPayloadSchema, notes: Notes });
export const RawStHeirSchema = z.object({ option: z.number().int(), notes: Notes });

// ── The record a finished game keeps (its replay log's `ai`) ──────────────

// Seats spelled out here, not imported from state.ts: state.ts imports this
// file's schemas, and a value import back would be a cycle at load time.
const Seat = z.number().int().min(0).max(20);

/** An `Answer`, as the replay log stores it. */
export const AnswerSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("night"),
    seats: z.array(Seat).readonly(),
    character: z.string().optional(),
  }),
  z.object({ kind: z.literal("vote"), raise: z.boolean() }),
  z.object({
    kind: z.literal("nominate"),
    nominee: Seat.nullable(),
    accusation: z.string().max(400).optional(),
  }),
  z.object({
    kind: z.literal("talk"),
    messages: z
      .array(z.object({ to: Seat.nullable(), text: z.string().max(400) }))
      .max(6)
      .readonly(),
    shoot: Seat.optional(),
  }),
  z.object({ kind: z.literal("st-info"), payload: InfoPayloadSchema }),
  z.object({ kind: z.literal("st-heir"), option: z.number().int().min(0) }),
]);
// The schema's answers are `Answer`s (a compile-time check, nothing at run time).
const _answersFit = (a: z.infer<typeof AnswerSchema>): Answer => a;
void _answersFit;

/** One decision of a finished game: who, what, and whether the model or the stand-in made it. */
export const AiDecisionRecordSchema = z.object({
  key: z.string().max(80),
  seat: Seat,
  answer: AnswerSchema,
  standIn: z.boolean(),
  reason: z.enum(["timeout", "error", "refused"]).optional(),
  /** The AI ledger's id: the full prompt and answer, while the server still holds it. */
  callId: z.string().max(80).optional(),
  costUsd: z.number().optional(),
  ms: z.number().optional(),
});
export type AiDecisionRecord = z.infer<typeof AiDecisionRecordSchema>;

/** What the AI bots did in a finished game: every decision in order, and each bot's last notebook. */
export const BotcAiRecordSchema = z.object({
  decisions: z.array(AiDecisionRecordSchema),
  /** Room seat ("0" = the Storyteller) → its notebook at the end. */
  minds: z.record(z.string(), BotMindSchema),
});
export type BotcAiRecord = z.infer<typeof BotcAiRecordSchema>;
