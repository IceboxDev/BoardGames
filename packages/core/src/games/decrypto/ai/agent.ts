/**
 * The async AI seam for Decrypto. Core stays pure (no network/SDK deps): the
 * machine's AI actors default to the deterministic fallback, and the server
 * binds its model-backed agent per session with `withDecryptoAgent` (XState
 * `provide`) — no module-global state.
 *
 * SAFETY CONTRACT: the machine wraps every call in a deadline race against the
 * fallback and a `.catch(fallback)`, then sanitizes the output against the
 * rules, so an injected agent may be slow or throw — but the fallback itself
 * must be synchronous-fast, throw-free, and always legal.
 */
import type { Code, DecodeMistake, DecryptoLanguage, Digit } from "../types";

export interface RevealedClue {
  round: number;
  clue: string;
  digit: Digit;
}

export type { DecodeMistake } from "../types";

export interface EncryptInput {
  /** GPT model id driving this seat (the seat's strategy string). */
  model: string;
  keywords: [string, string, string, string];
  code: Code;
  round: number;
  /** This team's past clues with their revealed digits — what the enemy also sees. */
  ownRevealedClues: RevealedClue[];
  /** The opposing team's revealed clue history (context only). */
  oppRevealedClues: RevealedClue[];
  /** Normalized clues this team has already used — reuse is illegal. */
  forbiddenClues: string[];
  /**
   * Where this team's own decoding went wrong before — the content behind each
   * miscommunication token. Shows the encryptor exactly which keywords the
   * decoder confuses, so those can be disambiguated harder.
   */
  ownDecodeMistakes: DecodeMistake[];
  tokens: {
    own: { interceptions: number; miscommunications: number };
    opp: { interceptions: number; miscommunications: number };
  };
  /** "interceptor": a miscommunication also feeds the lone interceptor's token pool. */
  variant: "standard" | "interceptor";
  /** Who decodes these clues: the AI tier of the decoding seat, or null for a person. */
  decoder: string | null;
  /** Who intercepts them: the AI tier of the intercepting seat, or null for a person. */
  interceptor: string | null;
  /** The game's language (keywords and clues); absent = English. */
  language?: DecryptoLanguage;
}

export interface GuessInput {
  model: string;
  purpose: "decode" | "intercept";
  /**
   * The guessing team's own keywords — decode only. ALWAYS null for
   * intercepts: type-level redaction so a prompt bug can never leak the
   * encrypting team's keywords to the interceptor call.
   */
  keywords: [string, string, string, string] | null;
  /** The three clues being guessed at. */
  currentClues: [string, string, string];
  /** The ENCRYPTING team's revealed clue↔digit history — the deduction material. */
  targetRevealedClues: RevealedClue[];
  /**
   * Decode only (empty for intercepts): this team's own past misreads, so the
   * decoder can recalibrate keyword pairs it has already confused once.
   */
  pastDecodeMistakes: DecodeMistake[];
  round: number;
  /** The game's language (keywords and clues); absent = English. */
  language?: DecryptoLanguage;
}

/** Clues with what they meant — the note is untrusted; the machine parses it. */
export interface NotedClues {
  clues: [string, string, string];
  note?: unknown;
}

/** A guess with its reasons — the note is untrusted; the machine parses it. */
export interface NotedGuess {
  code: Code;
  note?: unknown;
}

/** The keyword tiebreak: name the rival's four keywords from their revealed clues. */
export interface NameKeywordsInput {
  model: string;
  /** The RIVAL's revealed clue↔digit history. */
  rivalRevealedClues: RevealedClue[];
  /** What this team's interceptions took each rival column to mean, digit order (null = no read). */
  columnReads: (string | null)[];
  /** The game's language; absent = English. */
  language?: DecryptoLanguage;
}

export interface DecryptoAiAgent {
  /** A bare triple, or the triple with its note. */
  encrypt(input: EncryptInput): Promise<[string, string, string] | NotedClues>;
  /** A bare code, or the code with its note. */
  guess(input: GuessInput): Promise<Code | NotedGuess>;
  /** Four words for the rival's keywords (digit order). Optional: the machine falls back to the column reads. */
  nameKeywords?(input: NameKeywordsInput): Promise<string[]>;
}

/** The clues of an agent's answer, whichever shape it came in. */
export function cluesOf(answer: unknown): unknown {
  return answer !== null && typeof answer === "object" && "clues" in answer
    ? (answer as { clues: unknown }).clues
    : answer;
}

/** The code of an agent's answer, whichever shape it came in. */
export function codeOf(answer: unknown): unknown {
  return answer !== null && typeof answer === "object" && "code" in answer
    ? (answer as { code: unknown }).code
    : answer;
}

/** The note of an agent's answer, if it carried one. */
export function noteOf(answer: unknown): unknown {
  return answer !== null && typeof answer === "object" && "note" in answer
    ? (answer as { note: unknown }).note
    : undefined;
}
