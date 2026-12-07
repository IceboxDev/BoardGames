/**
 * The async AI seam for Codenames and Duet. Core stays pure (no network/SDK
 * deps): the machines' AI actors default to the deterministic fallback, and
 * the server binds its model-backed agent per session (`withCodenamesAgent`,
 * `withDuetAgent` — XState `provide`), never through module globals.
 *
 * SAFETY CONTRACT: the machines race every call against a deadline, catch
 * throws and sanitize the output against the rules (`clueVerdict`, face-down
 * cards only), so an agent may be slow, wrong or hostile — the fallback must
 * be synchronous-fast, throw-free and always legal.
 *
 * SAME RULES FOR EVERYONE: an AI spymaster may give a clue that only shares
 * spelling with a table word; the machine then asks the opposing spymaster
 * (person or AI, `judgeClue`) exactly as it would for a person.
 *
 * REDACTION: `GuessInput` has no key field at all, and its history is the
 * public one (`PublicTurn`, no intended targets). An operative's prompt is
 * built from public table state only, so a prompt bug can't leak the key.
 */
import type { Clue, ClueCount } from "../clue-rules";
import type { Language } from "../words";
import type { CodenamesAiModel } from "./models";

/** What a spymaster knows about one card, from their own side of the key. */
export type SpymasterCardKind = "own" | "opponent" | "bystander" | "assassin";

export interface SpymasterCard {
  index: number;
  word: string;
  kind: SpymasterCardKind;
  /** Face-up already — no longer a target, no longer a clue restriction. */
  revealed: boolean;
}

/** A turn as the whole table saw it. */
export interface PublicTurn {
  /** Whose turn it was, from the asking seat's point of view. */
  by: "us" | "them";
  clue: Clue | null;
  guesses: { word: string; result: "own" | "opponent" | "bystander" | "assassin" }[];
}

/** A turn as a spymaster remembers it: their own clues' intended words too. */
export interface SpymasterTurn extends PublicTurn {
  /** The words this side's clue was aimed at (its own turns only, when known). */
  intended?: string[];
}

export interface ClueInput {
  model: CodenamesAiModel;
  mode: "classic" | "duet";
  language: Language;
  cards: SpymasterCard[];
  history: SpymasterTurn[];
  /** Agents the guessing side still needs (classic: own team; Duet: this side's agents). */
  agentsLeft: number;
  /** Classic only: agents the other team still needs. */
  opponentAgentsLeft?: number;
  /** Duet only: turns left on the timer (0 = sudden death). */
  turnsLeft?: number;
  /**
   * Duet only: distinct agents still hidden across both sides. With it the
   * giver reads the timer as a shared one (`duetPace`); without it, as before
   * 2026-12-03 (its own agents against every turn left).
   */
  totalAgentsLeft?: number;
  /**
   * Who will guess this clue: each guessing seat's AI tier, or null for a
   * person. The Mastermind test-reads its ideas the way they will be read.
   * Absent = unknown (read as for a person).
   */
  operatives?: (CodenamesAiModel | null)[];
  /**
   * Duet bench arms only — never set by the machines. Each arm's spymaster
   * tuning travels with its own input, so arms run in one process can't
   * leak settings into each other (module globals did, 2026-12-04).
   */
  duetTuning?: DuetClueTuning;
}

/** How a Duet spymaster reads the race (`clueUrgency`, `clueSituation`, `readScore`). Bench arms only. */
export interface DuetClueTuning {
  /** A pace above this counts as behind the timer (default `DUET_PACE.behind`, 1.4 — "bold"). */
  behind?: number;
  /** Told to plan its whole side into about as many groups as it has clues left. */
  plan?: boolean;
  /**
   * The endgame hunt: with 2–5 of its agents left, every pair / triple / the
   * whole rest of them is handed to reader models for a clue linking exactly
   * those, and the answers join the ideas the guesser test-reads (Analyst).
   */
  hunt?: boolean;
  /** Test reads priced the Duet way: a bystander after a find is free, an unread target costs 0.05. */
  read?: boolean;
  /**
   * Each idea is played out on the real guesser pipeline and scored by the
   * win table at the turn's end (`codenames-duet-pick.ts` `winChance`):
   * `win` keyed `${agents}:${tokens}`, `winModel` the smooth fallback.
   */
  value?: {
    win: Readonly<Record<string, number>>;
    winModel?: readonly number[];
    /** Rule out an idea any of whose play-outs touched the assassin; replay the top 3. */
    safe?: boolean;
  };
  /**
   * The arm's own operative stop rule (`GuessProfile.floor` / `.tempo`), so the
   * spymaster's play-outs read each clue as the real guesser will.
   */
  operative?: OperativeTuning;
}

/**
 * How an AI operative stops (Duet: `DUET_OPERATIVE`, or a bench arm's): `floor` replaces the tier's
 * confidence floor; with `tempo`, in the endgame (at most `tempo.within`
 * tokens after this turn) while the pair is behind — more than `tempo.pace`
 * agents still to find per token after this turn — picks down to
 * `tempo.floor` are touched as well.
 */
export interface OperativeTuning {
  floor?: number;
  tempo?: { pace: number; floor: number; within: number };
}

/** What one agent answer cost (summed over its model calls), and the ledger ids. */
export interface AiSpend {
  cost?: { calls: number; usd: number };
  traceIds?: string[];
}

export interface ClueOutput extends Clue, AiSpend {
  /** The cards the clue is meant for — kept for the review, never trusted. */
  targets?: number[];
  /** Per target, why the clue points at it. */
  links?: { card: number; why: string }[];
  /** Earlier leftovers the extra guess is meant for. */
  leftover?: number[];
  /** A sentence or two on why — kept for the review. */
  reasoning?: string;
  /** Other clues it weighed. */
  considered?: { word: string; count: ClueCount; targets: number[] }[];
  /** How a keyless test reader ranked the table for the chosen clue. */
  testRead?: number[];
  /** Set by the deterministic stand-in. */
  standIn?: boolean;
}

export interface GuessInput {
  model: CodenamesAiModel;
  mode: "classic" | "duet";
  language: Language;
  /** The face-down cards — public information only. */
  words: { index: number; word: string }[];
  clue: Clue;
  /** Guesses still allowed this turn (`null` = unlimited). */
  guessesLeft: number | null;
  /** Agents the guessing side still has to find (public: the table shows it). */
  agentsLeft: number;
  /** Classic only: agents the other team still needs. */
  opponentAgentsLeft?: number;
  /** Duet only: turns left on the timer (0 = sudden death). */
  turnsLeft?: number;
  /** Duet only: distinct agents still hidden across both sides (the pair needs all 15). */
  totalAgentsLeft?: number;
  /** Duet only: the timer ran out — one word at a time, no clue, any miss loses. */
  suddenDeath?: boolean;
  /**
   * Duet only: the guesser's own side of the key for each face-down word (a
   * player sees their own side), with what it says about the partner's side —
   * the chance the word is their agent or their assassin (`key-odds.ts`).
   */
  ownKey?: {
    index: number;
    mine: "agent" | "bystander" | "assassin";
    agentChance: number;
    assassinChance: number;
  }[];
  /**
   * The turns so far. In Duet, from the side the guess is judged against:
   * "us" = the partner's clues (this guesser answered them), "them" = the
   * guesser's own clues.
   */
  history: PublicTurn[];
}

export interface GuessOutput extends AiSpend {
  /** Card indices in the order to touch them; the machine stops at a miss. */
  picks: number[];
  /** Per pick (any order): how sure, and why — kept for the review. */
  notes?: { card: number; confidence: number; why: string }[];
  /** The read of the clue as a whole. */
  reasoning?: string;
  /** Set by the deterministic stand-in. */
  standIn?: boolean;
}

/**
 * A clue question put to an AI spymaster: may the other side's clue stand,
 * though its spelling overlaps a word on the table? Only the two words — the
 * judge needs no key and no number to rule on spelling.
 */
export interface JudgeInput {
  model: CodenamesAiModel;
  language: Language;
  /** The clue as asked. */
  clue: string;
  /** The face-down word it shares spelling with. */
  clash: string;
}

export interface JudgeOutput extends AiSpend {
  allow: boolean;
  /** One sentence, shown with the ruling after the game. */
  reason?: string;
  standIn?: boolean;
}

export interface CodenamesAiAgent {
  giveClue(input: ClueInput): Promise<ClueOutput>;
  guess(input: GuessInput): Promise<GuessOutput>;
  /** Rule on a clue question; absent → the deterministic judge (`fallbackJudge`). */
  judgeClue?(input: JudgeInput): Promise<JudgeOutput>;
}
