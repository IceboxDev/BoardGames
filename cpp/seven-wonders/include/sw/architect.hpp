// Architect — the TS heuristic AI (packages/core/src/games/7-wonders/ai/heuristic/)
// ported move for move, so the search can predict an Architect seat exactly.
// Every legal move is played through the engine (other seats sell their first
// card as stand-ins) and the seat's position after it is scored in
// VP-equivalents, plus hate-draft denial, minus coins fed to neighbours. Ties go
// to the first move in engine order. Floating point follows the TS evaluation
// order (and V8's exp), so a decision matches the TS one bit for bit; the parity
// test (tests/architect_parity_test.cpp) holds it to that.
#pragma once

#include <string>
#include "sw/move.hpp"
#include "sw/rules.hpp"
#include "sw/state.hpp"

namespace sw {

// Mason's tunables for Leaders / Cities / Armada (expansion-weights.ts
// ExpansionWeights, field for field), in VP-equivalents. Read only in a game with
// expansions and only when ArchitectWeights::expansion is set (xarchitect.cpp).
struct ExpansionWeights {
  double buildShare = 0.7;
  double navalTauNow = 0.6, navalTauPerPick = 0.35, navalTauPerAge = 2.5;
  double discountVP = 0.6;
  double freeCardVP = 1.5;
  double growthShare = 0.6;
  double chainRate = 0.12;
  double gainRate = 0.5;
  double buyRate = 0.35;
  double advanceRate = 0.15;
  double fleetStepVP = 1;
  double commercialVP = 0.25;
  double immunityVP = 0.6;
  double owedVP = 0.45;
  double harmShare = 0.5;
  double holdShare = 0.7;
  double discardBuildVP = 2.5;
  double mostTauPerPick = 0.15;
  double islandVP[4] = {0, 2.5, 3.5, 5};  // by level 1..3
  double islandReach = 0.5;
};

struct ArchitectWeights {
  double coinPerVP[4];         // by age 1..3
  double liquidityPerCoin[4];  // by age 1..3
  double liquidityCap;
  double buildRate;
  double stageWeight;
  double impossibleVP;
  double tauNow, tauPerPick, tauPerAge;
  double pSci, sciGreensPerPick;
  double pChain, chainBaseVP;
  double freeBuildVP, seventhVP, discardPickVP;
  double edificeJoinRate;
  double denial[MAX_N + 1];  // by table size
  double feeding, leaderBoost;
  // Plan terms (not in the TS heuristic; neutral defaults leave Architect bit for
  // bit as it was): the expected-war term scaled, and every civilian (blue) VP
  // counted (1 + civilianBoost) times.
  double militaryScale = 1;
  double civilianBoost = 0;
  // Guild VP counted (1 + guildBoost) times: a guild's points grow with the
  // neighbours' cities (and Shipowners with my own purples), which the current
  // score does not see.
  double guildBoost = 0;
  // Leaders / Cities / Armada (weights.ts `expansion`): off = the base features
  // only (the TS stand-in, not ported); on = expansion-eval.ts / expansion-choose.ts
  // (xarchitect.cpp) in a game with expansions. Never read in a base game.
  bool expansion = false;
  ExpansionWeights x{};
};

// The TS defaults (weights.ts WEIGHTS).
extern const ArchitectWeights ARCHITECT_WEIGHTS;

// The weights a tuner moves, as log-multipliers of the defaults (x = 0 is the
// default; one shared multiplier for every table size's denial share).
inline constexpr int ARCHITECT_TUNABLES = 24;
extern const char* const ARCHITECT_TUNABLE_NAMES[ARCHITECT_TUNABLES];
ArchitectWeights architectWeightsFromLog(const double* x);

// Architect that commits to science: the science terms tripled.
const ArchitectWeights& scienceArchitectWeights();

// Named self-plans for Strategist's own seat (strategist.hpp `self`, `plans`):
// arch (Architect itself), sci (science terms x2), sci3 (x3, = scienceArchitect),
// mil (expected wars x2.5), civ (civilian VP x1.75), deny (hate-draft x3),
// wonder (stage weight x3, free-build/seventh specials x2), tuned3..tuned7 (the
// CMA-ES-tuned Architect per table size, tuned.hpp). Null for an unknown name.
const ArchitectWeights* namedPlan(const std::string& name);
extern const char* const PLAN_NAMES[];
extern const int NUM_PLANS;

// One seat's position, term by term (evaluate.ts Evaluation).
struct ArchitectEval {
  double vp, liquidity, military, economy, science, chains, specials, edifice, total;
};

ArchitectEval architectEvaluate(const GameState& st, int seat,
                                const ArchitectWeights& w = ARCHITECT_WEIGHTS);

// The state right after `seat` plays `m` (project.ts projectPlay). False when the
// phase can't take a move.
bool architectProject(const GameState& st, int seat, const Move& m, GameState& out);

// Architect's move for `seat` (choose.ts heuristicAction). The seat must have a
// legal move (selecting and not yet selected, or at the head of the pending queue).
Move architectMove(const GameState& st, int seat, const ArchitectWeights& w = ARCHITECT_WEIGHTS);

// Every legal move with Architect's value for it (`values[i]` for `legal.moves[i]`,
// -inf when it can't be projected); returns the index Architect would pick, -1
// when there is no move. A one-move list is returned unscored (value 0).
int architectRank(const GameState& st, int seat, MoveBuffer& legal, double* values,
                  const ArchitectWeights& w = ARCHITECT_WEIGHTS);

}  // namespace sw
