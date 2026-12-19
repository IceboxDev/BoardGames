// The AI seam for The Resistance's operatives: what a bot is asked, what it
// may answer, and the agent that answers. Browser-safe and provider-free —
// the server injects the real agent (`withResistanceAgent`,
// server/games/resistance-agent.ts).
//
// A bot is asked one DECISION at a time — a team to propose, one choice among
// its legal moves (a vote, a card, a plot card, a token, an accusation…), or a
// line for the table (the floor). Each decision carries everything the agent
// may see — only what the bot's own player view shows, what is PROVEN from its
// seat, its temperament and its own notebook — and a FALLBACK answer (the Analyst's), used
// when the agent is slow, throws, or answers something the rules won't take.

import { z } from "zod";
import type { ResistanceAction } from "../types";

// ── Tiers ───────────────────────────────────────────────────────────────

/** The AI ladder (manifest strategy ids). The model per tier is the server's choice. */
export const RESISTANCE_TIERS = ["res-recruit", "res-operative", "res-mastermind"] as const;
export type ResistanceTier = (typeof RESISTANCE_TIERS)[number];

export function isResistanceTier(id: string | null | undefined): id is ResistanceTier {
  return (RESISTANCE_TIERS as readonly string[]).includes(id ?? "");
}

// ── Tuning: what a bench arm may switch (never a module global) ─────────

export interface ResistanceTuning {
  /** Floor lines an all-bot table hears before each team vote / after each mission. */
  readonly teamTalk: number;
  readonly missionTalk: number;
  /**
   * What the Solver puts in the brief. `facts` (default): only what is proven,
   * so each bot forms its own suspicions. `odds`: spy chances and best teams —
   * bots with the same evidence then play as one (a bench arm). `off`: nothing.
   */
  readonly solver: "facts" | "odds" | "off";
  /** Each bot plays its own temperament (`temperament.ts`). */
  readonly temper: "on" | "off";
}

export const DEFAULT_TUNING: ResistanceTuning = {
  teamTalk: 3,
  missionTalk: 2,
  solver: "facts",
  temper: "on",
};

/** "teamTalk:2,solver:odds" → a tuning (unnamed parts keep the default); throws on anything else. */
export function parseTuning(text: string): ResistanceTuning {
  const out = { ...DEFAULT_TUNING } as {
    -readonly [K in keyof ResistanceTuning]: ResistanceTuning[K];
  };
  for (const part of text
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)) {
    const [k, v] = part.split(":");
    const num = Number(v);
    if (
      (k === "teamTalk" || k === "missionTalk") &&
      Number.isInteger(num) &&
      num >= 0 &&
      num <= 8
    ) {
      out[k] = num;
    } else if (k === "solver" && (v === "facts" || v === "odds" || v === "off")) out.solver = v;
    else if (k === "temper" && (v === "on" || v === "off")) out.temper = v;
    else
      throw new Error(
        `unknown tuning part "${part}" (teamTalk:N, missionTalk:N, solver:facts|odds|off, temper:on|off)`,
      );
  }
  return out;
}

// ── A bot's memory ──────────────────────────────────────────────────────

/** A bot's private notebook, rewritten by the model with each answer it gives. */
export const BotMindSchema = z.object({
  /** Suspicions, plans, what it has claimed, what it wants the table to believe. */
  notes: z.string().max(1500),
});
export type BotMind = z.infer<typeof BotMindSchema>;

export const EMPTY_MIND: BotMind = { notes: "" };

// ── What a bot sees ─────────────────────────────────────────────────────

export interface SeatBrief {
  readonly seat: number;
  readonly name: string;
  /** This seat is you. */
  readonly you?: true;
  /** What you KNOW about this seat (your reveal, your looks, public reveals). */
  readonly known: readonly string[];
  /** The Solver's P(spy) for this seat from your seat (0–1): the `odds` arm only. */
  readonly pSpy?: number;
  /** Plot cards this seat holds face up. */
  readonly plotCards: readonly string[];
}

/** Everything a bot knows, from its own view. */
export interface PlayerBrief {
  readonly language: "en" | "de";
  readonly playerCount: number;
  readonly you: {
    readonly seat: number;
    readonly name: string;
    readonly character: string;
    /** Your side NOW (a Defector may have switched). */
    readonly side: "resistance" | "spy";
    readonly power: string;
  };
  /** Which rules are in play, one line each (base, Targeting, plot cards, each module). */
  readonly rules: readonly string[];
  /** The table in seating order (clockwise from seat 0). */
  readonly table: readonly SeatBrief[];
  /** The score and where the game stands, in one line. */
  readonly situation: string;
  /** Every round so far, a few lines each: teams, votes, results, plot plays, reveals. */
  readonly history: readonly string[];
  /** Recent table talk, oldest first ("Ada: …"). */
  readonly talk: readonly string[];
  /** How this bot plays, whatever its role; nobody else is told. */
  readonly temperament?: readonly string[];
  /**
   * What is certain: from your seat, or — for a spy who knows its partners —
   * what the whole table can prove. Facts only, never odds.
   */
  readonly proven?: {
    readonly by: "you" | "table";
    readonly facts: readonly string[];
    /** Sides can switch in this game (Defector): the facts are about the sides as dealt. */
    readonly asDealt?: true;
  };
  /** The Solver's odds from your seat (the `odds` arm only): a sentence plus the best teams. */
  readonly solver?: {
    readonly read: string;
    readonly bestTeams: readonly { readonly names: readonly string[]; readonly pSuccess: number }[];
  };
}

// ── What a bot is asked ─────────────────────────────────────────────────

export interface ChoiceOption {
  readonly id: string;
  readonly label: string;
  readonly action: ResistanceAction;
}

export type Ask =
  | {
      readonly kind: "propose";
      /** Missions you may send the team on (more than one under Targeting). */
      readonly missions: readonly { readonly mission: number; readonly size: number }[];
      /** Every name at the table, the schema's enum. */
      readonly names: readonly string[];
    }
  | {
      readonly kind: "choose";
      /** What is being decided, in a sentence ("Vote on Ada's team: Ada, Basil, Cleo"). */
      readonly question: string;
      readonly options: readonly ChoiceOption[];
      /** A public move: the bot may say a line with it (not a secret vote or card). */
      readonly canSay: boolean;
    }
  | {
      readonly kind: "floor";
      /** What the table is talking about now ("Ada's proposed team", "the mission's result"). */
      readonly topic: string;
    };

export interface AgentRequest {
  readonly tier: ResistanceTier;
  readonly brief: PlayerBrief;
  readonly ask: Ask;
  readonly mind: BotMind;
  readonly tuning?: ResistanceTuning;
}

/** What a decision resolves to, once sanitized. */
export type Answer =
  | { readonly kind: "action"; readonly action: ResistanceAction; readonly say?: string }
  | { readonly kind: "line"; readonly text: string | null };

export interface Decision {
  /** The game's seed (ledger meta). */
  readonly game: number;
  readonly key: string;
  readonly seat: number;
  readonly request: AgentRequest;
  readonly fallback: Answer;
  readonly deadlineMs: number;
}

export interface AgentCall {
  readonly signal: AbortSignal;
  readonly deadlineAt: number;
  readonly trace: { readonly game: number; readonly key: string; readonly seat: number };
}

export interface ResistanceAiAgent {
  /** The raw answer (core sanitizes it); may carry `costUsd` and `callId` beside it. */
  decide(request: AgentRequest, call: AgentCall): Promise<unknown>;
}

export type StandInReason = "timeout" | "error" | "refused" | "budget";

// ── The replay log's record ─────────────────────────────────────────────

const ActionLike = z.object({ type: z.string() }).passthrough();
const AnswerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("action"), action: ActionLike, say: z.string().optional() }),
  z.object({ kind: z.literal("line"), text: z.string().nullable() }),
]);

export const ResistanceAiRecordSchema = z.object({
  decisions: z.array(
    z.object({
      key: z.string(),
      seat: z.number().int(),
      answer: AnswerSchema,
      standIn: z.boolean(),
      reason: z.enum(["timeout", "error", "refused", "budget"]).optional(),
      callId: z.string().optional(),
      costUsd: z.number().optional(),
      ms: z.number().optional(),
    }),
  ),
  minds: z.record(z.string(), BotMindSchema),
});
export type ResistanceAiRecord = z.infer<typeof ResistanceAiRecordSchema>;

/** Answers given, by decision key. */
export interface StoredAnswer {
  readonly seat: number;
  readonly answer: Answer;
  readonly at: number;
  readonly standIn: boolean;
  readonly reason?: StandInReason;
  readonly costUsd?: number;
  readonly callId?: string;
  readonly ms?: number;
}
