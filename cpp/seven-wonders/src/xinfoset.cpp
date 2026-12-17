// What one seat may know of a Leaders / Cities / Armada game's hidden state, and
// the worlds sampled from it (the expansion half of infoset.cpp).
//
// Hidden besides the base game's cards:
// - Age cards of a randomly drawn kind: which guilds, which Black cards (Cities)
//   and which Armada cards are in each Age's deck. A hidden card of such a kind
//   the seat hasn't seen is redrawn from the cards of its kind it hasn't seen
//   (substituteKinds), so a world never tells which ones the deal really drew.
//   During the Leaders draft the Age I hands are face down, the seat's own too.
// - Leaders: the other seats' hands and draft hands, the box (its order too).
//   The seat knows the Leaders it holds, every recruited / entombed one, the ones
//   it sold or buried (they went back to the box) and — from the draft's deal —
//   the hands it was passed: a Leader it saw and passed on is with one of the
//   seats the hand went to next (or in the box, once one of them sold a Leader
//   face down, Age III's leftovers went back, or Roma Night drew from it).
// - Islands: each level's deck order and the other seats' offers; only the kept
//   Islands and the seat's own offer are known.
// - The mid-game RNG (Island reshuffles): redrawn, it would tell the future.
#include <algorithm>
#include <bit>

#include "sw/cards.hpp"
#include "sw/infoset.hpp"
#include "sw/xdata.hpp"
#include "sw/xengine.hpp"

namespace sw {

namespace {

// A card's random kind: 0 none (always in the deck), 1 guild, 2..4 Black of Age
// 1..3, 5..7 Armada of Age 1..3.
int kindOfCard(int c) {
  const Card& def = cardType(c);
  if (c < NUM_CARD_TYPES) return def.isGuild() ? 1 : 0;
  if (c >= CITIES_FIRST && c < CITIES_FIRST + NUM_CITIES_CARDS) return 1 + def.age;
  if (c >= ARMADA_FIRST && c < ARMADA_FIRST + NUM_ARMADA_CARDS) return 4 + def.age;
  return 0;
}

bool kindInGame(int c, const GameState& st) {
  if (c >= ARMADA_FIRST && c < ARMADA_FIRST + NUM_ARMADA_CARDS) return cardType(c).minPlayers <= st.n;
  return true;
}

using LeaderSet = uint64_t;  // bit per LEADERS id (55 < 64)
inline LeaderSet bitOf(int l) { return LeaderSet(1) << l; }

}  // namespace

void markKinds(std::vector<uint8_t>& cards, const XKnowledge& x) {
  for (uint8_t& c : cards) {
    if (c >= KIND_MARK) continue;
    int k = kindOfCard(c);
    if (k > 0 && !x.seen[c]) c = uint8_t(KIND_MARK + k);
  }
}

void fillKinds(const std::vector<uint8_t*>& slots, const GameState& st, const XKnowledge& x, Rng& rng) {
  for (int k = 1; k < 8; k++) {
    std::vector<uint8_t*> mine;
    for (uint8_t* p : slots)
      if (*p == KIND_MARK + k) mine.push_back(p);
    if (mine.empty()) continue;
    std::vector<uint8_t> cand;
    for (int c = 0; c < NUM_ALL_CARD_TYPES; c++)
      if (kindOfCard(c) == k && kindInGame(c, st) && !x.seen[c]) cand.push_back(uint8_t(c));
    shuffle(cand.data(), int(cand.size()), rng);
    // (Fewer candidates than places can't happen: the truth is one answer.)
    for (size_t i = 0; i < mine.size(); i++) *mine[i] = cand.empty() ? 0 : cand[i % cand.size()];
  }
}

void buildXKnowledge(InfoSet& info, const GameState& st, const History& h, int me) {
  XKnowledge& x = info.x;
  x.on = true;
  const int n = st.n;
  const bool drafting = st.step == XStep::Draft;

  // ── Age cards seen ──
  auto see = [&](uint8_t c) { x.seen[c] = true; };
  if (!drafting)
    for (int i = 0; i < st.handCount[me]; i++) see(st.hands[me][i]);
  for (int p = 0; p < n; p++)
    for (int t = 0; t < st.players[p].numTableau; t++) see(st.players[p].tableau[t]);
  for (const HistTurn& t : h.turns)
    if (t.plays[me].kind != 3 && !t.plays[me].leader) see(t.plays[me].card);
  for (const HistPending& p : h.pendings)
    if (p.seat == me && p.play.kind != 3 && !p.play.leader) see(p.play.card);
  for (const InfoGroup& g : info.groups)
    if (!g.subst)
      for (uint8_t c : g.cards) see(c);  // hands it held this Age
  if (info.keepPile)
    for (int i = 0; i < st.discardCount; i++) see(st.discard[i]);

  if (!(st.xflags & X_LEADERS)) return;

  // ── Leaders ──
  bool inGame[NUM_LEADERS] = {};
  for (int l = 0; l < NUM_LEADERS; l++) inGame[l] = LEADERS[l].deck != DeckCities || (st.xflags & X_CITIES);
  LeaderSet located = 0;
  for (int p = 0; p < n; p++) {
    const PlayerState& pl = st.players[p];
    for (int k = 0; k < pl.numLeaders; k++) located |= bitOf(pl.leaders[k]);
    for (int k = 0; k < pl.numEntombed; k++) located |= bitOf(pl.entombed[k]);
  }
  const PlayerState& mine = st.players[me];
  for (int k = 0; k < mine.numLeaderHand; k++) located |= bitOf(mine.leaderHand[k]);
  if (st.hasDraft)
    for (int k = 0; k < st.draftCount[me]; k++) located |= bitOf(st.leaderDraft[me][k]);

  // Who has sold or buried a Leader (public: the card went face down), and which
  // ones the seat itself put in the box.
  bool faceDown[MAX_N] = {};
  LeaderSet box = 0;
  // Every Leader a seat ever held (the truth: only used to work out what the
  // seat itself was passed in the draft).
  LeaderSet owned[MAX_N] = {};
  for (int p = 0; p < n; p++) {
    const PlayerState& pl = st.players[p];
    for (int k = 0; k < pl.numLeaderHand; k++) owned[p] |= bitOf(pl.leaderHand[k]);
    for (int k = 0; k < pl.numLeaders; k++) owned[p] |= bitOf(pl.leaders[k]);
    for (int k = 0; k < pl.numEntombed; k++) owned[p] |= bitOf(pl.entombed[k]);
  }
  auto leaderPlay = [&](int seat, const HistPlay& pl) {
    if (!pl.leader || pl.kind == 3 || pl.card >= NUM_LEADERS) return;
    owned[seat] |= bitOf(pl.card);
    if (pl.kind == 1 || pl.kind == 2) {
      faceDown[seat] = true;
      if (seat == me) box |= bitOf(pl.card);
    }
  };
  for (const HistTurn& t : h.turns)
    for (int s = 0; s < n; s++) leaderPlay(s, t.plays[s]);
  for (const HistPending& p : h.pendings) leaderPlay(p.seat, p.play);
  box &= ~located;
  // (More Leaders known in the box than it holds: some were drawn back out.)
  while (std::popcount(box) > st.leaderBoxCount) box &= box - 1;
  for (int l = 0; l < NUM_LEADERS; l++)
    if (box & bitOf(l)) x.boxKnown.push_back(uint8_t(l));

  const uint16_t others = uint16_t(((1u << n) - 1) & ~(1u << me));
  uint16_t mask[NUM_LEADERS];
  for (int l = 0; l < NUM_LEADERS; l++) mask[l] = uint16_t(others | BOX_OK);

  // The draft's hands the seat was passed. A hand dealt to seat s is held at pick
  // k by holder[k] (passed right each pick); what was left in it when the seat
  // held it = the deal minus what the earlier holders kept (deal ∩ everything
  // they held: a superset at worst, so the sighting is never more than was seen).
  bool dealOk = h.hasDeal;
  LeaderSet dealt[MAX_N] = {};
  for (int s = 0; s < n && dealOk; s++)
    for (int k = 0; k < DRAFT_HAND; k++) {
      int l = h.deal[s][k];
      if (l >= NUM_LEADERS || !inGame[l] || (dealt[s] & bitOf(l))) dealOk = false;
      else dealt[s] |= bitOf(l);
    }
  for (int s = 0; s < n && dealOk; s++)
    for (int t = 0; t < s; t++)
      if (dealt[s] & dealt[t]) dealOk = false;
  const int picks = st.hasDraft ? mine.numLeaderHand : DRAFT_HAND;
  auto holders = [&](int s, int* hd) {
    hd[1] = s;
    for (int k = 2; k <= DRAFT_HAND + 1; k++) hd[k] = rightOf(hd[k - 1], n);
  };
  auto leftIn = [&](int s, const int* hd, int k) {
    LeaderSet left = dealt[s];
    for (int j = 1; j < k; j++) left &= ~(dealt[s] & owned[hd[j]]);
    return left;
  };
  if (dealOk && st.hasDraft) {
    // The deal must explain the draft hand the seat holds now.
    for (int s = 0; s < n; s++) {
      int hd[DRAFT_HAND + 2];
      holders(s, hd);
      if (picks + 1 > DRAFT_HAND || hd[picks + 1] != me) continue;
      LeaderSet now = 0;
      for (int k = 0; k < st.draftCount[me]; k++) now |= bitOf(st.leaderDraft[me][k]);
      if (leftIn(s, hd, picks + 1) != now) dealOk = false;
    }
  }
  if (dealOk) {
    const bool age3Back = st.age == 3 && st.turn >= 1;  // Age III's leftovers went back to the box
    int roma = -1;
    for (int p = 0; p < n; p++)
      if (p != me && st.players[p].wonderId == Roma && st.players[p].side == 1 && st.players[p].stagesBuilt > 0)
        roma = p;
    for (int s = 0; s < n; s++) {
      int hd[DRAFT_HAND + 2];
      holders(s, hd);
      for (int k = 1; k <= std::min(picks, DRAFT_HAND); k++) {
        if (hd[k] != me) continue;
        LeaderSet seen = leftIn(s, hd, k) & ~owned[me] & ~located;
        const int last = st.hasDraft ? picks + 1 : DRAFT_HAND;
        uint16_t m = 0;
        bool boxOk = age3Back;
        for (int j = k + 1; j <= last; j++) {
          if (hd[j] == me) continue;
          m |= uint16_t(1u << hd[j]);
          boxOk = boxOk || faceDown[hd[j]];
        }
        if (m == 0) continue;
        if (boxOk) {
          m |= BOX_OK;
          if (roma >= 0) m |= uint16_t(1u << roma);
        }
        for (int l = 0; l < NUM_LEADERS; l++)
          if (seen & bitOf(l)) mask[l] &= m;
      }
    }
  }
  for (int l = 0; l < NUM_LEADERS; l++) {
    if (!inGame[l] || (located & bitOf(l)) || (box & bitOf(l))) continue;
    x.leaderPool.push_back(uint8_t(l));
    x.leaderMask.push_back(mask[l] ? mask[l] : uint16_t(others | BOX_OK));
  }
}

void sampleXWorld(GameState& d, const GameState& st, const InfoSet& info, Rng& rng) {
  const XKnowledge& x = info.x;
  const int me = info.me, n = st.n;
  d.rngState = uint32_t(rng.next() * 4294967296.0);

  // ── Leaders ──
  if (st.xflags & X_LEADERS) {
    struct Slot {
      int8_t seat;   // -1: the box
      uint8_t kind;  // 0 hand, 1 draft, 2 box
      uint8_t idx;
    };
    std::vector<Slot> slots;
    for (int p = 0; p < n; p++) {
      if (p == me) continue;
      for (int k = 0; k < st.players[p].numLeaderHand; k++) slots.push_back({int8_t(p), 0, uint8_t(k)});
      if (st.hasDraft)
        for (int k = 0; k < st.draftCount[p]; k++) slots.push_back({int8_t(p), 1, uint8_t(k)});
    }
    for (int k = 0; k < st.leaderBoxCount; k++) slots.push_back({-1, 2, uint8_t(k)});
    std::vector<uint8_t> fill(slots.size(), 255);
    std::vector<int> freeBox;
    for (size_t i = 0; i < slots.size(); i++)
      if (slots[i].kind == 2) freeBox.push_back(int(i));
    if (x.leaderPool.size() + x.boxKnown.size() == slots.size()) {
      shuffle(freeBox.data(), int(freeBox.size()), rng);
      for (size_t i = 0; i < x.boxKnown.size() && i < freeBox.size(); i++) fill[freeBox[i]] = x.boxKnown[i];
      // Most constrained Leaders first, each into a free slot its mask allows.
      std::vector<int> order(x.leaderPool.size());
      for (size_t i = 0; i < order.size(); i++) order[i] = int(i);
      shuffle(order.data(), int(order.size()), rng);
      std::stable_sort(order.begin(), order.end(), [&](int a, int b) {
        return std::popcount(unsigned(x.leaderMask[a])) < std::popcount(unsigned(x.leaderMask[b]));
      });
      std::vector<int> open;
      for (int pi : order) {
        uint16_t m = x.leaderMask[pi];
        open.clear();
        for (size_t i = 0; i < slots.size(); i++) {
          if (fill[i] != 255) continue;
          bool ok = slots[i].kind == 2 ? (m & BOX_OK) != 0 : ((m >> slots[i].seat) & 1) != 0;
          if (ok) open.push_back(int(i));
        }
        if (open.empty())
          for (size_t i = 0; i < slots.size(); i++)
            if (fill[i] == 255) open.push_back(int(i));
        if (open.empty()) break;
        fill[open[rng.below(int(open.size()))]] = x.leaderPool[pi];
      }
    } else {
      // Counts that don't add up (never in a game played by the engine): redeal
      // the hidden Leaders among themselves.
      std::vector<uint8_t> pool;
      for (const Slot& s : slots)
        pool.push_back(s.kind == 2   ? st.leaderBox[s.idx]
                       : s.kind == 1 ? st.leaderDraft[s.seat][s.idx]
                                     : st.players[s.seat].leaderHand[s.idx]);
      std::sort(pool.begin(), pool.end());
      shuffle(pool.data(), int(pool.size()), rng);
      for (size_t i = 0; i < slots.size(); i++) fill[i] = pool[i];
    }
    for (size_t i = 0; i < slots.size(); i++) {
      const Slot& s = slots[i];
      uint8_t l = fill[i] == 255 ? 0 : fill[i];
      if (s.kind == 2) d.leaderBox[s.idx] = l;
      else if (s.kind == 1) d.leaderDraft[s.seat][s.idx] = l;
      else d.players[s.seat].leaderHand[s.idx] = l;
    }
  }

  // ── Islands ──
  if (st.xflags & X_ARMADA) {
    int offerLevel[MAX_N] = {};
    for (int p = 0; p < n; p++) {
      if (st.islandOfferCount[p] <= 0) continue;
      offerLevel[p] = ISLANDS[st.islandOffers[p][0]].level;  // public: the pending choice names it
      for (int i = 0; i < st.pendingCount; i++)
        if (st.pendingQueue[i].kind == PendingKind::Island && st.pendingQueue[i].player == p &&
            st.pendingQueue[i].level)
          offerLevel[p] = st.pendingQueue[i].level;
    }
    for (int level = 1; level <= 3; level++) {
      bool known[NUM_ISLANDS] = {};
      for (int p = 0; p < n; p++)
        for (int k = 0; k < st.players[p].numIslands; k++) known[st.players[p].islands[k]] = true;
      if (offerLevel[me] == level)
        for (int k = 0; k < st.islandOfferCount[me]; k++) known[st.islandOffers[me][k]] = true;
      std::vector<uint8_t*> slots;
      std::vector<uint8_t> truth;
      for (int k = 0; k < st.islandDeckCount[level - 1]; k++) {
        slots.push_back(&d.islandDecks[level - 1][k]);
        truth.push_back(st.islandDecks[level - 1][k]);
      }
      for (int p = 0; p < n; p++)
        if (p != me && offerLevel[p] == level)
          for (int k = 0; k < st.islandOfferCount[p]; k++) {
            slots.push_back(&d.islandOffers[p][k]);
            truth.push_back(st.islandOffers[p][k]);
          }
      std::vector<uint8_t> pool;
      for (int i = 0; i < NUM_ISLANDS; i++)
        if (ISLANDS[i].level == level && !known[i]) pool.push_back(uint8_t(i));
      if (pool.size() != slots.size()) {
        pool = truth;  // never in a game played by the engine
        std::sort(pool.begin(), pool.end());
      }
      shuffle(pool.data(), int(pool.size()), rng);
      for (size_t i = 0; i < slots.size(); i++) *slots[i] = pool[i];
    }
  }
}

}  // namespace sw
