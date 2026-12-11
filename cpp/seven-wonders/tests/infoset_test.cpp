#include <algorithm>
#include <vector>
#include <cstring>

#include "sw/architect.hpp"
#include "sw/engine.hpp"
#include "sw/infoset.hpp"
#include "sw/rules.hpp"
#include "sw/setup.hpp"
#include "tinytest.hpp"

using namespace sw;

namespace {

// Drive an all-Architect game, calling `check(st, hist, seat)` at every decision.
template <class F>
void walkGame(uint32_t seed, int n, bool edifice, F check, bool architects = false) {
  GameState st = createInitialState(seed, SideMode::Random, edifice, n);
  History hist;
  for (int i = 0; i < n; i++) hist.architect[i] = architects;
  while (!isGameOver(st)) {
    if (st.phase == Phase::Selecting) {
      Move picks[MAX_N];
      for (int i = 0; i < n; i++) {
        check(st, hist, i);
        picks[i] = architectMove(st, i);
      }
      for (int i = 0; i < n; i++) applySelection(st, i, picks[i]);
      recordReveal(hist, st);
      applyReveal(st);
    } else {
      int ap = activePlayer(st);
      check(st, hist, ap);
      Move m = architectMove(st, ap);
      recordPending(hist, st, ap, m);
      applyPendingAction(st, ap, m);
    }
  }
}

bool sameState(const GameState& a, const GameState& b) {
  return std::memcmp(&a, &b, sizeof(GameState)) == 0;
}

}  // namespace

TEST_CASE("infoset: a sampled world keeps everything the seat can see") {
  int bad = 0, checks = 0;
  for (int g = 0; g < 10; g++) {
    int n = 3 + g % 5;
    walkGame(9000u + g, n, g % 2 == 1, [&](const GameState& st, const History& h, int me) {
      InfoSet info = buildInfoSet(st, h, me);
      Rng rng(uint32_t(g * 77 + me));
      GameState d = sampleWorld(st, info, rng);
      checks++;
      bool ok = d.n == st.n && d.age == st.age && d.turn == st.turn && d.phase == st.phase &&
                d.discardCount == st.discardCount;
      for (int i = 0; i < st.n; i++) {
        ok = ok && d.handCount[i] == st.handCount[i];
        ok = ok && std::memcmp(&d.players[i], &st.players[i], sizeof(PlayerState)) == 0;
      }
      for (int k = 0; k < st.handCount[me]; k++) ok = ok && d.hands[me][k] == st.hands[me][k];
      // Every card dealt into hands or the pile is one the true table holds there or face down.
      int have[256] = {}, want[256] = {};
      for (int i = 0; i < st.n; i++)
        for (int k = 0; k < st.handCount[i]; k++) {
          have[d.hands[i][k]]++;
          want[st.hands[i][k]]++;
        }
      for (int i = 0; i < st.discardCount; i++) {
        have[d.discard[i]]++;
        want[st.discard[i]]++;
      }
      for (const HistTurn& t : h.turns)
        for (int s = 0; s < st.n; s++)
          if (t.plays[s].kind == 1) want[t.plays[s].card]++;
      for (const HistPending& p : h.pendings)
        if (p.play.kind == 1) want[p.play.card]++;
      int guildsHave = 0, guildsWant = 0;
      for (int c = 0; c < NUM_CARD_TYPES; c++) {
        if (cardType(c).isGuild()) {
          guildsHave += have[c];
          guildsWant += want[c];
        } else if (have[c] > want[c]) {
          ok = false;
        }
      }
      ok = ok && guildsHave <= guildsWant;
      if (info.keepPile)
        for (int i = 0; i < st.discardCount; i++) ok = ok && d.discard[i] == st.discard[i];
      if (!ok && bad++ == 0)
        std::fprintf(stderr, "  first bad world: game %d n %d age %d turn %d seat %d\n", g, n, st.age,
                     st.turn, me);
    });
  }
  CHECK(checks > 500);
  CHECK_EQ(bad, 0);
}

TEST_CASE("infoset: what the seat hasn't seen can't change the worlds it samples") {
  // Swap one card between two hands the seat has never held (and between the
  // later Ages' decks): the worlds sampled must be byte-for-byte the same.
  int compared = 0, differ = 0;
  for (int g = 0; g < 10; g++) {
    int n = 4 + g % 4;
    walkGame(4242u + g, n, g % 2 == 0, [&](const GameState& st, const History& h, int me) {
      if (st.phase != Phase::Selecting) return;
      InfoSet info = buildInfoSet(st, h, me);
      // Two other seats in the seat's unseen pool: hand slots of the `guilds`-or-last group.
      const InfoGroup* pool = nullptr;
      for (const InfoGroup& gr : info.groups)
        if (gr.hand.size() >= 2) {
          bool twoSeats = false;
          for (const HandSlot& s : gr.hand) twoSeats |= s.seat != gr.hand[0].seat;
          if (twoSeats && gr.pileTrue.size() + gr.hand.size() == gr.cards.size()) pool = &gr;
        }
      GameState alt = st;
      if (pool) {
        HandSlot a = pool->hand[0], b = pool->hand.back();
        std::swap(alt.hands[a.seat][a.idx], alt.hands[b.seat][b.idx]);
      }
      if (st.age < 3 && st.deck3Count > 1) std::swap(alt.deck3[0], alt.deck3[st.deck3Count - 1]);
      if (st.age < 2 && st.deck2Count > 1) std::swap(alt.deck2[0], alt.deck2[st.deck2Count - 1]);
      InfoSet altInfo = buildInfoSet(alt, h, me);
      Rng r1(77u + uint32_t(compared)), r2(77u + uint32_t(compared));
      GameState w1 = sampleWorld(st, info, r1), w2 = sampleWorld(alt, altInfo, r2);
      compared++;
      if (!sameState(w1, w2)) differ++;
    });
  }
  CHECK(compared > 200);
  CHECK_EQ(differ, 0);
}

TEST_CASE("infoset: with Architect opponents, a hand the seat has passed on is known exactly") {
  // Every holder since is deterministic and its hand known, so even its
  // face-down picks follow: the sampled hand must be the true one.
  int hands = 0, wrong = 0, worlds = 0, bad = 0;
  for (int g = 0; g < 8; g++) {
    int n = 3 + g % 5;
    walkGame(
        777u + g, n, g % 2 == 1,
        [&](const GameState& st, const History& h, int me) {
          if (st.phase != Phase::Selecting || st.turn < 2) return;
          InfoSet info = buildInfoSet(st, h, me);
          if (!info.age.on) return;
          Rng rng(uint32_t(g * 31 + me + st.turn));
          GameState d = sampleWorld(st, info, rng);
          worlds++;
          for (int i = 0; i < st.n; i++) bad += d.handCount[i] != st.handCount[i];
          for (const HandPath& P : info.age.paths) {
            if (P.seat == me || P.unknown > 0) continue;
            hands++;
            std::vector<uint8_t> a(d.hands[P.seat], d.hands[P.seat] + d.handCount[P.seat]);
            std::vector<uint8_t> b(st.hands[P.seat], st.hands[P.seat] + st.handCount[P.seat]);
            std::sort(a.begin(), a.end());
            std::sort(b.begin(), b.end());
            if (a != b) wrong++;
          }
        },
        true);
  }
  std::fprintf(stderr, "  inference: %d passed-on hands in %d worlds, %d not exact\n", hands, worlds, wrong);
  CHECK(hands > 200);
  CHECK_EQ(wrong, 0);
  CHECK_EQ(bad, 0);
}
