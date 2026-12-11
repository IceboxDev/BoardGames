#include "sw/payment.hpp"

#include <algorithm>
#include <cassert>
#include <vector>

#include "sw/wonders.hpp"

namespace sw {

namespace {
constexpr int MAXP = PAY_MAX_POOL;
}  // namespace

// Own production: wonder initial resource + ALL tableau production (any color) +
// built-stage production + Edifice bonus production. Entries are resource masks
// (multi-bit = choose one); single-resource producers expand by `count`.
int collectOwn(const GameState& st, int pi, uint8_t* out) {
  const PlayerState& p = st.players[pi];
  int n = 0;
  out[n++] = bit(Resource(wonderSide(p.wonderId, p.side).initialResource));
  for (int t = 0; t < p.numTableau; t++) {
    const Card& c = cardType(p.tableau[t]);
    for (int e = 0; e < c.numEffects; e++)
      if (c.effects[e].kind == EffectKind::Production)
        for (int k = 0; k < c.effects[e].count; k++) out[n++] = c.effects[e].resMask;
  }
  const WonderSide& ws = wonderSide(p.wonderId, p.side);
  for (int s = 0; s < p.stagesBuilt; s++)
    for (int e = 0; e < ws.stages[s].numEffects; e++)
      if (ws.stages[s].effects[e].kind == EffectKind::Production)
        for (int k = 0; k < ws.stages[s].effects[e].count; k++)
          out[n++] = ws.stages[s].effects[e].resMask;
  for (int b = 0; b < p.numBonusProd; b++) out[n++] = p.bonusProd[b];
  assert(n <= MAXP);
  return n;
}

// Tradeable production: wonder initial resource + brown/grey card production only
// (yellow choice-producers, stage production, and edifice output are NOT sellable).
int collectTradeable(const GameState& st, int pi, uint8_t* out) {
  const PlayerState& p = st.players[pi];
  int n = 0;
  out[n++] = bit(Resource(wonderSide(p.wonderId, p.side).initialResource));
  for (int t = 0; t < p.numTableau; t++) {
    const Card& c = cardType(p.tableau[t]);
    if (c.color != Brown && c.color != Grey) continue;
    for (int e = 0; e < c.numEffects; e++)
      if (c.effects[e].kind == EffectKind::Production)
        for (int k = 0; k < c.effects[e].count; k++) out[n++] = c.effects[e].resMask;
  }
  assert(n <= MAXP);
  return n;
}

namespace {

struct Solver {
  const GameState* st;
  int player;
  int tradeCost[2][2];  // [left/right][raw/manufactured]
  const uint8_t* pools[3];  // 0=own, 1=left, 2=right
  int poolLen[3];
  bool used[3][MAXP];
  uint8_t req[16];
  int nreq;
  int budget;
  Split sols[MAX_SPLITS];
  int nsol;

  bool dominated(Split s) const {
    for (int i = 0; i < nsol; i++)
      if (sols[i].left <= s.left && sols[i].right <= s.right) return true;
    return false;
  }
  void record(Split acc) {
    if (dominated(acc)) return;
    int w = 0;
    for (int i = 0; i < nsol; i++)
      if (!(sols[i].left >= acc.left && sols[i].right >= acc.right)) sols[w++] = sols[i];
    nsol = w;
    if (nsol < MAX_SPLITS) sols[nsol++] = acc;
  }
  void tryPool(int unit, int poolIdx, Split acc) {
    int resource = req[unit];
    uint8_t b = bit(Resource(resource));
    const uint8_t* pool = pools[poolIdx];
    int len = poolLen[poolIdx];
    uint64_t seenLo = 0, seenHi = 0;  // dedup identical unused masks (0..127)
    for (int i = 0; i < len; i++) {
      if (used[poolIdx][i] || !(pool[i] & b)) continue;
      uint8_t m = pool[i];
      uint64_t& word = (m < 64) ? seenLo : seenHi;
      uint64_t mbit = uint64_t(1) << (m & 63);
      if (word & mbit) continue;
      word |= mbit;
      int coins = (poolIdx == 0) ? 0 : tradeCost[poolIdx - 1][(b & RAW_MASK) ? 0 : 1];
      Split next = acc;
      if (poolIdx == 1)
        next.left = uint8_t(next.left + coins);
      else if (poolIdx == 2)
        next.right = uint8_t(next.right + coins);
      if (next.left + next.right > budget || dominated(next)) continue;
      used[poolIdx][i] = true;
      solve(unit + 1, next);
      used[poolIdx][i] = false;
    }
  }
  void solve(int unit, Split acc) {
    if (unit == nreq) {
      record(acc);
      return;
    }
    tryPool(unit, 0, acc);
    tryPool(unit, 1, acc);
    tryPool(unit, 2, acc);
  }
};

}  // namespace

int getTradeCost(const GameState& st, int buyer, int side, int resource) {
  bool raw = (bit(Resource(resource)) & RAW_MASK) != 0;
  const PlayerState& p = st.players[buyer];
  uint8_t sideBit = side == 0 ? 1 : 2;  // left=bit0, right=bit1
  auto match = [&](const Effect& e) {
    return e.kind == EffectKind::TradeDiscount && (bool(e.tradeRaw) == raw) && (e.neighbors & sideBit);
  };
  for (int t = 0; t < p.numTableau; t++) {
    const Card& c = cardType(p.tableau[t]);
    for (int e = 0; e < c.numEffects; e++)
      if (match(c.effects[e])) return 1;
  }
  const WonderSide& ws = wonderSide(p.wonderId, p.side);
  for (int s = 0; s < p.stagesBuilt; s++)
    for (int e = 0; e < ws.stages[s].numEffects; e++)
      if (match(ws.stages[s].effects[e])) return 1;
  return 2;
}

namespace {

struct FrontKey {
  uint64_t a, b;
};
struct FrontEntry {
  uint64_t a = 0, b = 0;
  uint8_t count = 0;
  Split splits[MAX_SPLITS];
};
constexpr int FRONT_SLOTS = 1 << 16;

FrontEntry* frontCache() {
  thread_local std::vector<FrontEntry> table(FRONT_SLOTS);
  return table.data();
}

FrontKey frontKey(const Solver& s, const uint8_t* resCost) {
  uint64_t a = 0xcbf29ce484222325ull, b = 0x9e3779b97f4a7c15ull;
  auto feed = [&](uint64_t x) {
    a = (a ^ x) * 0x100000001b3ull;
    b = (b + x + 0x632be59bd9b4e019ull) * 0xff51afd7ed558ccdull;
    b ^= b >> 31;
  };
  for (int pi = 0; pi < 3; pi++) {
    uint8_t sorted[MAXP];
    int n = s.poolLen[pi];
    for (int i = 0; i < n; i++) {
      uint8_t v = s.pools[pi][i];
      int j = i - 1;
      while (j >= 0 && sorted[j] > v) {
        sorted[j + 1] = sorted[j];
        j--;
      }
      sorted[j + 1] = v;
    }
    for (int i = 0; i < n; i++) feed(sorted[i]);
    feed(0x100 + pi);
  }
  feed(uint64_t(s.tradeCost[0][0]) | uint64_t(s.tradeCost[0][1]) << 2 | uint64_t(s.tradeCost[1][0]) << 4 |
       uint64_t(s.tradeCost[1][1]) << 6);
  uint64_t cost = 0;
  for (int r = 0; r < NUM_RESOURCES; r++) cost = cost << 4 | resCost[r];
  feed(cost);
  return {a, b | 1};  // b never 0, so an empty slot never matches
}

}  // namespace

PayResult solvePayments(const GameState& st, int player, const uint8_t* resCost, int bankCoins,
                        int coinsOverride) {
  PayResult res;
  const int coins = coinsOverride >= 0 ? coinsOverride : st.players[player].coins;
  if (bankCoins > coins) return res;  // affordable = false

  Solver s;
  s.nreq = 0;
  for (int r = 0; r < NUM_RESOURCES; r++)
    for (int c = 0; c < resCost[r]; c++) s.req[s.nreq++] = uint8_t(r);
  if (s.nreq == 0) {
    res.affordable = true;
    res.count = 1;
    res.splits[0] = Split{0, 0};
    return res;
  }

  s.st = &st;
  s.player = player;
  uint8_t ownBuf[MAXP], leftBuf[MAXP], rightBuf[MAXP];
  s.poolLen[0] = collectOwn(st, player, ownBuf);
  s.pools[0] = ownBuf;
  s.poolLen[1] = collectTradeable(st, leftOf(player, st.n), leftBuf);
  s.pools[1] = leftBuf;
  s.poolLen[2] = collectTradeable(st, rightOf(player, st.n), rightBuf);
  s.pools[2] = rightBuf;

  // Trade prices, once: 1 with a matching discount toward that side, else 2.
  s.tradeCost[0][0] = getTradeCost(st, player, 0, Wood);
  s.tradeCost[0][1] = getTradeCost(st, player, 0, Glass);
  s.tradeCost[1][0] = getTradeCost(st, player, 1, Wood);
  s.tradeCost[1][1] = getTradeCost(st, player, 1, Glass);

  // The front with unlimited coins depends only on the three pools, the trade
  // prices and the resources asked: look it up; this purse's front is the part
  // it can afford (a split under budget is dominated only by cheaper ones).
  FrontKey key = frontKey(s, resCost);
  FrontEntry& fe = frontCache()[key.a & (FRONT_SLOTS - 1)];
  const int budget = coins - bankCoins;
#ifndef SW_NO_FRONT_CACHE
  if (fe.a == key.a && fe.b == key.b) {
    for (int i = 0; i < fe.count; i++)
      if (fe.splits[i].left + fe.splits[i].right <= budget) res.splits[res.count++] = fe.splits[i];
    res.affordable = res.count > 0;
    return res;
  }
#endif

  // Scarcity sort (tighter pruning; result set is order-independent). A stable
  // insertion sort: same order as std::stable_sort, no buffer to allocate.
  int providers[NUM_RESOURCES] = {};
  for (int pi = 0; pi < 3; pi++)
    for (int i = 0; i < s.poolLen[pi]; i++)
      for (int r = 0; r < NUM_RESOURCES; r++)
        if (s.pools[pi][i] & bit(Resource(r))) providers[r]++;
  for (int i = 1; i < s.nreq; i++) {
    uint8_t v = s.req[i];
    int j = i - 1;
    while (j >= 0 && providers[s.req[j]] > providers[v]) {
      s.req[j + 1] = s.req[j];
      j--;
    }
    s.req[j + 1] = v;
  }

  s.budget = 255;  // unlimited: the cached front serves every purse
  for (int i = 0; i < 3; i++)
    std::fill(s.used[i], s.used[i] + s.poolLen[i], false);
  s.nsol = 0;
  s.solve(0, Split{0, 0});

  for (int i = 1; i < s.nsol; i++) {  // (total, left): distinct on a Pareto front
    Split v = s.sols[i];
    int tv = v.left + v.right, j = i - 1;
    while (j >= 0 && (s.sols[j].left + s.sols[j].right > tv ||
                      (s.sols[j].left + s.sols[j].right == tv && s.sols[j].left > v.left))) {
      s.sols[j + 1] = s.sols[j];
      j--;
    }
    s.sols[j + 1] = v;
  }
  fe.a = key.a;
  fe.b = key.b;
  fe.count = uint8_t(s.nsol);
  for (int i = 0; i < s.nsol; i++) fe.splits[i] = s.sols[i];
  for (int i = 0; i < s.nsol; i++)
    if (s.sols[i].left + s.sols[i].right <= budget) res.splits[res.count++] = s.sols[i];
  res.affordable = res.count > 0;
  return res;
}

}  // namespace sw
