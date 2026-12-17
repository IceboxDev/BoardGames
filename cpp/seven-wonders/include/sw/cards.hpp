// Static card database. Data lives in the generated src/cards.gen.cpp; this header
// declares the shapes + lookup surface. A CardType is a physical card *kind*
// (index in [...CARDS, ...GUILDS] order — order is load-bearing for deck parity).
// nameId is the dedup/chain key: Loom/Glassworks/Press share a nameId across ages.
#pragma once
#include <cstdint>

#include "sw/effect.hpp"
#include "sw/resources.hpp"

namespace sw {

inline constexpr int MAX_EFFECTS = 4;
inline constexpr int MAX_CHAIN = 3;
inline constexpr int MAX_COPIES = 4;
// Compile-time card count (== runtime NUM_CARD_TYPES; asserted in data_test).
inline constexpr int NUM_CARD_TYPES_CT = 80;
inline constexpr int NUM_ALL_CARD_TYPES_CT = 146;

struct Card {
  uint8_t nameId;
  uint8_t age;             // 1..3
  uint8_t color;           // Color
  uint8_t bankCoins;       // cost.coins
  uint8_t resCost[NUM_RESOURCES];
  uint8_t numEffects;
  Effect effects[MAX_EFFECTS];
  uint8_t numChain;
  uint8_t chainFrom[MAX_CHAIN];  // nameIds
  uint8_t numCopies;
  uint8_t copies[MAX_COPIES];    // minPlayers thresholds (copyIndex = array index)
  // Resource keys in the TS cost object's order (the expansion payment solver walks
  // units in that order); expansion cards also carry Armada's printed player count.
  uint8_t numCostOrder = 0;
  uint8_t costOrder[NUM_RESOURCES] = {};
  uint8_t minPlayers = 0;
  bool isGuild() const { return color == Purple; }
};

// Generated (src/cards.gen.cpp).
extern const Card CARD_TYPES[];
// The base game's cards are ids [0, NUM_CARD_TYPES); Cities' Black cards and Armada's
// cards follow ([...CARDS, ...GUILDS, ...CITIES_CARDS, ...ARMADA_CARDS]), one copy each,
// so a base game never sees them (every base loop stops at NUM_CARD_TYPES).
extern const int NUM_CARD_TYPES;
extern const int NUM_ALL_CARD_TYPES;
extern const int CITIES_FIRST, NUM_CITIES_CARDS;
extern const int ARMADA_FIRST, NUM_ARMADA_CARDS;
extern const int NUM_NAMES;      // base names
extern const int NUM_ALL_NAMES;  // with the expansion cards'
extern const char* const NAME_TABLE[];   // nameId -> display name

inline const char* nameOf(int nameId) { return NAME_TABLE[nameId]; }
inline const Card& cardType(int id) { return CARD_TYPES[id]; }

}  // namespace sw
