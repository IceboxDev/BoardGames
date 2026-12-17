// Scholar for Leaders / Cities / Armada (xpolicy.hpp) == the TS port (ai/learned/x-features.ts,
// x-policy.ts): replays tests/fixtures/scholar-x.txt (scripts/dump-7wonders-scholar-x.ts) and
// checks at every decision the features' hash, the policy's actions (index and representative
// move) and the action a fixed pseudo-random SWP3 net plays. Also pins what a seat may read.
#include <cstdio>
#include <cstring>
#include <fstream>
#include <vector>

#include "sw/engine.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/setup.hpp"
#include "sw/xpolicy.hpp"
#include "tinytest.hpp"

using namespace sw;

namespace {

uint32_t fnvFloats(const float* x, int n) {
  uint32_t h = 0x811c9dc5u;
  for (int i = 0; i < n; i++) {
    uint32_t u;
    std::memcpy(&u, &x[i], 4);
    for (int b = 0; b < 4; b++) h = (h ^ ((u >> (8 * b)) & 0xff)) * 0x01000193u;
  }
  return h;
}

// ai/learned/x-test-net.ts testNetBytes().
bool loadTestNet(XPolicyNet& net) {
  std::FILE* f = std::tmpfile();
  if (!f) return false;
  const int sizes[2] = {16, XPOLICY_OUT};
  int32_t hdr[4] = {XFEATS, 2, sizes[0], sizes[1]};
  std::fwrite("SWP3", 1, 4, f);
  std::fwrite(hdr, 4, 4, f);
  long floats = long(16) * XFEATS + 16 + long(XPOLICY_OUT) * 16 + XPOLICY_OUT;
  uint32_t s = 0x2545f491u;
  for (long k = 0; k < floats; k++) {
    s = s * 1664525u + 1013904223u;
    float v = float(((s >> 8) / 16777216.0 - 0.5) / 4);
    std::fwrite(&v, 4, 1, f);
  }
  std::rewind(f);
  bool ok = net.load(f);
  std::fclose(f);
  return ok;
}

}  // namespace

TEST_CASE("xpolicy: Scholar-X features, actions and choices == TS (every expansion set, 3-7 seats)") {
  std::ifstream in("tests/fixtures/scholar-x.txt");
  if (!in.good()) {
    std::fprintf(stderr, "  [skipped: run `pnpm tsx scripts/dump-7wonders-scholar-x.ts` first]\n");
    return;
  }
  static XPolicyNet net;
  REQUIRE(loadTestNet(net));
  int games = 0;
  in >> games;
  REQUIRE(games > 0);
  int decisions = 0, featBad = 0, actBad = 0, pickBad = 0, endBad = 0, fastBad = 0;
  static float x[XFEATS];
  for (int g = 0; g < games; g++) {
    long seed = 0;
    int flags = 0, edifice = 0, n = 0, dcount = 0;
    in >> seed >> flags >> edifice >> n >> dcount;
    GameState st = createInitialState(uint32_t(seed), SideMode::Random, edifice != 0, n, uint8_t(flags));
    int done = 0;
    bool lost = false;
    auto decide = [&](int seat) -> Move {
      long fseat, hash, nacts;
      in >> fseat >> hash >> nacts;
      std::vector<long> idx(nacts), pos(nacts);
      for (long k = 0; k < nacts; k++) in >> idx[k] >> pos[k];
      long best, pick;
      in >> best >> pick;
      done++;
      decisions++;
      MoveBuffer legal;
      legalActions(st, seat, legal);
      xFeatures(st, seat, x);
      if (fseat != seat || fnvFloats(x, XFEATS) != uint32_t(hash)) {
        if (featBad++ == 0) {
          std::fprintf(stderr, "  first feature mismatch: game %d (flags %d ed %d n %d) decision %d seat %d age %d turn %d"
                               " phase %d step %d\n  nonzero:",
                       g, flags, edifice, n, done, seat, st.age, st.turn, int(st.phase), int(st.step));
          for (int i = 0; i < XFEATS; i++)
            if (x[i] != 0.0f) std::fprintf(stderr, " %d:%g", i, x[i]);
          std::fprintf(stderr, "\n");
        }
      }
      XPolicyActions acts;
      xPolicyActions(st, seat, acts);
      bool same = acts.count == nacts;
      for (int k = 0; same && k < acts.count; k++) {
        int p = -1;
        for (int i = 0; i < legal.count && p < 0; i++)
          if (legal.moves[i] == acts.move[k]) p = i;
        same = acts.index[k] == idx[k] && p == pos[k];
      }
      if (!same && actBad++ == 0) {
        std::fprintf(stderr, "  first action mismatch: game %d decision %d seat %d: %d actions vs TS %ld\n", g, done,
                     seat, acts.count, nacts);
        for (int k = 0; k < acts.count && k < 30; k++) std::fprintf(stderr, " %d", acts.index[k]);
        std::fprintf(stderr, "\n TS:");
        for (long k = 0; k < nacts && k < 30; k++) std::fprintf(stderr, " %ld@%ld", idx[k], pos[k]);
        std::fprintf(stderr, "\n");
      }
      if (acts.count > 0) {
        int chosen = -1;
        xPolicyMove(st, seat, net, 0.0, nullptr, nullptr, &chosen);
        if (chosen != best && pickBad++ == 0)
          std::fprintf(stderr, "  first choice mismatch: game %d decision %d: %d vs TS %ld\n", g, done, chosen, best);
        // The search's cheap path (only the legal actions' logits) is the same net bit for bit.
        static float all[XPOLICY_OUT];
        float some[MAX_X_ACTIONS];
        net.logits(st, seat, all);
        net.logitsSome(st, seat, acts.index, acts.count, some);
        bool equal = chosen >= 0 && xPolicyGreedy(st, seat, net) == acts.move[chosen];
        for (int k = 0; k < acts.count; k++) equal = equal && std::memcmp(&some[k], &all[acts.index[k]], 4) == 0;
        if (!equal) fastBad++;
      }
      if (pick < 0 || pick >= legal.count) {
        lost = true;
        return legal.moves[0];
      }
      return legal.moves[pick];
    };
    int guard = 0;
    while (!isGameOver(st) && !lost && done < dcount && guard++ < 5000) {
      if (st.phase == Phase::Selecting) {
        for (int i = 0; i < st.n && !lost; i++)
          if (!st.hasSelection[i]) applySelection(st, i, decide(i));
        if (st.phase == Phase::Revealing) applyReveal(st);
      } else if (st.phase == Phase::Revealing) {
        applyReveal(st);
      } else {
        int ap = activePlayer(st);
        applyPendingAction(st, ap, decide(ap));
      }
    }
    if (!isGameOver(st) || done != dcount) {
      endBad++;
      std::fprintf(stderr, "  game %d did not follow the trace (%d of %d decisions)\n", g, done, dcount);
      return;  // the stream is out of step
    }
    GameResult r = scoreFinal(st);
    for (int i = 0; i < n; i++) {
      long t;
      in >> t;
      if (t != r.totals[i]) endBad++;
    }
  }
  std::fprintf(stderr, "  scholar-x parity: %d decisions, %d feature / %d action / %d choice mismatches\n", decisions,
               featBad, actBad, pickBad);
  CHECK_EQ(featBad, 0);
  CHECK_EQ(actBad, 0);
  CHECK_EQ(pickBad, 0);
  CHECK_EQ(fastBad, 0);
  CHECK_EQ(endBad, 0);
}

TEST_CASE("xpolicy: a seat never reads another seat's hand, face-down Leaders, draft or Islands") {
  for (uint8_t flags : {uint8_t(1), uint8_t(5), uint8_t(7)}) {
    GameState st = createInitialState(77 + flags, SideMode::Random, true, 5, flags);
    static float a[XFEATS], b[XFEATS];
    xFeatures(st, 0, a);
    GameState o = st;
    for (int s = 1; s < st.n; s++) {
      // Rotate the other seats' hidden holdings among themselves.
      int from = 1 + (s % (st.n - 1));
      std::memcpy(o.hands[s], st.hands[from], sizeof o.hands[s]);
      o.handCount[s] = st.handCount[from];
      std::memcpy(o.players[s].leaderHand, st.players[from].leaderHand, sizeof o.players[s].leaderHand);
      std::memcpy(o.leaderDraft[s], st.leaderDraft[from], sizeof o.leaderDraft[s]);
      std::memcpy(o.islandOffers[s], st.islandOffers[from], sizeof o.islandOffers[s]);
    }
    // Hand sizes are public; keep them so only the contents differ.
    for (int s = 1; s < st.n; s++) o.handCount[s] = st.handCount[s];
    xFeatures(o, 0, b);
    CHECK(std::memcmp(a, b, sizeof a) == 0);
  }
}
