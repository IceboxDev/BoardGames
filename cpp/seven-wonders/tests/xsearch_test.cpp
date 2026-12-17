// Leaders / Cities / Armada: the Strategist (Oracle's search) answers every kind of
// expansion decision with a legal move, and never reads what its seat can't see.
#include <algorithm>
#include <cstring>
#include <vector>

#include "sw/engine.hpp"
#include "sw/infoset.hpp"
#include "sw/mcts.hpp"
#include "sw/rules.hpp"
#include "sw/setup.hpp"
#include "sw/strategist.hpp"
#include "sw/tuned.hpp"
#include "sw/xdata.hpp"
#include "sw/xengine.hpp"
#include "sw/xpolicy.hpp"
#include "tinytest.hpp"

using namespace sw;

namespace {

// A game played by random legal moves, calling `check(st, hist, seat)` at decisions.
template <class F>
void walkX(uint32_t seed, int n, uint8_t flags, bool edifice, F check) {
  GameState st = createInitialState(seed, SideMode::Random, edifice, n, flags);
  History hist;
  Rng rng(seed ^ 0xBADC0DEu);
  MoveBuffer legal;
  auto pick = [&](int seat) {
    legalActions(st, seat, legal);
    return legal.moves[rng.below(legal.count)];
  };
  int guard = 0;
  while (!isGameOver(st) && guard++ < 2000) {
    if (st.phase == Phase::Selecting) {
      Move picks[MAX_N];
      for (int i = 0; i < n; i++)
        if (!st.hasSelection[i]) {
          check(st, hist, i);
          picks[i] = pick(i);
        }
      for (int i = 0; i < n; i++)
        if (!st.hasSelection[i]) applySelection(st, i, picks[i]);
      recordReveal(hist, st);
      applyReveal(st);
    } else if (st.phase == Phase::Revealing) {
      recordReveal(hist, st);
      applyReveal(st);
    } else {
      int ap = activePlayer(st);
      check(st, hist, ap);
      Move m = pick(ap);
      recordPending(hist, st, ap, m);
      applyPendingAction(st, ap, m);
    }
  }
}

bool legalHere(const GameState& st, int seat, const Move& m) {
  MoveBuffer legal;
  legalActions(st, seat, legal);
  for (int i = 0; i < legal.count; i++)
    if (legal.moves[i] == m) return true;
  return false;
}

// What kind of decision this is, for coverage (0 Age turn, 1 draft, 2 recruit,
// 3 coin loss, 4 + pending kind).
int decisionKind(const GameState& st) {
  if (st.phase == Phase::Pending) return 4 + int(st.pendingQueue[0].kind);
  if (st.step == XStep::Draft) return 1;
  if (st.step == XStep::Recruit) return 2;
  if (st.step == XStep::CoinLoss) return 3;
  return 0;
}

StrategistConfig smallConfig(int n, uint32_t seed) {
  StrategistConfig cfg;
  cfg.iterations = 40;
  cfg.worlds = 12;
  cfg.candidates = 6;
  cfg.treeCandidates = 4;
  cfg.fastLater = true;
  cfg.oppWeights = &tunedWeights(n);
  cfg.seed = seed;
  return cfg;
}

const uint8_t FLAG_SETS[] = {X_LEADERS, X_CITIES, X_ARMADA, X_LEADERS | X_CITIES | X_ARMADA};

}  // namespace

TEST_CASE("xsearch: the Strategist answers every expansion decision with a legal move") {
  int asked = 0, illegal = 0;
  int kinds[32] = {};
  for (int g = 0; g < 5; g++) {
    const int n = 3 + g % 5;
    int every = 0;
    walkX(8100u + g, n, FLAG_SETS[g % 4], g % 2 == 1, [&](const GameState& st, const History& h, int me) {
      MoveBuffer legal;
      legalActions(st, me, legal);
      if (legal.count <= 1) return;
      int k = decisionKind(st);
      // Every rare decision; one ordinary turn in six (time).
      if (k == 0 && every++ % 6 != 0) return;
      StrategistConfig cfg = smallConfig(n, 31u + uint32_t(asked));
      Move m = strategistMove(st, me, cfg, h);
      asked++;
      kinds[k]++;
      if (!legalHere(st, me, m)) {
        if (illegal++ == 0)
          std::fprintf(stderr, "  first illegal answer: game %d age %d turn %d decision %d kind %d\n", g, st.age,
                       st.turn, k, int(m.kind));
      }
    });
  }
  std::fprintf(stderr, "  search: %d decisions (turn %d, draft %d, recruit %d, coin loss %d, pending", asked, kinds[0],
               kinds[1], kinds[2], kinds[3]);
  for (int k = 4; k < 32; k++)
    if (kinds[k]) std::fprintf(stderr, " %d:%d", k - 4, kinds[k]);
  std::fprintf(stderr, "), %d illegal\n", illegal);
  CHECK(kinds[1] > 0);
  CHECK(kinds[2] > 0);
  CHECK(kinds[3] > 0);
  CHECK_EQ(illegal, 0);
}

TEST_CASE("xsearch no-peek: the chosen move ignores everything the seat hasn't seen") {
  // The same decision searched twice under one seed: on the truth, and on a truth
  // whose hidden parts are changed (the mid-game RNG, the Island decks' order, a
  // Leader between another seat's hand and the box, the box's order, two cards
  // between hands the seat never held, a later Age's deck order).
  int compared = 0, differ = 0;
  for (int g = 0; g < 4; g++) {
    const int n = 3 + 2 * (g % 3);
    int every = 0;
    walkX(8200u + g, n, FLAG_SETS[3 - g % 2 * 3], false, [&](const GameState& st, const History& h, int me) {
      MoveBuffer legal;
      legalActions(st, me, legal);
      if (legal.count <= 1 || every++ % 5 != 0) return;
      GameState alt = st;
      alt.rngState ^= 0x51ED270Bu;
      for (int l = 0; l < 3; l++) std::reverse(alt.islandDecks[l], alt.islandDecks[l] + alt.islandDeckCount[l]);
      if (!st.hasDraft && alt.leaderBoxCount > 1) {
        for (int p = 0; p < n; p++)
          if (p != me && alt.players[p].numLeaderHand > 0) {
            std::swap(alt.players[p].leaderHand[0], alt.leaderBox[0]);
            break;
          }
        std::reverse(alt.leaderBox, alt.leaderBox + alt.leaderBoxCount);
      }
      InfoSet info = buildInfoSet(st, h, me);
      for (const InfoGroup& gr : info.groups) {
        if (!gr.subst || gr.hand.size() < 2) continue;
        HandSlot a = gr.hand[0], b = gr.hand.back();
        if (a.seat == b.seat) continue;
        std::swap(alt.hands[a.seat][a.idx], alt.hands[b.seat][b.idx]);
        break;
      }
      if (st.age < 3 && st.deck3Count > 1) std::reverse(alt.deck3, alt.deck3 + alt.deck3Count);
      History hNoDeal = h;
      hNoDeal.hasDeal = false;  // the deal names the others' draft hands: kept out of both
      StrategistConfig cfg = smallConfig(n, 77u + uint32_t(compared));
      Move a = strategistMove(st, me, cfg, hNoDeal);
      Move b = strategistMove(alt, me, cfg, hNoDeal);
      compared++;
      if (!(a == b)) {
        if (differ++ == 0)
          std::fprintf(stderr, "  first differing move: game %d age %d turn %d step %d phase %d\n", g, st.age, st.turn,
                       int(st.step), int(st.phase));
      }
    });
  }
  std::fprintf(stderr, "  search no-peek: %d decisions, %d differ\n", compared, differ);
  CHECK(compared > 25);
  CHECK_EQ(differ, 0);
}

namespace {

// A small seeded SWP3 net (as tests/xpolicy_test.cpp loadTestNet; any weights do here).
const XPolicyNet& searchTestNet() {
  static XPolicyNet net;
  static bool loaded = [] {
    std::FILE* f = std::tmpfile();
    if (!f) return false;
    const int32_t hdr[4] = {XFEATS, 2, 16, XPOLICY_OUT};
    std::fwrite("SWP3", 1, 4, f);
    std::fwrite(hdr, 4, 4, f);
    const long floats = long(16) * XFEATS + 16 + long(XPOLICY_OUT) * 16 + XPOLICY_OUT;
    uint32_t s = 0x13579BDFu;
    for (long k = 0; k < floats; k++) {
      s = s * 1664525u + 1013904223u;
      float v = float(((s >> 8) / 16777216.0 - 0.5) / 4);
      std::fwrite(&v, 4, 1, f);
    }
    std::rewind(f);
    bool ok = net.load(f);
    std::fclose(f);
    return ok;
  }();
  (void)loaded;
  return net;
}

// The live expansion settings with Scholar-X (cli/main.cpp liveExpansionScholar), small.
StrategistConfig scholarConfig(int n, uint32_t seed) {
  StrategistConfig cfg = smallConfig(n, seed);
  cfg.xPolicy = &searchTestNet();
  cfg.xPolicyOpp = true;
  cfg.xPolicyMe = true;
  cfg.xPolicyCands = 4;
  cfg.xLeafRounds = -1;
  cfg.xPuct = 1.0;
  return cfg;
}

}  // namespace

TEST_CASE("xsearch with Scholar-X: legal moves, and the move ignores what the seat hasn't seen") {
  REQUIRE(searchTestNet().sizes.size() == 2);
  int asked = 0, illegal = 0, differ = 0;
  for (int g = 0; g < 4; g++) {
    const int n = 3 + 2 * (g % 3);
    int every = 0;
    walkX(8300u + g, n, FLAG_SETS[g % 4], g % 2 == 1, [&](const GameState& st, const History& h, int me) {
      MoveBuffer legal;
      legalActions(st, me, legal);
      if (legal.count <= 1 || every++ % 5 != 0) return;
      History hNoDeal = h;
      hNoDeal.hasDeal = false;
      StrategistConfig cfg = scholarConfig(n, 91u + uint32_t(asked));
      Move a = strategistMove(st, me, cfg, hNoDeal);
      asked++;
      if (!legalHere(st, me, a)) illegal++;
      // Hidden parts changed: the mid-game RNG and a later Age's deck order.
      GameState alt = st;
      alt.rngState ^= 0x51ED270Bu;
      if (st.age < 3 && st.deck3Count > 1) std::reverse(alt.deck3, alt.deck3 + alt.deck3Count);
      Move b = strategistMove(alt, me, cfg, hNoDeal);
      if (!(a == b)) differ++;
    });
  }
  std::fprintf(stderr, "  search with Scholar-X: %d decisions, %d illegal, %d differ\n", asked, illegal, differ);
  CHECK(asked > 20);
  CHECK_EQ(illegal, 0);
  CHECK_EQ(differ, 0);
}

TEST_CASE("xsearch: ISMCTS (determinize.cpp) answers expansion decisions with legal moves") {
  int asked = 0, illegal = 0;
  for (int g = 0; g < 4; g++) {
    const int n = 3 + g;
    int every = 0;
    walkX(8300u + g, n, FLAG_SETS[3 - g % 4], g % 2 == 0, [&](const GameState& st, const History&, int me) {
      MoveBuffer legal;
      legalActions(st, me, legal);
      if (legal.count <= 1 || every++ % 4 != 0) return;
      MctsConfig cfg;
      cfg.iterations = 60;
      cfg.heuristicRollout = asked % 2 == 0;
      cfg.seed = 900u + uint32_t(asked);
      Move m = ismctsChooseMove(st, me, cfg, nullptr, 3);
      asked++;
      if (!legalHere(st, me, m)) illegal++;
    });
  }
  std::fprintf(stderr, "  ismcts: %d expansion decisions, %d illegal\n", asked, illegal);
  CHECK(asked > 50);
  CHECK_EQ(illegal, 0);
}
