import type { RngCarrier } from "../../lib/rng";
import type { CharacterId } from "./characters";
import type { PlotCardId } from "./plot-cards";
import type { ChiefCard, MissionCard, ResistanceRecord, Role, Variants, WinReason } from "./record";
import type { Sighting } from "./reveal";

/** The ladder (LLM operatives) plus the retired model-free bots, still the stand-in. */
export const AI_STRATEGY_LABELS = {
  "res-recruit": "Recruit",
  "res-operative": "Operative",
  "res-mastermind": "Mastermind",
  random: "Rookie",
  analyst: "Analyst",
} as const;
export type AIStrategyId = keyof typeof AI_STRATEGY_LABELS;

export const AI_STRATEGY_DESCRIPTIONS: Record<AIStrategyId, string> = {
  "res-recruit": "Quick and plain-spoken: talks and reads the table on the fast model",
  "res-operative": "Argues, accuses and bluffs from its own seat, on the balanced model",
  "res-mastermind": "Weighs every vote and mission before it speaks, on the smart model",
  random: "Proposes, votes and sabotages at random",
  analyst: "Plays what the Solver recommends: best odds as Resistance, one-spy teams as a Spy",
};

/** The model-free strategies — the stand-in, the tournament and the retired ladder. */
export const MODEL_FREE_STRATEGIES = [
  "random",
  "analyst",
] as const satisfies readonly AIStrategyId[];
export function isModelFree(s: AIStrategyId): s is "random" | "analyst" {
  return s === "random" || s === "analyst";
}

export type Token = "sergeant" | "investigator" | "watch";
export type DiscussTopic = "team" | "mission" | "assassination";
export type WindowCard =
  | "strong-leader"
  | "no-confidence"
  | "in-the-spotlight"
  | "keeping-a-close-eye";

/** A decision the table is waiting for. */
export type Step =
  | { kind: "propose" }
  | { kind: "assign"; token: Token }
  | { kind: "plot-give" }
  /** A ★ card that needs its user's choice (Overheard, Establish Confidence, Open Up, Take Responsibility). */
  | { kind: "plot-resolve"; seat: number; card: PlotCardId }
  /** Seats holding `card` decide in turn, from the leader clockwise; `order` is fixed when it opens. */
  | { kind: "plot-window"; card: WindowCard; order: number[] | null; at: number }
  | { kind: "discuss"; topic: DiscussTopic }
  | { kind: "vote"; early: boolean }
  | { kind: "play" }
  | { kind: "sergeant" }
  | { kind: "trapper" }
  | { kind: "early-accuse" }
  | { kind: "accuse"; side: Role }
  | { kind: "assassinate" }
  | { kind: "investigate"; investigator: number }
  /** The Dummy Agent picks which Loyalty card to show. */
  | { kind: "show"; target: number; investigator: number }
  | { kind: "inquire" }
  | { kind: "game-over" };

export type Task =
  | "begin-round"
  | "begin-proposal"
  | "draw-plot"
  | "settle-vote"
  | "reveal"
  | "after-reveal"
  | "check-three"
  | "inquisitor"
  | "end-round";

export type QueueItem = Step | { kind: "task"; task: Task };

/** Coarse phase for screens that only need the gist. */
export type Phase =
  | "proposing"
  | "discussion"
  | "voting"
  | "mission"
  | "after-mission"
  | "endgame"
  | "game-over";

/**
 * The whole game: its record (everything, roles and characters included) plus
 * what's live mid-step. The player view strips what a seat may not see.
 */
export interface GameState extends RngCarrier {
  record: ResistanceRecord & { roles: Role[]; characters: CharacterId[] };
  /** Current loyalty by seat (Defector switches, Blame). */
  allegiance: Role[];
  /** Current character by seat (Blame swaps two). */
  characters: CharacterId[];
  sightings: Sighting[][];
  queue: QueueItem[];
  phase: Phase;
  pendingVotes: (boolean | null)[];
  pendingCards: (MissionCard | null)[];
  ready: boolean[];
  plotDeck: PlotCardId[];
  /** Plot cards held, by seat (public). Opinion Maker stays here, in force. */
  plotHands: PlotCardId[][];
  /** Drawn this round, still to be given. */
  plotDrawn: PlotCardId[];
  /** No second Strong Leader until a vote has been taken. */
  strongLeaderBlocked: boolean;
  /** Defector Loyalty deck, top first: true = Change Allegiance. */
  loyaltyDeck: boolean[];
  inquisitor: { holder: number; past: number[] } | null;
  /** Seats publicly known as a Hunter / the Deep Agent. */
  revealedHunters: number[];
  /** Seats each side's Hunter has accused (never twice, *R:accuseAlternation*). */
  accused: { resistance: number[]; spy: number[] };
  earlyAccuseUsed: boolean;
  blameUsed: boolean;
  /** This mission's live extras. */
  mission: {
    spotlight: number | null;
    switched: number | null;
    lookedAt: number[];
    /** Trapper: whose card the leader set aside. */
    setAside: number | null;
  };
  /** `null` = a person. */
  strategies: (AIStrategyId | null)[];
}

/** What a client may send beyond the engine's actions: ask the next operative to speak. */
export type ResistanceClientAction = ResistanceAction | { type: "hear-next" };

export type ResistanceAction =
  | { type: "propose"; mission: number; team: number[] }
  | { type: "vote"; approve: boolean }
  | { type: "play"; card: MissionCard }
  /** Table talk: free text, validated apart (never enumerated). */
  | { type: "say"; text: string }
  | { type: "ready" }
  | { type: "give-plot"; card: PlotCardId; to: number }
  /** Use a plot card (window or ★ resolution); `target` per card; `from` for Take Responsibility. */
  | { type: "use-plot"; card: PlotCardId; target?: number; take?: PlotCardId }
  | { type: "pass-plot" }
  | { type: "assign"; token: Token; seat: number }
  | { type: "switch"; target: number | null }
  | { type: "set-aside"; target: number }
  | { type: "accuse"; target: number | null }
  | { type: "assassinate"; target: number }
  | { type: "investigate"; target: number }
  | { type: "show"; card: ChiefCard }
  | { type: "inquire"; target: number }
  | { type: "blame"; target: number };

export interface ResistanceSeatView {
  seat: number;
  isAi: boolean;
  /** Has voted / played / said ready — never WHAT. */
  submitted: boolean;
  plotCards: PlotCardId[];
  /** Publicly revealed: a Hunter who accused, the Deep Agent who blamed. */
  revealedAs: CharacterId | null;
}

/** Something this seat alone learned. */
export interface PrivateLook {
  round: number;
  source:
    | "overheard-conversation"
    | "establish-confidence"
    | "open-up"
    | "keeping-a-close-eye"
    | "sergeant"
    | "trapper"
    | "inquisitor"
    | "investigation";
  target: number;
  seen: Role | MissionCard | ChiefCard;
}

export interface ResistancePlayerView {
  phase: Phase;
  step: Step;
  playerCount: number;
  variants: Variants;
  /** Public record + this seat's own looks; characters and cards only at game over. */
  record: ResistanceRecord;
  /** The viewer's seat, or -1 for a spectator. */
  seat: number;
  /** Current loyalty. */
  role: Role | null;
  character: CharacterId | null;
  /** What the opening reveal (and Blame) showed this seat. */
  sightings: Sighting[];
  /** Seats the viewer knows FOR SURE are spies at the start (itself included when a spy). */
  knownSpies: number[];
  looks: PrivateLook[];
  leader: number;
  rejections: number;
  missionResults: (boolean | null)[];
  seats: ResistanceSeatView[];
  /** Seats that must act now (simultaneous steps list several). */
  actors: number[];
  /** Opinion Makers' votes, shown before the others vote. */
  earlyVotes: { seat: number; approve: boolean }[];
  /** The viewer's own pending vote/card, so a reconnect shows it. */
  myVote: boolean | null;
  myCard: MissionCard | null;
  /** The card face up In the Spotlight this mission, once played. */
  spotlight: { seat: number; card: MissionCard | null } | null;
  plotDeckLeft: number;
  plotDrawn: PlotCardId[];
  loyaltyDeckLeft: number;
  inquisitor: { holder: number; past: number[] } | null;
  /** The table has enabled the live Solver panel. */
  liveSolver: boolean;
  /** The AI operatives' floor (set by the machine; absent in a bare engine view). */
  floor?: ResistanceFloor;
  /** Game over: each AI operative's notebook (seat → notes). */
  notebooks?: Record<string, string>;
}

/** The AI operatives' floor: who'd speak next if a person asked ("Hear Ada"). */
export interface ResistanceFloor {
  speaker: number | null;
  /** The seat whose line is being written now, or null. */
  writing: number | null;
  /** A person may ask to hear the next line now. */
  available: boolean;
}

export interface ResistanceResult {
  winner: Role;
  winReason: WinReason;
  /** Dealt loyalties. */
  roles: Role[];
  characters: CharacterId[];
  /** Loyalties at the end. */
  finalRoles: Role[];
  rogueWinner: number | null;
}
