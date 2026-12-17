// Mason in a Leaders / Cities / Armada game — the TS expansion heuristic
// (packages/core/src/games/7-wonders/ai/heuristic/expansion-eval.ts,
// expansion-choose.ts and the expansion branch of choose.ts) ported move for move.
// architectMove / architectRank hand a game with GameState::xflags set to these
// when the weights carry the expansion block (ArchitectWeights::expansion), as TS
// does (`state.expansions && w.expansion`); a base game never runs a line of it.
// Floating point follows the TS evaluation order and V8's exp, so a decision
// matches the TS one bit for bit (tests/xarchitect_parity_test.cpp).
#pragma once

#include "sw/architect.hpp"
#include "sw/move.hpp"
#include "sw/rules.hpp"
#include "sw/state.hpp"

namespace sw {

// The TS defaults (expansion-weights.ts EXPANSION_WEIGHTS).
extern const ExpansionWeights EXPANSION_WEIGHTS;

// The expansion weights a tuner moves, as log-multipliers of the defaults (x = 0
// is the default), in ExpansionWeights order (islandVP 1..3 last but one).
inline constexpr int EXPANSION_TUNABLES = 23;
extern const char* const EXPANSION_TUNABLE_NAMES[EXPANSION_TUNABLES];
ExpansionWeights expansionWeightsFromLog(const double* x);

// One seat's position, term by term (evaluate.ts with expansionParts).
struct XArchitectEval {
  double vp, liquidity, military, economy, science, chains, specials, edifice, naval, effects, total;
};
XArchitectEval xarchitectEvaluate(const GameState& st, int seat, const ArchitectWeights& w);

// Mason's move (choose.ts heuristicAction → expansionAction) and the ranking it
// makes (`values[i]` for `legal.moves[i]`; a one-move list is returned unscored).
// `w.expansion` must be set and the game must have expansions.
Move xarchitectMove(const GameState& st, int seat, const ArchitectWeights& w);
int xarchitectRank(const GameState& st, int seat, MoveBuffer& legal, double* values, const ArchitectWeights& w);

}  // namespace sw
