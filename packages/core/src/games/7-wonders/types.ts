// ── Primitives ──────────────────────────────────────────────────────────────

export const RESOURCE_TYPES = ["wood", "stone", "clay", "ore", "glass", "loom", "papyrus"] as const;
export type ResourceType = (typeof RESOURCE_TYPES)[number];

export const RAW_RESOURCES = ["wood", "stone", "clay", "ore"] as const;
export const MANUFACTURED_RESOURCES = ["glass", "loom", "papyrus"] as const;

export const SCIENCE_SYMBOLS = ["gear", "compass", "tablet"] as const;
export type ScienceSymbol = (typeof SCIENCE_SYMBOLS)[number];

export const CARD_COLORS = ["brown", "grey", "blue", "yellow", "red", "green", "purple"] as const;
export type CardColor = (typeof CARD_COLORS)[number];

export type Age = 1 | 2 | 3;

/** Whose board an effect counts cards/stages/tokens on. */
export type CountScope = "self" | "left" | "right";

// ── Costs & effects ─────────────────────────────────────────────────────────

export interface Cost {
  /** Coins paid to the bank (e.g. Tree Farm). */
  coins?: number;
  resources?: Partial<Record<ResourceType, number>>;
}

export type CardEffect =
  /** Produces 1 unit per turn; >1 entries = choose one. `count` = fixed multi-output. */
  | { kind: "production"; resources: readonly ResourceType[]; count?: number }
  | { kind: "points"; amount: number }
  | { kind: "shields"; amount: number }
  | { kind: "science"; symbol: ScienceSymbol }
  | { kind: "coins"; amount: number }
  | { kind: "coins-per-card"; color: CardColor; scopes: readonly CountScope[]; amount: number }
  | { kind: "coins-per-stage"; scopes: readonly CountScope[]; amount: number }
  | { kind: "points-per-card"; color: CardColor; scopes: readonly CountScope[]; amount: number }
  | { kind: "points-per-stage"; scopes: readonly CountScope[]; amount: number }
  /** Decorators Guild: the points only if every stage of your wonder is built. */
  | { kind: "points-if-wonder-complete"; amount: number }
  | {
      kind: "trade-discount";
      resources: "raw" | "manufactured";
      neighbors: readonly ("left" | "right")[];
    }
  /** Counts as any one science symbol, resolved optimally at scoring. */
  | { kind: "science-wildcard" };

// ── Cards ───────────────────────────────────────────────────────────────────

export interface CardDef {
  /** Stable rules key — chains and guild counting reference names. */
  name: string;
  age: Age;
  color: CardColor;
  cost: Cost;
  effects: readonly CardEffect[];
  /** Names of earlier cards that let this one be built for free. */
  chainFrom?: readonly string[];
  /** Player counts at which one more copy enters the deck (printed "3+", "4+"...). */
  copies: readonly number[];
}

/**
 * A physical card instance: `${name}@${age}#${copyIndex}` — unique and
 * serializable. The age is part of the id because Loom/Glassworks/Press exist
 * as separate physical cards in ages 1 and 2.
 */
export type CardId = string;

export function cardIdName(id: CardId): string {
  const at = id.lastIndexOf("@");
  return at === -1 ? id : id.slice(0, at);
}

export function makeCardId(name: string, age: Age, copyIndex: number): CardId {
  return `${name}@${age}#${copyIndex}`;
}

// ── Wonders ─────────────────────────────────────────────────────────────────

export type WonderStageEffect =
  | CardEffect
  /** Halikarnassos: build one card from the discard pile for free. */
  | { kind: "play-discarded" }
  /** Olympia A: build the first card of each colour for free. */
  | { kind: "free-first-of-color" }
  /** Olympia B: build the first card of each age for free. */
  | { kind: "free-first-of-age" }
  /** Olympia B: build the last card of each age for free. */
  | { kind: "free-last-of-age" }
  /** Babylon B: play the 7th card at the end of each age instead of discarding it. */
  | { kind: "play-seventh-card" };

export interface WonderStage {
  cost: Cost;
  effects: readonly WonderStageEffect[];
}

export interface WonderSide {
  initialResource: ResourceType;
  stages: readonly WonderStage[];
}

export const WONDER_IDS = [
  "giza",
  "babylon",
  "olympia",
  "rhodes",
  "ephesos",
  "alexandria",
  "halikarnassos",
] as const;
export type WonderId = (typeof WONDER_IDS)[number];

/** The boards the Leaders (Roma, Abu Simbel), Cities (Petra, Byzantium) and Armada (Siracusa) add. */
export const EXPANSION_WONDER_IDS = [
  "roma",
  "abu-simbel",
  "petra",
  "byzantium",
  "siracusa",
] as const;
/** Any board a seat can hold: a base Wonder, or one of the expansion boards. */
export type AnyWonderId = WonderId | (typeof EXPANSION_WONDER_IDS)[number];

export interface WonderDef {
  id: WonderId;
  name: string;
  sides: { A: WonderSide; B: WonderSide };
}

// ── Player & game state ─────────────────────────────────────────────────────

export interface PlayerState {
  /** A base Wonder; in a Leaders / Cities / Armada game also an expansion board. */
  wonderId: AnyWonderId;
  side: "A" | "B";
  stagesBuilt: number;
  coins: number;
  /** Played cards (color/effects derivable via the card def). */
  tableau: CardId[];
  /** Military conflict tokens, e.g. [1, -1, 3]. */
  militaryTokens: number[];
  // ── Edifice expansion (all empty/0 in a base game) ──
  /** VP-token values gained from constructed Edifices. */
  victoryTokens: number[];
  /** Debt-token values (negative VP) from failed Edifices. */
  debtTokens: number[];
  /** Extra shields from Edifice rewards (added to military strength). */
  bonusShields: number;
  /** Extra production (choice-of-one sets) from Edifice rewards. */
  bonusProduction: ResourceType[][];
  // ── Leaders / Cities / Armada (absent in a game without them) ──
  /** Leaders: recruited Leaders, face up (names). */
  leaders?: string[];
  /** Leaders: Leaders kept but not yet played (names; hidden from the others). */
  leaderHand?: string[];
  /** Leaders: Leaders laid face down under Abu Simbel (names). */
  entombed?: string[];
  /** Cities: Diplomacy tokens held (each sits out one Military Conflict resolution). */
  diplomacy?: number;
  /** Cities: −1 VP Debt tokens taken. */
  debt?: number;
  /** Wonder stages in the order built, by index (Siracusa builds in any order). */
  stageOrder?: number[];
  /** Armada: Shipyard board id (1–7). */
  shipyard?: number;
  /** Armada: each Fleet's space on its track, 0 (start) … 6. */
  fleets?: Record<Fleet, number>;
  /** Armada: Island cards kept (names). */
  islands?: string[];
  /** Armada: Naval Victory / Defeat tokens. */
  navalTokens?: number[];
  /** Leaders (Caligula): the Age whose free Black build was used. */
  freeBlackAge?: number;
}

/** The four Armada naval tracks / Fleets. */
export const FLEETS = ["red", "yellow", "blue", "green"] as const;
export type Fleet = (typeof FLEETS)[number];

/** Which of Leaders / Cities / Armada a game plays (present only when one is on). */
export interface ExpansionFlags {
  leaders: boolean;
  cities: boolean;
  armada: boolean;
}

/** A Leader as a card in a build or a sale: `leader:<name>`. */
export const LEADER_CARD_PREFIX = "leader:";

export function leaderCardId(name: string): CardId {
  return `${LEADER_CARD_PREFIX}${name}`;
}

export function isLeaderCardId(id: CardId): boolean {
  return id.startsWith(LEADER_CARD_PREFIX);
}

export function leaderNameOf(id: CardId): string {
  return id.slice(LEADER_CARD_PREFIX.length);
}

/**
 * How a build is paid for. Only the coin split to neighbors affects game
 * state — which specific resource came from where does not. Coin costs to the
 * bank are implied by the card def.
 */
export type Payment =
  | {
      kind: "resources";
      left: number;
      right: number;
      /** Armada (Emporiums): coins to the player two seats left / right. */
      farLeft?: number;
      farRight?: number;
      /** Leaders (Bilkis): coins to the reserve for a resource bought from it. */
      bank?: number;
    }
  | { kind: "chain" }
  | { kind: "free-build" };

export type ResourcePayment = Extract<Payment, { kind: "resources" }>;

export interface BuildWonderAction {
  type: "build-wonder";
  /** The card buried — an Age card, or a Leader (`leader:<name>`) on a Recruitment turn. */
  cardId: CardId;
  payment: ResourcePayment;
  /** Edifice: also participate in this Age's project (pay its coin cost, take a pawn). */
  participate?: boolean;
  /** Siracusa: which stage (any order). Absent = the next stage. */
  stage?: number;
  /** Armada: also advance this Fleet (the Wonder's), its cost paid with the stage's. */
  fleet?: Fleet;
}

export interface PlayCardAction {
  type: "play-card";
  cardId: CardId;
  payment: Payment;
  /**
   * Armada: also advance the Fleet of the card's colour, its cost paid with the
   * card's. With a free card (chain, free build) `payment` pays the step alone and
   * `via` says why the card itself was free.
   */
  fleet?: Fleet;
  via?: "chain" | "free";
}

export interface DiscardAction {
  type: "discard";
  cardId: CardId;
  /** Armada: sell for a free Yellow Fleet step instead of 3 Coins. */
  sellFor?: "yellow";
}

export type SevenWondersAction =
  | PlayCardAction
  | BuildWonderAction
  | DiscardAction
  // Pending-phase actions (turn-based, not simultaneous):
  | { type: "pick-discard"; cardId: CardId }
  | { type: "skip-pending" }
  // Before Age I, with sides chosen at the table: every seat picks its board side.
  | { type: "choose-side"; side: "A" | "B" }
  | {
      type: "play-seventh";
      action: PlayCardAction | BuildWonderAction | DiscardAction;
    }
  // ── Leaders / Cities / Armada ──
  /** Leaders draft: keep this Leader, pass the rest. */
  | { type: "draft-leader"; leader: string }
  /** Leaders: recruit this Leader (Recruitment turn, or Roma Night's extra recruit). */
  | { type: "recruit"; leader: string }
  /** Cities: of this turn's Coin losses pay `coins`, take the rest as Debt. */
  | { type: "pay-loss"; coins: number }
  /** Armada: the Fleet a free advance moves. */
  | { type: "choose-fleet"; fleet: Fleet }
  /** Armada: the different Fleets a multi-advance moves. */
  | { type: "choose-fleets"; fleets: Fleet[] }
  /** Armada: the Island kept from those drawn / dealt. */
  | { type: "pick-island"; island: string }
  /** Leaders (Telesilla's victim): the value of the Victory token given up. */
  | { type: "give-victory"; value: number }
  /** Leaders (Abu Simbel): the recruited Leader laid face down. */
  | { type: "entomb"; leader: string };

export type Selection = SevenWondersAction;

export type PendingKind =
  | "babylon-seventh"
  | "halikarnassos"
  // ── Leaders / Cities / Armada ──
  /** Solomon / Forging Agency: build one card from the discard free (Halikarnassos' rules). */
  | "discard-build"
  /** A free advance of a Fleet of the player's choice. */
  | "advance-fleet"
  /** Free advances of `count` different Fleets. */
  | "advance-fleets"
  /** Keep one of the Islands in `islandOffers[playerIndex]`. */
  | "island"
  /** Give up one Military Victory token (Telesilla). */
  | "telesilla"
  /** Lay one recruited Leader face down (Abu Simbel). */
  | "entomb"
  /** Recruit one more Leader at once, paying its cost (Roma Night). */
  | "recruit-extra";

export interface PendingAction {
  kind: PendingKind;
  playerIndex: number;
  /** `advance-fleets`: how many different Fleets. */
  count?: number;
  /** `island`: the level of the Islands offered. */
  level?: 1 | 2 | 3;
}

/**
 * A simultaneous decision other than an Age card (phase `selecting`, every seat
 * at once): the Leaders draft, a Leaders Recruitment turn, the Cities Coin-loss
 * choice. Absent on an ordinary card turn.
 */
export type ExpansionStep = "draft" | "recruit" | "coin-loss";

export type GamePhase = "choosing-sides" | "selecting" | "revealing" | "pending" | "game-over";

/** Board sides: all Day (A), all Night (B), dealt at random, or each seat chooses its own. */
export type SideMode = "A" | "B" | "random" | "choose";

// ── Action log ──────────────────────────────────────────────────────────────

export interface RevealedPlay {
  playerIndex: number;
  action: "play-card" | "build-wonder" | "discard" | "recruit";
  /** Hidden for discards/wonder builds only in the UI — always present in state. */
  cardId: CardId;
  payment?: Payment;
  /** A wonder build that also joined this Age's Edifice project. */
  participate?: boolean;
  /** Armada: the Fleet a Naval Construction advanced with this play. */
  fleet?: Fleet;
  /** Armada: a sale taken as a Yellow Fleet step. */
  sellFor?: "yellow";
  /** Siracusa: the stage built. */
  stage?: number;
}

/** One seat's share of a turn's Coin losses (Cities: what was not paid became Debt). */
export interface CoinLoss {
  playerIndex: number;
  coins: number;
  debt: number;
}

export interface MilitaryOutcome {
  playerIndex: number;
  /**
   * Tokens gained this age, +1/+3/+5, -1, or 0 for a tie — one per border, in
   * the order `resolveMilitary` walks them (seat by seat, each against its
   * left neighbour), so seat 0's come [left, right] and every other seat's
   * [right, left].
   */
  tokens: number[];
}

export type LogEntry =
  | { type: "reveal"; age: Age; turn: number; plays: RevealedPlay[] }
  | {
      type: "pending";
      age: Age;
      turn: number;
      playerIndex: number;
      kind: PendingKind;
      play: RevealedPlay | null;
    }
  | {
      type: "military";
      age: Age;
      outcomes: MilitaryOutcome[];
      /** Cities: seats that sat this resolution out with a Diplomacy token. */
      diplomats?: number[];
      /** Armada: the Boarding conflicts fought ([attacker, target], winner or -1 for a tie). */
      boardings?: { from: number; to: number; winner: number }[];
    }
  // ── Leaders / Cities / Armada ──
  /** The Leaders draft is over (every seat holds its 4). */
  | { type: "draft-done" }
  /** A turn's Coin losses, after every gain (Cities: unpaid Coins became Debt). */
  | { type: "coin-loss"; age: Age; turn: number; losses: CoinLoss[] }
  /** Armada: a Fleet moved (`to` = its new space). */
  | { type: "fleet"; age: Age; turn: number; playerIndex: number; fleet: Fleet; to: number }
  /** Armada: an Island kept, face up. */
  | { type: "island"; age: Age; turn: number; playerIndex: number; island: string }
  /** Armada: end-of-Age Naval Conflict; `strengths` -1 = sat out (Forgotten Oasis). */
  | {
      type: "naval";
      age: Age;
      strengths: number[];
      outcomes: { playerIndex: number; token: number }[];
    }
  /** Leaders (Telesilla): a Victory token given up. */
  | { type: "victory-lost"; age: Age; playerIndex: number; value: number }
  /** Leaders (Abu Simbel): a recruited Leader laid face down. */
  | { type: "entomb"; age: Age; playerIndex: number; leader: string }
  | { type: "age-start"; age: Age }
  | {
      type: "edifice";
      age: Age;
      card: string;
      outcome: "built" | "failed";
      /** Player indices who participated. */
      participants: number[];
    }
  | {
      type: "game-end";
      totals: number[];
      winner: number;
      /**
       * A shared victory only: every seat level with the winner on points and coins.
       * Absent for a single winner (so the log stays as it always was) and in old logs.
       */
      winners?: number[];
    };

// ── Game state ──────────────────────────────────────────────────────────────

export interface SevenWondersConfig {
  playerCount: number;
  seed: number;
  sideMode: SideMode;
  /** Enable the Edifice expansion (communal projects). */
  edifice?: boolean;
  /** Enable the Leaders expansion. */
  leaders?: boolean;
  /** Enable the Cities expansion. */
  cities?: boolean;
  /** Enable the Armada expansion. */
  armada?: boolean;
}

/** Bookkeeping for the turn being resolved (Leaders / Cities / Armada only). */
export interface TurnEffects {
  /** Coins each seat must lose at the end of this turn (Cities: Debt for any unpaid). */
  owed: number[];
  /** Armada: the highest Tax each seat raised this turn. */
  taxes: number[];
  /** Armada: Islands to explore at the end of this turn. */
  explorations: { playerIndex: number; level: 1 | 2 | 3 }[];
  /** Leaders (Berenice): seats that gained Coins from the reserve this turn. */
  gained: boolean[];
}

export type EdificeSlotStatus = "project" | "built" | "failed";

export interface EdificeSlot {
  age: Age;
  /** Edifice card name (key into EDIFICES). */
  card: string;
  pawnsTotal: number;
  pawnsLeft: number;
  status: EdificeSlotStatus;
  /** Player indices holding a participation pawn for this project. */
  participants: number[];
}

export interface GameState {
  seed: number;
  playerCount: number;
  age: Age;
  /** 1..6 within an age. */
  turn: number;
  phase: GamePhase;
  players: PlayerState[];
  /** hands[i] = player i's current hand. */
  hands: CardId[][];
  selections: (Selection | null)[];
  discard: CardId[];
  /** Resolved in order; babylon-seventh before halikarnassos. */
  pendingQueue: PendingAction[];
  /** Pre-shuffled at setup so the whole game is a pure function of (seed, actions). */
  ageDecks: { 2: CardId[]; 3: CardId[] };
  /** Edifice projects, one per Age (index 0 = Age I). Absent in a base game. */
  edifices?: EdificeSlot[];
  lastRevealed: RevealedPlay[];
  actionLog: LogEntry[];
  /**
   * While sides are chosen (`choosing-sides`): each seat's pick, null until
   * made. Picks stay here, unseen, until every seat has chosen; meanwhile
   * each player's `side` is a coin flip the AI seats take as their pick.
   */
  sideChoices?: ("A" | "B" | null)[];
  // ── Leaders / Cities / Armada (absent in a game without them) ──
  /** Which of the three are played. Absent = none (the base engine runs unchanged). */
  expansions?: ExpansionFlags;
  /** A simultaneous decision that is not an Age card (see `ExpansionStep`). */
  step?: ExpansionStep;
  /** Mid-game draws (Island reshuffles), `lib/rng` carrier. Never shown to a player. */
  rngState?: number;
  /** Leaders draft: each seat's current draft hand (names; hidden). */
  leaderDraft?: string[][];
  /** Leaders left in the box, shuffled (Roma Night draws from the top). */
  leaderBox?: string[];
  /** Armada: the face-down Island decks by level. */
  islandDecks?: { 1: string[]; 2: string[]; 3: string[] };
  /** Armada: the Islands each seat may keep from now (hidden; null = none). */
  islandOffers?: (string[] | null)[];
  /** Armada: Boarding tokens given this Age. */
  boardings?: { from: number; to: number }[];
  /** The current turn's pending Coin losses, Taxes, explorations. */
  turnEffects?: TurnEffects;
  /** Cities: each seat's Coin loss to settle in the `coin-loss` step. */
  coinLoss?: number[];
}

/** Zeroed Edifice-related PlayerState fields (base games leave these untouched). */
export function emptyEdificeFields(): Pick<
  PlayerState,
  "victoryTokens" | "debtTokens" | "bonusShields" | "bonusProduction"
> {
  return { victoryTokens: [], debtTokens: [], bonusShields: 0, bonusProduction: [] };
}

export const STARTING_COINS = 3;
export const TURNS_PER_AGE = 6;

/**
 * Turns in each Age: 6, one more with Cities and one more with Armada (8 / 9
 * cards a hand). The base game's state carries no `expansions`, so it stays 6.
 */
export function turnsPerAge(state: Pick<GameState, "expansions">): number {
  const x = state.expansions;
  if (!x) return TURNS_PER_AGE;
  return TURNS_PER_AGE + (x.cities ? 1 : 0) + (x.armada ? 1 : 0);
}
export const DISCARD_COIN_VALUE = 3;
export const MILITARY_VICTORY_POINTS: Record<Age, number> = { 1: 1, 2: 3, 3: 5 };
export const MILITARY_DEFEAT_POINTS = -1;

// ── Small helpers ───────────────────────────────────────────────────────────

export function leftOf(playerIndex: number, playerCount: number): number {
  return (playerIndex + 1) % playerCount;
}

export function rightOf(playerIndex: number, playerCount: number): number {
  return (playerIndex - 1 + playerCount) % playerCount;
}

/** Hands pass clockwise (to the left neighbor) in ages 1 & 3, counter-clockwise in age 2. */
export function passDirection(age: Age): "left" | "right" {
  return age === 2 ? "right" : "left";
}
