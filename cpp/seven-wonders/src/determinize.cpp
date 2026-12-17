#include "sw/determinize.hpp"

#include <vector>

#include "sw/xdata.hpp"

namespace sw {

GameState determinize(const GameState& s, int me, Rng& rng) {
  GameState d = s;

  // Unknown opponent hands (>1 unheld; a lone unheld hand is pinned by elimination).
  int unk[MAX_N], nu = 0;
  for (int j = 0; j < s.n; j++)
    if (j != me && passDist(s.age, me, j, s.n) >= s.turn) unk[nu++] = j;

  if (nu > 1) {
    // Re-partition the union of the unknown hands' cards, keeping each seat's
    // (publicly known) hand size.
    uint8_t pool[MAX_N * MAX_HAND];
    int np = 0;
    for (int u = 0; u < nu; u++)
      for (int k = 0; k < s.handCount[unk[u]]; k++) pool[np++] = s.hands[unk[u]][k];
    shuffle(pool, np, rng);
    int idx = 0;
    for (int u = 0; u < nu; u++)
      for (int k = 0; k < s.handCount[unk[u]]; k++) d.hands[unk[u]][k] = pool[idx++];
  }

  // Decks me hasn't seen (future ages) get a fresh shuffle.
  if (s.age < 2) shuffle(d.deck2, d.deck2Count, rng);
  if (s.age < 3) shuffle(d.deck3, d.deck3Count, rng);

  // Leaders / Cities / Armada (coarse: the Strategist's InfoSet sampler is the exact
  // one): the other seats' Leaders, draft hands and the box pooled and redealt by
  // count, each Island level's deck pooled with the other seats' offers from it,
  // and the mid-game RNG redrawn. (Which Black / Armada cards the deal drew is not
  // redrawn here.)
  if (s.xflags) {
    std::vector<uint8_t> pool;
    for (int j = 0; j < s.n; j++) {
      if (j == me) continue;
      for (int k = 0; k < s.players[j].numLeaderHand; k++) pool.push_back(s.players[j].leaderHand[k]);
      if (s.hasDraft)
        for (int k = 0; k < s.draftCount[j]; k++) pool.push_back(s.leaderDraft[j][k]);
    }
    for (int k = 0; k < s.leaderBoxCount; k++) pool.push_back(s.leaderBox[k]);
    shuffle(pool.data(), int(pool.size()), rng);
    size_t idx = 0;
    for (int j = 0; j < s.n; j++) {
      if (j == me) continue;
      for (int k = 0; k < s.players[j].numLeaderHand; k++) d.players[j].leaderHand[k] = pool[idx++];
      if (s.hasDraft)
        for (int k = 0; k < s.draftCount[j]; k++) d.leaderDraft[j][k] = pool[idx++];
    }
    for (int k = 0; k < s.leaderBoxCount; k++) d.leaderBox[k] = pool[idx++];
    for (int l = 0; l < 3; l++) {
      std::vector<uint8_t*> slots;
      std::vector<uint8_t> isl;
      for (int k = 0; k < d.islandDeckCount[l]; k++) slots.push_back(&d.islandDecks[l][k]);
      for (int j = 0; j < s.n; j++)
        if (j != me)
          for (int k = 0; k < s.islandOfferCount[j]; k++)
            if (ISLANDS[s.islandOffers[j][k]].level == l + 1) slots.push_back(&d.islandOffers[j][k]);
      for (uint8_t* p : slots) isl.push_back(*p);
      shuffle(isl.data(), int(isl.size()), rng);
      for (size_t k = 0; k < slots.size(); k++) *slots[k] = isl[k];
    }
    d.rngState = uint32_t(rng.next() * 4294967296.0);
  }
  return d;
}

}  // namespace sw
