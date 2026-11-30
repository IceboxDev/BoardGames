// ---------------------------------------------------------------------------
// Card primitives
// ---------------------------------------------------------------------------

export type Suit = "hearts" | "diamonds" | "clubs" | "spades";

/** 6–10 literal, J=11, Q=12, K=13, A=14 */
export type Rank = 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface Card {
  id: number;
  suit: Suit;
  rank: Rank;
}

// ---------------------------------------------------------------------------
// Table options (the manifest's config)
// ---------------------------------------------------------------------------

/** Podkidnoy = throw-in Durak; Perevodnoy adds the transfer. */
export const DURAK_VARIANTS = ["podkidnoy", "perevodnoy"] as const;
export type DurakVariant = (typeof DURAK_VARIANTS)[number];

/** Who may add cards to a bout: everyone but the defender, or only the defender's two neighbours. */
export const THROW_IN_RULES = ["all", "neighbours"] as const;
export type ThrowInRule = (typeof THROW_IN_RULES)[number];

/** Most attack cards in a bout: six (Pagat) or as many as the defender holds. */
export const ATTACK_LIMITS = ["six", "hand"] as const;
export type AttackLimit = (typeof ATTACK_LIMITS)[number];

/**
 * When the others may join an attack: once the defender has beaten a card
 * (Pagat), at any moment, or only once every card on the table is beaten
 * (one thrower at a time — the rule before 2026-11-30, kept for old replays).
 */
export const THROW_IN_OPENS = ["first-beaten", "any-time", "all-beaten"] as const;
export type ThrowInOpens = (typeof THROW_IN_OPENS)[number];

/**
 * Who goes first when several want to throw in: the lead attacker, then round
 * from the defender's left (Pagat, Wikipedia), or whoever is quickest.
 */
export const THROW_ORDERS = ["priority", "fastest"] as const;
export type ThrowOrder = (typeof THROW_ORDERS)[number];

/** Once the defender takes: the attackers may still add cards (Pagat), or it's too late. */
export const AFTER_TAKE_RULES = ["pile-on", "closed"] as const;
export type AfterTakeRule = (typeof AFTER_TAKE_RULES)[number];

export interface DurakConfig {
  variant: DurakVariant;
  throwIn: ThrowInRule;
  /** The first bout of the game holds at most five attack cards. */
  firstBoutFive: boolean;
  attackLimit: AttackLimit;
  throwInOpens: ThrowInOpens;
  throwOrder: ThrowOrder;
  afterTake: AfterTakeRule;
}

// ---------------------------------------------------------------------------
// Game state
// ---------------------------------------------------------------------------

/**
 * One bout:
 *  - `attack`   the lead attacker opens with one or more cards of one rank;
 *  - `defend`   cards are open: the defender beats one, takes, or (Perevodnoy)
 *               transfers — and, once `throwInOpens` allows, the throwers may
 *               add cards at the same time;
 *  - `throw`    every card is beaten: the throwers may add cards of a rank on
 *               the table, or say they're done — all done ends the bout beaten off;
 *  - `pile-on`  the defender is taking (`afterTake: "pile-on"`): the throwers may
 *               add more before the defender picks the table up.
 * Several seats may act at once (`actors` in rules.ts); `throwOrder` decides
 * whether a thrower must wait for those ahead of them.
 */
export type GamePhase = "attack" | "defend" | "throw" | "pile-on" | "game-over";

export interface BoutPair {
  attack: Card;
  defense: Card | null;
  /** Who laid the attack card. */
  by: number;
}

export type PlayerType = "human" | "ai";

export interface Player {
  index: number;
  type: PlayerType;
  hand: Card[];
  isOut: boolean;
  aiStrategy?: AIStrategyId;
}

/** How the bout before this one ended — what the table animates away. */
export interface LastBout {
  bout: number;
  pairs: BoutPair[];
  defender: number;
  /** The defender picked the cards up (else they were beaten off to the discard). */
  taken: boolean;
}

export interface GameState {
  config: DurakConfig;
  phase: GamePhase;
  players: Player[];
  drawPile: Card[];
  trumpCard: Card;
  trumpSuit: Suit;
  discardPile: Card[];
  table: BoutPair[];
  /** The lead attacker (after a transfer: the player who transferred). */
  attackerIndex: number;
  defenderIndex: number;
  /** Most attack cards this bout may hold: min(6 — 5 in the first bout, no 6 with `attackLimit: "hand"` —, the defender's hand at its start). */
  boutLimit: number;
  /** With `throwOrder: "priority"`: the thrower whose say it is; null otherwise. Derived after every move. */
  thrower: number | null;
  /** Throwers who said they're done since a new rank reached the table. */
  passed: number[];
  /** Bouts finished so far. */
  turnCount: number;
  /** Card ids every player has seen in each seat's hand (taken from the table, the drawn trump). */
  known: number[][];
  /** Seats in the order they went out. */
  outOrder: number[];
  /** Index of the losing player, or null if draw */
  durak: number | null;
  lastBout: LastBout | null;
  /** Per seat: bouts defended, bouts taken, cards picked up, transfers. */
  stats: SeatStats[];
  /** After the deal and after every bout: each seat's hand size. */
  handHistory: number[][];
  actionLog: ActionLogEntry[];
}

export interface SeatStats {
  defended: number;
  taken: number;
  cardsPickedUp: number;
  transfers: number;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/**
 * `attack` lays cards on the table: the opening (one rank) or a throw-in
 * (ranks already on the table). `cardIds` is sorted ascending. `transfer` is
 * the defender passing the attack on with cards of the attack's rank.
 */
export type Action =
  | { type: "attack"; cardIds: number[] }
  | { type: "defend"; attackIndex: number; cardId: number }
  | { type: "transfer"; cardIds: number[] }
  | { type: "take" }
  | { type: "pass" };

// ---------------------------------------------------------------------------
// AI
// ---------------------------------------------------------------------------

export type AIStrategyId = "random" | "heuristic-v1" | "counter" | "shark";

export interface AIStrategy {
  /** `rng` is seeded by the caller, so a game replays exactly. */
  pickAction(state: GameState, player: number, rng: () => number): Action;
}

export const AI_STRATEGY_LABELS: Record<AIStrategyId, string> = {
  random: "Random",
  "heuristic-v1": "Rookie",
  counter: "Card Counter",
  shark: "Shark",
};

export const AI_STRATEGY_DESCRIPTIONS: Record<AIStrategyId, string> = {
  random: "Plays random legal moves.",
  "heuristic-v1": "Sheds its lowest cards and hoards trumps. Remembers nothing.",
  counter: "Remembers every card it has seen go by and glances a few deals ahead.",
  shark:
    "Imagines hundreds of deals that fit everything it has seen and plays each move out to the end.",
};

// ---------------------------------------------------------------------------
// Player view (hidden info stripped)
// ---------------------------------------------------------------------------

export interface DurakPlayerView {
  config: DurakConfig;
  phase: GamePhase;
  /** The viewer's seat (-1 = spectator). */
  me: number;
  hand: Card[];
  trumpCard: Card;
  trumpSuit: Suit;
  table: BoutPair[];
  drawPileCount: number;
  /** Every card beaten off so far — everyone saw them go. */
  discardPile: Card[];
  players: {
    index: number;
    type: PlayerType;
    handCount: number;
    isOut: boolean;
    aiStrategy?: AIStrategyId;
    /** Cards everyone knows this seat holds. */
    known: Card[];
  }[];
  attackerIndex: number;
  defenderIndex: number;
  boutLimit: number;
  thrower: number | null;
  passed: number[];
  /** Seats that may move right now (several at once while throw-ins are open). */
  actors: number[];
  turnCount: number;
  outOrder: number[];
  durak: number | null;
  lastBout: LastBout | null;
  stats: SeatStats[];
  handHistory: number[][];
  /** Every hand face up — only once the game is over. */
  finalHands: Card[][] | null;
  actionLog: ActionLogEntry[];
}

export interface DurakResult {
  durak: number | null;
  isDraw: boolean;
  turnCount: number;
}

// ---------------------------------------------------------------------------
// Action Log
// ---------------------------------------------------------------------------

export type ActionLogAction =
  | "attack"
  | "defend"
  | "throw-in"
  | "transfer"
  | "take"
  | "pass"
  | "bout-won"
  | "bout-lost"
  | "out";

export interface ActionLogEntry {
  turn: number;
  playerIndex: number;
  action: ActionLogAction;
  card?: Card;
  /** Every card laid by an attack / throw-in / transfer. */
  cards?: Card[];
  attackCard?: Card; // for defend — which attack card was beaten
  /** For `transfer`: the new defender. */
  to?: number;
}

// ---------------------------------------------------------------------------
// Display constants
// ---------------------------------------------------------------------------

export const RANK_LABELS: Record<Rank, string> = {
  6: "6",
  7: "7",
  8: "8",
  9: "9",
  10: "10",
  11: "J",
  12: "Q",
  13: "K",
  14: "A",
};

export const SUIT_SYMBOLS: Record<Suit, string> = {
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
  spades: "♠",
};

export const SUIT_COLORS: Record<Suit, "red" | "black"> = {
  hearts: "red",
  diamonds: "red",
  clubs: "black",
  spades: "black",
};

export const ALL_SUITS: Suit[] = ["hearts", "diamonds", "clubs", "spades"];
export const ALL_RANKS: Rank[] = [6, 7, 8, 9, 10, 11, 12, 13, 14];

export const HAND_SIZE = 6;
export const DECK_SIZE = 36;
