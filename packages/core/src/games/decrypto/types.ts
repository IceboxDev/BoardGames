import { z } from "zod";
import type { Rng } from "../../lib/rng";
import type { ClueNote, GuessNote } from "./notes";

// ---------------------------------------------------------------------------
// Decrypto — core types
//
// Two teams (0 = White, 1 = Black) each guard four secret keywords numbered
// 1–4. Every round each team's Encryptor draws a secret ordered code of three
// DISTINCT digits and publishes three free-text clues for it; the encryptor's
// own team tries to reconstruct the code while the opposing team tries to
// intercept it from the accumulated clue history. 2 interception tokens win,
// 2 miscommunication tokens lose, hard stop after round 8 (points tiebreak,
// then shared victory).
//
// The "interceptor" variant is the official 3-player game: a 2-player
// encrypting team (team 0) against a solo Interceptor (pseudo-team 1 with no
// keywords and no transmissions of its own). The interceptor gains a token on
// an exact intercept OR whenever the team's decoder fails, wins at 2 tokens
// within 5 rounds, and otherwise the team wins.
// ---------------------------------------------------------------------------

export type Team = 0 | 1;
export type Digit = 1 | 2 | 3 | 4;
/** Ordered triple of DISTINCT digits — one of exactly 24 permutations. */
export type Code = [Digit, Digit, Digit];
export type DraftCode = [Digit | null, Digit | null, Digit | null];
export type GuessPurpose = "decode" | "intercept";
export type DecryptoVariant = "standard" | "interceptor";
/** The keyword deck and the language the AI plays in. */
export type DecryptoLanguage = "en" | "de";

export const MAX_CLUE_LENGTH = 40;
export const MAX_CHAT_LENGTH = 300;
/** A team's pencilled guess at one rival keyword. */
export const MAX_NOTE_LENGTH = 40;
export const STANDARD_MAX_ROUNDS = 8;
export const INTERCEPTOR_MAX_ROUNDS = 5;
export const TOKENS_TO_WIN = 2;
/** Most seats at one table: two teams of four (the rulebook's 3–8 players). */
export const MAX_SEATS = 8;
/** A team member's guess at one rival keyword in the tiebreak. */
export const MAX_KEYWORD_GUESS_LENGTH = 40;

/** One team's public/secret transmission of a single round. */
export interface Transmission {
  /** The encrypting team. */
  team: Team;
  /** Seat of this round's encryptor for that team. */
  encryptor: number;
  /** The secret code — visible only to the encryptor until reveal. */
  code: Code;
  /** Null until the encryptor submits. Public once submitted. */
  clues: [string, string, string] | null;
  /** True when no clues arrived — timer expiry or a failed AI encryptor. */
  skipped: boolean;
  /** Why the transmission was skipped ("timer" | "ai"); null when not skipped. */
  skipReason: "timer" | "ai" | null;
  /** Collaborative scratch state, visible to the eligible guessers only. */
  decodeDraft: DraftCode;
  interceptDraft: DraftCode;
  /** Committed guesses — hidden from everyone until reveal. */
  decodeGuess: Code | null;
  interceptGuess: Code | null;
  /** False in round 1 (no interception attempts before any history exists). */
  interceptRequired: boolean;
  /** Set by the reveal step; null while the transmission is live. */
  resolved: { intercepted: boolean; miscommunicated: boolean } | null;
  /** What an AI encryptor / decoder / interceptor meant (null for a person). Secret until game over. */
  encryptNote: ClueNote | null;
  decodeNote: GuessNote | null;
  interceptNote: GuessNote | null;
  /**
   * A team with two or more people commits a guess only when every person
   * present agrees: the code someone proposed and who has agreed to it.
   */
  proposals: { decode: Proposal | null; intercept: Proposal | null };
  /** An AI teammate's read, asked for by a person on its team (team-only). */
  advice: { decode: Advice | null; intercept: Advice | null };
}

/** A code put forward for the team's guess, and the people who agreed to it. */
export interface Proposal {
  code: Code;
  agreed: number[];
}

/** What an AI teammate would guess, with its reasons. `code` is null while it thinks. */
export interface Advice {
  by: number;
  code: Code | null;
  note: GuessNote | null;
}

/**
 * An AI teammate's four names for the rival's keywords in the tiebreak, asked
 * for by a person on its team (team-only). `words` is null while it thinks.
 */
export interface TiebreakAdvice {
  by: number;
  words: string[] | null;
}

export interface RoundRecord {
  round: number;
  /** Two transmissions in the standard game (White then Black), one in the variant. */
  transmissions: Transmission[];
}

export interface ChatMessage {
  seat: number;
  team: Team;
  round: number;
  text: string;
}

export interface TeamState {
  /** Machine seat indices on this team, in rotation order. */
  players: number[];
  /** Null only for the interceptor pseudo-team. */
  keywords: [string, string, string, string] | null;
  interceptions: number;
  miscommunications: number;
  /** Normalized clues this team has given, whole game — the no-reuse rule. */
  usedClues: string[];
  /**
   * The team's pencilled guesses at the RIVAL's four keywords (digit order),
   * shared by the team and seen by no one else. "" = nothing written.
   */
  rivalNotes: [string, string, string, string];
}

export type DecryptoEndReason =
  | "keywords"
  | "interceptions"
  | "miscommunications"
  | "points"
  | "shared"
  | "interceptor-tokens"
  | "survived";

export interface DecryptoResult {
  /** Winning team index (variant: 0 = the team, 1 = the interceptor). Absent = shared victory. */
  winner?: Team;
  reason: DecryptoEndReason;
  /** Interceptions minus miscommunications, per team. */
  points: [number, number];
  rounds: number;
  /** The rulebook's last tiebreak: each team named the rival's four keywords. */
  tiebreak?: KeywordTiebreak;
}

export interface KeywordTiebreak {
  /** Per team: the four words it named for the RIVAL's keywords. */
  guesses: [string[], string[]];
  /** Per team: how many of the rival's keywords it named. */
  correct: [number, number];
}

export interface DecryptoContext {
  variant: DecryptoVariant;
  language: DecryptoLanguage;
  /** Seats at the table: 3 (Interceptor variant) or 4–8 (two teams). */
  seatCount: number;
  timerEnabled: boolean;
  /** A 90-second limit on each team's guess (a room option; off by default). */
  guessTimerEnabled: boolean;
  /** Absolute ms timestamp the guess timer expires at, or null. */
  guessDeadlineTs: number | null;
  seed: number;
  rng: Rng;
  humanPlayers: number[];
  /** Per SEAT: the GPT model id driving that seat, or null for a human. */
  aiModels: (string | null)[];
  teams: [TeamState, TeamState];
  /** 1-based; 0 before the first round begins. */
  round: number;
  /** This round's transmissions, built at round start. */
  current: Transmission[];
  /** Index into `current` of the transmission currently resolving. */
  txIdx: number;
  /** Absolute ms timestamp the 30s clue timer expires at, for client countdowns. */
  clueTimerDeadlineTs: number | null;
  chat: ChatMessage[];
  history: RoundRecord[];
  /** Seats of people who pressed Continue on the reveal on screen (cleared per reveal). */
  revealAcks: number[];
  result: DecryptoResult | null;
  /**
   * Points were level at the end: each team names the rival's keywords.
   * Null outside the tiebreak; a team's entry is null until it answers.
   */
  tiebreak: {
    tied: DecryptoResult;
    guesses: [string[] | null, string[] | null];
    deadlineTs: number | null;
    /** Per team: its AI teammate's suggested names, once a person asked. */
    advice: [TiebreakAdvice | null, TiebreakAdvice | null];
  } | null;
  /** People whose connection dropped, and since when (rooms only). */
  away: { seat: number; since: number }[];
  /** Seats an AI is playing for a person who left. */
  standIns: number[];
  beats: DecryptoBeats;
}

// ---------------------------------------------------------------------------
// Client actions (inside the PLAYER_ACTION envelope)
// ---------------------------------------------------------------------------

export type DecryptoAction =
  | { kind: "submit-clues"; clues: [string, string, string] }
  | { kind: "submit-guess"; purpose: GuessPurpose; code: Code }
  | { kind: "set-draft"; purpose: GuessPurpose; slot: 0 | 1 | 2; digit: Digit | null }
  | { kind: "chat"; text: string }
  | { kind: "note"; digit: Digit; text: string }
  /** A person has read the reveal; it moves on once every person has. */
  | { kind: "continue" }
  /** Ask an AI teammate how it would read the clues (team-only answer). */
  | { kind: "ask-teammate"; purpose: GuessPurpose }
  /** Hand a person who left to an AI stand-in until they come back. */
  | { kind: "hand-over"; seat: number }
  /** The tiebreak: the team's four words for the rival's keywords. */
  | { kind: "name-keywords"; words: [string, string, string, string] }
  /** The tiebreak: ask an AI teammate to name the rival's keywords (team-only answer). */
  | { kind: "ask-tiebreak" };

const ClueSchema = z.string().trim().min(1).max(MAX_CLUE_LENGTH);

export const SubmitCluesActionSchema = z.object({
  kind: z.literal("submit-clues"),
  clues: z.tuple([ClueSchema, ClueSchema, ClueSchema]),
});

export const ChatActionSchema = z.object({
  kind: z.literal("chat"),
  text: z.string().trim().min(1).max(MAX_CHAT_LENGTH),
});

/** Write (or clear, with "") the team's guess at a rival keyword. */
export const NoteActionSchema = z.object({
  kind: z.literal("note"),
  digit: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  text: z.string().trim().max(MAX_NOTE_LENGTH),
});

const KeywordGuessSchema = z.string().trim().max(MAX_KEYWORD_GUESS_LENGTH);

export const NameKeywordsActionSchema = z.object({
  kind: z.literal("name-keywords"),
  words: z.tuple([KeywordGuessSchema, KeywordGuessSchema, KeywordGuessSchema, KeywordGuessSchema]),
});

/** Pacing delays, ms. Overridable via START so tests run at millisecond scale. */
export interface DecryptoBeats {
  roundStart: number;
  aiBeat: number;
  reveal: number;
  roundEnd: number;
  clueTimeout: number;
  /** A reveal waits for every person to continue — at most this long (an idle seat can't stall the room). */
  revealTimeout: number;
  /** The optional guess timer. */
  guessTimeout: number;
  /** The keyword tiebreak waits at most this long, then takes each team's notes. */
  tiebreakTimeout: number;
  /** How long a person is gone before their seat may be handed to the AI. */
  handover: number;
}

export const DEFAULT_BEATS: DecryptoBeats = {
  roundStart: 600,
  aiBeat: 500,
  // Long enough to read the verdict board (what each side read, clue by clue).
  reveal: 4000,
  roundEnd: 1500,
  clueTimeout: 30_000,
  revealTimeout: 60_000,
  guessTimeout: 90_000,
  tiebreakTimeout: 120_000,
  handover: 45_000,
};

export type DecryptoMachineEvent =
  | {
      type: "START";
      variant?: DecryptoVariant;
      language?: DecryptoLanguage;
      /** Seats at the table (standard: 4–8; defaults to 4, or 3 for the variant). */
      seatCount?: number;
      timerEnabled?: boolean;
      guessTimerEnabled?: boolean;
      humanPlayers?: number[];
      /** Per seat; null/absent entries are humans. */
      aiModels?: (string | null)[];
      seed?: number;
      beats?: Partial<DecryptoBeats>;
    }
  | { type: "PLAYER_ACTION"; player: number; action: DecryptoAction }
  | { type: "SEAT_CONNECTION"; seat: number; connected: boolean }
  | { type: "RESET" };

// ---------------------------------------------------------------------------
// Player view (redacted per seat by player-view.ts)
// ---------------------------------------------------------------------------

export type DecryptoViewPhase =
  | "idle"
  | "roundStart"
  | "clueWriting"
  | "guessing"
  | "reveal"
  | "roundEnd"
  | "tiebreak"
  | "gameOver";

export interface SeatView {
  seat: number;
  team: Team;
  isAi: boolean;
  model: string | null;
  /** True while this seat is an encryptor of a live (unresolved) transmission. */
  isEncryptor: boolean;
  /** A person whose connection dropped (rooms). */
  away: boolean;
  /** When others may hand this seat to the AI (ms timestamp), while away and not yet handed over. */
  handoverAt: number | null;
  /** An AI is playing this seat until its person returns. */
  standIn: boolean;
}

export interface TransmissionView {
  team: Team;
  encryptor: number;
  /** Public once submitted; null while the encryptor is still writing. */
  clues: [string, string, string] | null;
  skipped: boolean;
  skipReason: "timer" | "ai" | null;
  /** The secret code: present for the encryptor pre-reveal, for everyone post-reveal. */
  code: Code | null;
  /** Present only for seats eligible to edit it. */
  myDraft: DraftCode | null;
  decodeCommitted: boolean;
  interceptCommitted: boolean;
  interceptRequired: boolean;
  resolved: {
    code: Code;
    decodeGuess: Code | null;
    interceptGuess: Code | null;
    intercepted: boolean;
    miscommunicated: boolean;
  } | null;
  /** The viewer's team's open proposal for its live guess, if any. */
  myProposal: (Proposal & { needed: number[] }) | null;
  /** The viewer's team's AI teammate's read, if asked. */
  myAdvice: Advice | null;
  /** Whether the viewer may ask an AI teammate for its read now. */
  canAskTeammate: boolean;
}

/**
 * One position of a past decode failure: what the clue actually meant vs what
 * the team guessed. `decodedAs` is null when the transmission was skipped
 * (timer expiry — nothing was guessed at all).
 */
export interface DecodeMistake {
  round: number;
  clue: string;
  meantDigit: Digit;
  decodedAs: Digit | null;
}

/** A fully-revealed transmission, for history feeds — everything is public post-reveal. */
export interface RoundSummaryView {
  round: number;
  transmissions: {
    team: Team;
    encryptor: number;
    clues: [string, string, string] | null;
    skipped: boolean;
    skipReason: "timer" | "ai" | null;
    code: Code;
    decodeGuess: Code | null;
    interceptGuess: Code | null;
    intercepted: boolean;
    miscommunicated: boolean;
    /** The AI's notes — present only once the game is over. */
    encryptNote: ClueNote | null;
    decodeNote: GuessNote | null;
    interceptNote: GuessNote | null;
  }[];
}

/** One row of the public note sheet: a clue whose digit has been revealed. */
export interface RevealedClueView {
  round: number;
  clue: string;
  digit: Digit;
}

export interface DecryptoPlayerView {
  variant: DecryptoVariant;
  language: DecryptoLanguage;
  phase: DecryptoViewPhase;
  round: number;
  maxRounds: number;
  seat: number;
  team: Team;
  /** Null for the interceptor (who has no keywords). */
  myKeywords: [string, string, string, string] | null;
  tokens: { interceptions: number; miscommunications: number }[];
  seats: SeatView[];
  transmissions: TransmissionView[];
  txIdx: number;
  /**
   * The public deduction board: per team, per digit 1–4, every clue whose
   * digit has been revealed (resolved transmissions only).
   */
  noteSheet: [RevealedClueView[][], RevealedClueView[][]];
  /** Chronological reveal history (resolved transmissions only) — drives the log. */
  roundSummaries: RoundSummaryView[];
  /** Own team only; messages sent while this seat was a locked-out encryptor are omitted. */
  chat: ChatMessage[];
  /** The own team's pencilled guesses at the rival's keywords (empty for non-members). */
  rivalNotes: [string, string, string, string];
  timerEnabled: boolean;
  clueTimerDeadlineTs: number | null;
  myPending: {
    encrypt: boolean;
    decode: boolean;
    intercept: boolean;
    continue: boolean;
    /** The tiebreak waits for the viewer's team to name the rival's keywords. */
    nameKeywords: boolean;
  };
  /** During a reveal: the people it is still waiting for. */
  revealWaiting: number[];
  guessTimerEnabled: boolean;
  guessDeadlineTs: number | null;
  /** The keyword tiebreak, while it runs: what the viewer's team named, and whether each team answered. */
  tiebreak: {
    mine: string[] | null;
    answered: [boolean, boolean];
    deadlineTs: number | null;
    /** The viewer's team's AI teammate's names, once asked (team-only). */
    advice: TiebreakAdvice | null;
    /** Whether the viewer may ask an AI teammate to name them now. */
    canAsk: boolean;
  } | null;
  /** Full disclosure at game over. */
  result: (DecryptoResult & { keywords: [string[] | null, string[] | null] }) | null;
}
