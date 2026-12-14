// Self-play policy actions (rl.hpp): one action per policy index, the best payment
// represents it, the greedy move follows the logits, and pending decisions are Architect's.
#include <cstdio>
#include <cstring>
#include <set>
#include <vector>

#include "helpers.hpp"
#include "sw/architect.hpp"
#include "sw/engine.hpp"
#include "sw/rl.hpp"
#include "sw/rules.hpp"
#include "sw/setup.hpp"
#include "tinytest.hpp"

using namespace sw;
using namespace tsw;

namespace {

// A one-layer SWP1 net with zero weights: its logits are the biases.
bool writeBiasNet(const char* path, const std::vector<std::pair<int, float>>& bias) {
  FILE* f = std::fopen(path, "wb");
  if (!f) return false;
  std::fwrite("SWP1", 1, 4, f);
  int32_t hdr[3] = {VAL_FEATS, 1, POLICY_OUT};
  std::fwrite(hdr, 4, 3, f);
  std::vector<float> w(size_t(POLICY_OUT) * VAL_FEATS, 0.0f), b(POLICY_OUT, 0.0f);
  for (auto [i, v] : bias) b[i] = v;
  std::fwrite(w.data(), 4, w.size(), f);
  std::fwrite(b.data(), 4, b.size(), f);
  std::fclose(f);
  return true;
}

}  // namespace

TEST_CASE("rl: one action per card x play/wonder/sell, the best payment represents it") {
  GameState st = blankState(Olympia, 0);
  st.players[0].stagesBuilt = 2;  // Olympia A: the first card of each colour is free
  give(st, 0, "Quarry");
  give(st, 0, "Stone Pit");
  setHand(st, 0, {"Aqueduct", "Altar"});
  PolicyActions a;
  int count = policyActions(st, 0, a);
  CHECK(count >= 3);
  std::set<int> seen(a.index, a.index + a.count);
  CHECK_EQ(int(seen.size()), count);  // distinct
  int aq = cardByName("Aqueduct");
  int k = actionOf(a, aq * 3 + 0);
  REQUIRE(k >= 0);
  CHECK(a.move[k].pay == PayKind::FreeBuild);  // free beats paying with own stone
  CHECK(actionOf(a, aq * 3 + 2) >= 0);         // selling it is an action too
}

TEST_CASE("rl: the greedy move follows the logits; pending decisions are Architect's") {
  GameState st = createInitialState(777u, SideMode::Random, false, 5);
  PolicyActions a;
  REQUIRE(policyActions(st, 0, a) >= 2);
  const char* path = "build/rl_test_bias.policy.bin";
  int want = a.count - 1;  // make the last action the favourite
  REQUIRE(writeBiasNet(path, {{a.index[want], 5.0f}}));
  PolicyNet pol;
  REQUIRE(pol.load(path));
  int chosen = -1;
  double logp = 1;
  Move m = rlPolicyMove(st, 0, pol, 0.0, nullptr, nullptr, &chosen, &logp);
  CHECK_EQ(chosen, want);
  CHECK(m == a.move[want]);
  CHECK(logp == 0.0);  // greedy: probability 1
  // Sampled at tau 1 with a fixed seed: reproducible, a valid action, finite log-probability.
  Rng r1(9), r2(9);
  int c1 = -1, c2 = -2;
  double l1 = 0, l2 = 0;
  rlPolicyMove(st, 0, pol, 1.0, &r1, nullptr, &c1, &l1);
  rlPolicyMove(st, 0, pol, 1.0, &r2, nullptr, &c2, &l2);
  CHECK_EQ(c1, c2);
  CHECK(c1 >= 0 && c1 < a.count);
  CHECK(l1 < 0.0 && l1 == l2);
  // Not a selection: Architect's move, no action.
  GameState pend = st;
  pend.phase = Phase::Revealing;
  PolicyActions none;
  CHECK_EQ(policyActions(pend, 0, none), 0);
  std::remove(path);
}
