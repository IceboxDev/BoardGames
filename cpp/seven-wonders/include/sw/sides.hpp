// Wonder side choice (A / B). Sides are picked before any card is seen: a seat
// knows every wonder at the table, the player count and the Edifice projects,
// never a hand or a deck. Picks are simultaneous and hidden.
//
//   architectSide — Architect's pick: an offline table of what side B is worth
//                   over side A for this wonder, table size and Edifice setting,
//                   measured by paired all-Architect self-play (`sw7 sidetable`).
//                   With no entry (both deltas 0) the seat keeps its dealt side.
//   chooseSide    — Strategist's pick for one actual table: K fresh deals (the
//                   real decks are never read), each played out twice with every
//                   seat as Architect, once per side of mine, on the same deal;
//                   the side with the higher paired mean reward wins.
#pragma once
#include <string>

#include "sw/architect.hpp"
#include "sw/state.hpp"

namespace sw {

struct SideEntry {
  float dWin = 0;     // win rate with side B minus with side A
  float dMargin = 0;  // mean (my score - best other) with B minus with A
};

// [n][edifice][wonderId]; n = 3..7 used.
extern SideEntry SIDE_TABLE[MAX_N + 1][2][NUM_WONDERS];

// Load / write the table as text: lines "n edifice wonder dWin dMargin".
bool loadSideTable(const std::string& path);

// The side the table prefers for this wonder at this table; `dealt` when the
// table has no opinion.
int tableSide(int n, bool edifice, int wonderId, int dealt);
int architectSide(const GameState& st, int seat);

struct SideConfig {
  int maxWorlds = 512;
  int minWorlds = 32;
  double budgetMs = 4000;
  double stopZ = 3;  // stop once |mean delta| > stopZ standard errors (after minWorlds)
  double marginWeight = 0.002;
  int threads = 1;
  uint32_t seed = 1;
  const ArchitectWeights* self = nullptr;  // my weights in the play-outs (null = Architect)
};

struct SideChoice {
  int side = 0;
  double delta = 0;  // mean reward(B) - reward(A)
  double se = 0;
  int worlds = 0;
  double ms = 0;
};

// `pub` supplies the public setup only: n, every seat's wonder, Edifice projects.
// Other seats are predicted to pick `architectSide`.
SideChoice chooseSide(const GameState& pub, int seat, const SideConfig& cfg);

// Play a game to the end with every seat as Architect (seat `me` with `self`
// weights when given); returns the final state.
GameState playArchitectGame(GameState st, int me = -1, const ArchitectWeights* self = nullptr);

}  // namespace sw
