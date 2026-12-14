// Self-plans (architect.hpp namedPlan) and the plan portfolio (strategist.hpp
// plans): neutral defaults, a plan that holds in every Age, and a portfolio of
// Architect alone that is the plain search move for move.
#include <cmath>
#include <cstring>

#include "sw/architect.hpp"
#include "sw/engine.hpp"
#include "sw/infoset.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/setup.hpp"
#include "sw/strategist.hpp"
#include "tinytest.hpp"

using namespace sw;

namespace {

bool sameWeights(const ArchitectWeights& a, const ArchitectWeights& b) {
  return std::memcmp(&a, &b, sizeof a) == 0;
}

// Plays all-Architect games and calls `f` at every one of seat 0's decisions.
template <class F>
void walk(int games, F f) {
  for (int g = 0; g < games; g++) {
    int n = 3 + g % 5;
    GameState st = createInitialState(9100u + g, SideMode::Random, g % 2 == 1, n);
    History hist;
    for (int i = 1; i < n; i++) hist.architect[i] = true;
    while (!isGameOver(st)) {
      if (st.phase == Phase::Selecting) {
        Move p[MAX_N];
        for (int i = 0; i < n; i++) p[i] = i == 0 ? f(st, hist) : architectMove(st, i);
        for (int i = 0; i < n; i++) applySelection(st, i, p[i]);
        recordReveal(hist, st);
        applyReveal(st);
      } else {
        int ap = activePlayer(st);
        Move m = ap == 0 ? f(st, hist) : architectMove(st, ap);
        recordPending(hist, st, ap, m);
        applyPendingAction(st, ap, m);
      }
    }
  }
}

}  // namespace

TEST_CASE("plans: the arch plan and the neutral plan terms are Architect bit for bit") {
  const ArchitectWeights* arch = namedPlan("arch");
  CHECK(arch != nullptr);
  CHECK(sameWeights(*arch, ARCHITECT_WEIGHTS));
  CHECK_EQ(ARCHITECT_WEIGHTS.militaryScale, 1.0);
  CHECK_EQ(ARCHITECT_WEIGHTS.civilianBoost, 0.0);
  CHECK_EQ(ARCHITECT_WEIGHTS.guildBoost, 0.0);
  CHECK(namedPlan("nope") == nullptr);
  for (int k = 0; k < NUM_PLANS; k++) CHECK(namedPlan(PLAN_NAMES[k]) != nullptr);
  CHECK(sameWeights(*namedPlan("sci3"), scienceArchitectWeights()));
}

TEST_CASE("plans: civ counts civilian points extra, mil scales the war term") {
  int checked = 0;
  walk(4, [&](const GameState& st, const History&) {
    ArchitectEval base = architectEvaluate(st, 0);
    ArchitectEval civ = architectEvaluate(st, 0, *namedPlan("civ"));
    ArchitectEval mil = architectEvaluate(st, 0, *namedPlan("mil"));
    int civilian = scoreFinal(st).breakdowns[0].civilian;
    CHECK(std::fabs(civ.vp - (base.vp + 0.75 * civilian)) < 1e-9);
    CHECK(std::fabs(mil.military - 2.5 * base.military) < 1e-9);
    CHECK(std::fabs(mil.science - base.science) < 1e-12);
    checked++;
    return architectMove(st, 0);
  });
  CHECK(checked > 50);
}

TEST_CASE("plans: my seat keeps its plan past the current Age, the others play fast Architect") {
  const ArchitectWeights* sci = namedPlan("sci3");
  for (int level = 1; level <= 2; level++) {
    // The current Age: the plan itself, for me; Architect for the others.
    CHECK(sameWeights(rolloutWeightsAt(0, 0, sci, 1, true, level, 1), *sci));
    CHECK(sameWeights(rolloutWeightsAt(1, 0, sci, 1, true, level, 1), ARCHITECT_WEIGHTS));
    // Later Ages: my plan's science terms survive, its hate-draft goes.
    ArchitectWeights later = rolloutWeightsAt(0, 0, sci, 2, true, level, 1);
    CHECK_EQ(later.pSci, sci->pSci);
    CHECK_EQ(later.sciGreensPerPick, sci->sciGreensPerPick);
    for (double d : later.denial) CHECK_EQ(d, 0.0);
    CHECK_EQ(later.buildRate, level >= 2 ? 0.0 : sci->buildRate);
    ArchitectWeights other = rolloutWeightsAt(1, 0, sci, 3, true, level, 1);
    CHECK_EQ(other.pSci, ARCHITECT_WEIGHTS.pSci);
    for (double d : other.denial) CHECK_EQ(d, 0.0);
  }
  // No plan: the old weights exactly (fast Architect later, Architect now).
  ArchitectWeights none = rolloutWeightsAt(0, 0, nullptr, 2, true, 1, 1);
  ArchitectWeights fastArch = rolloutWeightsAt(0, 0, namedPlan("arch"), 2, true, 1, 1);
  CHECK(sameWeights(none, fastArch));
  CHECK(sameWeights(rolloutWeightsAt(0, 0, nullptr, 2, false, 1, 1), ARCHITECT_WEIGHTS));
}

TEST_CASE("plans: a portfolio of Architect alone plays the plain search's moves") {
  int decisions = 0, differ = 0, reports = 0;
  walk(3, [&](const GameState& st, const History& hist) {
    StrategistConfig a;
    a.iterations = 60;
    a.worlds = 8;
    a.candidates = 6;
    a.treeCandidates = 4;
    a.fastLater = true;
    a.seed = 77u + st.turn;
    StrategistConfig b = a, c = a;
    b.plans = {nullptr};
    c.plans = {namedPlan("arch")};
    PlanReport rep;
    c.planReport = &rep;
    Move ma = strategistMove(st, 0, a, hist);
    Move mb = strategistMove(st, 0, b, hist);
    Move mc = strategistMove(st, 0, c, hist);
    decisions++;
    differ += !(ma == mb) + !(ma == mc);
    reports += rep.chosen == 0 || rep.chosen == -1;
    return ma;
  });
  CHECK(decisions > 40);
  CHECK_EQ(differ, 0);
  CHECK_EQ(reports, decisions);
}

TEST_CASE("plans: a two-plan portfolio reports both plans and plays one of their moves") {
  int decisions = 0, bad = 0, sciChosen = 0;
  walk(2, [&](const GameState& st, const History& hist) {
    StrategistConfig c;
    c.iterations = 60;
    c.worlds = 8;
    c.candidates = 6;
    c.treeCandidates = 4;
    c.fastLater = true;
    c.seed = 5u + st.turn;
    c.plans = {nullptr, namedPlan("sci3")};
    PlanReport rep;
    c.planReport = &rep;
    Move m = strategistMove(st, 0, c, hist);
    decisions++;
    if (rep.chosen >= 0) {
      bad += rep.value.size() != 2 || !(m == rep.move[rep.chosen]);
      sciChosen += rep.chosen == 1;
      // Plan 1 is taken only over plan 0's value.
      if (rep.chosen == 1) bad += !(rep.value[1] > rep.value[0]);
    }
    return m;
  });
  CHECK(decisions > 30);
  CHECK_EQ(bad, 0);
  CHECK(sciChosen >= 0);
}
