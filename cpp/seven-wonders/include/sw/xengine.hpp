// Leaders / Cities / Armada — a port of packages/core/src/games/7-wonders/expansions/
// (engine.ts, legal.ts, payment.ts, effects.ts, *-engine.ts, scoring.ts, setup.ts).
// The base entry points (legalActions, applyReveal, applyPendingAction, scoreFinal,
// createInitialState) hand a game with GameState::xflags set to these, so a base
// game never runs a line of them. Rules: LEADERS.md / CITIES.md / ARMADA.md there.
#pragma once
#include <cstdint>
#include <vector>

#include "sw/move.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/state.hpp"
#include "sw/xdata.hpp"

namespace sw {

// Turns in each Age: 6, +1 with Cities, +1 with Armada (base games: 6).
inline int turnsPerAge(const GameState& st) {
  return TURNS_PER_AGE + ((st.xflags & X_CITIES) ? 1 : 0) + ((st.xflags & X_ARMADA) ? 1 : 0);
}

void xLegalActions(const GameState& st, int player, MoveBuffer& out);
void xApplyReveal(GameState& st);
void xApplyPending(GameState& st, int player, const Move& m);
GameResult xScoreFinal(const GameState& st);

// The expansion deal (setup.ts createExpansionState); called by createInitialState.
GameState xCreateInitialState(uint32_t seed, int sideMode, bool edifice, int n, uint8_t xflags);

// What recruiting a Leader costs a seat now (leaders-engine.ts recruitCost).
int recruitCost(const GameState& st, int seat, int leader);

// Read-only board queries (board.ts / payment.ts), for the learned policy's features
// (xpolicy.cpp). `out` takes up to `cap` resource masks; the count written is returned.
int xShieldsOf(const PlayerState& p);
int xNavalStrengthOf(const PlayerState& p);
int xCommercialLevelOf(const PlayerState& p);
int xCountCardColor(const PlayerState& p, int color);
int xOwnMasks(const PlayerState& p, uint8_t* out, int cap);
int xTradeableMasks(const PlayerState& p, uint8_t* out, int cap);
// Plain science symbols (gear, compass, tablet) and wildcards among every effect in play.
void xScienceCounts(const PlayerState& p, int sci[3], int& wild);

// Base helpers the expansion turn flow shares (engine.cpp / scoring.cpp).
void edificeConstruct(EdSlot& ed, PlayerState* players);
void edificeEndOfAge(GameState& st);
int edificeScore(const GameState& st, int seat);

// For the expansion Mason (xarchitect.cpp), the engine's own pieces:
// a hash of everything `seat`'s prices depend on (its payment entries and limits)…
void xPayKey(const GameState& st, int seat, uint64_t out[2]);
// …the fewest Coins its resources cost from others / the reserve, Coins in hand
// ignored (-1: no one makes them; the cost's own bank Coins not included)…
int xTradeCoins(const GameState& st, int seat, const XCost& cost);
// …the best science score with `extraWildcards` more wildcards (scoring.ts bestScience)…
int xBestScience(const GameState& st, int seat, int extraWildcards);
// …and payment.ts discounted / the costs as the solver reads them.
std::vector<XCost> xDiscounted(const XCost& cost, int k);
XCost xCostOfCard(const Card& c);
XCost xCostOfStage(const Stage& s);

}  // namespace sw
