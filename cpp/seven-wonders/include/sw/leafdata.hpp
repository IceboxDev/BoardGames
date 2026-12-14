// Leaf data: the positions a hybrid search asks its value net about, labelled
// with the number the net stands in for.
//
// A hybrid search (StrategistConfig.netHybrid) plays a new tree leaf's Age out
// with every seat as Architect and then asks the net about the position at the
// start of the next Age. Without a net it would instead play that position out
// (every seat Architect, fast weights) and score it. So a net is only ever
// right or wrong about one thing: the reward of that play-out, from that kind
// of position. `leafGroup` builds exactly those positions for one decision —
// one per candidate move — and labels each with `rolloutReward`.
//
// The label comes from the true state. Given what the searching seat knows,
// the true hidden cards are a draw from the same posterior the search samples
// its worlds from (inferbench: the live sampler matches the exact posterior),
// so a true-state play-out is an unbiased sample of the leaf's value.
#pragma once
#include <cstdint>
#include <vector>

#include "sw/move.hpp"
#include "sw/state.hpp"
#include "sw/strategist.hpp"

namespace sw {

struct Leaf {
  GameState state;   // the start of the next Age, after this candidate
  Move move;         // the candidate
  int rank = 0;      // its place in Architect's order (0 = Architect's own pick)
  double win = 0;    // the label play-out: won (0/1)
  int margin = 0;    // ... and my score minus the best other
  double reward = 0; // win + cfg.marginWeight * margin
};

// `seat`'s decision at `st` (Selecting, Age I or II, `seat` yet to select):
// up to `maxCands` candidates, Architect's best split per card use, best first.
// Each is played with every other seat answering as Architect, the Age finished
// with every seat as Architect, and the leaf labelled by rolloutReward(cfg).
// Returns false (no leaves) when the decision isn't one a hybrid leaf covers.
bool leafGroup(const GameState& st, int seat, const StrategistConfig& cfg, int maxCands, std::vector<Leaf>& out);

// Plays every seat as Architect until the Age changes or the game ends.
void finishAgeAsArchitect(GameState& st);

// Format-2 valdata columns after the features in a leaf file.
inline constexpr int LEAF_COLS = 7;  // win, margin, game, group, decision Age, Architect rank, table size

}  // namespace sw
