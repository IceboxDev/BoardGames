// Leaf data (leafdata.hpp): the label is exactly the no-net search's own
// play-out, a group's leaves sit at the next Age's start in Architect's order,
// and nothing outside Ages I-II becomes a leaf.
#include <cstring>

#include "sw/architect.hpp"
#include "sw/engine.hpp"
#include "sw/leafdata.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/setup.hpp"
#include "sw/strategist.hpp"
#include "tinytest.hpp"

using namespace sw;

namespace {

StrategistConfig liveRollout() {
  StrategistConfig cfg;
  cfg.fastLater = true;
  cfg.fastLevel = 1;
  return cfg;
}

// Plays every seat as Architect, with the weights the search's rollout uses at
// each Age (rolloutWeightsAt), independently of rolloutReward's code path.
GameResult manualRollout(GameState g, int me, int searchAge, const StrategistConfig& cfg) {
  auto mv = [&](const GameState& s, int seat) {
    return architectMove(s, seat, rolloutWeightsAt(seat, me, cfg.self, s.age, cfg.fastLater, cfg.fastLevel, searchAge));
  };
  while (!isGameOver(g)) {
    if (g.phase == Phase::Selecting) {
      Move p[MAX_N];
      for (int i = 0; i < g.n; i++) p[i] = mv(g, i);
      for (int i = 0; i < g.n; i++) applySelection(g, i, p[i]);
      applyReveal(g);
    } else if (g.phase == Phase::Revealing) {
      applyReveal(g);
    } else {
      int ap = activePlayer(g);
      applyPendingAction(g, ap, mv(g, ap));
    }
  }
  return scoreFinal(g);
}

// The state at the start of `age` in an all-Architect game.
GameState startOfAge(uint32_t seed, int n, int age) {
  GameState st = createInitialState(seed, SideMode::Random, false, n);
  while (!isGameOver(st) && st.age < age) finishAgeAsArchitect(st);
  return st;
}

}  // namespace

TEST_CASE("leaf: rolloutReward is the search's rollout (fast past the search Age), repeatably") {
  StrategistConfig cfg = liveRollout();
  for (int n = 3; n <= 7; n++) {
    for (int age = 2; age <= 3; age++) {
      GameState st = startOfAge(4400u + n * 10 + age, n, age);
      for (int me = 0; me < n; me++) {
        double win = -1;
        int margin = -999;
        double r = rolloutReward(st, me, cfg, age - 1, &win, &margin);
        GameResult res = manualRollout(st, me, age - 1, cfg);
        int best = -1000;
        for (int i = 0; i < n; i++)
          if (i != me) best = std::max(best, res.totals[i]);
        CHECK_EQ(win, res.winner == me ? 1.0 : 0.0);
        CHECK_EQ(margin, res.totals[me] - best);
        CHECK(std::abs(r - (win + cfg.marginWeight * margin)) < 1e-12);
        CHECK_EQ(rolloutReward(st, me, cfg, age - 1), r);  // thread state restored, same answer
      }
    }
  }
}

TEST_CASE("leaf: a group is Architect's distinct card uses, best first, each at the next Age's start") {
  StrategistConfig cfg = liveRollout();
  int groups = 0;
  for (int g = 0; g < 12; g++) {
    int n = 3 + g % 5;
    GameState st = createInitialState(5100u + g, SideMode::Random, g % 2 == 1, n);
    // A few turns into Age I or II.
    if (g % 2) finishAgeAsArchitect(st);
    std::vector<Leaf> leaves;
    int seat = g % n;
    CHECK(leafGroup(st, seat, cfg, 6, leaves));
    CHECK(!leaves.empty() && leaves.size() <= 6);
    CHECK(leaves[0].move == architectMove(st, seat));
    for (size_t i = 0; i < leaves.size(); i++) {
      CHECK_EQ(leaves[i].rank, int(i));
      CHECK_EQ(leaves[i].state.age, st.age + 1);
      CHECK(leaves[i].state.phase == Phase::Selecting);
      CHECK_EQ(leaves[i].reward, rolloutReward(leaves[i].state, seat, cfg, st.age));
      for (size_t j = 0; j < i; j++) CHECK(!(leaves[i].move == leaves[j].move));
    }
    groups++;
  }
  CHECK_EQ(groups, 12);
}

TEST_CASE("leaf: no leaves in Age III, outside selection, or for a seat that has selected") {
  StrategistConfig cfg = liveRollout();
  std::vector<Leaf> leaves;
  GameState st = startOfAge(6100u, 5, 3);
  CHECK(!leafGroup(st, 0, cfg, 8, leaves));
  CHECK(leaves.empty());
  GameState a1 = createInitialState(6101u, SideMode::Random, false, 5);
  applySelection(a1, 2, architectMove(a1, 2));
  CHECK(!leafGroup(a1, 2, cfg, 8, leaves));
  CHECK(leafGroup(a1, 0, cfg, 8, leaves));  // seat 2's pick stands; the others answer
}
