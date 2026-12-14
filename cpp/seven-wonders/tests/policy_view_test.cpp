// What a policy net is shown (value.hpp PolicyNet): an SWP1 file (trained on every hand) reads the
// whole table unless told to hide; an SWP2 file (trained with the other hands zeroed) never sees
// them. The 2026-12-14 review found the self-play policy peeking at every hand through exactly this.
#include <cstdio>
#include <vector>

#include "sw/setup.hpp"
#include "sw/value.hpp"
#include "tinytest.hpp"

using namespace sw;

namespace {

// A one-layer net whose logit 0 is the sum of an opponent hand block (seat block 1) and logit 1 the
// sum of the own hand block: zero hiding leaves logit 0 at 0.
bool writeHandNet(const char* path, const char* magic) {
  FILE* f = std::fopen(path, "wb");
  if (!f) return false;
  std::fwrite(magic, 1, 4, f);
  int32_t hdr[3] = {VAL_FEATS, 1, POLICY_OUT};
  std::fwrite(hdr, 4, 3, f);
  std::vector<float> w(size_t(POLICY_OUT) * VAL_FEATS, 0.0f), b(POLICY_OUT, 0.0f);
  for (int j = 0; j < VAL_HAND_WIDTH; j++) {
    w[size_t(0) * VAL_FEATS + VAL_SEAT_FEATS + VAL_HAND_OFFSET + j] = 1.0f;
    w[size_t(1) * VAL_FEATS + VAL_HAND_OFFSET + j] = 1.0f;
  }
  std::fwrite(w.data(), 4, w.size(), f);
  std::fwrite(b.data(), 4, b.size(), f);
  std::fclose(f);
  return true;
}

}  // namespace

TEST_CASE("policy view: SWP1 peeks unless hidden, SWP2 is hidden by construction") {
  GameState st = createInitialState(4242u, SideMode::Random, false, 5);
  const char* p1 = "build/pv_test_swp1.bin";
  const char* p2 = "build/pv_test_swp2.bin";
  REQUIRE(writeHandNet(p1, "SWP1"));
  REQUIRE(writeHandNet(p2, "SWP2"));
  float lg[POLICY_OUT];

  PolicyNet a;
  REQUIRE(a.load(p1));
  CHECK(!a.hidden);
  CHECK(!a.trainedHidden);
  a.logits(st, 0, lg);
  CHECK(lg[0] > 0.0f);  // the neighbour's hand reaches the net
  CHECK(lg[1] > 0.0f);
  a.hideHands();
  a.logits(st, 0, lg);
  CHECK(lg[0] == 0.0f);  // hidden now
  CHECK(lg[1] > 0.0f);   // the own hand stays

  PolicyNet b;
  REQUIRE(b.load(p2));
  CHECK(b.hidden);
  CHECK(b.trainedHidden);
  b.logits(st, 0, lg);
  CHECK(lg[0] == 0.0f);
  CHECK(lg[1] > 0.0f);

  // A hidden net gives the same logits whatever the other seats hold.
  GameState other = st;
  std::swap(other.hands[1], other.hands[2]);
  other.handCount[1] = st.handCount[2];
  other.handCount[2] = st.handCount[1];
  float l1[POLICY_OUT], l2[POLICY_OUT];
  b.logits(st, 0, l1);
  b.logits(other, 0, l2);
  bool same = true;
  for (int i = 0; i < POLICY_OUT; i++) same = same && l1[i] == l2[i];
  CHECK(same);

  PolicyNet bad;
  FILE* f = std::fopen(p1, "r+b");
  REQUIRE(f != nullptr);
  std::fwrite("SWV1", 1, 4, f);  // a value net's magic is not a policy
  std::fclose(f);
  CHECK(!bad.load(p1));
  std::remove(p1);
  std::remove(p2);
}
