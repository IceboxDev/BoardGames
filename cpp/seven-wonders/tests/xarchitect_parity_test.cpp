#include <fstream>
#include <vector>

#include "sw/architect.hpp"
#include "sw/engine.hpp"
#include "sw/rng.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/setup.hpp"
#include "sw/tuned.hpp"
#include "sw/xarchitect.hpp"
#include "sw/xengine.hpp"
#include "tinytest.hpp"

using namespace sw;

// Replays all-Mason games of Leaders / Cities / Armada played by the TS heuristic
// (fixtures/xarchitect.txt, from `scripts/dump-7wonders-parity.ts --xarchitect`):
// every seat plays tunedWeights(n) with its expansion block, in every flag set
// (0 = the base game), with and without Edifice, at 3, 5 and 7 seats. The C++ port
// must pick the same index of the legal list at every decision, and the games end
// level. The TS weights are tuned.gen.ts + expansion-weights.ts, so this also holds
// tuned.hpp's TUNED_X / TUNED_XX to them.
// `variant`: the file starts with an expansion block (EXPANSION_TUNABLES numbers, in
// ExpansionWeights field order) every seat plays on its tuned base weights.
static void replayMason(const char* file, bool variant) {
  std::ifstream in(file);
  if (!in.good()) {
    std::fprintf(stderr, "  [skipped: run `pnpm tsx scripts/dump-7wonders-parity.ts --xarchitect` first]\n");
    return;
  }
  ExpansionWeights xv{};
  if (variant) {
    double* f[EXPANSION_TUNABLES] = {
        &xv.buildShare,  &xv.navalTauNow, &xv.navalTauPerPick, &xv.navalTauPerAge, &xv.discountVP,
        &xv.freeCardVP,  &xv.growthShare, &xv.chainRate,       &xv.gainRate,       &xv.buyRate,
        &xv.advanceRate, &xv.fleetStepVP, &xv.commercialVP,    &xv.immunityVP,     &xv.owedVP,
        &xv.harmShare,   &xv.holdShare,   &xv.discardBuildVP,  &xv.mostTauPerPick, &xv.islandVP[1],
        &xv.islandVP[2], &xv.islandVP[3], &xv.islandReach};
    for (double* d : f) in >> *d;
  }
  int games = 0;
  in >> games;
  REQUIRE(games > 0);
  int decisions = 0, differ = 0, sizeDiffer = 0, scoreMismatch = 0, xgames = 0;
  for (int g = 0; g < games; g++) {
    long seed = 0;
    int flags = 0, edifice = 0, n = 0, dcount = 0;
    in >> seed >> flags >> edifice >> n >> dcount;
    if (flags) xgames++;
    GameState st = createInitialState(uint32_t(seed), SideMode::Random, edifice != 0, n, uint8_t(flags));
    ArchitectWeights w = tunedWeights(n);
    if (variant) w.x = xv;
    int firstDiff = -1;
    auto decide = [&](int player) -> Move {
      int fplayer = 0, size = 0, pick = 0;
      in >> fplayer >> size >> pick;
      decisions++;
      MoveBuffer legal;
      legalActions(st, player, legal);
      if (legal.count != size || fplayer != player) sizeDiffer++;
      Move mine = architectMove(st, player, w);
      int at = -1;
      for (int i = 0; i < legal.count && at < 0; i++)
        if (legal.moves[i] == mine) at = i;
      if (at != pick) {
        if (differ++ == 0) {
          static double values[MAX_MOVES];
          MoveBuffer lb;
          int best = architectRank(st, player, lb, values, w);
          std::fprintf(stderr,
                       "  first difference: game %d seed %ld flags %d edifice %d n %d age %d turn %d step %d "
                       "phase %d seat %d: ts %d c++ %d (rank %d) of %d; values ts-pick %.17g c++-pick %.17g\n",
                       g, seed, flags, edifice, n, int(st.age), int(st.turn), int(st.step), int(st.phase), player,
                       pick, at, best, legal.count, pick < lb.count ? values[pick] : 0.0,
                       best >= 0 ? values[best] : 0.0);
        }
        if (firstDiff < 0) firstDiff = decisions;
      }
      // Follow the TS game either way.
      return pick >= 0 && pick < legal.count ? legal.moves[pick] : mine;
    };
    for (int k = 0; k < dcount && !isGameOver(st);) {
      if (st.phase == Phase::Selecting) {
        for (int i = 0; i < st.n; i++)
          if (!st.hasSelection[i]) {
            applySelection(st, i, decide(i));
            k++;
          }
        if (st.phase == Phase::Revealing) applyReveal(st);
      } else {
        int ap = activePlayer(st);
        applyPendingAction(st, ap, decide(ap));
        k++;
      }
    }
    GameResult r = scoreFinal(st);
    for (int i = 0; i < n; i++) {
      int t = 0;
      in >> t;
      if (r.totals[i] != t) scoreMismatch++;
    }
  }
  std::fprintf(stderr, "  xarchitect parity%s: %d games (%d with expansions), %d decisions, %d differ\n",
               variant ? " (perturbed weights)" : "", games, xgames, decisions, differ);
  CHECK_EQ(sizeDiffer, 0);
  CHECK_EQ(differ, 0);
  CHECK_EQ(scoreMismatch, 0);
}

TEST_CASE("xarchitect: C++ Mason chooses exactly as the TS Mason in expansion games (3/5/7 seats)") {
  replayMason("tests/fixtures/xarchitect.txt", false);
}

TEST_CASE("xarchitect: the same with every expansion weight perturbed (4/6 seats)") {
  replayMason("tests/fixtures/xarchitect_var.txt", true);
}

// Random expansion games (every flag set, 3-7 seats): at every decision of every seat
// the expansion Mason answers with one of the legal moves.
TEST_CASE("xarchitect: Mason's answer is always legal in random expansion games") {
  int asked = 0, illegal = 0;
  for (int g = 0; g < 35; g++) {
    const int n = 3 + g % 5;
    const uint8_t flags = uint8_t(1 + g % 7);
    GameState st = createInitialState(9100u + uint32_t(g), SideMode::Random, g % 2 == 1, n, flags);
    Rng rng(9100u + uint32_t(g));
    const ArchitectWeights& w = tunedWeights(n);
    MoveBuffer legal;
    auto check = [&](int seat) {
      legalActions(st, seat, legal);
      Move m = architectMove(st, seat, w);
      asked++;
      bool ok = false;
      for (int i = 0; i < legal.count; i++) ok = ok || legal.moves[i] == m;
      if (!ok) illegal++;
      return legal.moves[rng.below(legal.count)];
    };
    int guard = 0;
    while (!isGameOver(st) && guard++ < 2000) {
      if (st.phase == Phase::Selecting) {
        Move picks[MAX_N];
        for (int i = 0; i < n; i++)
          if (!st.hasSelection[i]) picks[i] = check(i);
        for (int i = 0; i < n; i++)
          if (!st.hasSelection[i]) applySelection(st, i, picks[i]);
        applyReveal(st);
      } else if (st.phase == Phase::Revealing) {
        applyReveal(st);
      } else {
        int ap = activePlayer(st);
        applyPendingAction(st, ap, check(ap));
      }
    }
  }
  std::fprintf(stderr, "  xarchitect legality: %d decisions, %d illegal\n", asked, illegal);
  CHECK_EQ(illegal, 0);
}
