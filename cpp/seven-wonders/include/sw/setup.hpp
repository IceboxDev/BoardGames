// Deterministic game setup. Consumes the RNG in the exact order of the TS
// createInitialState so a seed deals a byte-identical game (validated by parity).
#pragma once
#include "sw/state.hpp"

namespace sw {

enum class SideMode : uint8_t { A = 0, B = 1, Random = 2 };

// `xflags` (X_LEADERS | X_CITIES | X_ARMADA) deals a Leaders / Cities / Armada game
// (expansions/setup.ts); 0 is the base game, untouched.
GameState createInitialState(uint32_t seed, SideMode sideMode = SideMode::Random,
                             bool edifice = false, int n = 5, uint8_t xflags = 0);

// The base deck of an Age (deck.ts buildAgeDeck), shared with the expansion deal.
struct Rng;
int buildAgeDeck(int age, int N, uint8_t* out, Rng& rng);

}  // namespace sw
