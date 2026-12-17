// Leaders / Cities / Armada: what a seat may know (xinfoset.cpp) — sampled worlds
// keep everything public and the seat's own, account for every Leader, Island and
// card exactly once, and never change with anything the seat hasn't seen.
#include <algorithm>
#include <cstring>
#include <vector>

#include "sw/engine.hpp"
#include "sw/infoset.hpp"
#include "sw/rules.hpp"
#include "sw/setup.hpp"
#include "sw/xdata.hpp"
#include "sw/xengine.hpp"
#include "tinytest.hpp"

using namespace sw;

namespace {

// A game played by random legal moves (any expansion decision comes up), calling
// `check(st, hist, seat)` at every decision.
template <class F>
void walkX(uint32_t seed, int n, uint8_t flags, bool edifice, F check) {
  GameState st = createInitialState(seed, SideMode::Random, edifice, n, flags);
  History hist;
  Rng rng(seed ^ 0xC0FFEEu);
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

bool sameState(const GameState& a, const GameState& b) { return std::memcmp(&a, &b, sizeof(GameState)) == 0; }

const uint8_t FLAG_SETS[] = {X_LEADERS, X_CITIES, X_ARMADA, X_LEADERS | X_CITIES | X_ARMADA, X_LEADERS | X_ARMADA};

bool leaderInGame(int l, const GameState& st) {
  return LEADERS[l].deck != DeckCities || (st.xflags & X_CITIES);
}

}  // namespace

TEST_CASE("xinfoset: a sampled world keeps what the seat sees and accounts for everything once") {
  int checks = 0, bad = 0;
  for (int g = 0; g < 15; g++) {
    const int n = 3 + 2 * (g % 3);
    const uint8_t flags = FLAG_SETS[g % 5];
    walkX(7100u + g, n, flags, g % 2 == 1, [&](const GameState& st, const History& h, int me) {
      InfoSet info = buildInfoSet(st, h, me);
      Rng rng(uint32_t(g * 131 + me + st.turn));
      GameState d = sampleWorld(st, info, rng);
      checks++;
      bool ok = d.n == st.n && d.age == st.age && d.turn == st.turn && d.phase == st.phase &&
                d.step == st.step && d.discardCount == st.discardCount && d.leaderBoxCount == st.leaderBoxCount;
      for (int i = 0; i < st.n; i++) {
        PlayerState a = d.players[i], b = st.players[i];
        if (i != me) std::memcpy(a.leaderHand, b.leaderHand, sizeof a.leaderHand);  // redealt
        ok = ok && std::memcmp(&a, &b, sizeof a) == 0 && d.handCount[i] == st.handCount[i] &&
             d.draftCount[i] == st.draftCount[i] && d.islandOfferCount[i] == st.islandOfferCount[i];
      }
      for (int l = 0; l < 3; l++) ok = ok && d.islandDeckCount[l] == st.islandDeckCount[l];
      const bool drafting = st.step == XStep::Draft;
      for (int k = 0; k < st.handCount[me] && !drafting; k++) ok = ok && d.hands[me][k] == st.hands[me][k];
      for (int k = 0; k < st.draftCount[me]; k++) ok = ok && d.leaderDraft[me][k] == st.leaderDraft[me][k];
      if (st.islandOfferCount[me] > 0)
        for (int k = 0; k < st.islandOfferCount[me]; k++) ok = ok && d.islandOffers[me][k] == st.islandOffers[me][k];
      if (info.keepPile)
        for (int i = 0; i < st.discardCount; i++) ok = ok && d.discard[i] == st.discard[i];
      // Every Leader of the game exactly once (hands, draft hands, box, recruited, entombed).
      if (st.xflags & X_LEADERS) {
        int seen[NUM_LEADERS] = {};
        for (int p = 0; p < st.n; p++) {
          const PlayerState& pl = d.players[p];
          for (int k = 0; k < pl.numLeaderHand; k++) seen[pl.leaderHand[k]]++;
          for (int k = 0; k < pl.numLeaders; k++) seen[pl.leaders[k]]++;
          for (int k = 0; k < pl.numEntombed; k++) seen[pl.entombed[k]]++;
          if (d.hasDraft)
            for (int k = 0; k < d.draftCount[p]; k++) seen[d.leaderDraft[p][k]]++;
        }
        for (int k = 0; k < d.leaderBoxCount; k++) seen[d.leaderBox[k]]++;
        for (int l = 0; l < NUM_LEADERS; l++) ok = ok && seen[l] == (leaderInGame(l, st) ? 1 : 0);
      }
      // Every Island exactly once (decks, offers, kept).
      if (st.xflags & X_ARMADA) {
        int seen[NUM_ISLANDS] = {};
        for (int l = 0; l < 3; l++)
          for (int k = 0; k < d.islandDeckCount[l]; k++) seen[d.islandDecks[l][k]]++;
        for (int p = 0; p < st.n; p++) {
          for (int k = 0; k < d.islandOfferCount[p]; k++) seen[d.islandOffers[p][k]]++;
          for (int k = 0; k < d.players[p].numIslands; k++) seen[d.players[p].islands[k]]++;
        }
        int true_[NUM_ISLANDS] = {};
        for (int l = 0; l < 3; l++)
          for (int k = 0; k < st.islandDeckCount[l]; k++) true_[st.islandDecks[l][k]]++;
        for (int p = 0; p < st.n; p++) {
          for (int k = 0; k < st.islandOfferCount[p]; k++) true_[st.islandOffers[p][k]]++;
          for (int k = 0; k < st.players[p].numIslands; k++) true_[st.players[p].islands[k]]++;
        }
        for (int i = 0; i < NUM_ISLANDS; i++) ok = ok && seen[i] == true_[i];
      }
      // No expansion Age card twice anywhere visible to a world (hands, pile, boards, decks).
      int cnt[NUM_ALL_CARD_TYPES_CT] = {};
      for (int p = 0; p < st.n; p++) {
        for (int k = 0; k < d.handCount[p]; k++) cnt[d.hands[p][k]]++;
        for (int k = 0; k < d.players[p].numTableau; k++) cnt[d.players[p].tableau[k]]++;
      }
      for (int k = 0; k < d.discardCount; k++) cnt[d.discard[k]]++;
      for (int k = 0; k < d.deck2Count && st.age < 2; k++) cnt[d.deck2[k]]++;
      for (int k = 0; k < d.deck3Count && st.age < 3; k++) cnt[d.deck3[k]]++;
      for (int c = NUM_CARD_TYPES; c < NUM_ALL_CARD_TYPES; c++) ok = ok && cnt[c] <= 1;
      for (int c = 0; c < NUM_CARD_TYPES; c++)
        if (cardType(c).isGuild()) ok = ok && cnt[c] <= 1;
      if (!ok && bad++ == 0) {
        std::fprintf(stderr, "  first bad world: game %d n %d flags %d age %d turn %d step %d phase %d seat %d\n", g, n,
                     int(flags), st.age, st.turn, int(st.step), int(st.phase), me);
        for (int c = 0; c < NUM_ALL_CARD_TYPES; c++)
          if (cnt[c] > 1 && (c >= NUM_CARD_TYPES || cardType(c).isGuild())) std::fprintf(stderr, "   card %d x%d\n", c, cnt[c]);
        std::fprintf(stderr, "   deck2 %d deck3 %d pile %d hands", d.deck2Count, d.deck3Count, d.discardCount);
        for (int p = 0; p < st.n; p++) std::fprintf(stderr, " %d", d.handCount[p]);
        std::fprintf(stderr, "\n   deck3:");
        for (int k = 0; k < d.deck3Count; k++) std::fprintf(stderr, " %d/%d", d.deck3[k], st.deck3[k]);
        for (int c = NUM_CARD_TYPES; c < NUM_ALL_CARD_TYPES; c++) {
          if (cnt[c] < 2) continue;
          auto where = [&](const GameState& w, const char* tag) {
            std::fprintf(stderr, "\n   %s %d seen%d:", tag, c, int(info.x.seen[c]));
            for (int p = 0; p < w.n; p++) {
              for (int k = 0; k < w.handCount[p]; k++) if (w.hands[p][k] == c) std::fprintf(stderr, " hand%d", p);
              for (int k = 0; k < w.players[p].numTableau; k++) if (w.players[p].tableau[k] == c) std::fprintf(stderr, " tab%d", p);
            }
            for (int k = 0; k < w.discardCount; k++) if (w.discard[k] == c) std::fprintf(stderr, " pile%d", k);
            for (int k = 0; k < w.deck2Count; k++) if (w.deck2[k] == c) std::fprintf(stderr, " d2");
            for (int k = 0; k < w.deck3Count; k++) if (w.deck3[k] == c) std::fprintf(stderr, " d3");
          };
          where(st, "truth");
          where(d, "world");
          for (auto& gr : info.groups) for (auto x : gr.cards) if (x == c) std::fprintf(stderr, " ingroup(s%d)", gr.subst);
        }
        std::fprintf(stderr, "\n   groups %zu:", info.groups.size());
        for (auto& gr : info.groups) std::fprintf(stderr, " [%zu cards %zu hand %zu pile s%d]", gr.cards.size(), gr.hand.size(), gr.pileTrue.size(), gr.subst);
        std::fprintf(stderr, "\n");
      }
    });
  }
  CHECK(checks > 1000);
  CHECK_EQ(bad, 0);
}

namespace {

// Sample twice from the same seed: from the truth and from a truth with a hidden part
// changed; the worlds must be byte-for-byte the same.
struct NoPeek {
  int compared = 0, differ = 0;
  void check(const GameState& st, const GameState& alt, const History& h, const History& altH, int me, uint32_t seed) {
    InfoSet a = buildInfoSet(st, h, me), b = buildInfoSet(alt, altH, me);
    for (int k = 0; k < 3; k++) {
      Rng r1(seed + k), r2(seed + k);
      GameState w1 = sampleWorld(st, a, r1), w2 = sampleWorld(alt, b, r2);
      compared++;
      if (!sameState(w1, w2)) differ++;
    }
  }
};

}  // namespace

TEST_CASE("xinfoset no-peek: the other seats' Leaders, the box and its order") {
  NoPeek np;
  for (int g = 0; g < 10; g++) {
    const int n = 3 + g % 5;
    walkX(7300u + g, n, X_LEADERS | (g % 2 ? X_CITIES : 0), false, [&](const GameState& st, const History& h, int me) {
      if (st.hasDraft || st.leaderBoxCount < 2) return;
      // Without the deal the seat knows nothing of the others' Leaders: swap one of
      // another seat's hand with one in the box, and reverse the box.
      History noDeal = h;
      noDeal.hasDeal = false;
      GameState alt = st;
      for (int p = 0; p < n; p++)
        if (p != me && alt.players[p].numLeaderHand > 0) {
          std::swap(alt.players[p].leaderHand[0], alt.leaderBox[alt.leaderBoxCount - 1]);
          break;
        }
      std::reverse(alt.leaderBox, alt.leaderBox + alt.leaderBoxCount);
      np.check(st, alt, noDeal, noDeal, me, 9100u + uint32_t(np.compared));
    });
  }
  std::fprintf(stderr, "  leaders: %d world pairs, %d differ\n", np.compared, np.differ);
  CHECK(np.compared > 200);
  CHECK_EQ(np.differ, 0);
}

TEST_CASE("xinfoset no-peek: the draft's other hands (and the seat's own Age I hand)") {
  NoPeek np;
  for (int g = 0; g < 10; g++) {
    const int n = 4 + g % 4;
    walkX(7400u + g, n, X_LEADERS | X_ARMADA, false, [&](const GameState& st, const History& h, int me) {
      if (st.step != XStep::Draft || st.draftCount[me] != DRAFT_HAND) return;
      // First pick: the seat has seen only its own 4. Swap a Leader between two other
      // seats' draft hands (and their deal), and a card between its own face-down Age I
      // hand and another seat's.
      int a = (me + 1) % n, b = (me + 2) % n;
      GameState alt = st;
      History altH = h;
      std::swap(alt.leaderDraft[a][1], alt.leaderDraft[b][2]);
      altH.hasDeal = true;
      for (int i = 0; i < n; i++)
        for (int k = 0; k < DRAFT_HAND; k++) altH.deal[i][k] = alt.leaderDraft[i][k];
      History truthH = h;
      truthH.hasDeal = true;
      for (int i = 0; i < n; i++)
        for (int k = 0; k < DRAFT_HAND; k++) truthH.deal[i][k] = st.leaderDraft[i][k];
      std::swap(alt.hands[me][0], alt.hands[a][3]);
      np.check(st, alt, truthH, altH, me, 9200u + uint32_t(np.compared));
    });
  }
  std::fprintf(stderr, "  draft: %d world pairs, %d differ\n", np.compared, np.differ);
  CHECK(np.compared >= 60);
  CHECK_EQ(np.differ, 0);
}

TEST_CASE("xinfoset no-peek: Island decks, other seats' offers and the mid-game RNG") {
  NoPeek np;
  int offers = 0;
  for (int g = 0; g < 12; g++) {
    const int n = 3 + g % 5;
    walkX(7500u + g, n, X_ARMADA | (g % 3 == 0 ? X_LEADERS : 0), g % 2 == 0,
          [&](const GameState& st0, const History& h, int me) {
            // Offers to other seats are rare at a decision under random play (two
            // explorers at once): every few decisions, hand one seat an offer from the
            // top of a deck, as an exploration would.
            GameState st = st0;
            if (np.compared % 3 == 0) {
              int p = (me + 1) % n, level = 1 + (np.compared / 3) % 3;
              uint8_t& len = st.islandDeckCount[level - 1];
              if (st.islandOfferCount[p] <= 0 && len >= 3) {
                st.islandOfferCount[p] = 2;
                for (int k = 0; k < 2; k++) st.islandOffers[p][k] = st.islandDecks[level - 1][k];
                for (int k = 2; k < len; k++) st.islandDecks[level - 1][k - 2] = st.islandDecks[level - 1][k];
                len = uint8_t(len - 2);
              }
            }
            GameState alt = st;
            alt.rngState ^= 0x9E3779B9u;
            for (int l = 0; l < 3; l++)
              std::reverse(alt.islandDecks[l], alt.islandDecks[l] + alt.islandDeckCount[l]);
            // Another seat's offer swaps an Island with its level's deck.
            for (int p = 0; p < n; p++) {
              if (p == me || st.islandOfferCount[p] <= 0) continue;
              int level = ISLANDS[st.islandOffers[p][0]].level;
              if (alt.islandDeckCount[level - 1] == 0) continue;
              std::swap(alt.islandOffers[p][0], alt.islandDecks[level - 1][0]);
              offers++;
              break;
            }
            np.check(st, alt, h, h, me, 9300u + uint32_t(np.compared));
          });
  }
  std::fprintf(stderr, "  islands: %d world pairs (%d with an offer swapped), %d differ\n", np.compared, offers,
               np.differ);
  CHECK(np.compared > 500);
  CHECK(offers > 0);
  CHECK_EQ(np.differ, 0);
}

TEST_CASE("xinfoset no-peek: which Black and Armada cards the deal drew") {
  // Swap a Black / Armada card the seat hasn't seen (in another seat's unseen hand
  // or a later Age's deck) for a card of the same kind left in the box.
  NoPeek np;
  int swaps = 0;
  for (int g = 0; g < 12; g++) {
    const int n = 3 + g % 5;
    walkX(7600u + g, n, X_CITIES | X_ARMADA, false, [&](const GameState& st, const History& h, int me) {
      if (st.phase != Phase::Selecting) return;
      InfoSet info = buildInfoSet(st, h, me);
      bool inGame[NUM_ALL_CARD_TYPES_CT] = {};
      for (int p = 0; p < n; p++) {
        for (int k = 0; k < st.handCount[p]; k++) inGame[st.hands[p][k]] = true;
        for (int k = 0; k < st.players[p].numTableau; k++) inGame[st.players[p].tableau[k]] = true;
      }
      for (int k = 0; k < st.discardCount; k++) inGame[st.discard[k]] = true;
      for (int k = 0; k < st.deck2Count; k++) inGame[st.deck2[k]] = true;
      for (int k = 0; k < st.deck3Count; k++) inGame[st.deck3[k]] = true;
      for (const HistTurn& t : h.turns)
        for (int s = 0; s < n; s++)
          if (!t.plays[s].leader) inGame[t.plays[s].card] = true;
      auto outOfGame = [&](int c) {
        const Card& def = cardType(c);
        for (int o = NUM_CARD_TYPES; o < NUM_ALL_CARD_TYPES; o++) {
          const Card& od = cardType(o);
          bool sameKind = od.age == def.age && (o >= ARMADA_FIRST) == (c >= ARMADA_FIRST) && od.minPlayers <= n;
          if (o != c && sameKind && !inGame[o] && !info.x.seen[o]) return o;
        }
        return -1;
      };
      GameState alt = st;
      bool done = false;
      // An unseen hand: one in a group the seat never held.
      for (const InfoGroup& gr : info.groups) {
        if (!gr.subst || done) continue;
        for (const HandSlot& s : gr.hand) {
          int c = st.hands[s.seat][s.idx];
          if (c < NUM_CARD_TYPES || info.x.seen[c]) continue;
          int o = outOfGame(c);
          if (o < 0) continue;
          alt.hands[s.seat][s.idx] = uint8_t(o);
          done = true;
          break;
        }
      }
      for (int k = 0; k < st.deck3Count && st.age < 3; k++) {
        int c = st.deck3[k];
        if (c < NUM_CARD_TYPES) continue;
        int o = outOfGame(c);
        if (o < 0) continue;
        alt.deck3[k] = uint8_t(o);
        done = true;
        break;
      }
      if (!done) return;
      swaps++;
      np.check(st, alt, h, h, me, 9400u + uint32_t(np.compared));
    });
  }
  std::fprintf(stderr, "  kinds: %d swaps, %d world pairs, %d differ\n", swaps, np.compared, np.differ);
  CHECK(swaps > 100);
  CHECK_EQ(np.differ, 0);
}

TEST_CASE("xinfoset no-peek: cards in hands the seat hasn't held (expansion games)") {
  NoPeek np;
  for (int g = 0; g < 10; g++) {
    const int n = 4 + g % 4;
    walkX(7700u + g, n, FLAG_SETS[g % 5], g % 2 == 1, [&](const GameState& st, const History& h, int me) {
      if (st.phase != Phase::Selecting || st.step == XStep::Draft) return;
      InfoSet info = buildInfoSet(st, h, me);
      const InfoGroup* pool = nullptr;
      for (const InfoGroup& gr : info.groups)
        if (gr.subst && gr.hand.size() >= 2) {
          bool twoSeats = false;
          for (const HandSlot& s : gr.hand) twoSeats |= s.seat != gr.hand[0].seat;
          if (twoSeats) pool = &gr;
        }
      if (!pool) return;
      GameState alt = st;
      HandSlot a = pool->hand[0], b = pool->hand.back();
      std::swap(alt.hands[a.seat][a.idx], alt.hands[b.seat][b.idx]);
      if (st.age < 2 && st.deck2Count > 1) std::swap(alt.deck2[0], alt.deck2[st.deck2Count - 1]);
      np.check(st, alt, h, h, me, 9500u + uint32_t(np.compared));
    });
  }
  std::fprintf(stderr, "  hands: %d world pairs, %d differ\n", np.compared, np.differ);
  CHECK(np.compared > 300);
  CHECK_EQ(np.differ, 0);
}

TEST_CASE("xinfoset: the draft's passed hands narrow where a seen Leader can be") {
  // After the draft every Leader the seat saw and passed on is with one of the
  // seats the hand went to next — never with a seat upstream of it, never in the
  // box (before anyone sells one).
  int leaders = 0, wrong = 0, games = 0;
  for (int g = 0; g < 8; g++) {
    const int n = 4 + g % 4;
    walkX(7800u + g, n, X_LEADERS, false, [&](const GameState& st, const History& h, int me) {
      if (st.step != XStep::Recruit || st.age != 1 || !h.hasDeal) return;
      InfoSet info = buildInfoSet(st, h, me);
      games++;
      for (size_t i = 0; i < info.x.leaderPool.size(); i++) {
        uint16_t m = info.x.leaderMask[i];
        if (m == uint16_t((((1u << n) - 1) & ~(1u << me)) | BOX_OK)) continue;  // never seen
        leaders++;
        int l = info.x.leaderPool[i];
        int holder = -1;
        for (int p = 0; p < n; p++)
          for (int k = 0; k < st.players[p].numLeaderHand; k++)
            if (st.players[p].leaderHand[k] == l) holder = p;
        if (holder < 0 || !((m >> holder) & 1) || (m & BOX_OK)) wrong++;
      }
    });
  }
  std::fprintf(stderr, "  draft knowledge: %d decisions, %d Leaders placed by it, %d wrong\n", games, leaders, wrong);
  CHECK(leaders > 50);
  CHECK_EQ(wrong, 0);
}
