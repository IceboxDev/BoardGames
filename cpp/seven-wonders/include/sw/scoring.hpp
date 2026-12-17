// Final scoring — port of scoring.ts. 7 base categories + edifice, science
// wildcard optimization, Decorators (wonder-complete bonus), and winner/tiebreak.
#pragma once
#include "sw/state.hpp"

namespace sw {

struct ScoreBreakdown {
  int military = 0;
  int coins = 0;
  int wonder = 0;
  int civilian = 0;
  int commercial = 0;
  int guilds = 0;
  int science = 0;
  int edifice = 0;
  int total = 0;
  // Leaders / Cities / Armada (0 without them; already in total)
  int leaders = 0, black = 0, debt = 0, fleet = 0, naval = 0, islands = 0;
};

struct GameResult {
  ScoreBreakdown breakdowns[MAX_N];
  int totals[MAX_N];
  int winner;
};

// n^2 per symbol + 7 per complete set of 3; wildcards brute-forced for the max.
int scoreScience(const int counts[3], int wildcards);

GameResult scoreFinal(const GameState& st);

// One seat's breakdown (what scoreFinal computes for every seat).
ScoreBreakdown scoreSeat(const GameState& st, int seat);

// Science symbols (gear, compass, tablet) and wildcards on a board: tableau + built stages.
void scienceProfile(const PlayerState& p, int counts[3], int& wild);

}  // namespace sw
