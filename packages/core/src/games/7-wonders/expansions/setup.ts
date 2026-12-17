/**
 * The deal of a Leaders / Cities / Armada game: the base setup with the expansion
 * boards in the Wonder pool, each Age deck grown by n Black (Cities) and n Armada
 * cards (8 or 9 a hand), Leaders dealt for the draft, Islands and Shipyards.
 * Only reached with a flag on, so a base game's draws are untouched.
 */
import { createRng, rngStateFromSeed, shuffle } from "../../../lib/rng";
import { buildAgeDeck } from "../deck";
import { chooseEdifices, participationPawnCount } from "../edifice";
import type {
  Age,
  AnyWonderId,
  CardId,
  ExpansionFlags,
  GameState,
  PlayerState,
  SevenWondersConfig,
} from "../types";
import { emptyEdificeFields, makeCardId, STARTING_COINS, turnsPerAge, WONDER_IDS } from "../types";
import { ARMADA_CARDS, ISLANDS, SHIPYARDS } from "./armada";
import { emptyFleets } from "./armada-engine";
import { CITIES_CARDS } from "./cities";
import { LEADERS } from "./leaders";
import { DRAFT_SIZE } from "./leaders-engine";
import { EXPANSION_WONDERS } from "./wonders";

/** Leaders start with 6 Coins. */
export const LEADERS_STARTING_COINS = 6;

/** The flags of a config, or null when none is on (the base game). */
export function expansionFlags(
  config: Pick<SevenWondersConfig, "leaders" | "cities" | "armada">,
): ExpansionFlags | null {
  const flags = { leaders: !!config.leaders, cities: !!config.cities, armada: !!config.armada };
  return flags.leaders || flags.cities || flags.armada ? flags : null;
}

/** Seed of the mid-game stream (Island reshuffles), apart from the deal's. */
const MID_GAME_SALT = 0x5eed_a11d;

export function createExpansionState(config: SevenWondersConfig, flags: ExpansionFlags): GameState {
  const { playerCount: n, seed, sideMode } = config;
  if (n < 3 || n > 7) throw new Error(`7 Wonders supports 3-7 players, got ${n}`);
  const rand = createRng(seed);

  const pool: AnyWonderId[] = [
    ...WONDER_IDS,
    ...EXPANSION_WONDERS.filter((w) => flags[w.expansion]).map((w) => w.id),
  ];
  const wonders = shuffle(pool, rand)
    .slice(0, n)
    .map((wonderId) => ({
      wonderId,
      side:
        sideMode === "random" || sideMode === "choose"
          ? ((rand() < 0.5 ? "A" : "B") as "A" | "B")
          : sideMode,
    }));

  const deckFor = (age: Age): CardId[] => {
    const ids = buildAgeDeck(age, n, rand);
    if (flags.cities) {
      const black = CITIES_CARDS.filter((c) => c.age === age);
      ids.push(
        ...shuffle(black, rand)
          .slice(0, n)
          .map((c) => makeCardId(c.name, age, 0)),
      );
    }
    if (flags.armada) {
      const ships = ARMADA_CARDS.filter((c) => c.age === age && (c.minPlayers ?? 3) <= n);
      ids.push(
        ...shuffle(ships, rand)
          .slice(0, n)
          .map((c) => makeCardId(c.name, age, 0)),
      );
    }
    return shuffle(ids, rand);
  };
  const decks = { 1: deckFor(1), 2: deckFor(2), 3: deckFor(3) };

  const edifices = config.edifice
    ? chooseEdifices(rand).map((card, i) => {
        const pawns = participationPawnCount(n);
        return {
          age: (i + 1) as Age,
          card,
          pawnsTotal: pawns,
          pawnsLeft: pawns,
          status: "project" as const,
          participants: [] as number[],
        };
      })
    : undefined;

  const leaderPool = flags.leaders
    ? shuffle(
        LEADERS.filter((l) => l.deck !== "cities" || flags.cities).map((l) => l.name),
        rand,
      )
    : [];
  const leaderDraft = flags.leaders
    ? wonders.map((_, i) => leaderPool.slice(i * DRAFT_SIZE, (i + 1) * DRAFT_SIZE))
    : undefined;
  const shipyards = flags.armada
    ? shuffle(
        SHIPYARDS.map((s) => s.id),
        rand,
      ).slice(0, n)
    : [];
  const islandDecks = flags.armada
    ? {
        1: shuffle(
          ISLANDS.filter((i) => i.level === 1).map((i) => i.name),
          rand,
        ),
        2: shuffle(
          ISLANDS.filter((i) => i.level === 2).map((i) => i.name),
          rand,
        ),
        3: shuffle(
          ISLANDS.filter((i) => i.level === 3).map((i) => i.name),
          rand,
        ),
      }
    : undefined;

  const players: PlayerState[] = wonders.map(({ wonderId, side }, i) => ({
    wonderId,
    side,
    stagesBuilt: 0,
    coins: flags.leaders ? LEADERS_STARTING_COINS : STARTING_COINS,
    tableau: [],
    militaryTokens: [],
    ...emptyEdificeFields(),
    stageOrder: [],
    ...(flags.leaders && { leaders: [], leaderHand: [], entombed: [] }),
    ...(flags.cities && { diplomacy: 0, debt: 0 }),
    ...(flags.armada && {
      shipyard: shipyards[i],
      fleets: emptyFleets(),
      islands: [],
      navalTokens: [],
    }),
  }));

  const size = turnsPerAge({ expansions: flags }) + 1;
  const hands = players.map((_, i) => decks[1].slice(i * size, (i + 1) * size));

  return {
    seed,
    playerCount: n,
    age: 1,
    turn: flags.leaders ? 0 : 1,
    phase: sideMode === "choose" ? "choosing-sides" : "selecting",
    players,
    hands,
    selections: players.map(() => null),
    discard: [],
    pendingQueue: [],
    ageDecks: { 2: decks[2], 3: decks[3] },
    edifices,
    lastRevealed: [],
    actionLog: [{ type: "age-start", age: 1 }],
    ...(sideMode === "choose" && { sideChoices: players.map(() => null) }),
    expansions: flags,
    rngState: rngStateFromSeed(seed ^ MID_GAME_SALT),
    ...(flags.leaders && {
      step: "draft" as const,
      leaderDraft,
      leaderBox: leaderPool.slice(n * DRAFT_SIZE),
    }),
    ...(islandDecks && { islandDecks, islandOffers: players.map(() => null), boardings: [] }),
  };
}
