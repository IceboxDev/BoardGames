#include <cmath>

#include "sw/architect.hpp"
#include "sw/engine.hpp"
#include "sw/infoset.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/setup.hpp"
#include "sw/strategist.hpp"
#include "tinytest.hpp"

using namespace sw;

// Against Architects, once the endgame search runs its prediction is exact: the
// game ends with the win flag and margin it promised for its first move there.
TEST_CASE("endgame: the exact search's predicted ending is the real ending (3-5 seats)") {
  int solved = 0, wrong = 0;
  for (int g = 0; g < 12; g++) {
    int n = 3 + g % 3;
    GameState st = createInitialState(5100u + g, SideMode::Random, g % 2 == 1, n);
    History hist;
    for (int i = 1; i < n; i++) hist.architect[i] = true;
    StrategistConfig cfg;
    cfg.iterations = 30;  // the tree only covers what the endgame doesn't
    cfg.worlds = 8;
    cfg.endgameTurns = 3;
    std::vector<RootStat> root;
    cfg.root = &root;
    bool predicted = false;
    double promise = 0;
    while (!isGameOver(st)) {
      if (st.phase == Phase::Selecting) {
        Move p[MAX_N];
        for (int i = 0; i < n; i++) {
          if (i == 0) {
            p[i] = strategistMove(st, 0, cfg, hist);
            if (!predicted && st.age == 3 && root.size() == 1 && root[0].visits > 0) {
              predicted = true;
              promise = root[0].value;
            }
          } else {
            p[i] = architectMove(st, i);
          }
        }
        for (int i = 0; i < n; i++) applySelection(st, i, p[i]);
        recordReveal(hist, st);
        applyReveal(st);
      } else {
        int ap = activePlayer(st);
        Move m = ap == 0 ? strategistMove(st, 0, cfg, hist) : architectMove(st, ap);
        recordPending(hist, st, ap, m);
        applyPendingAction(st, ap, m);
      }
    }
    if (!predicted) {
      std::fprintf(stderr, "  game %d (n %d): endgame never ran\n", g, n);
      continue;
    }
    solved++;
    GameResult r = scoreFinal(st);
    int best = -1000;
    for (int i = 1; i < n; i++) best = std::max(best, r.totals[i]);
    double actual = (r.winner == 0 ? 1.0 : 0.0) + 0.001 * (r.totals[0] - best);
    if (std::abs(actual - promise) > 1e-9) {
      if (wrong++ == 0)
        std::fprintf(stderr, "  game %d n %d: promised %.3f, got %.3f\n", g, n, promise, actual);
    }
  }
  std::fprintf(stderr, "  endgame: %d games solved exactly, %d endings differ from the promise\n", solved, wrong);
  CHECK(solved >= 10);
  CHECK_EQ(wrong, 0);
}

// With every other seat a known Architect, modelling unknown seats as a style mix
// changes nothing: there are no unknown seats.
TEST_CASE("oppModel: no effect when every other seat is a known Architect") {
  int decisions = 0, differ = 0;
  for (int g = 0; g < 3; g++) {
    int n = 3 + g;
    GameState st = createInitialState(7300u + g, SideMode::Random, false, n);
    History hist;
    for (int i = 1; i < n; i++) hist.architect[i] = true;
    StrategistConfig a;
    a.iterations = 40;
    a.worlds = 8;
    StrategistConfig b = a;
    b.oppModel = 1;
    while (!isGameOver(st)) {
      if (st.phase == Phase::Selecting) {
        Move p[MAX_N];
        for (int i = 0; i < n; i++) {
          if (i == 0) {
            Move ma = strategistMove(st, 0, a, hist), mb = strategistMove(st, 0, b, hist);
            decisions++;
            differ += !(ma == mb);
            p[i] = ma;
          } else {
            p[i] = architectMove(st, i);
          }
        }
        for (int i = 0; i < n; i++) applySelection(st, i, p[i]);
        recordReveal(hist, st);
        applyReveal(st);
      } else {
        int ap = activePlayer(st);
        Move m = ap == 0 ? strategistMove(st, 0, a, hist) : architectMove(st, ap);
        recordPending(hist, st, ap, m);
        applyPendingAction(st, ap, m);
      }
    }
  }
  CHECK(decisions > 40);
  CHECK_EQ(differ, 0);
}

// Seats playing as members of the family are recognised from their picks.
TEST_CASE("oppModel: the posterior finds which family member each seat plays") {
  int seats = 0, right = 0;
  for (int g = 0; g < 6; g++) {
    int n = 3 + g % 2;
    const int truth[4] = {-1, 1, 2 + g % 6, 0};  // seat 1 science-heavy, seat 2 a variant, seat 3 plain
    GameState st = createInitialState(8800u + g, SideMode::Random, false, n);
    History hist;  // no seat is flagged Architect: all are inferred
    Rng rng(9u + g);
    while (!isGameOver(st)) {
      if (st.phase == Phase::Selecting) {
        Move p[MAX_N];
        for (int i = 0; i < n; i++) p[i] = i == 0 ? architectMove(st, 0) : opponentModelMove(st, i, truth[i], rng);
        for (int i = 0; i < n; i++) applySelection(st, i, p[i]);
        recordReveal(hist, st);
        applyReveal(st);
      } else {
        int ap = activePlayer(st);
        Move m = ap == 0 ? architectMove(st, 0) : opponentModelMove(st, ap, truth[ap], rng);
        recordPending(hist, st, ap, m);
        applyPendingAction(st, ap, m);
      }
    }
    auto post = opponentPosterior(st, 0, hist);
    for (int i = 1; i < n; i++) {
      int best = 0;
      for (int m = 1; m < int(post[i].size()); m++)
        if (post[i][m] > post[i][best]) best = m;
      seats++;
      right += best == truth[i];
      std::fprintf(stderr, "  game %d seat %d: truth %d, most likely %d (%.2f, truth %.2f)\n", g, i, truth[i], best,
                   post[i][best], post[i][truth[i]]);
    }
  }
  std::fprintf(stderr, "  posterior: %d of %d seats identified\n", right, seats);
  CHECK(right * 4 >= seats * 3);
}
