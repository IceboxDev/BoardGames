// Leaders / Cities / Armada turn flow, legal moves, payments and scoring — a
// line-by-line port of packages/core/src/games/7-wonders/expansions/. Every list is
// built in the TS order (legal moves, payment fronts, pending queues) so the two
// engines agree move for move (tests/xparity_test.cpp). Mutates the GameState in
// place where TS edits its `Work` copy.
#include <algorithm>
#include <cassert>
#include <climits>
#include <vector>

#include "sw/board.hpp"
#include "sw/cards.hpp"
#include "sw/edifice.hpp"
#include "sw/payment.hpp"
#include "sw/rng.hpp"
#include "sw/setup.hpp"
#include "sw/wonders.hpp"
#include "sw/xdata.hpp"
#include "sw/xengine.hpp"

namespace sw {

namespace {

// ── board.ts: every effect in play ───────────────────────────────────────────

enum class Src : uint8_t { Card, Stage, Board, Leader, Island };

// Cards (tableau order), built stages (order built), the board, Leaders, Islands.
template <class F>
void forEachEffect(const PlayerState& p, F f) {
  for (int t = 0; t < p.numTableau; t++) {
    const Card& c = cardType(p.tableau[t]);
    for (int e = 0; e < c.numEffects; e++) f(c.effects[e], Src::Card, int(p.tableau[t]));
  }
  const WonderSide& ws = wonderSide(p.wonderId, p.side);
  for (int k = 0; k < p.stagesBuilt; k++) {
    const Stage& sg = ws.stages[p.stageOrder[k]];
    for (int e = 0; e < sg.numEffects; e++) f(sg.effects[e], Src::Stage, int(p.stageOrder[k]));
  }
  for (int e = 0; e < ws.numBoardEffects; e++) f(ws.boardEffects[e], Src::Board, 0);
  for (int l = 0; l < p.numLeaders; l++) {
    const Leader& ld = LEADERS[p.leaders[l]];
    for (int e = 0; e < ld.numEffects; e++) f(ld.effects[e], Src::Leader, int(p.leaders[l]));
  }
  for (int i = 0; i < p.numIslands; i++) {
    const Island& is = ISLANDS[p.islands[i]];
    for (int e = 0; e < is.numEffects; e++) f(is.effects[e], Src::Island, int(p.islands[i]));
  }
}

template <class F>
void forEachOfKind(const PlayerState& p, EffectKind kind, F f) {
  forEachEffect(p, [&](const Effect& e, Src, int) {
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

int fleetPos(const PlayerState& p, int f) { return p.shipyard ? p.fleets[f] : 0; }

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

int blueFleetPoints(const PlayerState& p) {
  return p.shipyard ? TRACK_SPACES[FBlue][p.fleets[FBlue]].points : 0;
}

// Military Victory tokens held: conflict wins, Raiders, Nitocris, then Edifice tokens.
int victoryTokensOf(const PlayerState& p, int* out) {
  int n = 0;
  for (int k = 0; k < p.numTokens; k++)
    if (p.militaryTokens[k] > 0) out[n++] = p.militaryTokens[k];
  for (int k = 0; k < p.numVictory; k++) out[n++] = p.victoryTokens[k];
  return n;
}

int victoryCount(const PlayerState& p) {
  int buf[MAX_TOKENS + MAX_ED_TOKENS];
  return victoryTokensOf(p, buf);
}

int defeatCount(const PlayerState& p) {
  int n = 0;
  for (int k = 0; k < p.numTokens; k++)
    if (p.militaryTokens[k] < 0) n++;
  return n;
}

// Indexes of the stages a seat may build next (every unbuilt one on Siracusa).
int buildableStages(const PlayerState& p, int* out) {
  const WonderSide& ws = wonderSide(p.wonderId, p.side);
  bool built[MAX_STAGES] = {};
  for (int k = 0; k < p.stagesBuilt; k++) built[p.stageOrder[k]] = true;
  int n = 0;
  for (int i = 0; i < ws.numStages; i++)
    if (!built[i]) {
      out[n++] = i;
      if (!ws.anyOrder) break;
    }
  return n;
}

int firstBuildable(const PlayerState& p) {
  int s[MAX_STAGES];
  return buildableStages(p, s) > 0 ? s[0] : 0;
}

int farSeat(int n, int seat, int side /*0 left, 1 right*/) {
  return side == 0 ? (seat + 2) % n : (seat - 2 + 2 * n) % n;
}

// Neighbours as a set: [left, right] (one seat when they coincide), never `seat`.
int neighbourSet(int n, int seat, int* out) {
  int k = 0;
  int l = leftOf(seat, n), r = rightOf(seat, n);
  if (l != seat) out[k++] = l;
  if (r != l && r != seat) out[k++] = r;
  return k;
}

// ── costs (payment.ts addCosts / discounted / costIsFree) ────────────────────

XCost costOfCard(const Card& c) {
  XCost x;
  x.coins = c.bankCoins;
  x.n = c.numCostOrder;
  for (int k = 0; k < c.numCostOrder; k++) {
    x.res[k] = c.costOrder[k];
    x.cnt[k] = c.resCost[c.costOrder[k]];
  }
  return x;
}

XCost costOfStage(const Stage& s) {
  XCost x;
  x.coins = s.bankCoins;
  x.n = s.numCostOrder;
  for (int k = 0; k < s.numCostOrder; k++) {
    x.res[k] = s.costOrder[k];
    x.cnt[k] = s.resCost[s.costOrder[k]];
  }
  return x;
}

bool sameCounts(const XCost& a, const XCost& b) {
  if (a.n != b.n) return false;
  for (int k = 0; k < a.n; k++)
    if (a.res[k] != b.res[k] || a.cnt[k] != b.cnt[k]) return false;
  return true;
}

XCost addCosts(const XCost& a, const XCost& b) {
  XCost x = a;
  x.coins = int16_t(a.coins + b.coins);
  for (int k = 0; k < b.n; k++) {
    int at = -1;
    for (int j = 0; j < x.n; j++)
      if (x.res[j] == b.res[k]) at = j;
    if (at >= 0) {
      x.cnt[at] = uint8_t(x.cnt[at] + b.cnt[k]);
    } else {
      x.res[x.n] = b.res[k];
      x.cnt[x.n] = b.cnt[k];
      x.n++;
    }
  }
  return x;
}

// Every way of paying `k` fewer units (each of the player's choice), in the order
// TS's Map keeps them (first appearance in its depth-first walk).
void discountedInto(const XCost& cost, int k, std::vector<XCost>& out) {
  auto put = [&](const XCost& c) {
    for (auto& o : out)
      if (sameCounts(o, c)) {
        o = c;
        return;
      }
    out.push_back(c);
  };
  for (int j = 0; j < cost.n; j++) {
    if (cost.cnt[j] == 0) continue;
    XCost c = cost;
    c.cnt[j]--;
    if (k - 1 <= 0) {
      put(c);
      continue;
    }
    std::vector<XCost> deeper;
    bool any = false;
    for (int i = 0; i < c.n; i++)
      if (c.cnt[i] > 0) any = true;
    if (!any) {
      put(c);
      continue;
    }
    discountedInto(c, k - 1, deeper);
    for (auto& d : deeper) put(d);
  }
}

std::vector<XCost> discounted(const XCost& cost, int k) {
  if (k <= 0) return {cost};
  bool any = false;
  for (int j = 0; j < cost.n; j++)
    if (cost.cnt[j] > 0) any = true;
  if (!any) return {cost};
  std::vector<XCost> out;
  discountedInto(cost, k, out);
  return out;
}

std::vector<XCost> combine(const std::vector<XCost>& a, const std::vector<XCost>& b) {
  std::vector<XCost> out;
  for (auto& x : a)
    for (auto& y : b) out.push_back(addCosts(x, y));
  return out;
}

bool cardCostIsFree(const Card& c) {
  if (c.bankCoins) return false;
  for (int r = 0; r < NUM_RESOURCES; r++)
    if (c.resCost[r]) return false;
  return true;
}

// ── Armada: the Shipyard ─────────────────────────────────────────────────────

const XCost* nextStepCost(const PlayerState& p, int fleet) {
  if (!p.shipyard) return nullptr;
  int pos = p.fleets[fleet];
  if (pos >= LAST_SPACE) return nullptr;
  return &SHIPYARDS[p.shipyard - 1].steps[fleet][pos];
}

int wonderFleet(const PlayerState& p) {
  if (!p.shipyard || hasEffect(p, EffectKind::WonderAdvancesAnyFleet)) return -1;
  return SHIPYARDS[p.shipyard - 1].wonderTrack;
}

int openFleets(const PlayerState& p, int* out) {
  int n = 0;
  for (int f = 0; f < NUM_FLEETS; f++)
    if (fleetPos(p, f) < LAST_SPACE) out[n++] = f;
  return n;
}

// ── Leaders ──────────────────────────────────────────────────────────────────

int printedCost(int leader, int age) {
  int c = LEADERS[leader].cost;
  return c < 0 ? age : c;
}

// ── payment.ts: the expansion solver ─────────────────────────────────────────

// Pools: 0 own, 1 left, 2 right, 3 farLeft, 4 farRight, 5 bank. A Vec is the
// Coins into each non-own pool: [left, right, farLeft, farRight, bank].
struct Entry {
  uint8_t mask, pool;
  int price;
};
struct Vec {
  int v[5] = {0, 0, 0, 0, 0};
  int total() const { return v[0] + v[1] + v[2] + v[3] + v[4]; }
};
bool covers(const Vec& a, const Vec& b) {
  for (int k = 0; k < 5; k++)
    if (a.v[k] > b.v[k]) return false;
  return true;
}

constexpr uint8_t ALL_RES = (1 << NUM_RESOURCES) - 1;

void productionEntries(const Effect& e, std::vector<uint8_t>& out) {
  if (e.kind == EffectKind::IslandProduction) {
    out.push_back(e.resMask);
    return;
  }
  if (e.kind != EffectKind::Production) return;
  for (int k = 0; k < e.count; k++) out.push_back(e.resMask);
}

struct Tradeable {
  uint8_t mask;
  bool board;
};

// What a seat sells: its board's resource and its Brown/Grey cards (never Islands).
std::vector<Tradeable> tradeableMasks(const PlayerState& p) {
  std::vector<Tradeable> out;
  uint8_t initial = wonderSide(p.wonderId, p.side).initialResource;
  if (initial != NO_RESOURCE) out.push_back({uint8_t(1u << initial), true});
  std::vector<uint8_t> tmp;
  for (int t = 0; t < p.numTableau; t++) {
    const Card& c = cardType(p.tableau[t]);
    if (c.color != Brown && c.color != Grey) continue;
    for (int e = 0; e < c.numEffects; e++) {
      tmp.clear();
      productionEntries(c.effects[e], tmp);
      for (uint8_t m : tmp) out.push_back({m, false});
    }
  }
  return out;
}

// Every unit a seat makes for its own builds (payment.ts ownMasks).
std::vector<uint8_t> ownMasks(const PlayerState& p) {
  std::vector<uint8_t> out;
  const WonderSide& ws = wonderSide(p.wonderId, p.side);
  if (ws.initialResource != NO_RESOURCE) out.push_back(uint8_t(1u << ws.initialResource));
  for (int t = 0; t < p.numTableau; t++) {
    const Card& c = cardType(p.tableau[t]);
    for (int e = 0; e < c.numEffects; e++) productionEntries(c.effects[e], out);
  }
  for (int k = 0; k < p.stagesBuilt; k++) {
    const Stage& sg = ws.stages[p.stageOrder[k]];
    for (int e = 0; e < sg.numEffects; e++) productionEntries(sg.effects[e], out);
  }
  for (int b = 0; b < p.numBonusProd; b++) out.push_back(p.bonusProd[b]);
  forEachEffect(p, [&](const Effect& e, Src src, int) {
    if (src == Src::Island) productionEntries(e, out);
  });
  uint8_t made = 0;
  for (auto& t : tradeableMasks(p)) made |= t.mask;
  forEachEffect(p, [&](const Effect& e, Src, int) {
    if (e.kind == EffectKind::ExtraOwnResource && made) out.push_back(made);
    if (e.kind == EffectKind::ProduceMissingResource && (ALL_RES & ~made) != 0)
      out.push_back(uint8_t(ALL_RES & ~made));
  });
  return out;
}

int firstResource(uint8_t mask) {
  for (int r = 0; r < NUM_RESOURCES; r++)
    if (mask & (1u << r)) return r;
  return 0;  // wood
}

struct Limits {
  int farLeft = 0, farRight = 0, bank = 0, wharfLeft = 0, wharfRight = 0;
};

struct Pay {
  std::vector<Entry> entries;
  Limits limits;
};

Pay buildEntries(const GameState& st, int seat) {
  Pay out;
  const int n = st.n;
  const PlayerState& me = st.players[seat];
  for (uint8_t m : ownMasks(me)) out.entries.push_back({m, 0, 0});
  int smuggler = 0;
  forEachOfKind(me, EffectKind::WonderResourceDiscount, [&](const Effect& e) { smuggler += e.amount; });
  const int sides[2][2] = {{1, leftOf(seat, n)}, {2, rightOf(seat, n)}};
  for (auto& sd : sides) {
    for (auto& t : tradeableMasks(st.players[sd[1]])) {
      int base = getTradeCost(st, seat, sd[0] - 1, firstResource(t.mask));
      out.entries.push_back({t.mask, uint8_t(sd[0]), std::max(0, base - (t.board ? smuggler : 0))});
    }
  }
  forEachEffect(me, [&](const Effect& e, Src, int) {
    if (e.kind == EffectKind::BuyFromFar) {
      bool left = e.arg == 0;
      int& lim = left ? out.limits.farLeft : out.limits.farRight;
      lim = std::max(lim, int(e.count));
      int idx = left ? leftOf(leftOf(seat, n), n) : rightOf(rightOf(seat, n), n);
      if (idx == seat) return;
      for (auto& t : tradeableMasks(st.players[idx]))
        out.entries.push_back({t.mask, uint8_t(left ? 3 : 4), int(e.amount)});
    } else if (e.kind == EffectKind::BuyFromReserve) {
      out.limits.bank = 1;
      out.entries.push_back({ALL_RES, 5, int(e.amount)});
    } else if (e.kind == EffectKind::NeighborTradeDiscount) {
      if (e.arg == 0)
        out.limits.wharfLeft += e.amount;
      else
        out.limits.wharfRight += e.amount;
    }
  });
  return out;
}

struct OneSolver {
  const Pay* pay;
  int budget, slack;
  std::vector<uint8_t> units;
  std::vector<bool> used;
  int counts[5] = {0, 0, 0, 0, 0};  // by pool - 1
  std::vector<Vec> solutions;

  int limitOf(int pool) const {
    return pool == 3 ? pay->limits.farLeft : pool == 4 ? pay->limits.farRight : pay->limits.bank;
  }

  void solve(size_t u, const Vec& acc) {
    if (u == units.size()) {
      Vec v = acc;
      v.v[0] = std::max(0, acc.v[0] - (counts[0] > 0 ? pay->limits.wharfLeft : 0));
      v.v[1] = std::max(0, acc.v[1] - (counts[1] > 0 ? pay->limits.wharfRight : 0));
      if (v.total() > budget) return;
      for (auto& s : solutions)
        if (covers(s, v)) return;
      for (int i = int(solutions.size()) - 1; i >= 0; i--)
        if (covers(v, solutions[i])) solutions.erase(solutions.begin() + i);
      solutions.push_back(v);
      return;
    }
    const uint8_t b = uint8_t(1u << units[u]);
    struct Key {
      uint8_t pool, mask;
      int price;
    };
    Key seen[256];
    int nseen = 0;
    const auto& entries = pay->entries;
    for (size_t i = 0; i < entries.size(); i++) {
      const Entry& e = entries[i];
      if (used[i] || !(e.mask & b)) continue;
      bool dup = false;
      for (int k = 0; k < nseen; k++)
        if (seen[k].pool == e.pool && seen[k].mask == e.mask && seen[k].price == e.price) dup = true;
      if (dup) continue;
      if (nseen < 256) seen[nseen++] = {e.pool, e.mask, e.price};
      if (e.pool >= 3 && counts[e.pool - 1] >= limitOf(e.pool)) continue;
      Vec next = acc;
      if (e.pool != 0) next.v[e.pool - 1] += e.price;
      if (next.total() > budget + slack) continue;
      used[i] = true;
      if (e.pool != 0) counts[e.pool - 1]++;
      solve(u + 1, next);
      if (e.pool != 0) counts[e.pool - 1]--;
      used[i] = false;
    }
  }
};

std::vector<Vec> solveOne(const Pay& pay, const XCost& cost, int budget) {
  OneSolver s;
  s.pay = &pay;
  for (int k = 0; k < cost.n; k++)
    for (int c = 0; c < cost.cnt[k]; c++) s.units.push_back(cost.res[k]);
  if (s.units.empty()) return {Vec{}};
  int scarcity[NUM_RESOURCES] = {};
  for (int r = 0; r < NUM_RESOURCES; r++)
    for (auto& e : pay.entries)
      if (e.mask & (1u << r)) scarcity[r]++;
  std::stable_sort(s.units.begin(), s.units.end(),
                   [&](uint8_t a, uint8_t b) { return scarcity[a] < scarcity[b]; });
  s.used.assign(pay.entries.size(), false);
  s.budget = budget;
  s.slack = pay.limits.wharfLeft + pay.limits.wharfRight;
  s.solve(0, Vec{});
  return s.solutions;
}

// Every Pareto-minimal way to pay one of `variants`, sorted (total, left, right);
// empty when none is affordable (payment.ts solveExpansionPayments).
std::vector<Vec> solvePayments(const GameState& st, int seat, const Pay& pay,
                               const std::vector<XCost>& variants) {
  const int coins = st.players[seat].coins;
  std::vector<Vec> all;
  for (auto& cost : variants) {
    int bank = cost.coins;
    if (bank > coins) continue;
    for (auto& v : solveOne(pay, cost, coins - bank)) {
      bool dom = false;
      for (auto& s : all)
        if (covers(s, v)) dom = true;
      if (dom) continue;
      for (int i = int(all.size()) - 1; i >= 0; i--)
        if (covers(v, all[i])) all.erase(all.begin() + i);
      all.push_back(v);
    }
  }
  std::stable_sort(all.begin(), all.end(), [](const Vec& a, const Vec& b) {
    if (a.total() != b.total()) return a.total() < b.total();
    if (a.v[0] != b.v[0]) return a.v[0] < b.v[0];
    return a.v[1] < b.v[1];
  });
  return all;
}

void setPay(Move& m, const Vec& v) {
  m.pay = PayKind::Resources;
  m.payLeft = uint8_t(v.v[0]);
  m.payRight = uint8_t(v.v[1]);
  m.farLeft = uint8_t(v.v[2]);
  m.farRight = uint8_t(v.v[3]);
  m.bank = uint8_t(v.v[4]);
}

// ── legal.ts ─────────────────────────────────────────────────────────────────

struct FreeReasons {
  bool olympia = false, ramses = false, caligula = false;
};

FreeReasons freeReasons(const GameState& st, int seat, const Card& def) {
  const PlayerState& p = st.players[seat];
  FreeReasons r;
  r.olympia = (hasEffect(p, EffectKind::FreeFirstOfColor) && countCardColor(p, def.color) == 0) ||
              (hasEffect(p, EffectKind::FreeFirstOfAge) && st.turn == 1) ||
              (hasEffect(p, EffectKind::FreeLastOfAge) && st.turn == turnsPerAge(st));
  forEachOfKind(p, EffectKind::FreeColor, [&](const Effect& e) {
    if (e.color == def.color) r.ramses = true;
  });
  if (def.color == Black && p.freeBlackAge != st.age)
    forEachOfKind(p, EffectKind::FreeColorOncePerAge, [&](const Effect& e) {
      if (e.color == Black) r.caligula = true;
    });
  return r;
}

int discountFor(const PlayerState& p, int target) {
  int k = 0;
  forEachOfKind(p, EffectKind::ResourceDiscount, [&](const Effect& e) {
    if (e.color == target) k += e.amount;
  });
  return k;
}

std::vector<XCost> stageVariants(const PlayerState& p, const Stage& sg) {
  if (hasEffect(p, EffectKind::WonderStagesNoResources)) {
    XCost c;
    c.coins = sg.bankCoins;
    return {c};
  }
  return discounted(costOfStage(sg), discountFor(p, TARGET_WONDER));
}

// Null (false) when the Fleet is home.
bool stepVariants(const PlayerState& p, int fleet, std::vector<XCost>& out) {
  const XCost* c = nextStepCost(p, fleet);
  if (!c) return false;
  out = discounted(*c, hasEffect(p, EffectKind::NavalConstructionDiscount) ? 1 : 0);
  return true;
}

struct Ctx {
  const GameState& st;
  int seat;
  bool seventh;
  Pay pay;
  Ctx(const GameState& s, int seat_, bool sev) : st(s), seat(seat_), seventh(sev), pay(buildEntries(s, seat_)) {}
  std::vector<Vec> solve(const std::vector<XCost>& v) const { return solvePayments(st, seat, pay, v); }
};

void saleActions(const Ctx& c, int card, bool leader, MoveBuffer& out) {
  Move m;
  m.kind = MoveKind::Discard;
  m.card = uint8_t(card);
  m.leaderCard = leader;
  m.seventh = c.seventh;
  out.push(m);
  if ((c.st.xflags & X_ARMADA) && fleetPos(c.st.players[c.seat], FYellow) < LAST_SPACE) {
    m.sellYellow = true;
    out.push(m);
  }
}

void playActions(const Ctx& c, int handIdx, MoveBuffer& out) {
  const GameState& st = c.st;
  const PlayerState& p = st.players[c.seat];
  const Card& def = cardType(st.hands[c.seat][handIdx]);
  if (hasName(p, def.nameId)) return;
  bool chain = false;
  for (int k = 0; k < def.numChain; k++)
    if (hasName(p, def.chainFrom[k])) chain = true;
  FreeReasons why = freeReasons(st, c.seat, def);
  bool freeB = !chain && !cardCostIsFree(def) && (why.olympia || why.ramses || why.caligula);
  std::vector<XCost> variants = discounted(costOfCard(def), discountFor(p, def.color));
  Move base;
  base.kind = MoveKind::PlayCard;
  base.card = uint8_t(handIdx);
  base.seventh = c.seventh;
  if (chain) {
    Move m = base;
    m.pay = PayKind::Chain;
    out.push(m);
  } else {
    for (auto& v : c.solve(variants)) {
      Move m = base;
      setPay(m, v);
      out.push(m);
    }
    if (freeB) {
      Move m = base;
      m.pay = PayKind::FreeBuild;
      out.push(m);
    }
  }
  int fleet = fleetOfColor(def.color);
  std::vector<XCost> steps;
  if (fleet >= 0 && (st.xflags & X_ARMADA) && stepVariants(p, fleet, steps)) {
    if (chain || freeB) {
      for (auto& v : c.solve(steps)) {
        Move m = base;
        setPay(m, v);
        m.fleet = int8_t(fleet);
        m.via = chain ? 1 : 2;
        out.push(m);
      }
    }
    if (!chain) {
      for (auto& v : c.solve(combine(variants, steps))) {
        Move m = base;
        setPay(m, v);
        m.fleet = int8_t(fleet);
        out.push(m);
      }
    }
  }
}

void wonderActions(const Ctx& c, int card, bool leader, MoveBuffer& out) {
  const GameState& st = c.st;
  const PlayerState& p = st.players[c.seat];
  const WonderSide& side = wonderSide(p.wonderId, p.side);
  const EdSlot* ed = st.edificeCount > 0 ? &st.edifices[st.age - 1] : nullptr;
  bool canJoin = ed && ed->status == EdStatus::Project;
  if (canJoin)
    for (int i = 0; i < ed->numParticipants; i++)
      if (ed->participants[i] == c.seat) canJoin = false;
  int joinCost = canJoin ? EDIFICES[ed->edificeId].cost : 0;
  int fleet = (st.xflags & X_ARMADA) ? wonderFleet(p) : -1;
  std::vector<XCost> steps;
  bool haveSteps = fleet >= 0 && stepVariants(p, fleet, steps);
  int stages[MAX_STAGES];
  int ns = buildableStages(p, stages);
  for (int si = 0; si < ns; si++) {
    int stage = stages[si];
    std::vector<XCost> variants = stageVariants(p, side.stages[stage]);
    struct Opt {
      std::vector<XCost> costs;
      int fleet;
    };
    std::vector<Opt> opts;
    opts.push_back({variants, -1});
    if (haveSteps) opts.push_back({combine(variants, steps), fleet});
    for (auto& opt : opts) {
      int minBank = INT_MAX;
      for (auto& cst : opt.costs) minBank = std::min(minBank, int(cst.coins));
      for (auto& v : c.solve(opt.costs)) {
        Move m;
        m.kind = MoveKind::BuildWonder;
        m.card = uint8_t(card);
        m.leaderCard = leader;
        m.seventh = c.seventh;
        setPay(m, v);
        if (side.anyOrder) m.stage = int8_t(stage);
        m.fleet = int8_t(opt.fleet);
        out.push(m);
        if (canJoin && p.coins - v.total() - minBank >= joinCost) {
          m.participate = true;
          out.push(m);
        }
      }
    }
  }
}

// Every way to resolve one Age card: sell, play (paid / chain / free, ± a Fleet), a stage.
void cardActions(const Ctx& c, int handIdx, MoveBuffer& out) {
  saleActions(c, handIdx, false, out);
  playActions(c, handIdx, out);
  wonderActions(c, handIdx, false, out);
}

void leaderActions(const Ctx& c, int leader, MoveBuffer& out) {
  if (recruitCost(c.st, c.seat, leader) <= c.st.players[c.seat].coins) {
    Move m;
    m.kind = MoveKind::Recruit;
    m.arg = uint8_t(leader);
    out.push(m);
  }
  saleActions(c, leader, true, out);
  wonderActions(c, leader, true, out);
}

void pushSkip(MoveBuffer& out) {
  Move m;
  m.kind = MoveKind::SkipPending;
  out.push(m);
}

void combos(const int* items, int len, int k, uint8_t acc, std::vector<uint8_t>& out) {
  if (k == 0) {
    out.push_back(acc);
    return;
  }
  if (len < k || len <= 0) return;
  combos(items + 1, len - 1, k - 1, uint8_t(acc | (1u << items[0])), out);
  combos(items + 1, len - 1, k, acc, out);
}

void pendingChoices(const GameState& st, int seat, MoveBuffer& out) {
  const PendingItem& pend = st.pendingQueue[0];
  const PlayerState& p = st.players[seat];
  switch (pend.kind) {
    case PendingKind::AdvanceFleet: {
      int open[4];
      int no = openFleets(p, open);
      for (int i = 0; i < no; i++) {
        Move m;
        m.kind = MoveKind::ChooseFleet;
        m.arg = uint8_t(open[i]);
        out.push(m);
      }
      return;
    }
    case PendingKind::AdvanceFleets: {
      int open[4];
      int no = openFleets(p, open);
      if (no == 0) return;
      std::vector<uint8_t> masks;
      int k = std::min(pend.count ? int(pend.count) : 2, no);
      combos(open, no, k, 0, masks);
      for (uint8_t mask : masks) {
        Move m;
        m.kind = MoveKind::ChooseFleets;
        m.arg = mask;
        out.push(m);
      }
      return;
    }
    case PendingKind::Island: {
      int cnt = st.islandOfferCount[seat];
      for (int i = 0; i < cnt; i++) {
        bool dup = false;
        for (int j = 0; j < i; j++)
          if (st.islandOffers[seat][j] == st.islandOffers[seat][i]) dup = true;
        if (dup) continue;
        Move m;
        m.kind = MoveKind::PickIsland;
        m.arg = st.islandOffers[seat][i];
        out.push(m);
      }
      return;
    }
    case PendingKind::Telesilla: {
      for (int i = 0; i < p.numTokens; i++) {
        int t = p.militaryTokens[i];
        if (t <= 0) continue;
        bool dup = false;
        for (int j = 0; j < i; j++)
          if (p.militaryTokens[j] == t) dup = true;
        if (dup) continue;
        Move m;
        m.kind = MoveKind::GiveVictory;
        m.arg = uint8_t(t);
        out.push(m);
      }
      return;
    }
    case PendingKind::Entomb:
      for (int i = 0; i < p.numLeaders; i++) {
        Move m;
        m.kind = MoveKind::Entomb;
        m.arg = p.leaders[i];
        out.push(m);
      }
      return;
    case PendingKind::RecruitExtra:
      pushSkip(out);
      for (int i = 0; i < p.numLeaderHand; i++)
        if (recruitCost(st, seat, p.leaderHand[i]) <= p.coins) {
          Move m;
          m.kind = MoveKind::Recruit;
          m.arg = p.leaderHand[i];
          out.push(m);
        }
      return;
    case PendingKind::Halikarnassos:
    case PendingKind::DiscardBuild: {
      pushSkip(out);
      uint64_t seen[3] = {0, 0, 0};
      for (int d = 0; d < st.discardCount; d++) {
        int nameId = cardType(st.discard[d]).nameId;
        if (hasName(p, nameId)) continue;
        if (seen[nameId >> 6] & (uint64_t(1) << (nameId & 63))) continue;
        seen[nameId >> 6] |= (uint64_t(1) << (nameId & 63));
        Move m;
        m.kind = MoveKind::PickDiscard;
        m.card = uint8_t(d);
        out.push(m);
      }
      return;
    }
    case PendingKind::BabylonSeventh: {
      if (st.handCount[seat] == 0) {
        pushSkip(out);
        return;
      }
      Ctx c(st, seat, true);
      cardActions(c, 0, out);
      return;
    }
  }
}

// ── work.ts / effects.ts: what happens when an effect enters play ────────────

void ensureTurnEffects(GameState& st) {
  if (st.hasTurnEffects) return;
  st.hasTurnEffects = true;
  for (int i = 0; i < MAX_N; i++) {
    st.owed[i] = 0;
    st.taxes[i] = 0;
    st.gained[i] = false;
  }
  st.explCount = 0;
}

void freshTurnEffects(GameState& st) {
  st.hasTurnEffects = false;
  ensureTurnEffects(st);
}

// Coins from the reserve (marks the turn's gain for Berenice).
void gain(GameState& st, int seat, int amount) {
  if (amount <= 0) return;
  st.players[seat].coins = int16_t(st.players[seat].coins + amount);
  ensureTurnEffects(st);
  st.gained[seat] = true;
}

// A Coin loss settled at the end of the turn.
void owe(GameState& st, int seat, int amount) {
  if (amount <= 0) return;
  ensureTurnEffects(st);
  st.owed[seat] = int16_t(st.owed[seat] + amount);
}

void queuePending(GameState& st, PendingKind kind, int seat, int count = 0, int level = 0) {
  assert(st.pendingCount < MAX_PENDING);
  PendingItem it{kind, uint8_t(seat)};
  it.count = uint8_t(count);
  it.level = uint8_t(level);
  st.pendingQueue[st.pendingCount++] = it;
}

int pendingOrder(PendingKind k) {
  switch (k) {
    case PendingKind::AdvanceFleet:
    case PendingKind::AdvanceFleets: return 0;
    case PendingKind::Island: return 1;
    case PendingKind::Telesilla: return 2;
    case PendingKind::Entomb: return 3;
    case PendingKind::RecruitExtra: return 4;
    case PendingKind::BabylonSeventh: return 5;
    case PendingKind::Halikarnassos:
    case PendingKind::DiscardBuild: return 6;
  }
  return 7;
}

void sortQueue(GameState& st) {
  std::stable_sort(st.pendingQueue, st.pendingQueue + st.pendingCount,
                   [](const PendingItem& a, const PendingItem& b) {
                     return pendingOrder(a.kind) < pendingOrder(b.kind);
                   });
}

void removeLeader(uint8_t* arr, uint8_t& n, int leader) {
  int w = 0;
  for (int i = 0; i < n; i++)
    if (arr[i] != leader) arr[w++] = arr[i];
  n = uint8_t(w);
}

void takeVictory(GameState& st, int seat, int value) {
  PlayerState& p = st.players[seat];
  assert(p.numTokens < MAX_TOKENS);
  p.militaryTokens[p.numTokens++] = int8_t(value);
  forEachOfKind(p, EffectKind::CoinsOn, [&](const Effect& e) {
    if (e.arg == OnVictoryToken) gain(st, seat, e.amount);
  });
}

void takeDebt(GameState& st, int seat, int amount) {
  st.players[seat].debt = int16_t(st.players[seat].debt + amount);
}

void queueFleetChoice(GameState& st, int seat, int count = 1) {
  int open[4];
  int no = openFleets(st.players[seat], open);
  if (no == 0) return;
  if (count <= 1)
    queuePending(st, PendingKind::AdvanceFleet, seat);
  else
    queuePending(st, PendingKind::AdvanceFleets, seat, std::min(count, no));
}

void advanceFleet(GameState& st, int seat, int fleet) {
  PlayerState& p = st.players[seat];
  if (!p.shipyard) return;
  int pos = p.fleets[fleet];
  if (pos >= LAST_SPACE) return;
  p.fleets[fleet] = uint8_t(pos + 1);
  const TrackSpace& space = TRACK_SPACES[fleet][pos + 1];
  if (space.coins) gain(st, seat, space.coins);
  ensureTurnEffects(st);
  if (space.tax) st.taxes[seat] = std::max(st.taxes[seat], space.tax);
  if (space.island) {
    assert(st.explCount < MAX_EXPLORATIONS);
    st.explorations[st.explCount++] = {uint8_t(seat), space.island};
  }
  forEachOfKind(p, EffectKind::CoinPerFleetAdvance, [&](const Effect& e) { gain(st, seat, e.amount); });
}

void pirates(GameState& st, int seat) {
  for (int j = 0; j < st.n; j++) {
    if (j == seat) continue;
    const PlayerState& p = st.players[j];
    if (hasEffect(p, EffectKind::TaxImmunity)) continue;
    owe(st, j, commercialLevelOf(p));
  }
}

// Helmsman's Rest & co.: the top Island of a level, kept at once (-1: empty deck).
int drawIsland(GameState& st, int seat, int level) {
  uint8_t& cnt = st.islandDeckCount[level - 1];
  if (cnt == 0) return -1;
  uint8_t* deck = st.islandDecks[level - 1];
  int island = deck[0];
  for (int k = 0; k + 1 < cnt; k++) deck[k] = deck[k + 1];
  cnt--;
  PlayerState& p = st.players[seat];
  assert(p.numIslands < MAX_ISLANDS_HELD);
  p.islands[p.numIslands++] = uint8_t(island);
  return island;
}

void drawLeaders(GameState& st, int seat, int amount) {
  int k = std::min<int>(amount, st.leaderBoxCount);
  PlayerState& p = st.players[seat];
  for (int i = 0; i < k; i++) {
    assert(p.numLeaderHand < MAX_LEADERS_HELD);
    p.leaderHand[p.numLeaderHand++] = st.leaderBox[i];
  }
  for (int i = k; i < st.leaderBoxCount; i++) st.leaderBox[i - k] = st.leaderBox[i];
  st.leaderBoxCount = uint8_t(st.leaderBoxCount - k);
}

void applyEffects(GameState& st, int seat, const Effect* effects, int count) {
  const int n = st.n;
  for (int ei = 0; ei < count; ei++) {
    const Effect& e = effects[ei];
    PlayerState& me = st.players[seat];
    switch (e.kind) {
      case EffectKind::Coins:
      case EffectKind::CoinsPerCard:
      case EffectKind::CoinsPerStage:
        gain(st, seat, instantCoins(e, st, seat));
        break;
      case EffectKind::CoinsPerBlackCard:
        gain(st, seat, e.amount * countCardColor(me, Black));
        break;
      case EffectKind::CoinsPerVictoryToken:
        gain(st, seat, e.amount * victoryCount(me));
        break;
      case EffectKind::CoinsPerDefeatToken:
        gain(st, seat, e.amount * defeatCount(me));
        break;
      case EffectKind::DiscardOwnDefeats: {
        int w = 0;
        for (int k = 0; k < me.numTokens; k++)
          if (me.militaryTokens[k] >= 0) me.militaryTokens[w++] = me.militaryTokens[k];
        me.numTokens = uint8_t(w);
        break;
      }
      case EffectKind::GainCoins: {
        if (e.arg == 1) {
          int nb[2];
          int k = neighbourSet(n, seat, nb);
          for (int i = 0; i < k; i++) gain(st, nb[i], e.amount);
        } else {
          for (int j = 0; j < n; j++)
            if (j != seat) gain(st, j, e.amount);
        }
        break;
      }
      case EffectKind::OthersLoseCoins: {
        int amount = e.arg == 1 ? st.age : e.amount;
        for (int j = 0; j < n; j++)
          if (j != seat) owe(st, j, amount);
        break;
      }
      case EffectKind::OthersLoseCoinsPer:
        for (int j = 0; j < n; j++) {
          if (j == seat) continue;
          const PlayerState& p = st.players[j];
          int k = e.arg == 0 ? victoryCount(p) : p.stagesBuilt;
          owe(st, j, e.amount * k);
        }
        break;
      case EffectKind::VictoryToken:
        takeVictory(st, seat, e.amount == 0 ? MILITARY_VICTORY_POINTS[st.age] : e.amount);
        break;
      case EffectKind::NeighborsDebt: {
        int nb[2];
        int k = neighbourSet(n, seat, nb);
        for (int i = 0; i < k; i++) takeDebt(st, nb[i], e.amount);
        break;
      }
      case EffectKind::Diplomacy:
        me.diplomacy++;
        break;
      case EffectKind::Pirates:
        pirates(st, seat);
        break;
      case EffectKind::Boarding:
        assert(st.boardingCount < MAX_BOARDINGS);
        st.boardings[st.boardingCount++] = {uint8_t(seat), uint8_t(farSeat(n, seat, e.arg))};
        break;
      case EffectKind::DrawIsland: {
        int island = drawIsland(st, seat, e.arg);
        if (island >= 0) applyEffects(st, seat, ISLANDS[island].effects, ISLANDS[island].numEffects);
        break;
      }
      case EffectKind::AdvanceFleet:
        if (e.arg == FLEET_ANY)
          queueFleetChoice(st, seat);
        else
          advanceFleet(st, seat, e.arg);
        break;
      case EffectKind::AdvanceFleets:
        queueFleetChoice(st, seat, e.count);
        break;
      case EffectKind::OthersDiscardVictory:
        for (int j = 0; j < n; j++) {
          if (j == seat) continue;
          const PlayerState& p = st.players[j];
          bool any = false;
          for (int k = 0; k < p.numTokens; k++)
            if (p.militaryTokens[k] > 0) any = true;
          if (any) queuePending(st, PendingKind::Telesilla, j);
        }
        break;
      case EffectKind::DrawLeaders:
        drawLeaders(st, seat, e.amount);
        break;
      case EffectKind::RecruitExtraLeader:
        if (me.numLeaderHand > 0) queuePending(st, PendingKind::RecruitExtra, seat);
        break;
      case EffectKind::EntombLeader:
        if (me.numLeaders > 0) queuePending(st, PendingKind::Entomb, seat);
        break;
      case EffectKind::BuildFromDiscard:
        queuePending(st, PendingKind::DiscardBuild, seat);
        break;
      case EffectKind::PlayDiscarded:
        queuePending(st, PendingKind::Halikarnassos, seat);
        break;
      default:
        break;  // static effects need no action
    }
  }
}

void onCardBuilt(GameState& st, int seat, int color, bool chain) {
  forEachOfKind(st.players[seat], EffectKind::CoinsOn, [&](const Effect& e) {
    if ((e.arg == OnYellowBuild && color == Yellow) || (e.arg == OnBlackBuild && color == Black) ||
        (e.arg == OnChainBuild && chain))
      gain(st, seat, e.amount);
  });
}

void onStageBuilt(GameState& st, int seat) {
  forEachOfKind(st.players[seat], EffectKind::CoinsOn, [&](const Effect& e) {
    if (e.arg != OnWonderStage) return;
    gain(st, seat, e.amount);
    if (e.arg2)
      for (int j = 0; j < st.n; j++)
        if (j != seat) owe(st, j, e.arg2);
  });
}

// ── engine.ts: the turn ──────────────────────────────────────────────────────

struct SeatMove {
  int seat;
  Move m;
};

int moveCardType(const GameState& before, int seat, const Move& m) {
  return before.hands[seat][m.card];
}

int bankCoins(const GameState& before, int seat, const Move& m) {
  const PlayerState& p = before.players[seat];
  int coins = 0;
  auto step = [&](int fleet) {
    if (fleet < 0) return 0;
    const XCost* c = nextStepCost(p, fleet);
    return c ? int(c->coins) : 0;
  };
  if (m.kind == MoveKind::PlayCard) {
    if (m.pay == PayKind::Resources && m.via == 0) coins += cardType(moveCardType(before, seat, m)).bankCoins;
    coins += step(m.fleet);
  } else if (m.kind == MoveKind::BuildWonder) {
    int stage = m.stage >= 0 ? m.stage : firstBuildable(p);
    coins += wonderSide(p.wonderId, p.side).stages[stage].bankCoins;
    coins += step(m.fleet);
    if (m.participate && before.edificeCount > 0) coins += EDIFICES[before.edifices[before.age - 1].edificeId].cost;
  } else if (m.kind == MoveKind::Recruit) {
    coins += recruitCost(before, seat, m.arg);
  }
  return coins;
}

void payAll(GameState& st, const GameState& before, const SeatMove* moves, int count) {
  const int n = before.n;
  int deltas[MAX_N] = {};
  struct Bought {
    int seat;
    bool left, right;
  } bought[MAX_N];
  int nb = 0;
  for (int k = 0; k < count; k++) {
    int i = moves[k].seat;
    const Move& m = moves[k].m;
    deltas[i] -= bankCoins(before, i, m);
    if ((m.kind == MoveKind::PlayCard || m.kind == MoveKind::BuildWonder) && m.pay == PayKind::Resources) {
      deltas[i] -= m.payLeft + m.payRight + m.farLeft + m.farRight + m.bank;
      deltas[leftOf(i, n)] += m.payLeft;
      deltas[rightOf(i, n)] += m.payRight;
      if (m.farLeft) deltas[farSeat(n, i, 0)] += m.farLeft;
      if (m.farRight) deltas[farSeat(n, i, 1)] += m.farRight;
      bought[nb++] = {i, m.payLeft > 0, m.payRight > 0};
    }
  }
  for (int i = 0; i < n; i++) st.players[i].coins = int16_t(st.players[i].coins + deltas[i]);
  for (int k = 0; k < nb; k++) {
    int seat = bought[k].seat;
    forEachOfKind(st.players[seat], EffectKind::CoinPerNeighborPurchase, [&](const Effect& e) {
      gain(st, seat, e.amount * ((bought[k].left ? 1 : 0) + (bought[k].right ? 1 : 0)));
    });
  }
}

void removeHandAt(GameState& st, int seat, int idx) {
  for (int k = idx; k + 1 < st.handCount[seat]; k++) st.hands[seat][k] = st.hands[seat][k + 1];
  st.handCount[seat]--;
}

// Step 2: the card, stage, Leader or sale goes where it goes; Fleets move.
// Returns the stage built (BuildWonder) and stores the card type moved.
int place(GameState& st, const GameState& before, int seat, const Move& m, int& cardOut) {
  PlayerState& p = st.players[seat];
  cardOut = -1;
  switch (m.kind) {
    case MoveKind::PlayCard: {
      int card = before.hands[seat][m.card];
      cardOut = card;
      removeHandAt(st, seat, m.card);
      assert(p.numTableau < MAX_TABLEAU);
      addTableauCard(p, uint8_t(card));
      if (m.fleet >= 0) advanceFleet(st, seat, m.fleet);
      return -1;
    }
    case MoveKind::BuildWonder: {
      if (m.leaderCard) {  // a buried Leader goes back to the box, as a sold one
        removeLeader(p.leaderHand, p.numLeaderHand, m.card);
        assert(st.leaderBoxCount < MAX_LEADER_BOX);
        st.leaderBox[st.leaderBoxCount++] = m.card;
      } else {
        removeHandAt(st, seat, m.card);
      }
      int stage = m.stage >= 0 ? m.stage : firstBuildable(before.players[seat]);
      p.stageOrder[p.stagesBuilt] = uint8_t(stage);
      p.stagesBuilt++;
      if (m.fleet >= 0) advanceFleet(st, seat, m.fleet);
      return stage;
    }
    case MoveKind::Discard: {
      if (m.leaderCard) {
        removeLeader(p.leaderHand, p.numLeaderHand, m.card);
        assert(st.leaderBoxCount < MAX_LEADER_BOX);
        st.leaderBox[st.leaderBoxCount++] = m.card;
      } else {
        int card = before.hands[seat][m.card];
        cardOut = card;
        removeHandAt(st, seat, m.card);
        assert(st.discardCount < MAX_DISCARD);
        st.discard[st.discardCount++] = uint8_t(card);
      }
      if (m.sellYellow)
        advanceFleet(st, seat, FYellow);
      else
        gain(st, seat, DISCARD_COIN_VALUE);
      return -1;
    }
    case MoveKind::Recruit:
      removeLeader(p.leaderHand, p.numLeaderHand, m.arg);
      assert(p.numLeaders < MAX_LEADERS_HELD);
      p.leaders[p.numLeaders++] = m.arg;
      return -1;
    default:
      return -1;
  }
}

// Step 3: effects of what entered play. `before` is the table before the reveal.
void resolvePlaced(GameState& st, const GameState& before, int seat, const Move& m, int stage, int card) {
  if (m.kind == MoveKind::PlayCard) {
    const Card& def = cardType(card);
    bool isFree = m.pay == PayKind::FreeBuild || m.via == 2;
    if (isFree && def.color == Black) {
      FreeReasons why = freeReasons(before, seat, def);
      if (why.caligula && !why.olympia && !why.ramses) st.players[seat].freeBlackAge = before.age;
    }
    applyEffects(st, seat, def.effects, def.numEffects);
    onCardBuilt(st, seat, def.color, m.pay == PayKind::Chain || m.via == 1);
  } else if (m.kind == MoveKind::BuildWonder && stage >= 0) {
    const PlayerState& p = st.players[seat];
    const Stage& sg = wonderSide(p.wonderId, p.side).stages[stage];
    applyEffects(st, seat, sg.effects, sg.numEffects);
    onStageBuilt(st, seat);
    if (hasEffect(st.players[seat], EffectKind::WonderAdvancesAnyFleet)) queueFleetChoice(st, seat);
  } else if (m.kind == MoveKind::Recruit) {
    applyEffects(st, seat, LEADERS[m.arg].effects, LEADERS[m.arg].numEffects);
  }
}

bool isParticipant(const EdSlot& ed, int seat) {
  for (int i = 0; i < ed.numParticipants; i++)
    if (ed.participants[i] == seat) return true;
  return false;
}

void joinEdifice(GameState& st, const GameState& before, const SeatMove* moves, int count) {
  if (st.edificeCount == 0) return;
  EdSlot& ed = st.edifices[before.age - 1];
  if (ed.status != EdStatus::Project) return;
  int joined = 0;
  for (int k = 0; k < count; k++) {
    const Move& m = moves[k].m;
    int i = moves[k].seat;
    if (m.kind == MoveKind::BuildWonder && m.participate && !isParticipant(ed, i)) {
      ed.participants[ed.numParticipants++] = uint8_t(i);
      joined++;
    }
  }
  if (joined == 0) return;
  ed.pawnsLeft = uint8_t(std::max(0, int(ed.pawnsLeft) - joined));
  if (ed.pawnsLeft == 0) edificeConstruct(ed, st.players);
}

void clearSelections(GameState& st) {
  for (int i = 0; i < MAX_N; i++) st.hasSelection[i] = false;
}

bool allSelected(const GameState& st) {
  for (int i = 0; i < st.n; i++)
    if (!st.hasSelection[i]) return false;
  return true;
}

void startRecruitment(GameState& st) {
  st.step = XStep::Recruit;
  st.turn = 0;
  clearSelections(st);
  for (int i = 0; i < st.n; i++)
    if (st.players[i].numLeaderHand == 0) {
      st.hasSelection[i] = true;
      st.selections[i] = Move{};
      st.selections[i].kind = MoveKind::SkipPending;
    }
  st.phase = allSelected(st) ? Phase::Revealing : Phase::Selecting;
}

void continueTurn(GameState& st);
void endTurn(GameState& st);
void finishTurnX(GameState& st);
void endAge(GameState& st);

void revealDraft(GameState& st) {
  const int n = st.n;
  uint8_t passed[MAX_N][DRAFT_HAND];
  uint8_t passedCount[MAX_N] = {};
  for (int i = 0; i < n; i++) {
    int leader = st.selections[i].arg;
    removeLeader(st.leaderDraft[i], st.draftCount[i], leader);
    PlayerState& p = st.players[i];
    p.leaderHand[p.numLeaderHand++] = uint8_t(leader);
  }
  for (int i = 0; i < n; i++) {
    int to = rightOf(i, n);
    passedCount[to] = st.draftCount[i];
    for (int k = 0; k < st.draftCount[i]; k++) passed[to][k] = st.leaderDraft[i][k];
  }
  bool done = true;
  for (int i = 0; i < n; i++)
    if (passedCount[i] > 1) done = false;
  if (done) {
    for (int i = 0; i < n; i++) {
      PlayerState& p = st.players[i];
      for (int k = 0; k < passedCount[i]; k++) p.leaderHand[p.numLeaderHand++] = passed[i][k];
      st.draftCount[i] = 0;
    }
    st.hasDraft = false;
  } else {
    for (int i = 0; i < n; i++) {
      st.draftCount[i] = passedCount[i];
      for (int k = 0; k < passedCount[i]; k++) st.leaderDraft[i][k] = passed[i][k];
    }
  }
  clearSelections(st);
  st.phase = Phase::Selecting;
  if (done) startRecruitment(st);
}

void revealTurn(GameState& st) {
  const GameState before = st;
  const int n = st.n;
  freshTurnEffects(st);
  SeatMove moves[MAX_N];
  int count = 0;
  for (int i = 0; i < n; i++)
    if (before.selections[i].kind != MoveKind::SkipPending) moves[count++] = {i, before.selections[i]};
  payAll(st, before, moves, count);
  int stage[MAX_N], card[MAX_N];
  for (int k = 0; k < count; k++) stage[k] = place(st, before, moves[k].seat, moves[k].m, card[k]);
  for (int k = 0; k < count; k++) resolvePlaced(st, before, moves[k].seat, moves[k].m, stage[k], card[k]);
  joinEdifice(st, before, moves, count);

  // Last turn of the Age: leftovers are discarded, Babylon Night plays its own.
  if (before.step != XStep::Recruit && before.turn == turnsPerAge(before)) {
    for (int i = 0; i < n; i++) {
      if (st.handCount[i] == 0) continue;
      if (hasEffect(st.players[i], EffectKind::PlaySeventhCard)) {
        queuePending(st, PendingKind::BabylonSeventh, i);
      } else {
        st.discard[st.discardCount++] = st.hands[i][0];
        st.handCount[i] = 0;
      }
    }
  }
  clearSelections(st);
  continueTurn(st);
}

// Deal the lowest outstanding Island level (armada-engine.ts dealIslands); returns
// the pending picks written to `out`.
int dealIslands(GameState& st, PendingItem* out) {
  ensureTurnEffects(st);
  if (st.explCount == 0) return 0;
  int level = 3;
  for (int k = 0; k < st.explCount; k++) level = std::min<int>(level, st.explorations[k].level);
  int explorers[MAX_EXPLORATIONS];
  int ne = 0, w = 0;
  for (int k = 0; k < st.explCount; k++) {
    if (st.explorations[k].level == level)
      explorers[ne++] = st.explorations[k].seat;
    else
      st.explorations[w++] = st.explorations[k];
  }
  st.explCount = uint8_t(w);
  if (!(st.xflags & X_ARMADA)) return 0;
  uint8_t& len = st.islandDeckCount[level - 1];
  uint8_t* deck = st.islandDecks[level - 1];
  int each = ne == 1 ? std::min<int>(4, len) : len / ne;
  if (each == 0) return 0;
  int no = 0;
  for (int e = 0; e < ne; e++) {
    int seat = explorers[e];
    st.islandOfferCount[seat] = int8_t(each);
    for (int k = 0; k < each; k++) st.islandOffers[seat][k] = deck[k];
    for (int k = each; k < len; k++) deck[k - each] = deck[k];
    len = uint8_t(len - each);
    PendingItem it{PendingKind::Island, uint8_t(seat)};
    it.level = uint8_t(level);
    out[no++] = it;
  }
  return no;
}

void continueTurn(GameState& st) {
  for (;;) {
    sortQueue(st);
    bool head = st.pendingCount > 0;
    bool exploring = st.hasTurnEffects && st.explCount > 0;
    bool headFleet = head && (st.pendingQueue[0].kind == PendingKind::AdvanceFleet ||
                              st.pendingQueue[0].kind == PendingKind::AdvanceFleets);
    if (exploring && !headFleet) {
      PendingItem items[MAX_N];
      int k = dealIslands(st, items);
      assert(st.pendingCount + k <= MAX_PENDING);
      for (int i = st.pendingCount - 1; i >= 0; i--) st.pendingQueue[i + k] = st.pendingQueue[i];
      for (int i = 0; i < k; i++) st.pendingQueue[i] = items[i];
      st.pendingCount = uint8_t(st.pendingCount + k);
      continue;
    }
    if (head) {
      st.phase = Phase::Pending;
      return;
    }
    break;
  }
  endTurn(st);
}

void settleTaxes(GameState& st) {
  ensureTurnEffects(st);
  int top = 0;
  for (int i = 0; i < st.n; i++) top = std::max<int>(top, st.taxes[i]);
  if (top == 0) return;
  for (int j = 0; j < st.n; j++) {
    if (st.taxes[j] == top) continue;
    const PlayerState& p = st.players[j];
    if (hasEffect(p, EffectKind::TaxImmunity)) continue;
    owe(st, j, std::max(0, top - commercialLevelOf(p)));
  }
}

// The end-of-turn Coin losses: true when Cities leaves a choice to make (in `owed`).
bool settleLosses(GameState& st, int16_t* owedOut) {
  ensureTurnEffects(st);
  bool any = false;
  for (int i = 0; i < st.n; i++)
    if (st.owed[i] != 0) any = true;
  if (!any) return false;
  if (st.xflags & X_CITIES) {
    for (int i = 0; i < st.n; i++) owedOut[i] = st.owed[i];
    return true;
  }
  for (int i = 0; i < st.n; i++) {
    int loss = st.owed[i];
    if (loss == 0) continue;
    int c = std::min<int>(loss, st.players[i].coins);
    st.players[i].coins = int16_t(st.players[i].coins - c);
  }
  return false;
}

void endTurn(GameState& st) {
  ensureTurnEffects(st);
  for (int i = 0; i < st.n; i++) {
    if (!st.gained[i]) continue;
    forEachOfKind(st.players[i], EffectKind::ExtraCoinOnGain, [&](const Effect& e) {
      st.players[i].coins = int16_t(st.players[i].coins + e.amount);
    });
  }
  settleTaxes(st);
  int16_t owed[MAX_N] = {};
  if (settleLosses(st, owed)) {
    st.step = XStep::CoinLoss;
    st.hasCoinLoss = true;
    clearSelections(st);
    for (int i = 0; i < MAX_N; i++) st.coinLoss[i] = i < st.n ? owed[i] : 0;
    for (int i = 0; i < st.n; i++)
      if (owed[i] == 0 || st.players[i].coins == 0) {
        st.hasSelection[i] = true;
        st.selections[i] = Move{};
        st.selections[i].kind = MoveKind::PayLoss;
        st.selections[i].arg = 0;
      }
    st.phase = allSelected(st) ? Phase::Revealing : Phase::Selecting;
    return;
  }
  st.hasTurnEffects = false;
  finishTurnX(st);
}

void revealCoinLoss(GameState& st) {
  for (int i = 0; i < st.n; i++) {
    int loss = st.hasCoinLoss ? st.coinLoss[i] : 0;
    if (loss == 0) continue;
    int paid = st.selections[i].kind == MoveKind::PayLoss ? st.selections[i].arg : 0;
    int c = std::min({paid, loss, int(st.players[i].coins)});
    st.players[i].coins = int16_t(st.players[i].coins - c);
    takeDebt(st, i, loss - c);
  }
  st.hasCoinLoss = false;
  for (int i = 0; i < MAX_N; i++) st.coinLoss[i] = 0;
  st.hasTurnEffects = false;
  st.step = st.turn == 0 ? XStep::Recruit : XStep::None;
  finishTurnX(st);
}

void endRecruitment(GameState& st) {
  if (st.age != 3) return;
  for (int i = 0; i < st.n; i++) {
    PlayerState& p = st.players[i];
    if (p.wonderId == Roma && p.side == 1) continue;
    for (int k = 0; k < p.numLeaderHand; k++) {
      assert(st.leaderBoxCount < MAX_LEADER_BOX);
      st.leaderBox[st.leaderBoxCount++] = p.leaderHand[k];
    }
    p.numLeaderHand = 0;
  }
}

void finishTurnX(GameState& st) {
  clearSelections(st);
  if (st.step == XStep::Recruit) {
    endRecruitment(st);
    st.step = XStep::None;
    st.turn = 1;
    st.phase = Phase::Selecting;
    return;
  }
  if (st.turn < turnsPerAge(st)) {
    const int n = st.n;
    bool left = passLeft(st.age);
    uint8_t newHands[MAX_N][MAX_HAND];
    uint8_t newCount[MAX_N];
    for (int i = 0; i < n; i++) {
      int target = left ? leftOf(i, n) : rightOf(i, n);
      newCount[target] = st.handCount[i];
      for (int k = 0; k < st.handCount[i]; k++) newHands[target][k] = st.hands[i][k];
    }
    for (int i = 0; i < n; i++) {
      st.handCount[i] = newCount[i];
      for (int k = 0; k < newCount[i]; k++) st.hands[i][k] = newHands[i][k];
    }
    st.turn++;
    st.phase = Phase::Selecting;
    return;
  }
  endAge(st);
}

// The end-of-Age wars with Diplomacy, Boardings and Tomyris (cities-engine.ts).
void resolveMilitaryX(GameState& st) {
  const int n = st.n;
  int shields[MAX_N];
  for (int i = 0; i < n; i++) shields[i] = shieldsOf(st.players[i]);
  bool diplomat[MAX_N] = {};
  for (int i = 0; i < n; i++) {
    PlayerState& p = st.players[i];
    if (p.diplomacy > 0) {
      p.diplomacy--;
      diplomat[i] = true;
    }
  }
  int fighters[MAX_N], nf = 0;
  for (int i = 0; i < n; i++)
    if (!diplomat[i]) fighters[nf++] = i;
  const int victory = MILITARY_VICTORY_POINTS[st.age];
  auto fight = [&](int a, int b) {
    if (shields[a] == shields[b]) return;
    int win = shields[a] > shields[b] ? a : b;
    int lose = win == a ? b : a;
    takeVictory(st, win, victory);
    int defeatTo = hasEffect(st.players[lose], EffectKind::DefeatsToWinner) ? win : lose;
    PlayerState& d = st.players[defeatTo];
    assert(d.numTokens < MAX_TOKENS);
    d.militaryTokens[d.numTokens++] = int8_t(MILITARY_DEFEAT_POINTS);
  };
  if (nf == 2) {
    fight(fighters[0], fighters[1]);
  } else if (nf > 2) {
    for (int k = 0; k < nf; k++) fight(fighters[k], fighters[(k + 1) % nf]);
  }
  for (int b = 0; b < st.boardingCount; b++) fight(st.boardings[b].from, st.boardings[b].to);
  st.boardingCount = 0;
}

// Each seat's Naval token (INT_MIN: none) for these strengths (armada-engine.ts).
void navalTokens(const int* strengths, const bool* inConflict, int n, int age, int* out) {
  for (int i = 0; i < n; i++) out[i] = INT_MIN;
  int seats[MAX_N], ns = 0;
  for (int i = 0; i < n; i++)
    if (inConflict[i]) seats[ns++] = i;
  if (ns < 2) return;
  int values[MAX_N], nv = 0;
  for (int k = 0; k < ns; k++) {
    int v = strengths[seats[k]];
    bool dup = false;
    for (int j = 0; j < nv; j++)
      if (values[j] == v) dup = true;
    if (!dup) values[nv++] = v;
  }
  std::sort(values, values + nv, [](int a, int b) { return a > b; });
  if (nv < 2) return;
  int last = values[nv - 1];
  for (int k = 0; k < ns; k++)
    if (strengths[seats[k]] == last) out[seats[k]] = NAVAL_LAST[age];
  int firsts[MAX_N], n1 = 0;
  for (int k = 0; k < ns; k++)
    if (strengths[seats[k]] == values[0]) firsts[n1++] = seats[k];
  if (n1 > 1) {
    for (int k = 0; k < n1; k++) out[firsts[k]] = NAVAL_SECOND[age];
    return;
  }
  out[firsts[0]] = NAVAL_FIRST[age];
  if (nv >= 3) {
    int seconds[MAX_N], n2 = 0;
    for (int k = 0; k < ns; k++)
      if (strengths[seats[k]] == values[1]) seconds[n2++] = seats[k];
    if (n2 == 1) out[seconds[0]] = NAVAL_SECOND[age];
  }
}

void resolveNaval(GameState& st) {
  const int n = st.n;
  int strengths[MAX_N] = {};
  bool inConflict[MAX_N] = {};
  for (int i = 0; i < n; i++) {
    strengths[i] = navalStrengthOf(st.players[i]);
    inConflict[i] = true;
  }
  int tokens[MAX_N];
  navalTokens(strengths, inConflict, n, st.age, tokens);
  for (int i = 0; i < n; i++) {
    if (tokens[i] != INT_MIN && tokens[i] < 0 && hasEffect(st.players[i], EffectKind::NavalOptOut)) {
      inConflict[i] = false;
      navalTokens(strengths, inConflict, n, st.age, tokens);
    }
  }
  for (int i = 0; i < n; i++) {
    if (tokens[i] == INT_MIN) continue;
    PlayerState& p = st.players[i];
    if (p.shipyard) {  // TS: navalTokens?.push (present iff Armada)
      assert(p.numNaval < MAX_NAVAL);
      p.navalTokens[p.numNaval++] = int8_t(tokens[i]);
    }
  }
}

void endAge(GameState& st) {
  edificeEndOfAge(st);
  resolveMilitaryX(st);
  if (st.xflags & X_ARMADA) resolveNaval(st);
  st.hasTurnEffects = false;
  if (st.age == 3) {
    st.phase = Phase::GameOver;
    return;
  }
  st.age++;
  const int size = turnsPerAge(st) + 1;
  const uint8_t* deck = st.age == 2 ? st.deck2 : st.deck3;
  for (int i = 0; i < st.n; i++) {
    st.handCount[i] = uint8_t(size);
    for (int k = 0; k < size; k++) st.hands[i][k] = deck[i * size + k];
  }
  st.turn = 1;
  st.phase = Phase::Selecting;
  clearSelections(st);
  if (st.xflags & X_LEADERS) startRecruitment(st);
}

void keepIsland(GameState& st, int seat, int island, int level) {
  int cnt = st.islandOfferCount[seat];
  assert(cnt >= 0);
  if (st.xflags & X_ARMADA) {
    uint8_t& len = st.islandDeckCount[level - 1];
    uint8_t* deck = st.islandDecks[level - 1];
    for (int k = 0; k < cnt; k++)
      if (st.islandOffers[seat][k] != island) deck[len++] = st.islandOffers[seat][k];
    Rng rng(st.rngState);
    shuffle(deck, len, rng);
    st.rngState = rng.s;
  }
  st.islandOfferCount[seat] = -1;
  PlayerState& p = st.players[seat];
  assert(p.numIslands < MAX_ISLANDS_HELD);
  p.islands[p.numIslands++] = uint8_t(island);
}

// ── scoring.ts ───────────────────────────────────────────────────────────────

int scopeCount(const GameState& st, int seat, uint8_t scopes, int (*count)(const PlayerState&, int), int arg) {
  int s = 0;
  if (scopes & SELF) s += count(st.players[seat], arg);
  if (scopes & LEFT) s += count(st.players[leftOf(seat, st.n)], arg);
  if (scopes & RIGHT) s += count(st.players[rightOf(seat, st.n)], arg);
  return s;
}

int stagesOf(const PlayerState& p, int) { return p.stagesBuilt; }

int effectPoints(const GameState& st, int seat, const Effect& e) {
  const PlayerState& me = st.players[seat];
  const int n = st.n;
  switch (e.kind) {
    case EffectKind::Points: return e.amount;
    case EffectKind::PointsPerCard: return e.amount * scopeCount(st, seat, e.scopes, countCardColor, e.color);
    case EffectKind::PointsPerStage: return e.amount * scopeCount(st, seat, e.scopes, stagesOf, 0);
    case EffectKind::PointsIfWonderComplete:
      return me.stagesBuilt == wonderSide(me.wonderId, me.side).numStages ? e.amount : 0;
    case EffectKind::PointsPerBlackCard: return e.amount * countCardColor(me, Black);
    case EffectKind::PointsPerVictoryToken: {
      int buf[MAX_TOKENS + MAX_ED_TOKENS];
      int k = victoryTokensOf(me, buf), c = 0;
      for (int i = 0; i < k; i++)
        if (e.arg == 0 || buf[i] == e.arg) c++;
      return e.amount * c;
    }
    case EffectKind::PointsPerStageBuilt: return e.amount * me.stagesBuilt;
    case EffectKind::PointsPerColorSet: {
      int mn = INT_MAX;
      for (int c = 0; c < NUM_ALL_COLORS; c++)
        if (e.arg & (1u << c)) mn = std::min(mn, countCardColor(me, c));
      return e.amount * (mn == INT_MAX ? 0 : mn);
    }
    case EffectKind::PointsPerCoins: return e.amount * (me.coins / e.arg);
    case EffectKind::PointsIfOnlyLeader: return me.numLeaders == 1 ? e.amount : 0;
    case EffectKind::PointsPerVictoryPair: {
      int buf[MAX_TOKENS + MAX_ED_TOKENS];
      int k = victoryTokensOf(me, buf);
      int vals[MAX_TOKENS + MAX_ED_TOKENS], cnt[MAX_TOKENS + MAX_ED_TOKENS], nv = 0;
      for (int i = 0; i < k; i++) {
        int at = -1;
        for (int j = 0; j < nv; j++)
          if (vals[j] == buf[i]) at = j;
        if (at < 0) {
          vals[nv] = buf[i];
          cnt[nv++] = 1;
        } else {
          cnt[at]++;
        }
      }
      int pts = 0;
      for (int j = 0; j < nv; j++) pts += vals[j] * (cnt[j] / 2);
      return pts;
    }
    case EffectKind::PointsIfMostCoins: {
      const PlayerState& l = st.players[leftOf(seat, n)];
      const PlayerState& r = st.players[rightOf(seat, n)];
      return me.coins > l.coins && me.coins > r.coins ? e.amount : 0;
    }
    case EffectKind::PointsIfMostColor: {
      int mine = countCardColor(me, e.color);
      return mine > countCardColor(st.players[leftOf(seat, n)], e.color) &&
                     mine > countCardColor(st.players[rightOf(seat, n)], e.color)
                 ? e.amount
                 : 0;
    }
    case EffectKind::PointsIfNoDefeats: return defeatCount(me) == 0 ? e.amount : 0;
    case EffectKind::PointsPerCommercialLevel: return e.amount * commercialLevelOf(me);
    case EffectKind::PointsPerIsland: return e.amount * me.numIslands;
    case EffectKind::PointsPerChosenColor: {
      int mx = 0;
      for (int c = 0; c < NUM_ALL_COLORS; c++) mx = std::max(mx, countCardColor(me, c));
      return e.amount * mx;
    }
    default: return 0;
  }
}

struct ScienceIn {
  int counts[3] = {0, 0, 0};
  int wildcards = 0, extraMost = 0, replace = 0, setBonus = 0;
  int copiers = 0;
  int copySyms[3];
  int ncopy = 0;
};

ScienceIn scienceInputs(const GameState& st, int seat) {
  ScienceIn in;
  forEachEffect(st.players[seat], [&](const Effect& e, Src, int) {
    switch (e.kind) {
      case EffectKind::Science: in.counts[e.science]++; break;
      case EffectKind::ScienceWildcard: in.wildcards++; break;
      case EffectKind::ScienceExtraMost: in.extraMost++; break;
      case EffectKind::ScienceReplace: in.replace++; break;
      case EffectKind::PointsPerScienceSet: in.setBonus += e.amount; break;
      case EffectKind::CopyNeighborScience: in.copiers++; break;
      default: break;
    }
  });
  // The symbols on the neighbours' Green cards, in first-seen order.
  auto addGreens = [&](const PlayerState& p) {
    for (int t = 0; t < p.numTableau; t++) {
      const Card& c = cardType(p.tableau[t]);
      if (c.color != Green) continue;
      for (int e = 0; e < c.numEffects; e++) {
        if (c.effects[e].kind != EffectKind::Science) continue;
        int s = c.effects[e].science;
        bool dup = false;
        for (int k = 0; k < in.ncopy; k++)
          if (in.copySyms[k] == s) dup = true;
        if (!dup) in.copySyms[in.ncopy++] = s;
      }
    }
  };
  addGreens(st.players[leftOf(seat, st.n)]);
  addGreens(st.players[rightOf(seat, st.n)]);
  return in;
}

int setScore(const int c[3], int setBonus) {
  int mn = std::min({c[0], c[1], c[2]});
  return c[0] * c[0] + c[1] * c[1] + c[2] * c[2] + 7 * mn + setBonus * mn;
}

struct BestScience {
  const ScienceIn& in;
  int withExtra(int c[3], int k) {
    if (k == 0) return setScore(c, in.setBonus);
    int top = std::max({c[0], c[1], c[2]});
    int best = 0;
    for (int s = 0; s < 3; s++)
      if (c[s] == top) {
        int d[3] = {c[0], c[1], c[2]};
        d[s]++;
        best = std::max(best, withExtra(d, k - 1));
      }
    return best;
  }
  int withReplace(int c[3], int k) {
    int best = withExtra(c, in.extraMost);
    if (k == 0) return best;
    for (int from = 0; from < 3; from++) {
      if (c[from] == 0) continue;
      for (int to = 0; to < 3; to++) {
        if (to == from) continue;
        int d[3] = {c[0], c[1], c[2]};
        d[from]--;
        d[to]++;
        best = std::max(best, withReplace(d, k - 1));
      }
    }
    return best;
  }
  int withWild(int c[3], int k) {
    if (k == 0) return withReplace(c, in.replace);
    int best = 0;
    for (int s = 0; s < 3; s++) {
      int d[3] = {c[0], c[1], c[2]};
      d[s]++;
      best = std::max(best, withWild(d, k - 1));
    }
    return best;
  }
  int withCopies(int c[3], int i) {
    if (i == in.copiers) return withWild(c, in.wildcards);
    int best = withCopies(c, i + 1);
    for (int k = 0; k < in.ncopy; k++) {
      int d[3] = {c[0], c[1], c[2]};
      d[in.copySyms[k]]++;
      best = std::max(best, withCopies(d, i + 1));
    }
    return best;
  }
};

int bestScience(const ScienceIn& in) {
  BestScience b{in};
  int c[3] = {in.counts[0], in.counts[1], in.counts[2]};
  return b.withCopies(c, 0);
}

}  // namespace

// ── public entry points ──────────────────────────────────────────────────────

int recruitCost(const GameState& st, int seat, int leader) {
  const PlayerState& me = st.players[seat];
  if (hasEffect(me, EffectKind::FreeLeaders)) return 0;
  int cost = printedCost(leader, st.age);
  forEachOfKind(me, EffectKind::LeaderDiscount, [&](const Effect& e) { cost -= e.amount; });
  int nb[2];
  int k = neighbourSet(st.n, seat, nb);
  for (int i = 0; i < k; i++)
    forEachOfKind(st.players[nb[i]], EffectKind::LeaderDiscount, [&](const Effect& e) { cost -= e.arg; });
  return std::max(0, cost);
}

void xLegalActions(const GameState& st, int seat, MoveBuffer& out) {
  out.clear();
  if (st.phase == Phase::Selecting) {
    if (st.hasSelection[seat]) return;
    const PlayerState& p = st.players[seat];
    switch (st.step) {
      case XStep::Draft:
        for (int k = 0; k < st.draftCount[seat]; k++) {
          Move m;
          m.kind = MoveKind::DraftLeader;
          m.arg = st.leaderDraft[seat][k];
          out.push(m);
        }
        return;
      case XStep::Recruit: {
        if (p.numLeaderHand == 0) {
          pushSkip(out);
          return;
        }
        Ctx c(st, seat, false);
        for (int k = 0; k < p.numLeaderHand; k++) leaderActions(c, p.leaderHand[k], out);
        return;
      }
      case XStep::CoinLoss: {
        int loss = st.hasCoinLoss ? st.coinLoss[seat] : 0;
        int most = std::min<int>(loss, p.coins);
        for (int coins = 0; coins <= most; coins++) {
          Move m;
          m.kind = MoveKind::PayLoss;
          m.arg = uint8_t(coins);
          out.push(m);
        }
        return;
      }
      case XStep::None: {
        Ctx c(st, seat, false);
        for (int h = 0; h < st.handCount[seat]; h++) cardActions(c, h, out);
        return;
      }
    }
    return;
  }
  if (st.phase == Phase::Pending && st.pendingCount > 0 && st.pendingQueue[0].player == seat) {
    pendingChoices(st, seat, out);
    if (out.count == 0) pushSkip(out);
  }
}

void xApplyReveal(GameState& st) {
  assert(st.phase == Phase::Revealing);
  if (st.step == XStep::Draft) return revealDraft(st);
  if (st.step == XStep::CoinLoss) return revealCoinLoss(st);
  revealTurn(st);
}

void xApplyPending(GameState& st, int seat, const Move& m) {
  const GameState before = st;
  const PendingItem pending = st.pendingQueue[0];
  for (int k = 0; k + 1 < st.pendingCount; k++) st.pendingQueue[k] = st.pendingQueue[k + 1];
  st.pendingCount--;
  PlayerState& p = st.players[seat];
  if (m.seventh) {
    // The seventh card is a one-seat turn: pay, place, resolve.
    SeatMove one{seat, m};
    payAll(st, before, &one, 1);
    int card = -1;
    int stage = place(st, before, seat, m, card);
    resolvePlaced(st, before, seat, m, stage, card);
    joinEdifice(st, before, &one, 1);
    st.handCount[seat] = 0;
  } else {
    switch (m.kind) {
      case MoveKind::ChooseFleet:
        advanceFleet(st, seat, m.arg);
        break;
      case MoveKind::ChooseFleets:
        for (int f = 0; f < NUM_FLEETS; f++)
          if (m.arg & (1u << f)) advanceFleet(st, seat, f);
        break;
      case MoveKind::PickIsland:
        keepIsland(st, seat, m.arg, pending.level ? pending.level : 1);
        applyEffects(st, seat, ISLANDS[m.arg].effects, ISLANDS[m.arg].numEffects);
        break;
      case MoveKind::GiveVictory: {
        for (int k = 0; k < p.numTokens; k++)
          if (p.militaryTokens[k] == int(m.arg)) {
            for (int j = k; j + 1 < p.numTokens; j++) p.militaryTokens[j] = p.militaryTokens[j + 1];
            p.numTokens--;
            break;
          }
        break;
      }
      case MoveKind::Entomb:
        removeLeader(p.leaders, p.numLeaders, m.arg);
        p.entombed[p.numEntombed++] = m.arg;
        break;
      case MoveKind::Recruit:
        p.coins = int16_t(p.coins - recruitCost(before, seat, m.arg));
        removeLeader(p.leaderHand, p.numLeaderHand, m.arg);
        p.leaders[p.numLeaders++] = m.arg;
        applyEffects(st, seat, LEADERS[m.arg].effects, LEADERS[m.arg].numEffects);
        break;
      case MoveKind::PickDiscard: {
        int card = st.discard[m.card];
        for (int k = m.card; k + 1 < st.discardCount; k++) st.discard[k] = st.discard[k + 1];
        st.discardCount--;
        addTableauCard(p, uint8_t(card));
        const Card& def = cardType(card);
        applyEffects(st, seat, def.effects, def.numEffects);
        onCardBuilt(st, seat, def.color, false);
        break;
      }
      default:  // skip-pending (a Babylon skip discards the leftover)
        if (pending.kind == PendingKind::BabylonSeventh) {
          if (st.handCount[seat] > 0) st.discard[st.discardCount++] = st.hands[seat][0];
          st.handCount[seat] = 0;
        }
        break;
    }
  }
  continueTurn(st);
}

GameState xCreateInitialState(uint32_t seed, int sideMode, bool edifice, int N, uint8_t xflags) {
  assert(N >= MIN_N && N <= MAX_N);
  Rng rng(seed);
  GameState st;
  st.seed = seed;
  st.n = uint8_t(N);
  st.xflags = xflags;
  st.age = 1;
  st.phase = Phase::Selecting;

  // The Wonder pool: the seven, then the enabled expansions' boards (EXPANSION_WONDERS order).
  uint8_t pool[NUM_ALL_WONDERS];
  int np = 0;
  for (int i = 0; i < NUM_WONDERS; i++) pool[np++] = uint8_t(i);
  const uint8_t need[] = {X_LEADERS, X_LEADERS, X_CITIES, X_CITIES, X_ARMADA};  // Roma .. Siracusa
  for (int i = 0; i < NUM_ALL_WONDERS - NUM_WONDERS; i++)
    if (xflags & need[i]) pool[np++] = uint8_t(NUM_WONDERS + i);
  shuffle(pool, np, rng);
  for (int i = 0; i < N; i++) {
    st.players[i] = PlayerState{};
    st.players[i].wonderId = pool[i];
    st.players[i].side = sideMode == 2 ? (rng.next() < 0.5 ? 0 : 1) : uint8_t(sideMode);
  }

  const int size = turnsPerAge(st) + 1;
  uint8_t decks[3][MAX_DECK];
  int dn[3];
  for (int age = 1; age <= 3; age++) {
    uint8_t* d = decks[age - 1];
    int n = buildAgeDeck(age, N, d, rng);
    if (xflags & X_CITIES) {
      uint8_t black[NUM_ALL_CARD_TYPES_CT];
      int nb = 0;
      for (int k = 0; k < NUM_CITIES_CARDS; k++)
        if (CARD_TYPES[CITIES_FIRST + k].age == age) black[nb++] = uint8_t(CITIES_FIRST + k);
      shuffle(black, nb, rng);
      for (int k = 0; k < N; k++) d[n++] = black[k];
    }
    if (xflags & X_ARMADA) {
      uint8_t ships[NUM_ALL_CARD_TYPES_CT];
      int ns = 0;
      for (int k = 0; k < NUM_ARMADA_CARDS; k++) {
        const Card& c = CARD_TYPES[ARMADA_FIRST + k];
        if (c.age == age && c.minPlayers <= N) ships[ns++] = uint8_t(ARMADA_FIRST + k);
      }
      shuffle(ships, ns, rng);
      for (int k = 0; k < N; k++) d[n++] = ships[k];
    }
    shuffle(d, n, rng);
    assert(n == size * N);
    dn[age - 1] = n;
  }
  for (int p = 0; p < N; p++) {
    st.handCount[p] = uint8_t(size);
    for (int k = 0; k < size; k++) st.hands[p][k] = decks[0][p * size + k];
  }
  st.deck2Count = uint8_t(dn[1]);
  st.deck3Count = uint8_t(dn[2]);
  for (int k = 0; k < dn[1]; k++) st.deck2[k] = decks[1][k];
  for (int k = 0; k < dn[2]; k++) st.deck3[k] = decks[2][k];

  if (edifice) {
    st.edificeCount = 3;
    for (int age = 1; age <= 3; age++) {
      uint8_t epool[8];
      int m = 0;
      for (int i = 0; i < NUM_EDIFICES; i++)
        if (EDIFICES[i].age == age) epool[m++] = uint8_t(i);
      shuffle(epool, m, rng);
      EdSlot& slot = st.edifices[age - 1];
      slot.age = uint8_t(age);
      slot.edificeId = epool[0];
      slot.pawnsTotal = slot.pawnsLeft = uint8_t(participationPawnCount(N));
      slot.status = EdStatus::Project;
      slot.numParticipants = 0;
    }
  }

  uint8_t leaderPool[NUM_LEADERS];
  int nl = 0;
  if (xflags & X_LEADERS) {
    for (int i = 0; i < NUM_LEADERS; i++)
      if (LEADERS[i].deck != DeckCities || (xflags & X_CITIES)) leaderPool[nl++] = uint8_t(i);
    shuffle(leaderPool, nl, rng);
  }
  uint8_t shipyards[7] = {1, 2, 3, 4, 5, 6, 7};
  if (xflags & X_ARMADA) {
    shuffle(shipyards, 7, rng);
    for (int lvl = 1; lvl <= 3; lvl++) {
      uint8_t* d = st.islandDecks[lvl - 1];
      int n = 0;
      for (int i = 0; i < NUM_ISLANDS; i++)
        if (ISLANDS[i].level == lvl) d[n++] = uint8_t(i);
      shuffle(d, n, rng);
      st.islandDeckCount[lvl - 1] = uint8_t(n);
    }
  }

  for (int i = 0; i < N; i++) {
    PlayerState& p = st.players[i];
    p.coins = (xflags & X_LEADERS) ? LEADERS_STARTING_COINS : STARTING_COINS;
    if (xflags & X_ARMADA) p.shipyard = shipyards[i];
  }
  st.turn = (xflags & X_LEADERS) ? 0 : 1;
  st.rngState = seed ^ MID_GAME_SALT;
  if (xflags & X_LEADERS) {
    st.step = XStep::Draft;
    st.hasDraft = true;
    for (int i = 0; i < N; i++) {
      st.draftCount[i] = DRAFT_SIZE;
      for (int k = 0; k < DRAFT_SIZE; k++) st.leaderDraft[i][k] = leaderPool[i * DRAFT_SIZE + k];
    }
    for (int k = N * DRAFT_SIZE; k < nl; k++) st.leaderBox[st.leaderBoxCount++] = leaderPool[k];
  }
  return st;
}

GameResult xScoreFinal(const GameState& st) {
  GameResult res;
  const uint8_t x = st.xflags;
  for (int i = 0; i < st.n; i++) {
    const PlayerState& p = st.players[i];
    ScoreBreakdown b;
    for (int k = 0; k < p.numTokens; k++) b.military += p.militaryTokens[k];
    b.coins = p.coins / 3;
    b.science = bestScience(scienceInputs(st, i));
    b.edifice = edificeScore(st, i);
    for (int k = 0; k < p.numEntombed; k++) b.leaders += 2 * printedCost(p.entombed[k], 3);
    b.debt = -p.debt;
    b.fleet = blueFleetPoints(p);
    for (int k = 0; k < p.numNaval; k++) b.naval += p.navalTokens[k];
    int purple[NUM_ALL_CARD_TYPES_CT] = {};
    bool anyPurple[NUM_ALL_CARD_TYPES_CT] = {};
    forEachEffect(p, [&](const Effect& e, Src src, int id) {
      int pts = effectPoints(st, i, e);
      if (pts == 0) return;
      if (src == Src::Stage || src == Src::Board)
        b.wonder += pts;
      else if (src == Src::Leader)
        b.leaders += pts;
      else if (src == Src::Island)
        b.islands += pts;
      else {
        int color = cardType(id).color;
        if (color == Blue)
          b.civilian += pts;
        else if (color == Yellow)
          b.commercial += pts;
        else if (color == Purple) {
          purple[id] += pts;
          anyPurple[id] = true;
        } else if (color == Black)
          b.black += pts;
        else
          b.civilian += pts;
      }
    });
    for (int id = 0; id < NUM_ALL_CARD_TYPES_CT; id++)
      if (anyPurple[id]) b.guilds += (x & X_ARMADA) ? std::min(ARMADA_PURPLE_CAP, purple[id]) : purple[id];
    b.total = b.military + b.coins + b.wonder + b.civilian + b.commercial + b.guilds + b.science + b.edifice +
              ((x & X_LEADERS) ? b.leaders : 0) + ((x & X_CITIES) ? b.black + b.debt : 0) +
              ((x & X_ARMADA) ? b.fleet + b.naval + b.islands : 0);
    if (!(x & X_LEADERS)) b.leaders = 0;
    if (!(x & X_CITIES)) b.black = b.debt = 0;
    if (!(x & X_ARMADA)) b.fleet = b.naval = b.islands = 0;
    res.breakdowns[i] = b;
    res.totals[i] = b.total;
  }
  int winner = 0;
  for (int i = 1; i < st.n; i++) {
    bool better = res.totals[i] > res.totals[winner] ||
                  (res.totals[i] == res.totals[winner] && st.players[i].coins > st.players[winner].coins);
    if (better) winner = i;
  }
  res.winner = winner;
  return res;
}

// ── for the expansion Mason (xarchitect.cpp): the engine's own solver and science ──

void xPayKey(const GameState& st, int seat, uint64_t out[2]) {
  Pay pay = buildEntries(st, seat);
  uint64_t a = 0xcbf29ce484222325ull, b = 0x9E3779B97F4A7C15ull;
  auto feed = [&](uint64_t x) {
    a = (a ^ x) * 0x100000001b3ull;
    b = (b + x + 0x9E37u) * 0xff51afd7ed558ccdull;
    b ^= b >> 29;
  };
  for (const Entry& e : pay.entries) feed(uint64_t(e.mask) | uint64_t(e.pool) << 8 | uint64_t(uint32_t(e.price)) << 16);
  feed(0xFFFFFFFFFFull);
  const Limits& l = pay.limits;
  feed(uint64_t(l.farLeft) | uint64_t(l.farRight) << 8 | uint64_t(l.bank) << 16 | uint64_t(l.wharfLeft) << 24 |
       uint64_t(l.wharfRight) << 40);
  out[0] = a;
  out[1] = b | 1;
}

int xTradeCoins(const GameState& st, int seat, const XCost& cost) {
  Pay pay = buildEntries(st, seat);
  std::vector<Vec> sols = solveOne(pay, cost, 1 << 20);
  if (sols.empty()) return -1;
  int best = INT_MAX;
  for (const Vec& v : sols) best = std::min(best, v.total());
  return best;
}

int xBestScience(const GameState& st, int seat, int extraWildcards) {
  ScienceIn in = scienceInputs(st, seat);
  in.wildcards += extraWildcards;
  return bestScience(in);
}

std::vector<XCost> xDiscounted(const XCost& cost, int k) { return discounted(cost, k); }
XCost xCostOfCard(const Card& c) { return costOfCard(c); }
XCost xCostOfStage(const Stage& s) { return costOfStage(s); }

// ── Read-only queries for the learned policy (xpolicy.cpp) ───────────────────

int xShieldsOf(const PlayerState& p) { return shieldsOf(p); }
int xNavalStrengthOf(const PlayerState& p) { return navalStrengthOf(p); }
int xCommercialLevelOf(const PlayerState& p) { return commercialLevelOf(p); }
int xCountCardColor(const PlayerState& p, int color) { return countCardColor(p, color); }
int xOwnMasks(const PlayerState& p, uint8_t* out, int cap) {
  int n = 0;
  for (uint8_t m : ownMasks(p))
    if (n < cap) out[n++] = m;
  return n;
}
int xTradeableMasks(const PlayerState& p, uint8_t* out, int cap) {
  int n = 0;
  for (const Tradeable& t : tradeableMasks(p))
    if (n < cap) out[n++] = t.mask;
  return n;
}
void xScienceCounts(const PlayerState& p, int sci[3], int& wild) {
  sci[0] = sci[1] = sci[2] = 0;
  wild = 0;
  forEachEffect(p, [&](const Effect& e, Src, int) {
    if (e.kind == EffectKind::Science) sci[e.science]++;
    if (e.kind == EffectKind::ScienceWildcard) wild++;
  });
}

}  // namespace sw
