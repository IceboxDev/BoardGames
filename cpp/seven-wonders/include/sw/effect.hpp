// Compact POD effect, shared by cards and wonder stages. Mirrors the TS
// CardEffect union (13 kinds) plus the 5 special wonder-stage kinds.
#pragma once
#include <cstdint>

namespace sw {

enum class EffectKind : uint8_t {
  Production,       // resMask (multi-bit => choose one), count (single-resource multi-output)
  Points,           // amount
  Shields,          // amount
  Science,          // science symbol
  Coins,            // amount (instant, at play)
  CoinsPerCard,     // amount * count(color) over scopes  (instant)
  CoinsPerStage,    // amount * stagesBuilt over scopes    (instant)
  PointsPerCard,    // amount * count(color) over scopes   (end-game)
  PointsPerStage,   // amount * stagesBuilt over scopes     (end-game)
  PointsIfWonderComplete,  // amount iff every stage of own wonder side is built (Decorators)
  TradeDiscount,    // tradeRaw + neighbors
  ScienceWildcard,  // any one symbol, resolved at scoring
  // Wonder-stage-only:
  PlayDiscarded,    // Halikarnassos
  FreeFirstOfColor,  // Olympia A: first card of each colour free
  FreeFirstOfAge,    // Olympia B: first card of each age free
  FreeLastOfAge,     // Olympia B: last card of each age free
  PlaySeventhCard,   // Babylon B
  // ── Leaders / Cities / Armada (expansions/types.ts ExpansionEffect; base code ignores
  // them). Fields: amount, color, count, resMask as named; `arg` / `arg2` per kind below.
  VictoryToken,            // amount = value (0 = the current Age's)
  ScienceExtraMost,
  BuildFromDiscard,        // arg: 0 any, 1 age-cards
  PointsPerVictoryToken,   // amount; arg = tokenValue (0 = any)
  CoinsPerVictoryToken,    // amount
  GainCoins,               // amount; arg: 0 others, 1 neighbours
  OthersLoseCoins,         // amount; arg 1 = the current Age
  OthersLoseCoinsPer,      // amount; arg: 0 victory-token, 1 wonder-stage
  Diplomacy,
  NeighborsDebt,           // amount
  CopyNeighborScience,
  WonderResourceDiscount,  // amount
  NeighborTradeDiscount,   // amount; arg: 0 left, 1 right
  ExtraOwnResource,
  ProduceMissingResource,
  WonderStagesNoResources,
  CoinsPerDefeatToken,     // amount
  PointsPerBlackCard,      // amount
  CoinsPerBlackCard,       // amount
  DiscardOwnDefeats,
  FreeColor,               // color
  FreeColorOncePerAge,     // color
  FreeLeaders,
  LeaderDiscount,          // amount = self; arg = neighbours
  BuyFromReserve,          // amount = price
  CoinsOn,                 // amount; arg = trigger (CoinTrigger); arg2 = othersLose
  ResourceDiscount,        // amount; color = target colour (TARGET_WONDER = wonder stages)
  PointsPerStageBuilt,     // amount
  PointsPerColorSet,       // amount; arg = colour mask
  PointsPerScienceSet,     // amount
  PointsPerCoins,          // amount; arg = per
  ExtraCoinOnGain,         // amount
  CoinPerNeighborPurchase, // amount
  DefeatsToWinner,
  OthersDiscardVictory,
  ScienceReplace,
  PointsIfNoDefeats,       // amount
  PointsIfOnlyLeader,      // amount
  PointsPerVictoryPair,
  PointsIfMostCoins,       // amount
  PointsIfMostColor,       // amount; color
  DrawLeaders,             // amount
  RecruitExtraLeader,
  EntombLeader,
  NavalStrength,           // amount
  AdvanceFleet,            // arg = fleet (FLEET_ANY = any)
  AdvanceFleets,           // count
  Pirates,
  DrawIsland,              // arg = level
  BuyFromFar,              // amount = price; count = perTurn; arg: 0 left, 1 right
  Boarding,                // arg: 0 left, 1 right
  PointsPerCommercialLevel,  // amount
  IslandProduction,        // resMask
  TaxImmunity,
  WonderAdvancesAnyFleet,
  NavalConstructionDiscount,
  CoinPerFleetAdvance,     // amount
  NavalOptOut,
  PointsPerIsland,         // amount
  PointsPerChosenColor,    // amount
};

// CoinsOn triggers (expansions/types.ts CoinTrigger).
enum CoinTrigger : uint8_t { OnVictoryToken = 0, OnYellowBuild, OnChainBuild, OnBlackBuild, OnWonderStage };
inline constexpr uint8_t TARGET_WONDER = 8;  // ResourceDiscount.color for wonder stages
inline constexpr uint8_t FLEET_ANY = 4;      // AdvanceFleet.arg for a Fleet of the player's choice

struct Effect {
  EffectKind kind = EffectKind::Points;
  uint8_t resMask = 0;    // Production: resource bitmask
  uint8_t count = 1;      // Production: fixed multi-output (single-resource only)
  uint8_t science = 0;    // Science: symbol index
  uint8_t color = 0;      // CoinsPerCard / PointsPerCard: target color
  uint8_t scopes = 0;     // SELF|LEFT|RIGHT for per-card/stage counting
  uint8_t tradeRaw = 0;   // TradeDiscount: 1 = raw, 0 = manufactured
  uint8_t neighbors = 0;  // TradeDiscount: bit0 = left, bit1 = right
  int16_t amount = 0;     // Points/Shields/Coins/per-X amount
  uint8_t arg = 0;        // expansion kinds (see the enum)
  int8_t arg2 = 0;        // expansion kinds (see the enum)
};

}  // namespace sw
