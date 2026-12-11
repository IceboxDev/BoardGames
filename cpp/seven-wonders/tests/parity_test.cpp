#include <algorithm>
#include <array>
#include <fstream>
#include <vector>

#include "sw/engine.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/setup.hpp"
#include "helpers.hpp"
#include "tinytest.hpp"

using namespace sw;
using tsw::Canon;
using tsw::canonMove;

// Replays every TS-recorded game: asserts the C++ legal set equals TS's at each
// decision and that final totals + winner match. This is the whole engine's
// correctness proof against the validated TS reference.
TEST_CASE("parity: C++ engine == TS engine (legal sets + final scores)") {
  std::ifstream in("tests/fixtures/traces.txt");
  if (!in.good()) {
    std::fprintf(stderr, "  [skipped: run `pnpm tsx scripts/dump-7wonders-parity.ts` first]\n");
    return;
  }
  int games = 0;
  in >> games;
  REQUIRE(games > 0);

  int legalMismatch = 0, orderMismatch = 0, chosenMissing = 0, scoreMismatch = 0, winnerMismatch = 0;
  int badSeed = 0;

  for (int g = 0; g < games; g++) {
    long seed = 0;
    int sideMode = 0, edifice = 0, N = 0, dcount = 0;
    in >> seed >> sideMode >> edifice >> N >> dcount;
    GameState st = createInitialState(uint32_t(seed), SideMode(sideMode), edifice != 0, N);
    bool aborted = false;

    auto decide = [&](int player) -> Move {
      int fplayer = 0, numLegal = 0;
      in >> fplayer >> numLegal;
      std::vector<Canon> tsSet(numLegal);
      for (auto& t : tsSet)
        for (int k = 0; k < 5; k++) in >> t[k];
      Canon chosen{};
      for (int k = 0; k < 5; k++) in >> chosen[k];
      int slot = -1;
      in >> slot;

      MoveBuffer b;
      legalActions(st, player, b);
      std::vector<Canon> mySet;
      mySet.reserve(b.count);
      for (int i = 0; i < b.count; i++) mySet.push_back(canonMove(b.moves[i], st, player));

      // Same moves in the same order (the AIs break ties by engine order).
      if (tsSet != mySet && legalMismatch == 0 && orderMismatch++ == 0) {
        std::fprintf(stderr, "  first order mismatch (seed %ld, n %d, age %d turn %d player %d):\n    ts:", seed, N, st.age, st.turn, player);
        for (auto& t : tsSet) std::fprintf(stderr, " [%d %d %d %d %d]", t[0], t[1], t[2], t[3], t[4]);
        std::fprintf(stderr, "\n    c++:");
        for (auto& t : mySet) std::fprintf(stderr, " [%d %d %d %d %d]", t[0], t[1], t[2], t[3], t[4]);
        std::fprintf(stderr, "\n");
      } else if (tsSet != mySet) {
        orderMismatch++;
      }
      std::vector<Canon> a = tsSet, c = mySet;
      std::sort(a.begin(), a.end());
      std::sort(c.begin(), c.end());
      if (a != c) {
        if (!legalMismatch && !badSeed) badSeed = int(seed);
        legalMismatch++;
      }

      for (int i = 0; i < b.count; i++)
        if (canonMove(b.moves[i], st, player) == chosen &&
            (slot < 0 || b.moves[i].kind == MoveKind::PickDiscard || b.moves[i].card == slot))
          return b.moves[i];
      chosenMissing++;
      if (!badSeed) badSeed = int(seed);
      aborted = true;
      return b.moves[0];  // unreachable path for a correct engine
    };

    // Drive identically to the TS producer.
    while (!isGameOver(st) && !aborted) {
      if (st.phase == Phase::Selecting) {
        for (int i = 0; i < N && !aborted; i++)
          if (!st.hasSelection[i]) applySelection(st, i, decide(i));
        if (!aborted && st.phase == Phase::Revealing) applyReveal(st);
      } else if (st.phase == Phase::Revealing) {
        applyReveal(st);
      } else {
        applyPendingAction(st, activePlayer(st), decide(activePlayer(st)));
      }
    }
    if (aborted) break;

    // Compare final scores.
    GameResult r = scoreFinal(st);
    int total[MAX_N], win = 0;
    for (int i = 0; i < N; i++) {
      in >> total[i];
      if (r.totals[i] != total[i]) {
        scoreMismatch++;
        if (!badSeed) badSeed = int(seed);
      }
    }
    in >> win;
    if (r.winner != win) {
      winnerMismatch++;
      if (!badSeed) badSeed = int(seed);
    }
  }

  CHECK_EQ(legalMismatch, 0);
  CHECK_EQ(orderMismatch, 0);
  CHECK_EQ(chosenMissing, 0);
  CHECK_EQ(scoreMismatch, 0);
  CHECK_EQ(winnerMismatch, 0);
  if (badSeed) std::fprintf(stderr, "  first divergent seed: %d\n", badSeed);
}
