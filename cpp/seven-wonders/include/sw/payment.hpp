// Resource/trade payment solver — port of payment.ts. Returns the Pareto-minimal
// frontier of {coins-to-left, coins-to-right} splits that pay a cost, or none.
#pragma once
#include <cstdint>

#include "sw/state.hpp"

namespace sw {

struct Split {
  uint8_t left = 0;
  uint8_t right = 0;
};

inline constexpr int MAX_SPLITS = 32;
inline constexpr int PAY_MAX_POOL = 64;  // max production entries per pool

// A seat's own production (resource masks; multi-bit = choose one), and the part
// of it neighbours may buy (initial resource + brown/grey cards). Each returns the
// entry count written to `out` (sized PAY_MAX_POOL).
int collectOwn(const GameState& st, int pi, uint8_t* out);
int collectTradeable(const GameState& st, int pi, uint8_t* out);

struct PayResult {
  bool affordable = false;
  int count = 0;
  Split splits[MAX_SPLITS];
};

// Pareto frontier of coin splits to pay (bankCoins + resCost). resCost is a
// 7-entry per-resource count array. Splits are sorted by (total, left).
// `coinsOverride` >= 0 prices as if the player held that many coins.
PayResult solvePayments(const GameState& st, int player, const uint8_t* resCost, int bankCoins,
                        int coinsOverride = -1);

// 1 if `buyer` has a matching trade-discount toward `side` (0=left,1=right), else 2.
int getTradeCost(const GameState& st, int buyer, int side, int resource);

}  // namespace sw
