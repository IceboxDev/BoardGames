#include "sw/strategist.hpp"
#include "sw/rl.hpp"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <unordered_map>
#include <vector>

#include "sw/architect.hpp"
#include "sw/board.hpp"
#include "sw/heuristic.hpp"
#include "sw/tuned.hpp"
#include "sw/infoset.hpp"
#include "sw/engine.hpp"
#include "sw/rng.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/value.hpp"
#include "sw/wire.hpp"
#include "sw/xarchitect.hpp"
#include "sw/xpolicy.hpp"

namespace sw {

namespace {

// Everyone plays Architect from here to the end.
const ArchitectWeights& fastWeights() {
  static const ArchitectWeights w = [] {
    ArchitectWeights f = ARCHITECT_WEIGHTS;
    for (double& d : f.denial) d = 0;
    return f;
  }();
  return w;
}

// Fast level 2: no hate-draft and no economy term (pricing is most of the cost).
const ArchitectWeights& fasterWeights() {
  static const ArchitectWeights w = [] {
    ArchitectWeights f = fastWeights();
    f.buildRate = 0;
    f.stageWeight = 0;
    return f;
  }();
  return w;
}
thread_local int tlFastLevel = 1;

thread_local int tlFastFromAge = 99;

// The fast variant of the seat's own plan (no hate-draft; level 2 also no
// economy term), so a plan holds past the current Age too. Cached by content
// (a tuner may reuse one address for different weights; all fields are doubles).
const ArchitectWeights& fastSelf(const ArchitectWeights* self) {
  thread_local ArchitectWeights key;
  thread_local int keyLevel = 0;
  thread_local ArchitectWeights cached;
  if (keyLevel != tlFastLevel || std::memcmp(&key, self, sizeof key) != 0) {
    cached = *self;
    for (double& d : cached.denial) d = 0;
    if (tlFastLevel >= 2) cached.buildRate = 0, cached.stageWeight = 0;
    key = *self;
    keyLevel = tlFastLevel;
  }
  return cached;
}

// Leaders / Cities / Armada: Mason's expansion evaluation (xarchitect.cpp) runs only
// with weights that carry the expansion block (as TS: `state.expansions &&
// w.expansion`). Weights without it get the default block here, so in an expansion
// game every Architect-family prediction — my own seat's rollouts and candidates
// too — is the expansion-aware Mason with those weights. A base game: `w` itself.
const ArchitectWeights& forGame(const GameState& g, const ArchitectWeights& w) {
  if (!g.xflags || w.expansion) return w;
  struct Entry {
    ArchitectWeights key, val;
    bool used = false;
  };
  thread_local Entry cache[8];
  thread_local int next = 0;
  for (Entry& e : cache)
    if (e.used && std::memcmp(&e.key, &w, sizeof w) == 0) return e.val;
  Entry& e = cache[next];
  next = (next + 1) % 8;
  e.key = w;
  e.val = w;
  e.val.expansion = true;
  e.val.x = ExpansionWeights{};
  e.used = true;
  return e.val;
}

// The weights a seat plays by in this search. My seat follows `self` (my plan)
// in every Age; before 2026-12-11 the fast branch came first and silently
// returned plain fast Architect for my seat past the current Age.
const ArchitectWeights& weightsOf(int seat, int me, const ArchitectWeights* self, int age = 0) {
  if (seat == me && self) return age >= tlFastFromAge ? fastSelf(self) : *self;
  if (age >= tlFastFromAge) return tlFastLevel >= 2 ? fasterWeights() : fastWeights();
  return ARCHITECT_WEIGHTS;
}

// One step: a turn's selections and reveal, or one pending action.
// ── who the other seats are (per sampled world) ─────────────────────────────
// A seat known to be Architect is Architect. Any other seat (a person, another
// AI) is one of a family of players, drawn per sampled world from a posterior
// over the family: how often each would have made the picks that seat actually
// made from hands this seat knew (`observedPicks`). Family: Architect, a
// science-heavy Architect, six fixed variations of Architect's weights, and the
// four style bots. Every prediction of another seat goes through `oppMove`.
constexpr int ARCH_VARIANTS = 6;
constexpr int NUM_MODELS = 2 + ARCH_VARIANTS + 4;  // 0 Architect, 1 science, 2..7 variants, 8..11 bots
const Style BOT_STYLE[4] = {Style::Science, Style::Military, Style::Civilian, Style::Commercial};
constexpr double MODEL_PRIOR[NUM_MODELS] = {1, 1, 1, 1, 1, 1, 1, 1, 0.5, 0.5, 0.5, 0.5};
constexpr double MISS = 0.25;  // likelihood factor of a pick the model wouldn't make (people are noisy)

const ArchitectWeights& variantWeights(int k) {
  struct Table {
    ArchitectWeights w[ARCH_VARIANTS];
    Table() {
      Rng rng(0x7A11A17u);
      for (int v = 0; v < ARCH_VARIANTS; v++) {
        double x[ARCHITECT_TUNABLES];
        for (int i = 0; i < ARCHITECT_TUNABLES; i++) {
          double u1 = std::max(1e-12, rng.next()), u2 = rng.next();
          x[i] = 0.6 * std::sqrt(-2 * std::log(u1)) * std::cos(6.283185307179586 * u2);
        }
        w[v] = architectWeightsFromLog(x);
      }
    }
  };
  static const Table t;
  return t.w[k];
}

thread_local uint8_t tlModel[MAX_N] = {};
thread_local Rng tlModelRng(1);

// Model `m`'s move for `seat`; `rng` only for the style bots' noise.
Move modelMove(const GameState& g, int seat, int m, Rng& rng) {
  if (m == 0) return architectMove(g, seat, forGame(g, ARCHITECT_WEIGHTS));
  if (m == 1) return architectMove(g, seat, forGame(g, scienceArchitectWeights()));
  if (m < 2 + ARCH_VARIANTS) return architectMove(g, seat, forGame(g, variantWeights(m - 2)));
  return heuristicMove(g, seat, BOT_STYLE[m - 2 - ARCH_VARIANTS], rng);
}

// Strong-play model (oppModel 2): a seat not known to be Architect plays the
// move the value net rates best for it (`netPolicyMove`).
thread_local const ValueNet* tlNet = nullptr;
thread_local bool tlNetOpp = false;
thread_local const PolicyNet* tlPolicyOpp = nullptr;  // oppModel 3
thread_local bool tlKnownArch[MAX_N] = {};
// cfg.oppWeights for unknown seats (null = Architect), and its fast variant
// (no hate-draft; level 2 also no economy term) for the Ages past the search.
thread_local const ArchitectWeights* tlOppW = nullptr;
thread_local ArchitectWeights tlOppWFast;
void setOppWeights(const ArchitectWeights* w) {
  tlOppW = w;
  if (!w) return;
  tlOppWFast = *w;
  for (double& d : tlOppWFast.denial) d = 0;
  if (tlFastLevel >= 2) tlOppWFast.buildRate = 0, tlOppWFast.stageWeight = 0;
}
Move netPolicyMove(const GameState& g, int seat, const ValueNet& net);
Move policyMove(const GameState& g, int seat, const PolicyNet& pol);
// cfg.rolloutPolicy and who plays it (strategist.hpp).
thread_local const PolicyNet* tlRollPol = nullptr;
thread_local bool tlRollMe = false, tlRollOpp = false;
// cfg.xPolicy and who plays it (expansion games only).
thread_local const XPolicyNet* tlXPol = nullptr;
thread_local bool tlXMe = false, tlXOpp = false;
thread_local double tlXOppTau = 0, tlXOppMason = 0;
thread_local Rng tlXRng(1);
thread_local int tlXAdapt = 0;
thread_local const std::vector<const XPolicyNet*>* tlXAlt = nullptr;
thread_local double tlXW[MAX_N] = {};  // P(seat plays like Scholar-X), xAdapt only

// cfg.xAdapt: the posterior per seat that it plays like Scholar-X, from the past picks `me`
// can reconstruct exactly. A pick at turn t by seat s is used only when the hand s held then is
// known to `me`: the hand reached `me` later this Age (a recorded turn, or now) and every card
// taken from it on the way, s's own pick included, left face up (or by `me`). Then that hand
// is the snapshot's own, so asking Scholar-X there reads nothing `me` doesn't know — except s's
// Leaders in hand, which are cleared first (the counts are public).
void adaptWeights(const GameState& st, int me, const History& h, const XPolicyNet& pol, double prior,
                  double* w) {
  int agree[MAX_N] = {}, differ[MAX_N] = {};
  const int n = st.n;
  const size_t R = std::min(h.turns.size(), h.snaps.size());
  for (size_t i = 0; i < R; i++) {
    const HistTurn& T = h.turns[i];
    if (T.turn < 1) continue;  // a Recruitment turn
    const int a = T.age;
    auto down = [&](int x) { return passLeft(a) ? leftOf(x, n) : rightOf(x, n); };
    for (int s = 0; s < n; s++) {
      if (s == me || T.plays[s].kind != 0) continue;
      int holder = s;
      bool known = false, ok = true;
      for (size_t j = i + 1;; j++) {
        holder = down(holder);
        const bool recorded = j < R;
        if (recorded && h.turns[j].age != a) break;  // the Age ended before `me` held it
        if (recorded && h.turns[j].turn != h.turns[j - 1].turn + 1) {
          ok = false;
          break;
        }
        if (holder == me) {
          // `me` holds it at turn j: a recorded turn, or the present one (hands passed)
          known = recorded || (st.age == a && st.phase == Phase::Selecting && st.step != XStep::CoinLoss &&
                               st.turn == h.turns[j - 1].turn + 1);
          break;
        }
        if (!recorded) break;
        if (h.turns[j].plays[holder].kind != 0) {
          ok = false;
          break;
        }
      }
      if (!known || !ok) continue;
      GameState g = h.snaps[i];
      for (int l = 0; l < MAX_LEADERS_HELD; l++) g.players[s].leaderHand[l] = 0;
      const Move m = xPolicyGreedy(g, s, pol);
      const bool same = m.kind == MoveKind::PlayCard && !m.leaderCard && g.hands[s][m.card] == T.plays[s].card &&
                        !T.plays[s].leader;
      (same ? agree : differ)[s]++;
    }
  }
  static const bool dbg = std::getenv("SW7_ADAPT_DEBUG") != nullptr;
  if (dbg) {
    std::fprintf(stderr, "adapt age %d turn %d me %d:", st.age, st.turn, me);
    for (int s = 0; s < n; s++) std::fprintf(stderr, " %d/%d", agree[s], agree[s] + differ[s]);
    std::fprintf(stderr, "\n");
  }
  for (int s = 0; s < n; s++) {
    // The share of its moves that are Scholar-X's: a Beta posterior mean, prior `prior` worth
    // 10 moves (another strong policy still agrees on most picks, so a two-type likelihood
    // can't tell them apart; the rate can).
    w[s] = (agree[s] + 10.0 * prior) / (agree[s] + differ[s] + 10.0);
  }
}

Move oppMove(const GameState& g, int seat, int me, const ArchitectWeights* self) {
  if (tlXPol && g.xflags && (seat == me ? tlXMe : tlXOpp && !tlKnownArch[seat])) {
    if (seat != me) {
      if (tlXAdapt && tlXRng.next() >= tlXW[seat])
        return tlXAdapt == 1   ? architectMove(g, seat, tunedWeights(g.n))
               : tlXAdapt == 3 ? xPolicyGreedy(g, seat, *(*tlXAlt)[tlXRng.below(int(tlXAlt->size()))])
                               : xPolicySampled(g, seat, *tlXPol, 1.0, tlXRng);
      if (tlXOppMason > 0 && tlXRng.next() < tlXOppMason) return architectMove(g, seat, tunedWeights(g.n));
      if (tlXOppTau > 0) return xPolicySampled(g, seat, *tlXPol, tlXOppTau, tlXRng);
    }
    return xPolicyGreedy(g, seat, *tlXPol);
  }
  if (tlRollPol && g.phase == Phase::Selecting &&
      (seat == me ? tlRollMe : tlRollOpp && !tlKnownArch[seat]))
    return rlPolicyMove(g, seat, *tlRollPol, 0.0, nullptr);
  if (tlPolicyOpp && seat != me && !tlKnownArch[seat]) return policyMove(g, seat, *tlPolicyOpp);
  if (tlNetOpp && seat != me && !tlKnownArch[seat] && tlNet) return netPolicyMove(g, seat, *tlNet);
  int m = seat == me ? 0 : tlModel[seat];
  if (m == 0 && tlOppW && seat != me && !tlKnownArch[seat])
    return architectMove(g, seat, forGame(g, g.age >= tlFastFromAge ? tlOppWFast : *tlOppW));
  // Past the current Age every Architect-family member plays the fast Architect
  // (hands there are sampled anyway; the exact variant would cost the full price).
  if (m == 0 || (m < 2 + ARCH_VARIANTS && g.age >= tlFastFromAge))
    return architectMove(g, seat, forGame(g, weightsOf(seat, me, self, g.age)));
  return modelMove(g, seat, m, tlModelRng);
}

struct SeatModels {
  bool active = false;
  double w[MAX_N][NUM_MODELS] = {};
};

int playKind(const Move& m) {
  return m.kind == MoveKind::PlayCard ? 0 : m.kind == MoveKind::BuildWonder ? 1 : 2;
}

// The posterior over the family for every seat that isn't a known Architect.
SeatModels seatModels(const GameState& st, int me, const History& h, bool on) {
  on = on && !st.xflags;  // the family's evidence (observedPicks) reads base turns only
  SeatModels sm;
  sm.active = on;
  for (int i = 0; i < st.n; i++) {
    sm.w[i][0] = 1;
    if (!on || i == me || h.architect[i]) continue;
    for (int m = 0; m < NUM_MODELS; m++) sm.w[i][m] = MODEL_PRIOR[m];
  }
  if (!on) return sm;
  for (const PickObs& o : observedPicks(h, me, st.n)) {
    if (o.seat == me || h.architect[o.seat]) continue;
    double* w = sm.w[o.seat];
    // Which family members would have made this pick: worked out once per game
    // and pick (the observations only grow), keyed by game seed, Age, turn, seat.
    thread_local std::unordered_map<uint64_t, uint16_t> matchCache;
    if (matchCache.size() > 200000) matchCache.clear();
    uint64_t key = uint64_t(o.snap->seed) << 24 | uint64_t(o.snap->age) << 16 | uint64_t(o.snap->turn) << 8 |
                   uint64_t(o.seat) << 4 | uint64_t(st.n);
    auto it = matchCache.find(key);
    uint16_t matches = 0;
    if (it != matchCache.end()) {
      matches = it->second;
    } else {
      for (int m = 0; m < NUM_MODELS; m++) {
        Rng r(0xB07u + uint32_t(o.snap->turn) * 131u + uint32_t(o.seat));
        Move mv = modelMove(*o.snap, o.seat, m, r);
        int card = o.snap->hands[o.seat][mv.card];
        if (playKind(mv) == o.play.kind && (o.play.kind != 0 || card == o.play.card)) matches |= uint16_t(1u << m);
      }
      matchCache.emplace(key, matches);
    }
    double total = 0;
    for (int m = 0; m < NUM_MODELS; m++) {
      w[m] *= (matches >> m) & 1 ? 1.0 : MISS;
      total += w[m];
    }
    for (int m = 0; m < NUM_MODELS; m++) w[m] /= total;  // keep it in range over a long game
  }
  return sm;
}

void drawModels(const SeatModels& sm, int n, Rng& rng) {
  for (int i = 0; i < MAX_N; i++) tlModel[i] = 0;
  if (!sm.active) return;
  for (int i = 0; i < n; i++) {
    double tot = 0;
    for (int k = 0; k < NUM_MODELS; k++) tot += sm.w[i][k];
    if (sm.w[i][0] == tot) continue;  // certain: Architect
    double x = rng.next() * tot;
    int k = 0;
    while (k + 1 < NUM_MODELS && x >= sm.w[i][k]) x -= sm.w[i][k++];
    tlModel[i] = uint8_t(k);
  }
}

void playStep(GameState& st, int me, const ArchitectWeights* self) {
  {
    if (st.phase == Phase::Selecting) {
      Move picks[MAX_N];
      for (int i = 0; i < st.n; i++)
        if (!st.hasSelection[i]) picks[i] = oppMove(st, i, me, self);
      for (int i = 0; i < st.n; i++)
        if (!st.hasSelection[i]) {
          st.selections[i] = picks[i];
          st.hasSelection[i] = true;
        }
      st.phase = Phase::Revealing;
      applyReveal(st);
    } else if (st.phase == Phase::Revealing) {
      applyReveal(st);
    } else {
      int ap = activePlayer(st);
      applyPendingAction(st, ap, oppMove(st, ap, me, self));
    }
  }
}

void playOut(GameState& st, int me, const ArchitectWeights* self) {
  while (!isGameOver(st)) {
    if (st.phase == Phase::Selecting) {
      Move picks[MAX_N];
      for (int i = 0; i < st.n; i++)
        if (!st.hasSelection[i]) picks[i] = oppMove(st, i, me, self);
      for (int i = 0; i < st.n; i++)
        if (!st.hasSelection[i]) {
          st.selections[i] = picks[i];
          st.hasSelection[i] = true;
        }
      st.phase = Phase::Revealing;
      applyReveal(st);
    } else if (st.phase == Phase::Revealing) {
      applyReveal(st);
    } else {
      int ap = activePlayer(st);
      applyPendingAction(st, ap, oppMove(st, ap, me, self));
    }
  }
}

double reward(const GameState& st, int me, double marginWeight) {
  GameResult r = scoreFinal(st);
  int best = -1000;
  for (int i = 0; i < st.n; i++)
    if (i != me) best = std::max(best, r.totals[i]);
  return (r.winner == me ? 1.0 : 0.0) + marginWeight * (r.totals[me] - best);
}

// Expansions: a leaf's value from Mason's evaluation of every seat (see
// StrategistConfig::xLeafRounds), on the same scale as `reward`.
static double xLeafValue(const GameState& st, int me, const StrategistConfig& cfg) {
  if (isGameOver(st)) return reward(st, me, cfg.marginWeight);
  const ArchitectWeights& w = forGame(st, cfg.oppWeights ? *cfg.oppWeights : ARCHITECT_WEIGHTS);
  double mine = 0, best = -1e300;
  for (int i = 0; i < st.n; i++) {
    const double v = xarchitectEvaluate(st, i, w).total;
    if (i == me) mine = v;
    else best = std::max(best, v);
  }
  const double gap = mine - best;
  return 1.0 / (1.0 + std::exp(-gap / std::max(0.1, cfg.xLeafScale))) + cfg.marginWeight * gap;
}

// A move's identity across sampled worlds: the card it uses (by type, not hand
// slot), what it does with it and how it pays — never which split.
uint32_t useKey(const GameState& st, int me, const Move& m) {
  if (st.xflags) {
    // Expansions: also the Leader (by id), the new kinds' value, a Naval
    // Construction, a Yellow sale, Siracusa's stage. Payment splits (two seats
    // away and the reserve too) still don't count.
    const bool cardMove = m.kind == MoveKind::PlayCard || m.kind == MoveKind::BuildWonder ||
                          m.kind == MoveKind::Discard;
    int card = m.kind == MoveKind::PickDiscard   ? st.discard[m.card]
               : m.kind == MoveKind::SkipPending ? 255
               : m.leaderCard                    ? m.card
               : cardMove                        ? st.hands[me][m.card]
                                                 : m.arg;
    return uint32_t(m.kind) | uint32_t(card & 255) << 4 | uint32_t(m.pay) << 12 | uint32_t(m.participate) << 14 |
           uint32_t(m.seventh) << 15 | uint32_t(m.leaderCard) << 16 | uint32_t(m.sellYellow) << 17 |
           uint32_t(m.fleet + 1) << 18 | uint32_t(m.via & 3) << 21 | uint32_t(m.stage + 1) << 23;
  }
  int card = m.kind == MoveKind::PickDiscard  ? st.discard[m.card]
             : m.kind == MoveKind::SkipPending ? 255
                                                : st.hands[me][m.card];
  return uint32_t(m.kind) | uint32_t(card) << 3 | uint32_t(m.pay) << 11 |
         uint32_t(m.participate) << 13 | uint32_t(m.seventh) << 14;
}

// Olympia: paying for a card its free build would cover only costs coins — the
// free build is spent either way (first of the colour, first or last of the
// age) — so the search never spends visits on it. Legal, just dominated.
static bool paidWhileFree(const MoveBuffer& legal, int i) {
  const Move& m = legal.moves[i];
  if (m.kind != MoveKind::PlayCard || m.pay != PayKind::Resources) return false;
  for (int j = 0; j < legal.count; j++) {
    const Move& f = legal.moves[j];
    if (f.kind == MoveKind::PlayCard && f.pay == PayKind::FreeBuild && f.card == m.card &&
        f.seventh == m.seventh)
      return true;
  }
  return false;
}

// Same card use (by card type: two copies of a card are one use) with another
// payment split: only the one Architect likes best is kept.
bool sameUse(const GameState& st, int me, const Move& a, const Move& b) {
  return useKey(st, me, a) == useKey(st, me, b);
}

// Up to `k` moves, Architect's favourites first, one payment per card use.
void topUses(const GameState& st, int me, int k, std::vector<Move>& out, const ArchitectWeights* self) {
  MoveBuffer legal;
  static thread_local double values[MAX_MOVES];
  architectRank(st, me, legal, values, forGame(st, self ? *self : ARCHITECT_WEIGHTS));
  out.clear();
  if (legal.count == 0) return;
  int order[MAX_MOVES];
  for (int i = 0; i < legal.count; i++) order[i] = i;
  std::stable_sort(order, order + legal.count, [&](int a, int b) { return values[a] > values[b]; });
  for (int j = 0; j < legal.count; j++) {
    if (paidWhileFree(legal, order[j])) continue;
    const Move& m = legal.moves[order[j]];
    bool dup = false;
    for (const Move& c : out)
      if (sameUse(st, me, c, m)) dup = true;
    if (dup) continue;
    out.push_back(m);
    if (int(out.size()) >= k) break;
  }
}

// Expansions (cfg.xPolicyCands): Scholar-X's top `k` card uses that aren't in `out`
// yet join it, best logit first.
void addXPolicyCands(const GameState& st, int me, int k, const XPolicyNet& pol, std::vector<Move>& out) {
  if (k <= 0) return;
  static thread_local XPolicyActions acts;
  if (xPolicyActions(st, me, acts) == 0) return;
  float lg[MAX_X_ACTIONS];
  pol.logitsSome(st, me, acts.index, acts.count, lg);
  int order[MAX_X_ACTIONS];
  for (int i = 0; i < acts.count; i++) order[i] = i;
  std::stable_sort(order, order + acts.count, [&](int a, int b) { return lg[a] > lg[b]; });
  int added = 0;
  for (int j = 0; j < acts.count && added < k; j++) {
    const Move& m = acts.move[order[j]];
    bool dup = false;
    for (const Move& c : out)
      if (sameUse(st, me, c, m)) dup = true;
    if (dup) continue;
    out.push_back(m);
    added++;
  }
}

// The value net's ranking of `seat`'s legal moves: each card use at its first
// (cheapest) payment is played (the others selling a stand-in, as Architect
// projects) and scored by the net as `seat`'s win chance; repeat uses get -inf.
int netRank(const GameState& st, int seat, const ValueNet& net, MoveBuffer& legal, double* values) {
  legalActions(st, seat, legal);
  int best = -1;
  uint32_t keys[MAX_MOVES];
  for (int i = 0; i < legal.count; i++) {
    const Move& m = legal.moves[i];
    keys[i] = useKey(st, seat, m);
    bool repeat = false;
    for (int j = 0; j < i && !repeat; j++) repeat = keys[j] == keys[i];
    values[i] = -1e300;
    if (repeat || paidWhileFree(legal, i)) continue;
    GameState next;
    if (!architectProject(st, seat, m, next)) continue;
    if (isGameOver(next)) {
      GameResult r = scoreFinal(next);
      values[i] = r.winner == seat ? 1.0 : 0.0;
    } else {
      values[i] = netValue(net, next, seat);
    }
    if (best < 0 || values[i] > values[best]) best = i;
  }
  return best;
}

Move netPolicyMove(const GameState& g, int seat, const ValueNet& net) {
  MoveBuffer legal;
  static thread_local double values[MAX_MOVES];
  int best = netRank(g, seat, net, legal, values);
  return legal.moves[best < 0 ? 0 : best];
}

// Candidates ranked by the net (cfg.netCands) instead of Architect.
void topUsesNet(const GameState& st, int me, int k, const ValueNet& net, std::vector<Move>& out) {
  MoveBuffer legal;
  static thread_local double values[MAX_MOVES];
  netRank(st, me, net, legal, values);
  out.clear();
  int order[MAX_MOVES];
  for (int i = 0; i < legal.count; i++) order[i] = i;
  std::stable_sort(order, order + legal.count, [&](int a, int b) { return values[a] > values[b]; });
  for (int j = 0; j < legal.count && int(out.size()) < k; j++)
    if (values[order[j]] > -1e299) out.push_back(legal.moves[order[j]]);
  if (out.empty() && legal.count > 0) out.push_back(legal.moves[0]);
}

// ── the policy net ────────────────────────────────────────────────────────────
// Index of a move in the policy head (card type x play/wonder/sell); -1 for a
// pending pick or a skip.
int policyIndex(const GameState& st, int seat, const Move& m) {
  if (m.kind == MoveKind::PickDiscard || m.kind == MoveKind::SkipPending) return -1;
  int action = m.kind == MoveKind::BuildWonder ? 1 : m.kind == MoveKind::Discard ? 2 : 0;
  return st.hands[seat][m.card] * 3 + action;
}

// Prior of each move in `ms` (softmax over the moves' logits; equal when the
// policy has no opinion on a move).
void policyPriors(const GameState& st, int seat, const PolicyNet& pol, const std::vector<Move>& ms,
                  std::vector<double>& out) {
  float logits[POLICY_OUT];
  pol.logits(st, seat, logits);
  out.assign(ms.size(), 0.0);
  double mx = -1e300;
  for (size_t i = 0; i < ms.size(); i++) {
    int k = policyIndex(st, seat, ms[i]);
    out[i] = k >= 0 ? logits[k] : 0.0;
    mx = std::max(mx, out[i]);
  }
  double sum = 0;
  for (double& v : out) sum += (v = std::exp(v - mx));
  for (double& v : out) v /= sum;
}

// Expansions (cfg.xPuct): Scholar-X's softmax over the candidates (a candidate the net
// has no index for gets the lowest logit present).
void xPolicyPriors(const GameState& st, int seat, const XPolicyNet& pol, const std::vector<Move>& ms,
                   std::vector<double>& out) {
  int idx[MAX_X_ACTIONS], at[MAX_X_ACTIONS];
  int k = 0;
  out.assign(ms.size(), 0.0);
  for (size_t i = 0; i < ms.size() && i < size_t(MAX_X_ACTIONS); i++) {
    const int x = xPolicyIndex(st, seat, ms[i]);
    at[i] = -1;
    if (x < 0) continue;
    int j = 0;
    while (j < k && idx[j] != x) j++;
    if (j == k) idx[k++] = x;
    at[i] = j;
  }
  float lg[MAX_X_ACTIONS];
  if (k) pol.logitsSome(st, seat, idx, k, lg);
  double lo = 1e300, mx = -1e300;
  for (int j = 0; j < k; j++) lo = std::min(lo, double(lg[j]));
  if (!k) lo = 0;
  for (size_t i = 0; i < ms.size(); i++) {
    out[i] = i < size_t(MAX_X_ACTIONS) && at[i] >= 0 ? double(lg[at[i]]) : lo;
    mx = std::max(mx, out[i]);
  }
  double sum = 0;
  for (double& v : out) sum += (v = std::exp(v - mx));
  for (double& v : out) v /= sum;
}

// Candidates by the policy: each card use once (first = cheapest payment), best first.
void topUsesPolicy(const GameState& st, int me, int k, const PolicyNet& pol, std::vector<Move>& out) {
  MoveBuffer legal;
  legalActions(st, me, legal);
  std::vector<Move> uses;
  for (int i = 0; i < legal.count; i++) {
    if (paidWhileFree(legal, i)) continue;
    bool dup = false;
    for (const Move& u : uses) dup = dup || useKey(st, me, u) == useKey(st, me, legal.moves[i]);
    if (!dup) uses.push_back(legal.moves[i]);
  }
  std::vector<double> pri;
  policyPriors(st, me, pol, uses, pri);
  std::vector<int> order(uses.size());
  for (size_t i = 0; i < order.size(); i++) order[i] = int(i);
  std::stable_sort(order.begin(), order.end(), [&](int a, int b) { return pri[a] > pri[b]; });
  out.clear();
  for (int i : order) {
    if (int(out.size()) >= k) break;
    out.push_back(uses[i]);
  }
}

// The policy's move for `seat` (Architect for a pending pick).
Move policyMove(const GameState& g, int seat, const PolicyNet& pol) {
  if (g.phase != Phase::Selecting) return architectMove(g, seat, forGame(g, ARCHITECT_WEIGHTS));
  std::vector<Move> top;
  topUsesPolicy(g, seat, 1, pol, top);
  return top.empty() ? architectMove(g, seat, forGame(g, ARCHITECT_WEIGHTS)) : top[0];
}

// ── single-observer information-set MCTS over `me`'s own decisions ──────────
struct Edge {
  uint32_t key;
  int child = -1;                                 // one child (no observation branching)
  std::vector<std::pair<uint64_t, int>> kids;     // by what `me` sees next (branchObs)
  int n = 0;
  int avail = 0;
  double w = 0;
};
struct TNode {
  std::vector<Edge> edges;
};

struct Search {
  const StrategistConfig& cfg;
  int me;
  std::vector<TNode> nodes;
  std::vector<Move> cands;  // scratch
  std::vector<double> priors;  // scratch (PUCT)

  Search(const StrategistConfig& c, int me_) : cfg(c), me(me_) { nodes.emplace_back(); }

  bool myDecision(const GameState& g) const {
    if (g.phase == Phase::Selecting) return !g.hasSelection[me];
    if (g.phase == Phase::Pending) return activePlayer(g) == me;
    return false;
  }

  // Others move (Architect) until it's `me`'s turn to decide or the game ends.
  void advance(GameState& g) {
    while (!isGameOver(g) && !myDecision(g)) {
      if (g.phase == Phase::Revealing) {
        applyReveal(g);
      } else if (g.phase == Phase::Selecting) {
        // (Expansions: `me` has nothing to choose — no Leader to recruit, no coins
        // to lose — while the others still do.)
        playStep(g, me, cfg.self);
      } else {
        int ap = activePlayer(g);
        applyPendingAction(g, ap, oppMove(g, ap, me, cfg.self));
      }
    }
  }

  // Play `m` for me; at a selection the others pick (Architect) at the same time.
  void play(GameState& g, const Move& m) {
    if (g.phase == Phase::Selecting) {
      Move picks[MAX_N];
      for (int i = 0; i < g.n; i++)
        if (i != me && !g.hasSelection[i]) picks[i] = oppMove(g, i, me, cfg.self);
      for (int i = 0; i < g.n; i++) {
        if (g.hasSelection[i]) continue;
        g.selections[i] = i == me ? m : picks[i];
        g.hasSelection[i] = true;
      }
      g.phase = Phase::Revealing;
      applyReveal(g);
    } else {
      applyPendingAction(g, me, m);
    }
    advance(g);
  }

  void iterate(GameState g, const std::vector<Move>& rootCands) {
    int path[64], pathEdge[64], depth = 0;
    int node = 0;
    double r;
    while (true) {
      if (isGameOver(g)) {
        r = reward(g, me, cfg.marginWeight);
        break;
      }
      const std::vector<Move>* cs = &rootCands;
      if (node != 0) {
        if (cfg.netCands && cfg.policy && g.phase == Phase::Selecting)
          topUsesPolicy(g, me, cfg.treeCandidates, *cfg.policy, cands);
        else if (cfg.netCands && cfg.net)
          topUsesNet(g, me, cfg.treeCandidates, *cfg.net, cands);
        else
          topUses(g, me, cfg.treeCandidates, cands, cfg.self);
        if (g.xflags && cfg.xPolicy) addXPolicyCands(g, me, cfg.xPolicyCands, *cfg.xPolicy, cands);
        cs = &cands;
      }
      TNode& tn = nodes[node];
      // PUCT: the policy's prior steers exploration (AlphaZero's rule).
      bool usePuct = cfg.puct && cfg.policy && g.phase == Phase::Selecting;
      if (usePuct) policyPriors(g, me, *cfg.policy, *cs, priors);
      const bool useXPuct = !usePuct && g.xflags && cfg.xPolicy && cfg.xPuct > 0;
      if (useXPuct) xPolicyPriors(g, me, *cfg.xPolicy, *cs, priors);
      // Availability: every candidate here gets a chance; unseen ones are added.
      int best = -1;
      double bestScore = -1e300;
      Move bestMove;
      for (size_t c = 0; c < cs->size(); c++) {
        uint32_t key = useKey(g, me, (*cs)[c]);
        int ei = -1;
        for (size_t e = 0; e < tn.edges.size(); e++)
          if (tn.edges[e].key == key) ei = int(e);
        if (ei < 0) {
          tn.edges.push_back(Edge{key});
          ei = int(tn.edges.size()) - 1;
        }
        Edge& e = tn.edges[ei];
        e.avail++;
        double score;
        if (usePuct)
          score = (e.n ? e.w / e.n : 0.0) + cfg.explore * priors[c] * std::sqrt(double(e.avail)) / (1.0 + e.n);
        else if (useXPuct)
          score = (e.n ? e.w / e.n : 0.0) + cfg.xPuct * priors[c] * std::sqrt(double(e.avail)) / (1.0 + e.n);
        else
          score = e.n == 0 ? 1e9 - double(c)
                           : e.w / e.n + cfg.explore * std::sqrt(std::log(double(e.avail)) / e.n);
        if (score > bestScore) {
          bestScore = score;
          best = ei;
          bestMove = (*cs)[c];
        }
      }
      path[depth] = node;
      pathEdge[depth] = best;
      depth++;
      play(g, bestMove);
      // What `me` sees next: the hand it is handed (branchObs), else nothing.
      uint64_t obs = 0;
      if (cfg.branchObs && !isGameOver(g)) {
        uint8_t h[MAX_HAND];
        int hc = g.handCount[me];
        for (int k = 0; k < hc; k++) h[k] = g.hands[me][k];
        std::sort(h, h + hc);
        obs = 0x9E3779B97F4A7C15ull ^ (uint64_t(g.age) << 8 | g.turn | uint64_t(g.phase) << 16);
        for (int k = 0; k < hc; k++) obs = (obs ^ h[k]) * 0x100000001b3ull;
      }
      int existing = -1;
      if (cfg.branchObs) {
        for (const auto& kv : nodes[node].edges[best].kids)
          if (kv.first == obs) existing = kv.second;
      } else {
        existing = nodes[node].edges[best].child;
      }
      bool fresh = existing < 0;
      if (fresh) {
        int child = int(nodes.size());
        nodes.emplace_back();
        if (cfg.branchObs)
          nodes[node].edges[best].kids.push_back({obs, child});
        else
          nodes[node].edges[best].child = child;
        if (g.xflags && cfg.xLeafRounds > -2) {
          // Expansions: a short play-on, then Mason's evaluation.
          if (cfg.xLeafRounds == -1) {
            const int age = g.age;
            while (!isGameOver(g) && g.age == age) playStep(g, me, cfg.self);
          } else {
            for (int k = 0; k < cfg.xLeafRounds && !isGameOver(g); k++) {
              playStep(g, me, cfg.self);
              while (!isGameOver(g) && g.phase != Phase::Selecting) playStep(g, me, cfg.self);
            }
          }
          r = xLeafValue(g, me, cfg);
        } else if (cfg.net && cfg.netHybrid && !isGameOver(g)) {
          // Play this Age out exactly (its hands are known best), then ask the net.
          int age = g.age;
          while (!isGameOver(g) && g.age == age) playStep(g, me, cfg.self);
          r = isGameOver(g) ? reward(g, me, cfg.marginWeight) : netValue(*cfg.net, g, me);
        } else if (cfg.net && !isGameOver(g)) {
          r = netValue(*cfg.net, g, me);
        } else {
          playOut(g, me, cfg.self);
          r = reward(g, me, cfg.marginWeight);
        }
        break;
      }
      node = existing;
      if (depth >= 63) {
        playOut(g, me, cfg.self);
        r = reward(g, me, cfg.marginWeight);
        break;
      }
    }
    for (int d = 0; d < depth; d++) {
      Edge& e = nodes[path[d]].edges[pathEdge[d]];
      e.n++;
      e.w += r;
    }
  }
};

}  // namespace

// ── exact endgame ─────────────────────────────────────────────────────────────
// Late in Age III, once every hand is known and every other seat is a known
// Architect, the rest of the game is deterministic: every sequence of this
// seat's own moves is played out (the others answer as Architect) and the best
// ending is taken — win first, then margin, then coins (the tiebreak).

namespace {

struct EndScore {
  int win = -1, margin = -1000, coins = -1;
  bool operator<(const EndScore& o) const {
    if (win != o.win) return win < o.win;
    if (margin != o.margin) return margin < o.margin;
    return coins < o.coins;
  }
};

struct Endgame {
  int me;
  long nodes = 0, limit;
  bool aborted = false;

  EndScore score(const GameState& g) const {
    GameResult r = scoreFinal(g);
    int best = -1000;
    for (int i = 0; i < g.n; i++)
      if (i != me) best = std::max(best, r.totals[i]);
    return {r.winner == me ? 1 : 0, r.totals[me] - best, g.players[me].coins};
  }

  // Others act (Architect) until this seat decides or the game ends.
  void advance(GameState& g) const {
    while (!isGameOver(g)) {
      if (g.phase == Phase::Selecting) return;
      if (g.phase == Phase::Revealing) {
        applyReveal(g);
        continue;
      }
      int ap = activePlayer(g);
      if (ap == me) return;
      applyPendingAction(g, ap, architectMove(g, ap, forGame(g, ARCHITECT_WEIGHTS)));
    }
  }

  EndScore solve(const GameState& g, Move* bestOut) {
    if (isGameOver(g)) return score(g);
    if (++nodes > limit) {
      aborted = true;
      return {};
    }
    MoveBuffer legal;
    legalActions(g, me, legal);
    Move picks[MAX_N];
    bool selecting = g.phase == Phase::Selecting;
    if (selecting)
      for (int i = 0; i < g.n; i++)
        if (i != me) picks[i] = architectMove(g, i, forGame(g, ARCHITECT_WEIGHTS));  // simultaneous
    EndScore best;
    int canonSeen[MAX_MOVES][5];
    int nSeen = 0;
    for (int k = 0; k < legal.count && !aborted; k++) {
      if (paidWhileFree(legal, k)) continue;
      const Move& m = legal.moves[k];
      int c[5];
      canonOf(m, g, me, c);
      bool dup = false;
      for (int j = 0; j < nSeen && !dup; j++) dup = std::equal(c, c + 5, canonSeen[j]);
      if (dup) continue;  // a second copy of the same card: the same future
      std::copy(c, c + 5, canonSeen[nSeen++]);
      GameState nx = g;
      if (selecting) {
        for (int i = 0; i < nx.n; i++) {
          nx.selections[i] = i == me ? m : picks[i];
          nx.hasSelection[i] = true;
        }
        nx.phase = Phase::Revealing;
        applyReveal(nx);
      } else {
        applyPendingAction(nx, me, m);
      }
      advance(nx);
      EndScore s = solve(nx, nullptr);
      if (best < s) {
        best = s;
        if (bestOut) *bestOut = m;
      }
    }
    return best;
  }
};

// The world, when the seat knows it exactly late in Age III; false otherwise.
bool exactEndgameWorld(const GameState& st, int me, const InfoSet& info, int maxTurns, Rng& rng,
                       GameState& world) {
  if (st.age != 3 || TURNS_PER_AGE - st.turn + 1 > maxTurns) return false;
  if (st.phase != Phase::Selecting && st.phase != Phase::Pending) return false;
  const AgeInference& A = info.age;
  if (!A.on) return false;
  for (int i = 0; i < st.n; i++)
    if (i != me && !A.architect[i]) return false;
  // Every hand must have passed through this seat this Age: then its content now
  // follows exactly (its later holders are Architects). Cards that went face
  // down before the seat saw a hand stay unknown, but they are in no hand.
  for (const HandPath& P : A.paths) {
    bool seen = false;
    for (const auto& s : P.sightings) seen = seen || !s.empty();
    if (!seen) return false;
  }
  world = sampleWorld(st, info, rng);
  return true;
}

}  // namespace

// The benchmark's peeking variants (StrategistConfig::peek); 0 = the fair world.
static GameState worldFor(const GameState& st, const InfoSet& info, Rng& rng, int peek) {
  if (peek == 1) return st;
  GameState w = sampleWorld(st, info, rng);
  if (peek == 2) {
    for (int i = 0; i < st.n; i++)
      for (int k = 0; k < st.handCount[i]; k++) w.hands[i][k] = st.hands[i][k];
    w.discardCount = st.discardCount;
    for (int k = 0; k < st.discardCount; k++) w.discard[k] = st.discard[k];
  } else if (peek == 3) {
    for (int k = 0; k < st.deck2Count; k++) w.deck2[k] = st.deck2[k];
    for (int k = 0; k < st.deck3Count; k++) w.deck3[k] = st.deck3[k];
  }
  return w;
}

static Move strategistTree(const GameState& st, int me, const StrategistConfig& cfg,
                           const InfoSet& info, const SeatModels& models);

// The plan portfolio (StrategistConfig::plans): one tree per plan on the same
// worlds and seeds; each plan judged by its most visited root move.
static Move strategistPlans(const GameState& st, int me, const StrategistConfig& cfg,
                            const InfoSet& info, const SeatModels& models) {
  const int P = int(cfg.plans.size());
  PlanReport local;
  PlanReport& rep = cfg.planReport ? *cfg.planReport : local;
  rep = PlanReport{};
  rep.value.assign(P, -1e300);
  rep.visits.assign(P, 0);
  rep.move.assign(P, Move{});
  std::vector<RootStat> roots;
  std::vector<RootStat> chosenRoots;
  int chosen = 0;
  for (int p = 0; p < P; p++) {
    StrategistConfig c = cfg;
    c.plans.clear();
    c.planReport = nullptr;
    c.self = cfg.plans[p];
    if (cfg.planIters > 0) c.iterations = cfg.planIters;
    if (p < int(cfg.planNets.size()) && cfg.planNets[p]) c.net = cfg.planNets[p];
    else if (p > 0 && cfg.planRollout) c.net = nullptr;
    c.root = &roots;
    roots.clear();
    Move m = strategistTree(st, me, c, info, models);
    int bestV = -1;
    for (const RootStat& r : roots)
      if (r.visits > bestV) {
        bestV = r.visits;
        rep.value[p] = r.value;
        rep.visits[p] = r.visits;
      }
    rep.move[p] = m;
    if (roots.size() <= 1 && p == 0) {  // one move: no plan can change it
      if (cfg.root) *cfg.root = roots;
      return m;
    }
    // A later plan must clear plan 0 by the margin, then beat the best so far.
    bool take = p == 0 || (rep.value[p] > rep.value[0] + cfg.planMargin &&
                           (chosen == 0 || rep.value[p] > rep.value[chosen]));
    if (take) {
      chosen = p;
      chosenRoots = roots;
    }
  }
  rep.chosen = chosen;
  if (cfg.root) *cfg.root = chosenRoots;
  return rep.move[chosen];
}

// Leaders / Cities / Armada: the root candidates are ranked on a world sampled
// from what the seat knows, never on the true table (a ranking projects plays,
// and an expansion play can draw from the Island decks or the Leader box, or
// read the hidden draw of the mid-game RNG). Every candidate is legal at the true
// table too: it reads only public facts and the seat's own cards, which every
// world keeps (a pick from the pile happens only while the seat sees the pile).
static GameState rankingWorld(const GameState& st, const InfoSet& info, const StrategistConfig& cfg) {
  Rng rng(cfg.seed ^ 0x52414E4Bu ^ (uint32_t(st.age) * 0x9E3779B9u) ^ (uint32_t(st.turn) * 0x85EBCA6Bu));
  return sampleWorld(st, info, rng);
}

static Move strategistTree(const GameState& stTrue, int me, const StrategistConfig& cfg,
                           const InfoSet& info, const SeatModels& models) {
  GameState ranked;
  if (stTrue.xflags) ranked = rankingWorld(stTrue, info, cfg);
  const GameState& st = stTrue.xflags ? ranked : stTrue;
  std::vector<Move> rootCands;
  if (cfg.netCands && cfg.policy && st.phase == Phase::Selecting)
    topUsesPolicy(st, me, cfg.candidates, *cfg.policy, rootCands);
  else if (cfg.netCands && cfg.net)
    topUsesNet(st, me, cfg.candidates, *cfg.net, rootCands);
  else
    topUses(st, me, cfg.candidates, rootCands, cfg.self);
  if (st.xflags && cfg.xPolicy) addXPolicyCands(st, me, cfg.xPolicyCands, *cfg.xPolicy, rootCands);
  if (rootCands.size() <= 1) return rootCands.empty() ? Move{} : rootCands[0];
  // `roots` independent trees, summed at the root. Tree 0 uses exactly the
  // seeds a single tree always used, so roots=1 is the old search bit for bit.
  const int R = std::max(1, cfg.roots);
  std::vector<int> visits(rootCands.size(), 0);
  std::vector<double> wsum(rootCands.size(), 0.0);
  std::vector<uint32_t> keys(rootCands.size());
  std::vector<char> hasEdge(rootCands.size(), 0);
  for (size_t k = 0; k < rootCands.size(); k++) keys[k] = useKey(st, me, rootCands[k]);
  for (int r = 0; r < R; r++) {
    const uint32_t salt = uint32_t(r) * 0x6A09E667u;
    Search search(cfg, me);
    Rng rng(cfg.seed ^ salt ^ (uint32_t(st.age) * 0x9E3779B9u) ^ (uint32_t(st.turn) * 0x85EBCA6Bu) ^
            (uint32_t(me) * 0xC2B2AE35u));
    // A fixed set of worlds per decision, cycled: sampling one (with inference)
    // costs far more than a pass through the tree.
    std::vector<GameState> worlds;
    int W = std::max(1, std::min(cfg.worlds, cfg.iterations));
    worlds.reserve(W);
    for (int k = 0; k < W; k++) worlds.push_back(worldFor(stTrue, info, rng, cfg.peek));
    Rng modelRng(cfg.seed ^ salt ^ 0x0DE15u ^ uint32_t(st.turn));
    for (int it = 0; it < cfg.iterations; it++) {
      drawModels(models, st.n, modelRng);  // who the others are, this pass
      search.iterate(worlds[it % W], rootCands);
    }
    drawModels(SeatModels{}, st.n, modelRng);
    const TNode& root = search.nodes[0];
    for (size_t k = 0; k < rootCands.size(); k++)
      for (const Edge& e : root.edges)
        if (e.key == keys[k]) {
          hasEdge[k] = 1;
          visits[k] += e.n;
          wsum[k] += e.w;
        }
  }
  // Most visited root move (its key maps back to the true state's move).
  int bestN = -1;
  Move best = rootCands[0];
  if (cfg.root) cfg.root->clear();
  for (size_t k = 0; k < rootCands.size(); k++) {
    if (!hasEdge[k]) continue;
    if (cfg.root) cfg.root->push_back({rootCands[k], visits[k], visits[k] ? wsum[k] / visits[k] : 0.0});
    if (visits[k] > bestN) {
      bestN = visits[k];
      best = rootCands[k];
    }
  }
  return best;
}

// Leaders / Cities / Armada: what the search can't read there is switched off —
// the value / policy nets (base features), the exact endgame (base hand walk) —
// and the iterations scaled by cfg.xIterScale. Base games: cfg untouched.
static StrategistConfig expansionConfig(const StrategistConfig& cfg) {
  StrategistConfig c = cfg;
  c.net = nullptr;
  c.netHybrid = false;
  c.policy = nullptr;
  c.puct = false;
  c.netCands = false;
  c.rolloutPolicy = nullptr;
  c.endgameTurns = 0;
  c.plans.clear();
  if (c.oppModel >= 1) c.oppModel = 0;
  if (cfg.xIterations > 0) c.iterations = cfg.xIterations;
  if (cfg.xWorlds > 0) c.worlds = cfg.xWorlds;
  return c;
}

Move strategistMove(const GameState& st, int me, const StrategistConfig& cfgIn, const History& history) {
  StrategistConfig xcfg;
  if (st.xflags) xcfg = expansionConfig(cfgIn);
  const StrategistConfig& cfg = st.xflags ? xcfg : cfgIn;
  tlFastFromAge = cfg.fastLater ? st.age + 1 : 99;
  tlFastLevel = cfg.fastLevel;
  InfoSet info = buildInfoSet(st, history, me);
  info.age.tries = cfg.inferTries;
  info.age.repairs = cfg.inferRepairs;
  info.age.mcmc = cfg.inferMcmc;
  tlNet = cfg.net;
  tlNetOpp = cfg.oppModel == 2 && cfg.net;
  tlPolicyOpp = cfg.oppModel == 3 ? cfg.policy : nullptr;
  for (int i = 0; i < MAX_N; i++) tlKnownArch[i] = i < st.n && history.architect[i];
  setOppWeights(cfg.oppWeights);
  tlRollPol = cfg.rolloutPolicy;
  tlRollMe = cfg.rolloutPolicyMe;
  tlRollOpp = cfg.rolloutPolicyOpp;
  tlXPol = st.xflags ? cfg.xPolicy : nullptr;
  tlXMe = cfg.xPolicyMe;
  tlXOpp = cfg.xPolicyOpp;
  tlXOppTau = cfg.xOppTau;
  tlXOppMason = cfg.xOppMason;
  tlXRng = Rng(cfg.seed ^ 0x7A0Fu);
  tlXAdapt = st.xflags && cfg.xPolicy && cfg.xPolicyOpp ? cfg.xAdapt : 0;
  tlXAlt = &cfg.xAltNets;
  if (tlXAdapt == 3 && cfg.xAltNets.empty()) tlXAdapt = 2;
  if (tlXAdapt) adaptWeights(st, me, history, *cfg.xPolicy, cfg.xAdaptPrior, tlXW);
  SeatModels models = seatModels(st, me, history, cfg.oppModel == 1);
  tlModelRng = Rng(cfg.seed ^ 0x5717u);
  drawModels(SeatModels{}, st.n, tlModelRng);  // Architect everywhere until a world draws
  if (cfg.endgameTurns > 0) {
    Rng erng(cfg.seed ^ 0xE5D6A3u);
    GameState world;
    if (exactEndgameWorld(st, me, info, cfg.endgameTurns, erng, world)) {
      Endgame eg{me, 0, cfg.endgameNodes};
      Move best;
      EndScore s = eg.solve(world, &best);
      if (!eg.aborted && s.win >= 0) {
        if (cfg.root) {
          cfg.root->clear();
          cfg.root->push_back({best, int(eg.nodes), double(s.win) + 0.001 * s.margin, RootSource::Endgame});
        }
        return best;
      }
    }
  }
  if (cfg.iterations > 0 && !cfg.plans.empty()) return strategistPlans(st, me, cfg, info, models);
  if (cfg.iterations > 0) return strategistTree(st, me, cfg, info, models);
  MoveBuffer legal;
  static thread_local double values[MAX_MOVES];
  GameState rankedW;
  if (st.xflags) rankedW = rankingWorld(st, info, cfg);
  const GameState& rankSt = st.xflags ? rankedW : st;
  int archBest = architectRank(rankSt, me, legal, values, forGame(st, cfg.self ? *cfg.self : ARCHITECT_WEIGHTS));
  if (legal.count <= 1) return legal.moves[0];

  // Candidates: Architect's ranking, one payment per card use, best first.
  std::vector<int> order(legal.count);
  for (int i = 0; i < legal.count; i++) order[i] = i;
  std::stable_sort(order.begin(), order.end(), [&](int a, int b) { return values[a] > values[b]; });
  std::vector<Move> cands;
  for (int idx : order) {
    const Move& m = legal.moves[idx];
    bool dup = false;
    for (const Move& c : cands)
      if (sameUse(rankSt, me, c, m)) dup = true;
    if (dup) continue;
    cands.push_back(m);
    if (int(cands.size()) >= cfg.candidates) break;
  }
  (void)archBest;
  if (cands.size() == 1) return cands[0];

  const int K = int(cands.size());
  std::vector<double> total(K, 0.0);
  Rng rng(cfg.seed ^ (uint32_t(st.age) * 0x9E3779B9u) ^ (uint32_t(st.turn) * 0x85EBCA6Bu) ^
          (uint32_t(me) * 0xC2B2AE35u));
  for (int w = 0; w < cfg.worlds; w++) {
    GameState world = worldFor(st, info, rng, cfg.peek);
    drawModels(models, st.n, rng);
    if (world.phase == Phase::Selecting) {
      // The others' picks this turn don't depend on mine: work them out once.
      Move picks[MAX_N];
      for (int i = 0; i < world.n; i++)
        if (i != me) picks[i] = oppMove(world, i, me, cfg.self);
      for (int k = 0; k < K; k++) {
        GameState g = world;
        for (int i = 0; i < g.n; i++) {
          g.selections[i] = i == me ? cands[k] : picks[i];
          g.hasSelection[i] = true;
        }
        g.phase = Phase::Revealing;
        applyReveal(g);
        playOut(g, me, cfg.self);
        total[k] += reward(g, me, cfg.marginWeight);
      }
    } else {
      for (int k = 0; k < K; k++) {
        GameState g = world;
        applyPendingAction(g, me, cands[k]);
        playOut(g, me, cfg.self);
        total[k] += reward(g, me, cfg.marginWeight);
      }
    }
  }
  int best = 0;
  for (int k = 1; k < K; k++)
    if (total[k] > total[best]) best = k;
  drawModels(SeatModels{}, st.n, rng);
  if (cfg.root) {
    cfg.root->clear();
    for (int k = 0; k < K; k++) cfg.root->push_back({cands[k], cfg.worlds, total[k] / cfg.worlds, RootSource::Flat});
  }
  return cands[best];
}

ArchitectWeights rolloutWeightsAt(int seat, int me, const ArchitectWeights* self, int age, bool fastLater,
                                  int fastLevel, int searchAge) {
  int saveFrom = tlFastFromAge, saveLevel = tlFastLevel;
  tlFastFromAge = fastLater ? searchAge + 1 : 99;
  tlFastLevel = fastLevel;
  ArchitectWeights w = weightsOf(seat, me, self, age);
  tlFastFromAge = saveFrom;
  tlFastLevel = saveLevel;
  return w;
}

double rolloutReward(const GameState& st, int me, const StrategistConfig& cfg, int searchAge, double* win,
                     int* margin) {
  // The search's thread-local rollout settings, as strategistMove sets them for
  // seats known to be Architect; saved and restored so a caller inside a search
  // is unaffected.
  int saveFrom = tlFastFromAge, saveLevel = tlFastLevel;
  bool saveNetOpp = tlNetOpp;
  const PolicyNet* savePol = tlPolicyOpp;
  const ArchitectWeights* saveOppW = tlOppW;
  const PolicyNet* saveRollPol = tlRollPol;
  const XPolicyNet* saveXPol = tlXPol;
  tlOppW = nullptr;
  tlRollPol = nullptr;
  tlXPol = nullptr;
  uint8_t saveModel[MAX_N];
  bool saveKnown[MAX_N];
  std::memcpy(saveModel, tlModel, sizeof saveModel);
  std::memcpy(saveKnown, tlKnownArch, sizeof saveKnown);
  tlFastFromAge = cfg.fastLater ? searchAge + 1 : 99;
  tlFastLevel = cfg.fastLevel;
  tlNetOpp = false;
  tlPolicyOpp = nullptr;
  for (int i = 0; i < MAX_N; i++) tlModel[i] = 0, tlKnownArch[i] = true;
  GameState g = st;
  playOut(g, me, cfg.self);
  GameResult res = scoreFinal(g);
  int best = -1000;
  for (int i = 0; i < g.n; i++)
    if (i != me) best = std::max(best, res.totals[i]);
  if (win) *win = res.winner == me ? 1.0 : 0.0;
  if (margin) *margin = res.totals[me] - best;
  double r = reward(g, me, cfg.marginWeight);
  tlFastFromAge = saveFrom;
  tlFastLevel = saveLevel;
  tlNetOpp = saveNetOpp;
  tlXPol = saveXPol;
  tlPolicyOpp = savePol;
  tlOppW = saveOppW;
  tlRollPol = saveRollPol;
  std::memcpy(tlModel, saveModel, sizeof saveModel);
  std::memcpy(tlKnownArch, saveKnown, sizeof saveKnown);
  return r;
}

void searchCandidates(const GameState& st, int me, int k, std::vector<Move>& out) {
  topUses(st, me, k, out, nullptr);
}

// Log-multipliers of Architect's defaults, tuned per table size with `sw7 tune`
// (sep-CMA-ES: this seat against n-1 default Architects, paired seeds).
static const double SELF_TUNED[MAX_N + 1][ARCHITECT_TUNABLES] = {};
static bool SELF_HAS[MAX_N + 1] = {};

const ArchitectWeights* strategistSelfWeights(int n) {
  struct Table {
    ArchitectWeights w[MAX_N + 1];
    Table() {
      for (int k = 0; k <= MAX_N; k++) w[k] = architectWeightsFromLog(SELF_TUNED[k]);
    }
  };
  static const Table table;  // thread-safe initialisation
  return n >= MIN_N && n <= MAX_N && SELF_HAS[n] ? &table.w[n] : nullptr;
}

std::vector<std::vector<double>> opponentPosterior(const GameState& st, int me, const History& h) {
  SeatModels sm = seatModels(st, me, h, true);
  std::vector<std::vector<double>> out(st.n);
  for (int i = 0; i < st.n; i++) {
    double tot = 0;
    for (int m = 0; m < NUM_MODELS; m++) tot += sm.w[i][m];
    for (int m = 0; m < NUM_MODELS; m++) out[i].push_back(sm.w[i][m] / tot);
  }
  return out;
}

Move opponentModelMove(const GameState& st, int seat, int model, Rng& rng) {
  return modelMove(st, seat, model, rng);
}

Move opponentNetMove(const GameState& st, int seat, const ValueNet& net) { return netPolicyMove(st, seat, net); }

Move opponentPolicyMove(const GameState& st, int seat, const PolicyNet& pol) { return policyMove(st, seat, pol); }

int opponentNetRank(const GameState& st, int seat, const ValueNet& net, MoveBuffer& legal, double* values) {
  return netRank(st, seat, net, legal, values);
}

}  // namespace sw
