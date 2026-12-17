// Static data of the Leaders / Cities / Armada expansions (2nd edition). Generated
// into src/xdata.gen.cpp from packages/core/src/games/7-wonders/expansions/*.ts;
// the Black and Armada Age cards live in CARD_TYPES (cards.hpp), the five boards
// in WONDERS (wonders.hpp).
#pragma once
#include <cstdint>

#include "sw/effect.hpp"
#include "sw/resources.hpp"

namespace sw {

// A cost with its resource keys in the TS object's order (the expansion solver
// walks units in key order, and discounts / additions keep it). A key may hold 0
// after a discount, as in TS.
struct XCost {
  int16_t coins = 0;
  uint8_t n = 0;                   // keys
  uint8_t res[NUM_RESOURCES] = {};  // resource of each key
  uint8_t cnt[NUM_RESOURCES] = {};  // its count
};

// The four Armada naval tracks, in FLEETS order.
enum Fleet : uint8_t { FRed = 0, FYellow, FBlue, FGreen };
inline constexpr int NUM_FLEETS = 4;
inline constexpr int LAST_SPACE = 6;

// Fleet of an Age card colour (-1: none).
inline constexpr int fleetOfColor(int color) {
  return color == Red ? FRed : color == Yellow ? FYellow : color == Blue ? FBlue : color == Green ? FGreen : -1;
}

inline constexpr int MAX_LEADER_EFFECTS = 2;
inline constexpr int NUM_LEADERS = 55;
enum LeaderDeck : uint8_t { DeckStandard = 0, DeckExpert, DeckCities };

struct Leader {
  int8_t cost;  // Coins; -1 = the current Age
  uint8_t deck;
  uint8_t numEffects;
  Effect effects[MAX_LEADER_EFFECTS];
};

inline constexpr int NUM_ISLANDS = 27;
inline constexpr int ISLANDS_PER_LEVEL = 9;
struct Island {
  uint8_t level;  // 1..3
  uint8_t numEffects;
  Effect effects[2];
};

inline constexpr int NUM_SHIPYARDS = 7;
struct Shipyard {
  uint8_t id;          // 1..7
  uint8_t wonderTrack; // Fleet
  XCost steps[NUM_FLEETS][LAST_SPACE];  // cost of steps 1..6 (index = space - 1)
};

struct TrackSpace {
  uint8_t navalStrength = 0;
  uint8_t commercialLevel = 0;
  uint8_t coins = 0;
  uint8_t tax = 0;
  uint8_t points = 0;
  uint8_t island = 0;  // level explored on arrival (0: none)
};

// Generated (src/xdata.gen.cpp).
extern const Leader LEADERS[];
extern const char* const LEADER_NAMES[];
extern const Island ISLANDS[];
extern const char* const ISLAND_NAMES[];
extern const Shipyard SHIPYARDS[];
extern const TrackSpace TRACK_SPACES[NUM_FLEETS][LAST_SPACE + 1];

// Naval tokens by Age (first, second, last).
inline constexpr int NAVAL_FIRST[4] = {0, 3, 5, 7};
inline constexpr int NAVAL_SECOND[4] = {0, 1, 3, 5};
inline constexpr int NAVAL_LAST[4] = {0, -1, -2, -3};

inline constexpr int LEADERS_STARTING_COINS = 6;
inline constexpr int DRAFT_SIZE = 4;
inline constexpr uint32_t MID_GAME_SALT = 0x5eeda11du;
inline constexpr int ARMADA_PURPLE_CAP = 10;

}  // namespace sw
