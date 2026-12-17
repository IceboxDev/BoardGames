#include "sw/architect.hpp"
#include "sw/tuned.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstring>
#include <limits>
#include <unordered_map>
#include <vector>

#include "sw/board.hpp"
#include "sw/edifice.hpp"
#include "sw/engine.hpp"
#include "sw/jsmath.hpp"
#include "sw/payment.hpp"
#include "sw/prof.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/wonders.hpp"
#include "sw/xarchitect.hpp"

namespace sw {

const ArchitectWeights ARCHITECT_WEIGHTS = {
    /*coinPerVP*/ {0, 2, 2.5, 3},
    /*liquidityPerCoin*/ {0, 0.12, 0.08, 0.02},
    /*liquidityCap*/ 8,
    /*buildRate*/ 1.25,
    /*stageWeight*/ 0.8,
    /*impossibleVP*/ 4,
    /*tauNow*/ 0.5,
    /*tauPerPick*/ 0.2,
    /*tauPerAge*/ 2,
    /*pSci*/ 0.5,
    /*sciGreensPerPick*/ 0.15,
    /*pChain*/ 0.1,
    /*chainBaseVP*/ 1,
    /*freeBuildVP*/ 2,
    /*seventhVP*/ 2,
    /*discardPickVP*/ 3,
    /*edificeJoinRate*/ 0.25,
    /*denial*/ {0.3, 0.3, 0.3, 0.5, 0.4, 0.35, 0.3, 0.25},
    /*feeding*/ 0.3,
    /*leaderBoost*/ 0.5,
};

namespace {

constexpr double NEG_INF = -std::numeric_limits<double>::infinity();
constexpr double WAR_VP[4] = {0, 1, 3, 5};
constexpr int NO_PRICE = -1;

// ── the printed card list (catalogue.ts) ─────────────────────────────────────

int copiesAt(const Card& c, int n) {
  int k = 0;
  for (int i = 0; i < c.numCopies; i++)
    if (c.copies[i] <= n) k++;
  return k;
}

// Every distinct cost a price is asked for (cards and wonder stages), by id.
struct CostTable {
  std::vector<std::array<uint8_t, NUM_RESOURCES + 1>> costs;  // res..., bank
  int cardCost[NUM_CARD_TYPES_CT];
  int stageCost[NUM_WONDERS][2][MAX_STAGES];
  int idOf(const uint8_t* res, int bank) {
    std::array<uint8_t, NUM_RESOURCES + 1> c{};
    for (int r = 0; r < NUM_RESOURCES; r++) c[r] = res[r];
    c[NUM_RESOURCES] = uint8_t(bank);
    for (size_t i = 0; i < costs.size(); i++)
      if (costs[i] == c) return int(i);
    costs.push_back(c);
    return int(costs.size()) - 1;
  }
  CostTable() {
    for (int i = 0; i < NUM_CARD_TYPES; i++) cardCost[i] = idOf(CARD_TYPES[i].resCost, CARD_TYPES[i].bankCoins);
    for (int w = 0; w < NUM_WONDERS; w++)
      for (int sd = 0; sd < 2; sd++) {
        const WonderSide& ws = wonderSide(w, sd);
        for (int st = 0; st < ws.numStages; st++)
          stageCost[w][sd][st] = idOf(ws.stages[st].resCost, ws.stages[st].bankCoins);
      }
  }
};
const CostTable& costTable() {
  static const CostTable t;
  return t;
}
constexpr int MAX_COSTS = 192;

struct BasketItem {
  uint8_t res[NUM_RESOURCES];
  uint8_t bank;
  double share;
  int costId;
};

bool sameCost(const uint8_t* res, uint8_t bank, const BasketItem& b) {
  if (bank != b.bank) return false;
  for (int r = 0; r < NUM_RESOURCES; r++)
    if (res[r] != b.res[r]) return false;
  return true;
}

// ageCostBasket: an Age's card costs at this table size, grouped in first-seen
// order, each with its share of the deck (Age III guilds weighted (n+2)/10).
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
          for (size_t i = 0; i < out.size(); i++)
            if (sameCost(c.resCost, c.bankCoins, out[i])) {
              counts[i] += k;
              total += k;
              return;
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
          out[i].costId = const_cast<CostTable&>(costTable()).idOf(out[i].res, out[i].bank);
        }
      }
  }
};
const Baskets& baskets() {
  static const Baskets b;
  return b;
}

// chainsFrom: for each name, the (non-guild) cards owning it builds for free.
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

// ── prices (features.ts makePricer) ──────────────────────────────────────────
// A price is a pure function of the seat's own production, its neighbours'
// tradeable goods and its trade discounts, so one cache serves every decision.

struct Sig {
  uint64_t a, b;
};

uint8_t discountFlags(const PlayerState& p) {
  uint8_t f = 0;
  auto scan = [&](const Effect& e) {
    if (e.kind != EffectKind::TradeDiscount) return;
    int base = e.tradeRaw ? 0 : 2;
    if (e.neighbors & 1) f |= uint8_t(1u << base);
    if (e.neighbors & 2) f |= uint8_t(1u << (base + 1));
  };
  for (int t = 0; t < p.numTableau; t++) {
    const Card& c = cardType(p.tableau[t]);
    for (int e = 0; e < c.numEffects; e++) scan(c.effects[e]);
  }
  const WonderSide& ws = wonderSide(p.wonderId, p.side);
  for (int s = 0; s < p.stagesBuilt; s++)
    for (int e = 0; e < ws.stages[s].numEffects; e++) scan(ws.stages[s].effects[e]);
  return f;
}

Sig signatureOf(const GameState& st, int seat) {
  SW_PROF(Signature);
  uint8_t own[PAY_MAX_POOL], lt[PAY_MAX_POOL], rt[PAY_MAX_POOL];
  int no = collectOwn(st, seat, own);
  int nl = collectTradeable(st, leftOf(seat, st.n), lt);
  int nr = collectTradeable(st, rightOf(seat, st.n), rt);
  std::sort(own, own + no);
  std::sort(lt, lt + nl);
  std::sort(rt, rt + nr);
  uint64_t a = 0xcbf29ce484222325ull, b = 0x84222325cbf29ce4ull;
  auto feed = [&](uint8_t x) {
    a = (a ^ x) * 0x100000001b3ull;
    b = (b ^ (x + 0x5bu)) * 0x100000001b3ull;
    b ^= b >> 29;
  };
  for (int i = 0; i < no; i++) feed(own[i]);
  feed(0xFF);
  for (int i = 0; i < nl; i++) feed(lt[i]);
  feed(0xFE);
  for (int i = 0; i < nr; i++) feed(rt[i]);
  feed(0xFD);
  feed(discountFlags(st.players[seat]));
  return {a, b};
}

// One row of prices per signature, filled lazily (UNPRICED until asked).
constexpr int16_t UNPRICED = -2;
struct PriceRow {
  int16_t price[MAX_COSTS];
};
struct SigHash {
  size_t operator()(const Sig& k) const { return size_t(k.a ^ (k.b * 0x9E3779B97F4A7C15ull)); }
};
struct SigEq {
  bool operator()(const Sig& x, const Sig& y) const { return x.a == y.a && x.b == y.b; }
};
struct PriceCache {
  std::unordered_map<Sig, int, SigHash, SigEq> rows;
  std::vector<PriceRow> data;
  PriceRow* rowFor(const Sig& sig) {
    auto it = rows.find(sig);
    if (it != rows.end()) return &data[it->second];
    if (data.size() >= 400000) {
      rows.clear();
      data.clear();
    }
    data.emplace_back();
    std::fill(data.back().price, data.back().price + MAX_COSTS, UNPRICED);
    rows.emplace(sig, int(data.size()) - 1);
    return &data.back();
  }
};
thread_local PriceCache priceCache;

// Prices for one seat in one position: bank coins + cheapest trade with deep
// pockets, NO_PRICE when no one makes it.
struct Pricer {
  const GameState& st;
  int seat;
  PriceRow* row;
  int operator()(int costId) {
    int16_t& p = row->price[costId];
    if (p == UNPRICED) {
      const auto& c = costTable().costs[costId];
      int bank = c[NUM_RESOURCES];
      PayResult pr = solvePayments(st, seat, c.data(), bank, 999);
      p = int16_t(pr.affordable ? bank + pr.splits[0].left + pr.splits[0].right : NO_PRICE);
    }
    return p;
  }
};

// ── features.ts ──────────────────────────────────────────────────────────────

int picksLeftInAge(const GameState& st) {
  if (st.phase == Phase::GameOver) return 0;
  if (st.phase == Phase::Selecting || st.phase == Phase::Revealing)
    return TURNS_PER_AGE - st.turn + 1;
  return TURNS_PER_AGE - st.turn;
}

int picksLeft(const GameState& st) {
  if (st.phase == Phase::GameOver) return 0;
  return picksLeftInAge(st) + TURNS_PER_AGE * (3 - st.age);
}

// The wars' sigmoid sees a few hundred distinct arguments a game: cached by value.
double sigmoid(double x) {
  struct Slot {
    double x = std::numeric_limits<double>::quiet_NaN(), y = 0;
  };
  thread_local Slot cache[1024];
  uint64_t bits;
  std::memcpy(&bits, &x, 8);
  Slot& sl = cache[(bits ^ (bits >> 29) ^ (bits >> 41)) & 1023];
  if (sl.x == x) return sl.y;
  sl.x = x;
  sl.y = 1 / (1 + jsExp(-x));
  return sl.y;
}

double militaryValue(const GameState& st, int seat, const ArchitectWeights& w) {
  if (st.phase == Phase::GameOver) return 0;
  int mine = countShields(st.players[seat]);
  double value = 0;
  const int nbs[2] = {leftOf(seat, st.n), rightOf(seat, st.n)};
  for (int nb : nbs) {
    int d = mine - countShields(st.players[nb]);
    for (int age = st.age; age <= 3; age++) {
      double tau = age == st.age ? w.tauNow + w.tauPerPick * picksLeftInAge(st)
                                 : w.tauNow + w.tauPerAge * (age - st.age);
      double pWin = sigmoid((d - 0.5) / tau);
      double pLose = sigmoid((-d - 0.5) / tau);
      value += pWin * WAR_VP[age] - pLose;
    }
  }
  return value;
}

double economyValue(const GameState& st, int seat, const ArchitectWeights& w, Pricer& price) {
  SW_PROF(Economy);
  if (st.phase == Phase::GameOver) return 0;
  if (w.buildRate == 0 && w.stageWeight == 0) return 0;  // a weight set without the term
  double perVP = w.coinPerVP[st.age];
  auto needVP = [&](int costId) {
    int coins = price(costId);
    return coins == NO_PRICE ? w.impossibleVP : coins / perVP;
  };
  const PlayerState& me = st.players[seat];
  int left = picksLeft(st);
  double value = 0;
  const WonderSide& ws = wonderSide(me.wonderId, me.side);
  for (int s = me.stagesBuilt; s < ws.numStages; s++) {
    if (s - me.stagesBuilt >= left) break;
    value -= w.stageWeight * needVP(costTable().stageCost[me.wonderId][me.side][s]);
  }
  for (int age = st.age; age <= 3; age++) {
    int picks = age == st.age ? picksLeftInAge(st) : TURNS_PER_AGE;
    double builds = picks * w.buildRate;
    if (builds <= 0) continue;
    for (const BasketItem& item : baskets().items[age][st.n])
      value -= builds * item.share * needVP(item.costId);
  }
  return value;
}

double liquidityValue(const GameState& st, int seat, const ArchitectWeights& w) {
  if (st.phase == Phase::GameOver) return 0;
  return w.liquidityPerCoin[st.age] * std::min(double(st.players[seat].coins), w.liquidityCap);
}

double scienceValue(const GameState& st, int seat, const ArchitectWeights& w) {
  double k = w.sciGreensPerPick * picksLeft(st);
  if (k <= 0) return 0;
  int counts[3], wild;
  scienceProfile(st.players[seat], counts, wild);
  int base = scoreScience(counts, wild);
  double lo = std::floor(k);
  double frac = k - lo;
  auto at = [&](int extra) { return scoreScience(counts, wild + extra); };
  return w.pSci * ((1 - frac) * at(int(lo)) + frac * at(int(lo) + 1) - base);
}

double chainValue(const GameState& st, int seat, const ArchitectWeights& w, Pricer& price) {
  if (st.phase == Phase::GameOver) return 0;
  const PlayerState& me = st.players[seat];
  double perVP = w.coinPerVP[st.age];
  double value = 0;
  uint64_t seen[2] = {0, 0};
  for (int t = 0; t < me.numTableau; t++) {
    int name = cardType(me.tableau[t]).nameId;
    if (seen[name >> 6] & (uint64_t(1) << (name & 63))) continue;  // a Set of names
    seen[name >> 6] |= uint64_t(1) << (name & 63);
    for (int target : chainTargets().targets[name]) {
      const Card& tc = cardType(target);
      if (hasName(me, tc.nameId) || tc.age < st.age) continue;
      if (copiesAt(tc, st.n) == 0) continue;
      double window = tc.age == st.age ? double(picksLeftInAge(st)) / TURNS_PER_AGE : 1;
      if (window <= 0) continue;
      int coins = price(costTable().cardCost[target]);
      double saved = coins == NO_PRICE ? w.impossibleVP : coins / perVP;
      value += w.pChain * window * (saved + w.chainBaseVP);
    }
  }
  return value;
}

int distinctColors(const PlayerState& p) {
  uint8_t mask = 0;
  for (int t = 0; t < p.numTableau; t++) mask |= uint8_t(1u << cardType(p.tableau[t]).color);
  return __builtin_popcount(mask);
}

double stageSpecialsValue(const GameState& st, int seat, const ArchitectWeights& w) {
  const PlayerState& me = st.players[seat];
  double value = 0;
  if (st.phase == Phase::Pending && st.discardCount > 0) {
    for (int k = 0; k < st.pendingCount; k++)
      if (st.pendingQueue[k].kind == PendingKind::Halikarnassos && st.pendingQueue[k].player == seat) {
        value += w.discardPickVP;
        break;
      }
  }
  if (st.phase == Phase::GameOver) return value;
  int left = picksLeft(st);
  int inAge = picksLeftInAge(st);
  int agesAhead = 3 - st.age;
  const WonderSide& ws = wonderSide(me.wonderId, me.side);
  for (int s = 0; s < me.stagesBuilt; s++)
    for (int e = 0; e < ws.stages[s].numEffects; e++) {
      switch (ws.stages[s].effects[e].kind) {
        case EffectKind::FreeFirstOfColor: {
          int missing = NUM_COLORS - distinctColors(me);
          value += w.freeBuildVP * std::min(double(missing), left * 0.4);
          break;
        }
        case EffectKind::FreeFirstOfAge:
          value += w.freeBuildVP * agesAhead;
          break;
        case EffectKind::FreeLastOfAge:
          value += w.freeBuildVP * (agesAhead + (inAge > 0 ? 1 : 0));
          break;
        case EffectKind::PlaySeventhCard:
          value += w.seventhVP * (agesAhead + (inAge > 0 ? 1 : 0));
          break;
        default:
          break;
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
      case EdRewardKind::RemoveDefeatTokens: {
        int neg = 0;
        for (int k = 0; k < me.numTokens; k++)
          if (me.militaryTokens[k] < 0) neg++;
        vp += neg + 1;
        break;
      }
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
    case EdPenaltyKind::Coins:
      return me.coins >= p.amount ? p.amount / 3.0 : std::abs(DEBT_TOKEN_VALUE[age]);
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

// economyValue is a pure function of the price row (the signature), the seat's
// wonder, side and stages built, the Age, the picks left in it, the table size
// and the weights: memoised whole, so the result is the same bits.
struct EconSlot {
  uint64_t a = 0, b = 0;
  double value = 0;
};
constexpr int ECON_SLOTS = 1 << 18;

// The weights' identity for the memo: a hash of their CONTENT. Until b43 the memo
// keyed on the weights' address, so weights rewritten in place (Strategist's
// fastSelf / opponent-weight copies, a tuner's scratch set) read economy values
// computed with the previous contents. A few recent sets are remembered per thread.
uint64_t weightsKey(const ArchitectWeights& w) {
  struct Entry {
    const ArchitectWeights* p = nullptr;
    ArchitectWeights copy;
    uint64_t key = 0;
  };
  thread_local Entry recent[4];
  thread_local int next = 0;
  for (Entry& e : recent)
    if (e.p == &w && std::memcmp(&e.copy, &w, sizeof w) == 0) return e.key;
  uint64_t h = 1469598103934665603ull;
  const unsigned char* bytes = reinterpret_cast<const unsigned char*>(&w);
  for (size_t i = 0; i < sizeof w; i++) h = (h ^ bytes[i]) * 1099511628211ull;
  Entry& e = recent[next];
  next = (next + 1) & 3;
  e.p = &w;
  e.copy = w;
  e.key = h;
  return h;
}

double economyMemo(const GameState& st, int seat, const ArchitectWeights& w, Pricer& price, const Sig& sig) {
  thread_local std::vector<EconSlot> table(ECON_SLOTS);
  const PlayerState& me = st.players[seat];
  uint64_t small = uint64_t(me.wonderId) | uint64_t(me.side) << 4 | uint64_t(me.stagesBuilt) << 5 |
                   uint64_t(st.age) << 9 | uint64_t(picksLeftInAge(st)) << 11 | uint64_t(st.n) << 15;
  uint64_t wk = weightsKey(w);
  uint64_t a = sig.a ^ (small * 0x9E3779B97F4A7C15ull) ^ wk;
  uint64_t b = (sig.b + small + (wk << 1)) | 1;
  a ^= a >> 29;
  a *= 0xbf58476d1ce4e5b9ull;
  EconSlot& e = table[a & (ECON_SLOTS - 1)];
  if (e.a == a && e.b == b) return e.value;
  double v = economyValue(st, seat, w, price);
  e = {a, b, v};
  return v;
}

double evaluateTotal(const GameState& st, int seat, const ArchitectWeights& w, ArchitectEval* parts) {
  SW_PROF(Eval);
  ScoreBreakdown b = scoreSeat(st, seat);
  int coins = st.players[seat].coins;
  double vp = st.phase == Phase::GameOver ? double(b.total) : (b.total - b.coins) + coins / 3.0;
  bool live = st.phase != Phase::GameOver;
  Sig sig = live ? signatureOf(st, seat) : Sig{0, 0};
  Pricer price{st, seat, live ? priceCache.rowFor(sig) : nullptr};
  double liquidity = liquidityValue(st, seat, w);
  double military = militaryValue(st, seat, w) * w.militaryScale;
  if (w.civilianBoost != 0) vp += w.civilianBoost * b.civilian;
  if (w.guildBoost != 0) vp += w.guildBoost * b.guilds;
  double economy = live ? economyMemo(st, seat, w, price, sig) : 0;
  double science = scienceValue(st, seat, w);
  double chains = live ? chainValue(st, seat, w, price) : 0;
  double specials = stageSpecialsValue(st, seat, w);
  double edifice = edificeValue(st, seat, w);
  double total = 0;
  total += vp;
  total += liquidity;
  total += military;
  total += economy;
  total += science;
  total += chains;
  total += specials;
  total += edifice;
  if (parts) *parts = {vp, liquidity, military, economy, science, chains, specials, edifice, total};
  return total;
}

// ── choose.ts ────────────────────────────────────────────────────────────────

double valueAfter(const GameState& st, int seat, const Move& m, const ArchitectWeights& w) {
  GameState next;
  if (!architectProject(st, seat, m, next)) return NEG_INF;
  return evaluateTotal(next, seat, w, nullptr);
}

bool hasCard(const Move& m) { return m.kind != MoveKind::SkipPending; }

// Hate-drafting: each hand card's worth to the city I pass to, above the best
// other card it would find there (by hand index; 0 when it doesn't apply).
void denialByCard(const GameState& st, int seat, const ArchitectWeights& w, double* out) {
  SW_PROF(Denial);
  for (int i = 0; i < MAX_HAND; i++) out[i] = 0;
  int handSize = st.handCount[seat];
  if (st.phase != Phase::Selecting || st.turn >= TURNS_PER_AGE || handSize < 2) return;
  if (w.denial[st.n] == 0) return;  // no share: nothing to work out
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

ArchitectEval architectEvaluate(const GameState& st, int seat, const ArchitectWeights& w) {
  ArchitectEval e{};
  evaluateTotal(st, seat, w, &e);
  return e;
}

bool architectProject(const GameState& st, int seat, const Move& m, GameState& out) {
  SW_PROF(Project);
  if (st.phase == Phase::Pending) {
    out = st;
    applyPendingAction(out, seat, m);
    return true;
  }
  if (st.phase != Phase::Selecting) return false;
  for (int i = 0; i < st.n; i++)
    if (i != seat && st.handCount[i] == 0) return false;
  out = st;
  for (int i = 0; i < st.n; i++) {
    if (i == seat) {
      out.selections[i] = m;
    } else {
      Move stand;
      stand.kind = MoveKind::Discard;
      stand.card = 0;
      out.selections[i] = stand;
    }
    out.hasSelection[i] = true;
  }
  out.phase = Phase::Revealing;
  applyReveal(out);
  return true;
}

// ── tuning ───────────────────────────────────────────────────────────────────
const char* const ARCHITECT_TUNABLE_NAMES[ARCHITECT_TUNABLES] = {
    "coinPerVP1", "coinPerVP2", "coinPerVP3", "liq1", "liq2", "liq3", "liqCap", "buildRate",
    "stageWeight", "impossibleVP", "tauNow", "tauPerPick", "tauPerAge", "pSci", "sciGreensPerPick",
    "pChain", "chainBaseVP", "freeBuildVP", "seventhVP", "discardPickVP", "edificeJoinRate",
    "denialScale", "feeding", "leaderBoost"};

ArchitectWeights architectWeightsFromLog(const double* x) {
  ArchitectWeights w = ARCHITECT_WEIGHTS;
  double* f[ARCHITECT_TUNABLES] = {&w.coinPerVP[1], &w.coinPerVP[2], &w.coinPerVP[3], &w.liquidityPerCoin[1],
                       &w.liquidityPerCoin[2], &w.liquidityPerCoin[3], &w.liquidityCap, &w.buildRate,
                       &w.stageWeight, &w.impossibleVP, &w.tauNow, &w.tauPerPick, &w.tauPerAge, &w.pSci,
                       &w.sciGreensPerPick, &w.pChain, &w.chainBaseVP, &w.freeBuildVP, &w.seventhVP,
                       &w.discardPickVP, &w.edificeJoinRate, nullptr, &w.feeding, &w.leaderBoost};
  for (int i = 0; i < ARCHITECT_TUNABLES; i++) {
    double k = std::exp(x[i]);
    if (f[i]) *f[i] *= k;
    else
      for (int t = 0; t <= MAX_N; t++) w.denial[t] *= k;
  }
  return w;
}


const ArchitectWeights& scienceArchitectWeights() {
  static const ArchitectWeights w = [] {
    ArchitectWeights s = ARCHITECT_WEIGHTS;
    s.pSci *= 3;
    s.sciGreensPerPick *= 3;
    return s;
  }();
  return w;
}

const char* const PLAN_NAMES[] = {"arch", "sci", "sci3", "mil", "civ", "deny", "wonder", "guild",
                                  "tuned3", "tuned4", "tuned5", "tuned6", "tuned7"};
const int NUM_PLANS = int(sizeof(PLAN_NAMES) / sizeof(PLAN_NAMES[0]));

const ArchitectWeights* namedPlan(const std::string& name) {
  static const ArchitectWeights plans[] = {
      ARCHITECT_WEIGHTS,
      [] { ArchitectWeights w = ARCHITECT_WEIGHTS; w.pSci *= 2; w.sciGreensPerPick *= 2; return w; }(),
      scienceArchitectWeights(),
      [] { ArchitectWeights w = ARCHITECT_WEIGHTS; w.militaryScale = 2.5; return w; }(),
      [] { ArchitectWeights w = ARCHITECT_WEIGHTS; w.civilianBoost = 0.75; return w; }(),
      [] { ArchitectWeights w = ARCHITECT_WEIGHTS; for (double& d : w.denial) d *= 3; return w; }(),
      [] {
        ArchitectWeights w = ARCHITECT_WEIGHTS;
        w.stageWeight *= 3;
        w.freeBuildVP *= 2;
        w.seventhVP *= 2;
        return w;
      }(),
      [] { ArchitectWeights w = ARCHITECT_WEIGHTS; w.guildBoost = 1.0; return w; }(),
      tunedWeights(3), tunedWeights(4), tunedWeights(5), tunedWeights(6), tunedWeights(7),
  };
  for (int k = 0; k < NUM_PLANS; k++)
    if (name == PLAN_NAMES[k]) return &plans[k];
  return nullptr;
}

int architectRank(const GameState& st, int seat, MoveBuffer& legal, double* values,
                  const ArchitectWeights& w) {
  // Leaders / Cities / Armada with the expansion weights: expansion-eval.ts (xarchitect.cpp).
  if (st.xflags && w.expansion) return xarchitectRank(st, seat, legal, values, w);
  legalActions(st, seat, legal);
  if (legal.count <= 1) {
    if (legal.count == 1) values[0] = 0;
    return legal.count == 1 ? 0 : -1;
  }
  double denial[MAX_HAND];
  denialByCard(st, seat, w, denial);

  GameResult res = scoreFinal(st);
  int top = std::numeric_limits<int>::min();
  for (int i = 0; i < st.n; i++)
    if (i != seat) top = std::max(top, res.totals[i]);
  auto feedRate = [&](int nb) {
    return (w.feeding / 3) * (res.totals[nb] >= top ? 1 + w.leaderBoost : 1);
  };
  const int left = leftOf(seat, st.n), right = rightOf(seat, st.n);

  int bestIdx = -1;
  double bestValue = NEG_INF;
  for (int i = 0; i < legal.count; i++) {
    const Move& a = legal.moves[i];
    double v = valueAfter(st, seat, a, w);
    if (hasCard(a) && st.phase == Phase::Selecting) v += denial[a.card];
    int paidL = 0, paidR = 0;
    if ((a.kind == MoveKind::PlayCard || a.kind == MoveKind::BuildWonder) &&
        a.pay == PayKind::Resources) {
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

// ── decision cache ───────────────────────────────────────────────────────────
// Architect's move is a pure function of what it reads: its own hand (in order),
// every public board, every hand's size, the Age, turn and phase, the discard
// count, Edifice and pending state, and the weights — never another hand or the
// decks. A search replays the same opponent decision many times (the same
// sampled world on many passes), so the move is cached under a 128-bit hash of
// exactly those inputs.
namespace {

struct ArchHash {
  uint64_t a = 0x9E3779B97F4A7C15ull, b = 0xC2B2AE3D27D4EB4Full;
  void bytes(const void* p, size_t n) {
    const unsigned char* c = static_cast<const unsigned char*>(p);
    for (size_t i = 0; i < n; i++) {
      a = (a ^ c[i]) * 0x100000001b3ull;
      b = (b + c[i] + 0x9E37u) * 0xff51afd7ed558ccdull;
      b ^= b >> 29;
    }
  }
  template <class T>
  void val(const T& x) {
    bytes(&x, sizeof x);
  }
};

struct ArchSlot {
  uint64_t a = 0, b = 0;
  Move move;
};
constexpr int ARCH_SLOTS = 1 << 17;

}  // namespace

Move architectMove(const GameState& st, int seat, const ArchitectWeights& w) {
  if (st.xflags && w.expansion) return xarchitectMove(st, seat, w);
  ArchHash h;
  h.val(seat);
  h.val(st.n);
  h.val(st.age);
  h.val(st.turn);
  h.val(st.phase);
  h.bytes(st.players, sizeof(PlayerState) * st.n);
  h.bytes(st.handCount, st.n);
  h.bytes(st.hands[seat], st.handCount[seat]);
  h.val(st.hasSelection[seat]);
  h.val(st.discardCount);
  h.val(st.edificeCount);
  h.bytes(st.edifices, sizeof(EdSlot) * st.edificeCount);
  h.val(st.pendingCount);
  h.bytes(st.pendingQueue, sizeof(PendingItem) * st.pendingCount);
  if (st.phase == Phase::Pending) h.bytes(st.discard, st.discardCount);  // a Halikarnassos pick reads the pile
  h.val(w);
  uint64_t b = h.b | 1;  // never 0: an empty slot never matches
  thread_local std::vector<ArchSlot> cache(ARCH_SLOTS);
  ArchSlot& slot = cache[h.a & (ARCH_SLOTS - 1)];
  if (slot.a == h.a && slot.b == b) return slot.move;
  SW_PROF(Architect);
  MoveBuffer legal;
  double values[MAX_MOVES];
  int best = architectRank(st, seat, legal, values, w);
  Move m = legal.moves[best < 0 ? 0 : best];
  slot = {h.a, b, m};
  return m;
}

}  // namespace sw
