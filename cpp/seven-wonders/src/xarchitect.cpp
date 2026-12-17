// Mason in a Leaders / Cities / Armada game: expansion-eval.ts, expansion-choose.ts
// and choose.ts's expansionAction, line by line (xarchitect.hpp). Every sum is
// taken in the TS order and every exp is V8's (jsmath.hpp), so the values — and so
// the choices — are the TS ones to the last bit.
#include "sw/xarchitect.hpp"

#include <algorithm>
#include <climits>
#include <cmath>
#include <cstring>
#include <limits>
#include <unordered_map>
#include <vector>

#include "sw/board.hpp"
#include "sw/edifice.hpp"
#include "sw/engine.hpp"
#include "sw/jsmath.hpp"
#include "sw/rng.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/wonders.hpp"
#include "sw/xdata.hpp"
#include "sw/xengine.hpp"

namespace sw {

const ExpansionWeights EXPANSION_WEIGHTS{};

const char* const EXPANSION_TUNABLE_NAMES[EXPANSION_TUNABLES] = {
    "buildShare",   "navalTauNow", "navalTauPerPick", "navalTauPerAge", "discountVP",  "freeCardVP",
    "growthShare",  "chainRate",   "gainRate",        "buyRate",        "advanceRate", "fleetStepVP",
    "commercialVP", "immunityVP",  "owedVP",          "harmShare",      "holdShare",   "discardBuildVP",
    "mostTauPerPick", "islandVP1", "islandVP2",       "islandVP3",      "islandReach"};

ExpansionWeights expansionWeightsFromLog(const double* x) {
  ExpansionWeights w = EXPANSION_WEIGHTS;
  double* f[EXPANSION_TUNABLES] = {
      &w.buildShare,  &w.navalTauNow, &w.navalTauPerPick, &w.navalTauPerAge, &w.discountVP,  &w.freeCardVP,
      &w.growthShare, &w.chainRate,   &w.gainRate,        &w.buyRate,        &w.advanceRate, &w.fleetStepVP,
      &w.commercialVP, &w.immunityVP, &w.owedVP,          &w.harmShare,      &w.holdShare,   &w.discardBuildVP,
      &w.mostTauPerPick, &w.islandVP[1], &w.islandVP[2],  &w.islandVP[3],    &w.islandReach};
  for (int i = 0; i < EXPANSION_TUNABLES; i++) *f[i] *= std::exp(x[i]);
  return w;
}

namespace {

constexpr double NEG_INF = -std::numeric_limits<double>::infinity();
constexpr double WAR_VP[4] = {0, 1, 3, 5};

double sigmoid(double x) { return 1 / (1 + jsExp(-x)); }

// Math.pow / `**` as V8 computes it (src/numbers/ieee754.cc, use_std_math_pow): the
// C library's pow, except x ** 2 = x * x and x ** 0.5 = sqrt(x + 0).
double jsPow(double x, double y) {
  if (y == 2) return x * x;
  if (y == 0.5) return std::isinf(x) ? std::numeric_limits<double>::infinity() : std::sqrt(x + 0);
  return std::pow(x, y);
}

// ── board.ts: the effects in play, by source ─────────────────────────────────

enum class Src : uint8_t { Card, Stage, Board, Leader, Island };

// Cards (tableau order), built stages (order built), the board, Leaders, Islands.
template <class F>
void forEachEffect(const PlayerState& p, F f) {
  for (int t = 0; t < p.numTableau; t++) {
    const Card& c = cardType(p.tableau[t]);
    for (int e = 0; e < c.numEffects; e++) f(c.effects[e], Src::Card);
  }
  const WonderSide& ws = wonderSide(p.wonderId, p.side);
  for (int k = 0; k < p.stagesBuilt; k++) {
    const Stage& sg = ws.stages[p.stageOrder[k]];
    for (int e = 0; e < sg.numEffects; e++) f(sg.effects[e], Src::Stage);
  }
  for (int e = 0; e < ws.numBoardEffects; e++) f(ws.boardEffects[e], Src::Board);
  for (int l = 0; l < p.numLeaders; l++) {
    const Leader& ld = LEADERS[p.leaders[l]];
    for (int e = 0; e < ld.numEffects; e++) f(ld.effects[e], Src::Leader);
  }
  for (int i = 0; i < p.numIslands; i++) {
    const Island& is = ISLANDS[p.islands[i]];
    for (int e = 0; e < is.numEffects; e++) f(is.effects[e], Src::Island);
  }
}

template <class F>
void forEachOfKind(const PlayerState& p, EffectKind kind, F f) {
  forEachEffect(p, [&](const Effect& e, Src) {
    if (e.kind == kind) f(e);
  });
}

bool hasEffect(const PlayerState& p, EffectKind kind) {
  bool found = false;
  forEachOfKind(p, kind, [&](const Effect&) { found = true; });
  return found;
}

int countCardColor(const PlayerState& p, int color) {
  int n = 0;
  for (int t = 0; t < p.numTableau; t++)
    if (cardType(p.tableau[t]).color == color) n++;
  return n;
}

int shieldsOf(const PlayerState& p) {
  int sh = p.bonusShields;
  forEachOfKind(p, EffectKind::Shields, [&](const Effect& e) { sh += e.amount; });
  return sh;
}

int navalStrengthOf(const PlayerState& p) {
  int s = 0;
  forEachOfKind(p, EffectKind::NavalStrength, [&](const Effect& e) { s += e.amount; });
  if (p.shipyard)
    for (int f = 0; f < NUM_FLEETS; f++) s += TRACK_SPACES[f][p.fleets[f]].navalStrength;
  return s;
}

int commercialLevelOf(const PlayerState& p) {
  return p.shipyard ? TRACK_SPACES[FYellow][p.fleets[FYellow]].commercialLevel : 0;
}

int defeatCount(const PlayerState& p) {
  int n = 0;
  for (int k = 0; k < p.numTokens; k++)
    if (p.militaryTokens[k] < 0) n++;
  return n;
}

int printedCost(int leader, int age) {
  int c = LEADERS[leader].cost;
  return c < 0 ? age : c;
}

// ── the printed card list (catalogue.ts) ─────────────────────────────────────

int copiesAt(const Card& c, int n) {
  int k = 0;
  for (int i = 0; i < c.numCopies; i++)
    if (c.copies[i] <= n) k++;
  return k;
}

XCost costOf(const uint8_t* res, int bank) {
  XCost x;
  x.coins = int16_t(bank);
  for (int r = 0; r < NUM_RESOURCES; r++)
    if (res[r]) {
      x.res[x.n] = uint8_t(r);
      x.cnt[x.n] = res[r];
      x.n++;
    }
  return x;
}

struct BasketItem {
  uint8_t res[NUM_RESOURCES];
  uint8_t bank;
  double share;
  XCost cost;
};

// ageCostBasket: an Age's card costs at this table size, grouped in first-seen
// order, each with its share of the deck (Age III guilds weighted (n+2)/guilds).
struct Baskets {
  std::vector<BasketItem> items[4][MAX_N + 1];
  Baskets() {
    for (int age = 1; age <= 3; age++)
      for (int n = MIN_N; n <= MAX_N; n++) {
        std::vector<BasketItem>& out = items[age][n];
        std::vector<double> counts;
        double total = 0;
        auto add = [&](const Card& c, double k) {
          if (k <= 0) return;
          for (size_t i = 0; i < out.size(); i++) {
            bool same = c.bankCoins == out[i].bank;
            for (int r = 0; same && r < NUM_RESOURCES; r++) same = c.resCost[r] == out[i].res[r];
            if (same) {
              counts[i] += k;
              total += k;
              return;
            }
          }
          BasketItem b{};
          for (int r = 0; r < NUM_RESOURCES; r++) b.res[r] = c.resCost[r];
          b.bank = c.bankCoins;
          out.push_back(b);
          counts.push_back(k);
          total += k;
        };
        for (int i = 0; i < NUM_CARD_TYPES; i++) {
          const Card& c = CARD_TYPES[i];
          if (c.isGuild() || c.age != age) continue;
          add(c, copiesAt(c, n));
        }
        if (age == 3) {
          int guilds = 0;
          for (int i = 0; i < NUM_CARD_TYPES; i++)
            if (CARD_TYPES[i].isGuild()) guilds++;
          double each = std::min(1.0, double(n + 2) / guilds);
          for (int i = 0; i < NUM_CARD_TYPES; i++)
            if (CARD_TYPES[i].isGuild()) add(CARD_TYPES[i], each);
        }
        for (size_t i = 0; i < out.size(); i++) {
          out[i].share = counts[i] / total;
          out[i].cost = costOf(out[i].res, out[i].bank);
        }
      }
  }
};
const Baskets& baskets() {
  static const Baskets b;
  return b;
}

// chainsFrom: for each base name, the (non-guild) cards owning it builds for free.
struct ChainTargets {
  std::vector<int> targets[256];
  ChainTargets() {
    for (int i = 0; i < NUM_CARD_TYPES; i++) {
      const Card& c = CARD_TYPES[i];
      if (c.isGuild()) continue;
      for (int k = 0; k < c.numChain; k++) targets[c.chainFrom[k]].push_back(i);
    }
  }
};
const ChainTargets& chainTargets() {
  static const ChainTargets t;
  return t;
}

// deckShare: each colour's share of an Age's deck at this table, with Cities' one
// Black card per seat and Armada's one card per seat (by the colours of the Age's
// usable Armada cards). Summed in the TS Map's insertion order.
struct DeckShares {
  double share[4][MAX_N + 1][4][NUM_ALL_COLORS];  // [age][n][cities | armada << 1][colour]
  DeckShares() {
    int guilds = 0;
    for (int i = 0; i < NUM_CARD_TYPES; i++)
      if (CARD_TYPES[i].isGuild()) guilds++;
    for (int age = 1; age <= 3; age++)
      for (int n = MIN_N; n <= MAX_N; n++)
        for (int fl = 0; fl < 4; fl++) {
          int order[NUM_ALL_COLORS];
          int no = 0;
          double counts[NUM_ALL_COLORS] = {};
          bool seen[NUM_ALL_COLORS] = {};
          auto add = [&](int c, double k) {
            if (!seen[c]) {
              seen[c] = true;
              order[no++] = c;
            }
            counts[c] += k;
          };
          for (int i = 0; i < NUM_CARD_TYPES; i++) {
            const Card& c = CARD_TYPES[i];
            if (c.isGuild() || c.age != age) continue;
            add(c.color, copiesAt(c, n));
          }
          if (age == 3) add(Purple, std::min(n + 2, guilds));
          if (fl & 1) add(Black, n);
          if (fl & 2) {
            int usable = 0;
            for (int k = 0; k < NUM_ARMADA_CARDS; k++) {
              const Card& c = CARD_TYPES[ARMADA_FIRST + k];
              if (c.age == age && c.minPlayers <= n) usable++;
            }
            for (int k = 0; k < NUM_ARMADA_CARDS; k++) {
              const Card& c = CARD_TYPES[ARMADA_FIRST + k];
              if (c.age == age && c.minPlayers <= n) add(c.color, double(n) / usable);
            }
          }
          double total = 0;
          for (int i = 0; i < no; i++) total += counts[order[i]];
          for (int c = 0; c < NUM_ALL_COLORS; c++) share[age][n][fl][c] = seen[c] ? counts[c] / total : 0;
        }
  }
};
const DeckShares& deckShares() {
  static const DeckShares d;
  return d;
}

double deckShare(const GameState& st, int age, int color) {
  if (color < 0 || color >= NUM_ALL_COLORS) return 0;
  int fl = ((st.xflags & X_CITIES) ? 1 : 0) | ((st.xflags & X_ARMADA) ? 2 : 0);
  return deckShares().share[age][st.n][fl][color];
}

// ── features.ts with the expansion turn count ────────────────────────────────

int picksLeftInAge(const GameState& st) {
  if (st.phase == Phase::GameOver) return 0;
  if (st.phase == Phase::Selecting || st.phase == Phase::Revealing) return turnsPerAge(st) - st.turn + 1;
  return turnsPerAge(st) - st.turn;
}

int picksLeft(const GameState& st) {
  if (st.phase == Phase::GameOver) return 0;
  return picksLeftInAge(st) + turnsPerAge(st) * (3 - st.age);
}

// ── prices (expansion-eval.ts makeExpansionPricer) ───────────────────────────
// A price is the cost's own Coins plus the cheapest purchase through the
// expansion solver, Coins in hand ignored — a pure function of the seat's payment
// entries (xPayKey) and the cost, so one cache serves every decision.

struct PKey {
  uint64_t a, b;
};
struct PKeyHash {
  size_t operator()(const PKey& k) const { return size_t(k.a ^ (k.b * 0x9E3779B97F4A7C15ull)); }
};
struct PKeyEq {
  bool operator()(const PKey& x, const PKey& y) const { return x.a == y.a && x.b == y.b; }
};
thread_local std::unordered_map<PKey, int, PKeyHash, PKeyEq> tradeCache;

struct XPricer {
  const GameState& st;
  int seat;
  bool keyed = false;
  uint64_t key[2] = {0, 0};
  // Coins, or -1 when no one makes it.
  int operator()(const XCost& c) {
    if (!keyed) {
      xPayKey(st, seat, key);
      keyed = true;
    }
    uint64_t h = 0x84222325cbf29ce4ull;
    bool any = false;
    for (int k = 0; k < c.n; k++)
      if (c.cnt[k]) {
        any = true;
        h = (h ^ (uint64_t(c.res[k]) << 8 | c.cnt[k])) * 0x100000001b3ull;
      }
    int trade = 0;
    if (any) {
      // Units are counted per resource whatever the key order: fold duplicates.
      int units[NUM_RESOURCES] = {};
      for (int k = 0; k < c.n; k++) units[c.res[k]] += c.cnt[k];
      uint64_t hu = 0x84222325cbf29ce4ull;
      for (int r = 0; r < NUM_RESOURCES; r++) hu = (hu ^ uint64_t(units[r])) * 0x100000001b3ull;
      PKey pk{key[0] ^ (hu * 0xbf58476d1ce4e5b9ull), key[1] + hu};
      auto it = tradeCache.find(pk);
      if (it != tradeCache.end()) {
        trade = it->second;
      } else {
        trade = xTradeCoins(st, seat, c);
        if (tradeCache.size() > 2000000) tradeCache.clear();
        tradeCache.emplace(pk, trade);
      }
    }
    (void)h;
    return trade < 0 ? -1 : c.coins + trade;
  }
};

// ── expectations ─────────────────────────────────────────────────────────────

double expectedBuilds(const GameState& st, int color, const ExpansionWeights& x) {
  if (st.phase == Phase::GameOver) return 0;
  double k = 0;
  for (int age = st.age; age <= 3; age++) {
    int picks = age == st.age ? picksLeftInAge(st) : turnsPerAge(st);
    k += picks * x.buildShare * deckShare(st, age, color);
  }
  return k;
}

int stagesLeft(const GameState& st, const PlayerState& me) {
  if (st.phase == Phase::GameOver) return 0;
  return std::max(0, std::min(int(wonderSide(me.wonderId, me.side).numStages) - me.stagesBuilt, picksLeft(st)));
}

int recruitmentsLeft(const GameState& st) {
  if (!(st.xflags & X_LEADERS) || st.phase == Phase::GameOver) return 0;
  int now = st.step == XStep::Recruit || st.step == XStep::Draft ? 1 : 0;
  return 3 - st.age + now;
}

// ── military ─────────────────────────────────────────────────────────────────

int opponentsNow(const GameState& st, int seat, int* out) {
  auto dip = [&](int i) { return st.players[i].diplomacy > 0; };
  int k = 0;
  if (!dip(seat)) {
    int fighters[MAX_N], m = 0, at = -1;
    for (int i = 0; i < st.n; i++)
      if (!dip(i)) {
        if (i == seat) at = m;
        fighters[m++] = i;
      }
    if (m == 2)
      out[k++] = fighters[1 - at];
    else if (m > 2) {
      out[k++] = fighters[(at - 1 + m) % m];
      out[k++] = fighters[(at + 1) % m];
    }
  }
  for (int b = 0; b < st.boardingCount; b++) {
    const Boarding& bd = st.boardings[b];
    if (bd.from == seat && bd.to != seat)
      out[k++] = bd.to;
    else if (bd.to == seat && bd.from != seat)
      out[k++] = bd.from;
  }
  return k;
}

double victoryBonus(const PlayerState& me, int age) {
  double bonus = 0;
  forEachOfKind(me, EffectKind::PointsPerVictoryToken, [&](const Effect& e) {
    if (e.arg == 0 || e.arg == WAR_VP[age]) bonus += e.amount;
  });
  forEachOfKind(me, EffectKind::CoinsOn, [&](const Effect& e) {
    if (e.arg == OnVictoryToken) bonus += e.amount / 3.0;
  });
  if (hasEffect(me, EffectKind::PointsPerVictoryPair)) bonus += WAR_VP[age] / 2;
  return bonus;
}

double militaryValueX(const GameState& st, int seat, const ArchitectWeights& w) {
  if (st.phase == Phase::GameOver) return 0;
  const int n = st.n;
  int shields[MAX_N];
  for (int i = 0; i < n; i++) shields[i] = shieldsOf(st.players[i]);
  const PlayerState& me = st.players[seat];
  int skip = me.diplomacy;
  int loseCost = hasEffect(me, EffectKind::DefeatsToWinner) ? 0 : 1;
  double value = 0;
  double pClean = 1;
  for (int age = st.age; age <= 3; age++) {
    int ahead = age - st.age;
    int opp[MAX_N + MAX_BOARDINGS * 2];
    int no = 0;
    if (ahead == 0)
      no = opponentsNow(st, seat, opp);
    else if (ahead >= skip) {
      opp[no++] = leftOf(seat, n);
      opp[no++] = rightOf(seat, n);
    }
    double tau = ahead == 0 ? w.tauNow + w.tauPerPick * picksLeftInAge(st) : w.tauNow + w.tauPerAge * ahead;
    double winVP = WAR_VP[age] + victoryBonus(me, age);
    for (int k = 0; k < no; k++) {
      int nb = opp[k];
      int d = shields[seat] - shields[nb];
      double pWin = sigmoid((d - 0.5) / tau);
      double pLose = sigmoid((-d - 0.5) / tau);
      int taken = hasEffect(st.players[nb], EffectKind::DefeatsToWinner) ? 1 : 0;
      value += pWin * (winVP - taken) - pLose * loseCost;
      if (loseCost > 0) pClean *= 1 - pLose;
    }
  }
  if (defeatCount(me) == 0)
    forEachOfKind(me, EffectKind::PointsIfNoDefeats, [&](const Effect& e) { value -= e.amount * (1 - pClean); });
  return value;
}

// ── Naval Conflicts ──────────────────────────────────────────────────────────

double navalValue(const GameState& st, int seat, const ExpansionWeights& x) {
  if (!(st.xflags & X_ARMADA) || st.phase == Phase::GameOver) return 0;
  int strengths[MAX_N];
  for (int i = 0; i < st.n; i++) strengths[i] = navalStrengthOf(st.players[i]);
  int mine = strengths[seat];
  bool optOut = hasEffect(st.players[seat], EffectKind::NavalOptOut);
  double value = 0;
  for (int age = st.age; age <= 3; age++) {
    int ahead = age - st.age;
    double tau = ahead == 0 ? x.navalTauNow + x.navalTauPerPick * picksLeftInAge(st)
                            : x.navalTauNow + x.navalTauPerAge * ahead;
    double beat[MAX_N], lose[MAX_N];
    int m = 0;
    for (int j = 0; j < st.n; j++) {
      if (j == seat) continue;
      beat[m] = sigmoid((mine - strengths[j] - 0.5) / tau);
      lose[m] = sigmoid((strengths[j] - mine - 0.5) / tau);
      m++;
    }
    double pFirst = 1, pLast = 1;
    for (int j = 0; j < m; j++) pFirst = pFirst * beat[j];
    for (int j = 0; j < m; j++) pLast = pLast * lose[j];
    double pSecond = 0;
    for (int k = 0; k < m; k++) {
      double p = lose[k];
      for (int j = 0; j < m; j++)
        if (j != k) p *= beat[j];
      pSecond += p;
    }
    value += pFirst * NAVAL_FIRST[age] + pSecond * NAVAL_SECOND[age] + (optOut ? 0 : pLast * NAVAL_LAST[age]);
  }
  return value;
}

// ── economy ──────────────────────────────────────────────────────────────────

double economyValueX(const GameState& st, int seat, const ArchitectWeights& w, XPricer& price) {
  if (st.phase == Phase::GameOver) return 0;
  double perVP = w.coinPerVP[st.age];
  auto needVP = [&](int coins) { return coins < 0 ? w.impossibleVP : coins / perVP; };
  const PlayerState& me = st.players[seat];
  int left = picksLeft(st);
  bool noRes = hasEffect(me, EffectKind::WonderStagesNoResources);
  int stageCut = 0;
  forEachOfKind(me, EffectKind::ResourceDiscount, [&](const Effect& e) {
    if (e.color == TARGET_WONDER) stageCut += e.amount;
  });
  auto stagePrice = [&](const Stage& sg) -> int {
    if (noRes) return sg.bankCoins;
    int best = -1;
    for (const XCost& c : xDiscounted(xCostOfStage(sg), stageCut)) {
      int p = price(c);
      if (p >= 0 && (best < 0 || p < best)) best = p;
    }
    return best;
  };
  const WonderSide& side = wonderSide(me.wonderId, me.side);
  bool built[MAX_STAGES] = {};
  for (int k = 0; k < me.stagesBuilt; k++) built[me.stageOrder[k]] = true;
  double value = 0;
  int k = 0;
  for (int s = 0; s < side.numStages; s++) {
    if (built[s]) continue;
    if (k++ >= left) break;
    value -= w.stageWeight * needVP(stagePrice(side.stages[s]));
  }
  for (int age = st.age; age <= 3; age++) {
    int picks = age == st.age ? picksLeftInAge(st) : turnsPerAge(st);
    double builds = picks * w.buildRate;
    if (builds <= 0) continue;
    for (const BasketItem& item : baskets().items[age][st.n]) value -= builds * item.share * needVP(price(item.cost));
  }
  return value;
}

double liquidityValue(const GameState& st, int seat, const ArchitectWeights& w) {
  if (st.phase == Phase::GameOver) return 0;
  return w.liquidityPerCoin[st.age] * std::min(double(st.players[seat].coins), w.liquidityCap);
}

double scienceValueX(const GameState& st, int seat, const ArchitectWeights& w) {
  double k = w.sciGreensPerPick * picksLeft(st);
  if (k <= 0) return 0;
  double lo = std::floor(k);
  double frac = k - lo;
  auto at = [&](int extra) { return xBestScience(st, seat, extra); };
  return w.pSci * ((1 - frac) * at(int(lo)) + frac * at(int(lo) + 1) - at(0));
}

double chainValueX(const GameState& st, int seat, const ArchitectWeights& w, XPricer& price) {
  if (st.phase == Phase::GameOver) return 0;
  const PlayerState& me = st.players[seat];
  double perVP = w.coinPerVP[st.age];
  double value = 0;
  uint64_t seen[4] = {0, 0, 0, 0};
  for (int t = 0; t < me.numTableau; t++) {
    int name = cardType(me.tableau[t]).nameId;
    if (seen[name >> 6] & (uint64_t(1) << (name & 63))) continue;
    seen[name >> 6] |= uint64_t(1) << (name & 63);
    for (int target : chainTargets().targets[name]) {
      const Card& tc = cardType(target);
      if (hasName(me, tc.nameId) || tc.age < st.age) continue;
      if (copiesAt(tc, st.n) == 0) continue;
      double window = tc.age == st.age ? double(picksLeftInAge(st)) / turnsPerAge(st) : 1;
      if (window <= 0) continue;
      int coins = price(costOf(tc.resCost, tc.bankCoins));
      double saved = coins < 0 ? w.impossibleVP : coins / perVP;
      value += w.pChain * window * (saved + w.chainBaseVP);
    }
  }
  return value;
}

// Base colours present (CARD_COLORS: Black is not one).
int distinctBaseColors(const PlayerState& p) {
  unsigned mask = 0;
  for (int t = 0; t < p.numTableau; t++) mask |= 1u << cardType(p.tableau[t]).color;
  return __builtin_popcount(mask & ((1u << NUM_COLORS) - 1));
}
int distinctColors(const PlayerState& p) {
  unsigned mask = 0;
  for (int t = 0; t < p.numTableau; t++) mask |= 1u << cardType(p.tableau[t]).color;
  return __builtin_popcount(mask);
}

bool pendingFor(const GameState& st, PendingKind kind, int seat) {
  for (int k = 0; k < st.pendingCount; k++)
    if (st.pendingQueue[k].kind == kind && st.pendingQueue[k].player == seat) return true;
  return false;
}

// features.ts stageSpecialsValue (board.ts builtStageEffects: the first stagesBuilt stages).
double stageSpecialsValue(const GameState& st, int seat, const ArchitectWeights& w) {
  const PlayerState& me = st.players[seat];
  double value = 0;
  if (st.phase == Phase::Pending && pendingFor(st, PendingKind::Halikarnassos, seat) && st.discardCount > 0)
    value += w.discardPickVP;
  if (st.phase == Phase::GameOver) return value;
  int left = picksLeft(st);
  int inAge = picksLeftInAge(st);
  int agesAhead = 3 - st.age;
  const WonderSide& ws = wonderSide(me.wonderId, me.side);
  for (int s = 0; s < me.stagesBuilt; s++)
    for (int e = 0; e < ws.stages[s].numEffects; e++) {
      switch (ws.stages[s].effects[e].kind) {
        case EffectKind::FreeFirstOfColor: {
          int missing = NUM_COLORS - distinctBaseColors(me);
          value += w.freeBuildVP * std::min(double(missing), left * 0.4);
          break;
        }
        case EffectKind::FreeFirstOfAge: value += w.freeBuildVP * agesAhead; break;
        case EffectKind::FreeLastOfAge: value += w.freeBuildVP * (agesAhead + (inAge > 0 ? 1 : 0)); break;
        case EffectKind::PlaySeventhCard: value += w.seventhVP * (agesAhead + (inAge > 0 ? 1 : 0)); break;
        default: break;
      }
    }
  return value;
}

double rewardVP(const Edifice& def, const PlayerState& me) {
  double vp = 0;
  for (int r = 0; r < def.numRewards; r++) {
    const EdReward& rw = def.rewards[r];
    switch (rw.kind) {
      case EdRewardKind::Coins: vp += rw.amount / 3.0; break;
      case EdRewardKind::Shield: vp += rw.amount; break;
      case EdRewardKind::VictoryToken: vp += rw.amount; break;
      case EdRewardKind::RemoveDefeatTokens: vp += defeatCount(me) + 1; break;
      case EdRewardKind::Production: vp += 1.5; break;
      case EdRewardKind::PointsPerWonderStage: vp += me.stagesBuilt + 1; break;
      case EdRewardKind::PointsPerBlue: vp += countColor(me, Blue) + 1; break;
      case EdRewardKind::PointsPerColor: vp += distinctColors(me) + 1; break;
      case EdRewardKind::PointsPerBrownGreySet:
        vp += rw.amount * (std::min(countColor(me, Brown), countColor(me, Grey)) + 0.5);
        break;
      case EdRewardKind::DuplicateGuild: vp += 3; break;
    }
  }
  return vp;
}

double penaltyVP(const Edifice& def, const PlayerState& me, int age) {
  const EdPenalty& p = def.penalty;
  switch (p.kind) {
    case EdPenaltyKind::DiscardColor: return countColor(me, p.color) > 0 ? 1.5 : 0;
    case EdPenaltyKind::Coins: return me.coins >= p.amount ? p.amount / 3.0 : std::abs(DEBT_TOKEN_VALUE[age]);
    case EdPenaltyKind::LoseVictoryTokens: return std::min(int(p.amount), int(me.numVictory));
  }
  return 0;
}

double edificeValue(const GameState& st, int seat, const ArchitectWeights& w) {
  if (st.phase == Phase::GameOver || st.edificeCount == 0) return 0;
  const EdSlot& slot = st.edifices[st.age - 1];
  if (slot.status != EdStatus::Project) return 0;
  const Edifice& def = EDIFICES[slot.edificeId];
  int others = st.n - 1;
  double joinsAhead = w.edificeJoinRate * picksLeftInAge(st) * others;
  double pBuilt = slot.pawnsLeft <= 0 ? 1 : std::min(1.0, joinsAhead / slot.pawnsLeft);
  const PlayerState& me = st.players[seat];
  bool joined = false;
  for (int i = 0; i < slot.numParticipants; i++)
    if (slot.participants[i] == seat) joined = true;
  return joined ? pBuilt * rewardVP(def, me) : -(1 - pBuilt) * penaltyVP(def, me, st.age);
}

// ── effects in play ──────────────────────────────────────────────────────────

int neighboursOf(const GameState& st, int seat, int* out) {
  int k = 0;
  int l = leftOf(seat, st.n), r = rightOf(seat, st.n);
  if (l != seat) out[k++] = l;
  if (r != l && r != seat) out[k++] = r;
  return k;
}

double islandReach(int green, int picks, const ExpansionWeights& x) {
  static const int SPACES[3][2] = {{2, 1}, {4, 2}, {6, 3}};
  for (const auto& s : SPACES) {
    if (s[0] <= green) continue;
    int steps = s[0] - green;
    if (steps > picks) return 0;
    return x.islandVP[s[1]] * jsPow(x.islandReach, double(steps));
  }
  return 0;
}

double effectsValue(const GameState& st, int seat, const ArchitectWeights& w, const ExpansionWeights& x) {
  const PlayerState& me = st.players[seat];
  double value = 0;
  if (st.phase == Phase::Pending && pendingFor(st, PendingKind::DiscardBuild, seat) && st.discardCount > 0)
    value += x.discardBuildVP;
  if (st.phase == Phase::GameOver) return value;
  int left = picksLeft(st);
  int stages = stagesLeft(st, me);
  auto builds = [&](int c) { return expectedBuilds(st, c, x); };
  int recruits = recruitmentsLeft(st);
  int agesLeft = 3 - st.age + (picksLeftInAge(st) > 0 ? 1 : 0);
  bool freeBlackUsed = me.freeBlackAge == st.age;
  forEachEffect(me, [&](const Effect& e, Src source) {
    switch (e.kind) {
      case EffectKind::ResourceDiscount:
        if (e.color != TARGET_WONDER) value += x.discountVP * e.amount * builds(e.color);
        break;
      case EffectKind::CoinsOn:
        if (e.arg == OnYellowBuild)
          value += (e.amount / 3.0) * builds(Yellow);
        else if (e.arg == OnBlackBuild)
          value += (e.amount / 3.0) * builds(Black);
        else if (e.arg == OnChainBuild)
          value += (e.amount / 3.0) * x.chainRate * left;
        else if (e.arg == OnWonderStage)
          value += (e.amount / 3.0) * w.stageWeight * stages;
        break;
      case EffectKind::FreeColor: value += x.freeCardVP * builds(e.color); break;
      case EffectKind::FreeColorOncePerAge:
        value += x.freeCardVP * std::min(builds(e.color), double(agesLeft - (freeBlackUsed ? 1 : 0)));
        break;
      case EffectKind::FreeLeaders: value += recruits; break;
      case EffectKind::LeaderDiscount: value += (e.amount / 3.0) * recruits; break;
      case EffectKind::ExtraCoinOnGain: value += (e.amount / 3.0) * x.gainRate * left; break;
      case EffectKind::CoinPerNeighborPurchase: value += (e.amount / 3.0) * 2 * x.buyRate * left; break;
      case EffectKind::PointsPerCard:
        if (e.scopes == SELF && source != Src::Card) value += x.growthShare * e.amount * builds(e.color);
        break;
      case EffectKind::PointsPerBlackCard: value += x.growthShare * e.amount * builds(Black); break;
      case EffectKind::PointsPerStageBuilt: value += x.growthShare * e.amount * w.stageWeight * stages; break;
      case EffectKind::PointsPerColorSet: {
        double withBuilds = std::numeric_limits<double>::infinity();
        double now = std::numeric_limits<double>::infinity();
        for (int c = 0; c < NUM_ALL_COLORS; c++)
          if (e.arg & (1u << c)) {
            withBuilds = std::min(withBuilds, countCardColor(me, c) + builds(c));
            now = std::min(now, double(countCardColor(me, c)));
          }
        value += x.growthShare * e.amount * std::max(0.0, withBuilds - now);
        break;
      }
      case EffectKind::PointsIfMostColor: {
        int mine = countCardColor(me, e.color);
        double tau = 0.5 + x.mostTauPerPick * left;
        int nb[2];
        int k = neighboursOf(st, seat, nb);
        double p = 1;
        bool now = true;
        for (int i = 0; i < k; i++) {
          int theirs = countCardColor(st.players[nb[i]], e.color);
          p *= sigmoid((mine - theirs - 0.5) / tau);
          if (!(mine > theirs)) now = false;
        }
        value += e.amount * (p - (now ? 1 : 0));
        break;
      }
      case EffectKind::PointsIfMostCoins: {
        double tau = 1 + 3 * x.mostTauPerPick * left;
        int nb[2];
        int k = neighboursOf(st, seat, nb);
        double p = 1;
        bool now = true;
        for (int i = 0; i < k; i++) {
          int theirs = st.players[nb[i]].coins;
          p *= sigmoid((me.coins - theirs - 0.5) / tau);
          if (!(me.coins > theirs)) now = false;
        }
        value += e.amount * (p - (now ? 1 : 0));
        break;
      }
      case EffectKind::CoinPerFleetAdvance: value += (e.amount / 3.0) * x.advanceRate * left; break;
      case EffectKind::NavalConstructionDiscount: value += x.discountVP * x.advanceRate * left; break;
      case EffectKind::WonderAdvancesAnyFleet: value += x.fleetStepVP * w.stageWeight * stages; break;
      case EffectKind::TaxImmunity: value += x.immunityVP * agesLeft; break;
      default: break;
    }
  });
  if ((st.xflags & X_ARMADA) && !hasEffect(me, EffectKind::TaxImmunity))
    value += x.commercialVP * commercialLevelOf(me) * agesLeft;
  if (st.xflags & X_ARMADA) value += islandReach(me.fleets[FGreen], left, x);
  return value;
}

// ── evaluate.ts (expansionParts) ─────────────────────────────────────────────

double evaluateTotal(const GameState& st, int seat, const ArchitectWeights& w, XArchitectEval* parts) {
  const ExpansionWeights& x = w.x;
  ScoreBreakdown b = scoreSeat(st, seat);
  int coins = st.players[seat].coins;
  double vp = st.phase == Phase::GameOver ? double(b.total) : (b.total - b.coins) + coins / 3.0;
  XPricer price{st, seat};
  double liquidity = liquidityValue(st, seat, w);
  double military = militaryValueX(st, seat, w);
  double economy = economyValueX(st, seat, w, price);
  double science = scienceValueX(st, seat, w);
  double chains = chainValueX(st, seat, w, price);
  double specials = stageSpecialsValue(st, seat, w);
  double edifice = edificeValue(st, seat, w);
  double naval = navalValue(st, seat, x);
  double effects = effectsValue(st, seat, w, x);
  double total = 0;
  total += vp;
  total += liquidity;
  total += military;
  total += economy;
  total += science;
  total += chains;
  total += specials;
  total += edifice;
  total += naval;
  total += effects;
  if (parts) *parts = {vp, liquidity, military, economy, science, chains, specials, edifice, naval, effects, total};
  return total;
}

// ── project.ts (projectExpansionPlay) ────────────────────────────────────────

bool project(const GameState& st, int seat, const Move& m, GameState& out) {
  if (st.phase == Phase::Pending) {
    out = st;
    applyPendingAction(out, seat, m);
    return true;
  }
  if (st.phase != Phase::Selecting) return false;
  Move stands[MAX_N];
  for (int i = 0; i < st.n; i++) {
    if (i == seat) continue;
    Move s;
    switch (st.step) {
      case XStep::Draft:
        if (st.draftCount[i] == 0) return false;
        s.kind = MoveKind::DraftLeader;
        s.arg = st.leaderDraft[i][0];
        break;
      case XStep::Recruit:
        if (st.players[i].numLeaderHand == 0) {
          s.kind = MoveKind::SkipPending;
        } else {
          s.kind = MoveKind::Discard;
          s.leaderCard = true;
          s.card = st.players[i].leaderHand[0];
        }
        break;
      case XStep::CoinLoss:
        s.kind = MoveKind::PayLoss;
        s.arg = 0;
        break;
      case XStep::None:
        if (st.handCount[i] == 0) return false;
        s.kind = MoveKind::Discard;
        s.card = 0;
        break;
    }
    stands[i] = s;
  }
  out = st;
  for (int i = 0; i < st.n; i++) {
    out.selections[i] = i == seat ? m : stands[i];
    out.hasSelection[i] = true;
  }
  out.phase = Phase::Revealing;
  applyReveal(out);
  return true;
}

// ── expansion-choose.ts ──────────────────────────────────────────────────────

// The table with its hidden decks reshuffled from public facts (blindHidden).
void blindHidden(const GameState& real, int seat, GameState& st) {
  st = real;
  bool islands = (st.xflags & X_ARMADA) != 0, box = (st.xflags & X_LEADERS) != 0;
  if (!islands && !box) return;
  static const char* const PHASES[] = {"selecting", "revealing", "pending", "game-over"};
  static const char* const STEPS[] = {"", "draft", "recruit", "coin-loss"};
  char text[96];
  std::snprintf(text, sizeof text, "%d:%d:%s:%s:%d", int(st.age), int(st.turn), PHASES[int(st.phase)],
                STEPS[int(st.step)], seat);
  uint32_t h = 0x811c9dc5u;
  for (const char* c = text; *c; c++) h = (h ^ uint8_t(*c)) * 0x01000193u;
  Rng rng(h);
  if (islands)
    for (int lvl = 0; lvl < 3; lvl++) {
      uint8_t* d = st.islandDecks[lvl];
      int n = st.islandDeckCount[lvl];
      std::sort(d, d + n, [](uint8_t a, uint8_t b) { return std::strcmp(ISLAND_NAMES[a], ISLAND_NAMES[b]) < 0; });
      shuffle(d, n, rng);
    }
  if (box) {
    uint8_t* d = st.leaderBox;
    int n = st.leaderBoxCount;
    std::sort(d, d + n, [](uint8_t a, uint8_t b) { return std::strcmp(LEADER_NAMES[a], LEADER_NAMES[b]) < 0; });
    shuffle(d, n, rng);
  }
}

bool settledKind(PendingKind k) {
  return k == PendingKind::AdvanceFleet || k == PendingKind::AdvanceFleets || k == PendingKind::Island ||
         k == PendingKind::Telesilla || k == PendingKind::Entomb || k == PendingKind::RecruitExtra;
}

// settleOwnChoices: my pending choices at their best, the other seats' first option.
void settleOwnChoices(GameState& s, int seat, const ArchitectWeights& w) {
  for (int step = 0; step < 8 && s.phase == Phase::Pending; step++) {
    if (s.pendingCount == 0) break;
    const PendingItem head = s.pendingQueue[0];
    MoveBuffer options;
    legalActions(s, head.player, options);
    if (options.count == 0) break;
    if (head.player != seat) {
      applyPendingAction(s, head.player, options.moves[0]);
      continue;
    }
    if (!settledKind(head.kind)) break;
    double best = NEG_INF;
    GameState next, after;
    bool found = false;
    for (int i = 0; i < options.count; i++) {
      after = s;
      applyPendingAction(after, seat, options.moves[i]);
      double v = evaluateTotal(after, seat, w, nullptr);
      if (v > best) {
        best = v;
        next = after;
        found = true;
      }
    }
    if (!found) break;
    s = next;
  }
}

double harmValue(const GameState& before, const GameState& after, int seat, const Move& m, const ArchitectWeights& w) {
  const ExpansionWeights& x = w.x;
  const int n = before.n;
  int paid[MAX_N] = {};
  if ((m.kind == MoveKind::PlayCard || m.kind == MoveKind::BuildWonder) && m.pay == PayKind::Resources) {
    paid[leftOf(seat, n)] += m.payLeft;
    paid[rightOf(seat, n)] += m.payRight;
    if (m.farLeft) paid[(seat + 2) % n] += m.farLeft;
    if (m.farRight) paid[(seat - 2 + 2 * n) % n] += m.farRight;
  }
  const int16_t* owed = after.hasCoinLoss ? after.coinLoss : after.hasTurnEffects ? after.owed : nullptr;
  double loss = 0;
  for (int j = 0; j < n; j++) {
    if (j == seat) continue;
    const PlayerState& b = before.players[j];
    const PlayerState& a = after.players[j];
    loss += a.debt - b.debt;
    loss += (owed ? owed[j] : 0) * x.owedVP;
    loss -= (a.coins - b.coins - paid[j]) / 3.0;
  }
  return (loss * x.harmShare * 2) / (n - 1);
}

double valueAfter(const GameState& st, int seat, const Move& m, const ArchitectWeights& w) {
  GameState next;
  if (!project(st, seat, m, next)) return NEG_INF;
  settleOwnChoices(next, seat, w);
  return evaluateTotal(next, seat, w, nullptr) + harmValue(st, next, seat, m, w);
}

int instantCoins(int leader) {
  int coins = 0;
  const Leader& ld = LEADERS[leader];
  for (int e = 0; e < ld.numEffects; e++)
    if (ld.effects[e].kind == EffectKind::Coins) coins += ld.effects[e].amount;
  return coins;
}

double withLeaderTotal(const GameState& st, int seat, int leader, const ArchitectWeights& w) {
  GameState t = st;
  PlayerState& p = t.players[seat];
  p.leaders[p.numLeaders++] = uint8_t(leader);
  return evaluateTotal(t, seat, w, nullptr);
}

// leaderWorths: each Leader of my hand recruited later, never below a sale.
void leaderWorths(const GameState& st, int seat, const ArchitectWeights& w, double* worth /*by LEADERS id*/) {
  const PlayerState& me = st.players[seat];
  if (me.numLeaderHand == 0) return;
  double base = evaluateTotal(st, seat, w, nullptr);
  int nextAge = std::min(3, st.age + 1);
  for (int k = 0; k < me.numLeaderHand; k++) {
    int leader = me.leaderHand[k];
    double gain = withLeaderTotal(st, seat, leader, w) - base;
    double net = gain + (instantCoins(leader) - printedCost(leader, nextAge)) / 3.0;
    worth[leader] = std::max(1.0, net);
  }
}

int leaderUsed(const Move& m) {
  if (m.kind == MoveKind::Recruit) return m.arg;
  if ((m.kind == MoveKind::Discard || m.kind == MoveKind::BuildWonder) && m.leaderCard) return m.card;
  return -1;
}

double holdValue(const GameState& st, int seat, int used, const double* worth, const ArchitectWeights& w) {
  int later = 3 - st.age;
  if (later <= 0) return 0;
  const PlayerState& me = st.players[seat];
  double values[MAX_LEADERS_HELD];
  int nv = 0;
  bool dropped = false;
  for (int k = 0; k < me.numLeaderHand; k++) {
    int l = me.leaderHand[k];
    if (l == used && !dropped) {
      dropped = true;
      continue;
    }
    values[nv++] = worth[l];
  }
  std::sort(values, values + nv, [](double a, double b) { return a > b; });
  double sum = 0;
  for (int i = 0; i < nv && i < later; i++) sum += values[i];
  return w.x.holdShare * sum;
}

double draftValueX(const GameState& st, int seat, int leader, const ArchitectWeights& w) {
  double v = withLeaderTotal(st, seat, leader, w);
  return v + (instantCoins(leader) - printedCost(leader, 2)) / 3.0;
}

bool usesHandCard(const Move& m) {
  return (m.kind == MoveKind::PlayCard || m.kind == MoveKind::BuildWonder || m.kind == MoveKind::Discard) &&
         !m.leaderCard && !m.seventh;
}

// Hate-drafting (choose.ts denialByCard) on the expansion valuation, by hand slot.
void denialByCard(const GameState& st, int seat, const ArchitectWeights& w, double* out) {
  for (int i = 0; i < MAX_HAND; i++) out[i] = 0;
  int handSize = st.handCount[seat];
  if (st.phase != Phase::Selecting || st.turn >= turnsPerAge(st) || handSize < 2) return;
  if (st.step != XStep::None) return;
  int next = passLeft(st.age) ? leftOf(seat, st.n) : rightOf(seat, st.n);
  GameState theirs = st;
  theirs.handCount[next] = st.handCount[seat];
  for (int k = 0; k < handSize; k++) theirs.hands[next][k] = st.hands[seat][k];
  for (int i = 0; i < st.n; i++) theirs.hasSelection[i] = false;
  double best[MAX_HAND];
  for (int i = 0; i < MAX_HAND; i++) best[i] = NEG_INF;
  MoveBuffer legal;
  legalActions(theirs, next, legal);
  for (int i = 0; i < legal.count; i++) {
    const Move& a = legal.moves[i];
    if (!usesHandCard(a)) continue;
    double v = valueAfter(theirs, next, a, w);
    if (v > best[a.card]) best[a.card] = v;
  }
  double share = w.denial[st.n];
  for (int c = 0; c < handSize; c++) {
    double mine = best[c];
    double other = NEG_INF;
    for (int o = 0; o < handSize; o++)
      if (o != c && best[o] > other) other = best[o];
    double loss = std::isfinite(mine) && std::isfinite(other) ? std::max(0.0, mine - other) : 0;
    out[c] = share * loss;
  }
}

}  // namespace

XArchitectEval xarchitectEvaluate(const GameState& st, int seat, const ArchitectWeights& w) {
  XArchitectEval e{};
  evaluateTotal(st, seat, w, &e);
  return e;
}

int xarchitectRank(const GameState& real, int seat, MoveBuffer& legal, double* values, const ArchitectWeights& w) {
  legalActions(real, seat, legal);
  if (legal.count <= 1) {
    if (legal.count == 1) values[0] = 0;
    return legal.count == 1 ? 0 : -1;
  }
  GameState st;
  blindHidden(real, seat, st);
  double denial[MAX_HAND];
  denialByCard(st, seat, w, denial);
  const int n = st.n;
  GameResult res = scoreFinal(st);
  int top = std::numeric_limits<int>::min();
  for (int i = 0; i < n; i++)
    if (i != seat) top = std::max(top, res.totals[i]);
  auto feedRate = [&](int nb) { return (w.feeding / 3) * (res.totals[nb] >= top ? 1 + w.leaderBoost : 1); };
  bool recruiting = st.phase == Phase::Selecting && st.step == XStep::Recruit;
  double worth[NUM_LEADERS];
  for (double& v : worth) v = 1;
  if (recruiting) leaderWorths(st, seat, w, worth);
  const bool normal = st.phase == Phase::Selecting && st.step == XStep::None;
  const int left = leftOf(seat, n), right = rightOf(seat, n);

  int bestIdx = -1;
  double bestValue = NEG_INF;
  for (int i = 0; i < legal.count; i++) {
    const Move& a = legal.moves[i];
    double v = a.kind == MoveKind::DraftLeader ? draftValueX(st, seat, a.arg, w) : valueAfter(st, seat, a, w);
    if (normal && usesHandCard(a)) v += denial[a.card];
    if (recruiting) v += holdValue(st, seat, leaderUsed(a), worth, w);
    int paidL = 0, paidR = 0;
    if ((a.kind == MoveKind::PlayCard || a.kind == MoveKind::BuildWonder) && a.pay == PayKind::Resources) {
      paidL = a.payLeft;
      paidR = a.payRight;
    }
    v -= paidL * feedRate(left) + paidR * feedRate(right);
    values[i] = v;
    if (v > bestValue) {
      bestValue = v;
      bestIdx = i;
    }
  }
  return bestIdx < 0 ? 0 : bestIdx;
}

Move xarchitectMove(const GameState& st, int seat, const ArchitectWeights& w) {
  MoveBuffer legal;
  static thread_local double values[MAX_MOVES];
  int best = xarchitectRank(st, seat, legal, values, w);
  return legal.moves[best < 0 ? 0 : best];
}

}  // namespace sw
