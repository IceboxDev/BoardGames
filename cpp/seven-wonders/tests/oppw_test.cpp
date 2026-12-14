// Opponent weights (strategist.hpp oppWeights, arena oppw=tuned): only seats NOT
// known to be Architect play the given weights in the search; known Architects
// stay exact, so against an all-Architect table nothing changes.
#include <cstdio>
#include <vector>

#include "sw/architect.hpp"
#include "sw/engine.hpp"
#include "sw/infoset.hpp"
#include "sw/rules.hpp"
#include "sw/setup.hpp"
#include "sw/strategist.hpp"
#include "sw/tuned.hpp"
#include "sw/value.hpp"
#include "tinytest.hpp"

using namespace sw;

namespace {

// Seat 0's root statistics at its first few Age I decisions of one deal.
std::vector<RootStat> roots(bool othersKnown, const ArchitectWeights* oppW, int n, uint32_t seed,
                            const PolicyNet* rollPol = nullptr, bool rollMe = true, bool rollOpp = true) {
  GameState st = createInitialState(seed, SideMode::Random, false, n);
  History hist;
  for (int i = 1; i < n; i++) hist.architect[i] = othersKnown;
  StrategistConfig cfg;
  cfg.iterations = 300;
  cfg.worlds = 40;
  cfg.fastLater = true;
  cfg.endgameTurns = 0;
  cfg.oppWeights = oppW;
  cfg.rolloutPolicy = rollPol;
  cfg.rolloutPolicyMe = rollMe;
  cfg.rolloutPolicyOpp = rollOpp;
  std::vector<RootStat> all, one;
  cfg.root = &one;
  for (int turn = 0; turn < 3 && st.phase == Phase::Selecting; turn++) {
    cfg.seed = seed ^ uint32_t(turn * 977);
    Move m0 = strategistMove(st, 0, cfg, hist);
    all.insert(all.end(), one.begin(), one.end());
    Move p[MAX_N];
    for (int i = 0; i < n; i++) p[i] = i == 0 ? m0 : architectMove(st, i);
    for (int i = 0; i < n; i++) applySelection(st, i, p[i]);
    recordReveal(hist, st);
    applyReveal(st);
  }
  return all;
}

bool same(const std::vector<RootStat>& a, const std::vector<RootStat>& b) {
  if (a.size() != b.size()) return false;
  for (size_t k = 0; k < a.size(); k++)
    if (!(a[k].move == b[k].move) || a[k].visits != b[k].visits || a[k].value != b[k].value) return false;
  return true;
}

}  // namespace

TEST_CASE("oppw: inert against known Architects") {
  for (int n : {4, 6}) {
    auto base = roots(true, nullptr, n, 4400u + n);
    auto tuned = roots(true, &tunedWeights(n), n, 4400u + n);
    CHECK(!base.empty());
    CHECK(same(base, tuned));
  }
}

TEST_CASE("oppw: unknown seats play the given weights in the search") {
  int differ = 0;
  for (int n : {4, 6}) {
    auto base = roots(false, nullptr, n, 4500u + n);
    auto tuned = roots(false, &tunedWeights(n), n, 4500u + n);
    // Arch weights given explicitly = the default model, bit for bit.
    auto again = roots(false, nullptr, n, 4500u + n);
    CHECK(same(base, again));
    auto arch = roots(false, &ARCHITECT_WEIGHTS, n, 4500u + n);
    CHECK(same(base, arch));
    differ += !same(base, tuned);
  }
  CHECK(differ >= 1);
}

namespace {
// A one-layer SWP1 net with zero weights and one favoured logit (an arbitrary but fixed policy).
bool writeBiasPolicy(const char* path) {
  FILE* f = std::fopen(path, "wb");
  if (!f) return false;
  std::fwrite("SWP1", 1, 4, f);
  int32_t hdr[3] = {VAL_FEATS, 1, POLICY_OUT};
  std::fwrite(hdr, 4, 3, f);
  std::vector<float> w(size_t(POLICY_OUT) * VAL_FEATS, 0.0f), b(POLICY_OUT, 0.0f);
  for (int i = 0; i < POLICY_OUT; i++) b[i] = float((i * 37) % 11);  // a fixed, arbitrary preference
  std::fwrite(w.data(), 4, w.size(), f);
  std::fwrite(b.data(), 4, b.size(), f);
  std::fclose(f);
  return true;
}
}  // namespace

TEST_CASE("rollpol: inert for known Architects when only opponents play it; it moves my own rollouts") {
  const char* path = "build/oppw_test_roll.policy.bin";
  REQUIRE(writeBiasPolicy(path));
  PolicyNet pol;
  REQUIRE(pol.load(path));
  int differ = 0;
  for (int n : {4, 6}) {
    auto base = roots(true, nullptr, n, 4600u + n);
    CHECK(same(base, roots(true, nullptr, n, 4600u + n, &pol, false, true)));  // opp only: all known Architects
    differ += !same(base, roots(true, nullptr, n, 4600u + n, &pol, true, false));  // my seat plays the policy
  }
  CHECK(differ >= 1);
  std::remove(path);
}
