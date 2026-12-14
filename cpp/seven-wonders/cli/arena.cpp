// sw7 arena — the benchmark every Strategist change is judged on.
//
// Every setting is a key=value argument (nothing read from the environment), and
// one JSONL file records the run: a config line (all settings, the binary's
// source hash and git state, the command line), one row per game, and a
// summary. Deals come from a named seed set: deal `i` of set "A" at n seats is
// the same everywhere, and its seat and Edifice flag are drawn from the deal's
// own random stream (not from `i`), so two runs on the same set are paired game
// for game and nothing correlates with the index. `bench/compare.py` reads two
// such files and reports the paired difference with its significance.
//
//   sw7 arena n=7 games=256 set=A threads=12 out=runs/x.jsonl [search settings]
//              [opp=arch|noisy|sci|mil|civ|com|bal|strat|tuned|tunedx|rlpol|mix|style|a,b,c] [only=6,13]
//              [trace=runs/x.trace.jsonl] [diag=16] [oppw=arch|tuned] [sides=dealt|choose|me|opp]
//              [rollpol=gen.policy.bin rollwho=all|me|opp]
//              [opp.<key>=value ...]   (Strategist/policy opponents' own settings: iters worlds
//                                       hybrid endgame mw oppmodel puct netcands oppw self net policy)
//
// diag=K (default 16, 0 = off; benchmark-only instrumentation, the search never
// sees it): at every selection turn, K worlds are drawn from the measured seat's
// information set — the same sampler the search uses — and for each other seat the
// move Architect would make in that world is compared with the move the seat
// actually made. Per opponent kind the game row gets "pred": [turns, model, world,
// recall]: `model` = Architect's move in the TRUE state matches (the opponent
// model's own error, hands known), `world` = the share of sampled worlds whose
// prediction matches (inference + model: what the search plays against), `recall`
// = the share of the seat's true hand present in a sampled hand. Against a known
// Architect `model` is 1 and `world` measures inference alone.
#include <deque>
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <map>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "sw/architect.hpp"
#include "sw/tuned.hpp"
#include "sw/engine.hpp"
#include "sw/heuristic.hpp"
#include "sw/infoset.hpp"
#include "sw/rl.hpp"
#include "sw/rng.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/setup.hpp"
#include "sw/sides.hpp"
#include "sw/strategist.hpp"
#include "sw/value.hpp"
#include "sw/wire.hpp"

#ifndef SW7_SRC_HASH
#define SW7_SRC_HASH "unknown"
#endif
#ifndef SW7_GIT_SHA
#define SW7_GIT_SHA "unknown"
#endif
#ifndef SW7_GIT_DIRTY
#define SW7_GIT_DIRTY "unknown"
#endif

namespace sw {
namespace {

// arch: Architect (Strategist knows it, models it exactly); noisy: Architect with
// 15% top-3 noise; sci/mil/civ/com/bal: the style bots (src/heuristic.cpp);
// sciarch: Architect with its science terms tripled; tuned: Architect with the
// weights CMA-ES tuned to beat Architect at this table size; tunedx: the weights
// tuned for ANOTHER table size (3<->5, 4<->6, 7->5) — a competent non-Architect
// opponent no model or training set may ever be fitted to (the held-out cell);
// strat: Strategist.
// netpol: plays the move the value net (net=) rates best for it.
// policy: plays the policy net's (policy=) move.
// rlpol: the self-play policy's greedy move (rl.hpp: one action per card x play/wonder/sell,
// best payment; Architect outside selections) — how `sw7 rlgen` policies are judged.
enum class Opp : uint8_t { Arch, Noisy, Sci, Mil, Civ, Com, Bal, Strat, SciArch, Tuned, NetPol, Policy, TunedX, RlPol };
const char* const OPP_NAMES[] = {"arch", "noisy", "sci", "mil", "civ", "com", "bal", "strat", "sciarch", "tuned",
                                 "netpol", "policy", "tunedx", "rlpol"};
constexpr int NUM_OPP = 14;

// The held-out weight set at table size n: tuned for a different size.
int tunedXSize(int n) { return n == 3 ? 5 : n == 4 ? 6 : n == 5 ? 3 : n == 6 ? 4 : 5; }

bool oppByName(const std::string& s, Opp& out) {
  for (int i = 0; i < NUM_OPP; i++)
    if (s == OPP_NAMES[i]) {
      out = Opp(i);
      return true;
    }
  return false;
}

struct Settings {
  int n = 5, games = 64, threads = 4;
  std::string set = "A", out, trace, opp = "arch", netPath;
  std::vector<int> only;
  bool infer = true;
  StrategistConfig cfg;
  std::vector<Opp> pool;  // opponent kinds a seat is drawn from
  Opp meKind = Opp::Strat;  // who plays the measured seat (me=): Strategist by default
  // Salt for the measured seat's search seed (sseed=): same deals, same settings,
  // different search luck. 0 = the seed every earlier run used.
  uint32_t sseed = 0;
  // Prediction diagnostic: worlds sampled per selection turn (0 = off).
  int diag = 16;
  // Self-plans (architect.hpp namedPlan): `self=` one plan for every decision,
  // `plans=a,b,..` the portfolio (strategist.hpp plans); names as given.
  std::string selfName, plansSpec, planNetsSpec;
  // Wonder sides (sides.hpp): 0 = every seat keeps the dealt side (every run before
  // 2026-12-12); 1 = every seat chooses before the game — Architect-family seats by
  // the side table, a Strategist seat by its Monte Carlo pick (`sideworlds` deals,
  // one thread, no time box: reproducible), other bots keep the dealt side.
  // 2 (sides=me) = only the measured seat chooses; the others keep the dealt side.
  // 3 (sides=opp) = every seat but the measured one chooses; the measured seat
  // keeps the dealt side (isolates what the opponents' choice costs it).
  int sides = 0;
  int sideWorlds = 256;
  // oppw=tuned: unknown seats are modelled with the tuned weights (strategist.hpp oppWeights).
  std::string oppwName;
  // rollpol=FILE rollwho=all|me|opp: the rollouts' selections by a self-play policy (strategist.hpp).
  std::string rollPolPath, rollWho = "all";
  // Strategist opponents' own settings (opp.<key>=value; default: the measured
  // seat's). Lets a candidate play against N-1 copies of the previous best.
  bool oppCfgSet = false;
  StrategistConfig oppCfg;
  std::string oppSpec;
  // Leaf calibration (leafcal=K, needs trace=): at each of my Age I-II selections,
  // every root candidate is played on the TRUE table, the Age finished with every
  // seat as Architect (the hybrid leaf's own continuation), and at that Age
  // boundary the net's value is written beside the real outcome (one deterministic
  // all-Architect play-out) and K noisy-Architect play-outs (the net's training target).
  int leafcal = 0;
};

uint32_t fnv(const std::string& s) {
  uint32_t h = 2166136261u;
  for (char c : s) h = (h ^ uint8_t(c)) * 16777619u;
  return h;
}

struct Deal {
  uint32_t seed;
  int seat;
  bool edifice;
  Opp opp[MAX_N];
};

// Deal `index` of a seed set: seed, the seat Strategist takes, Edifice, and each
// other seat's opponent kind — all from the deal's own random stream.
Deal dealFor(const Settings& s, int index) {
  // "legacy<seed0>": the old `sw7 duel` deals (seat = index mod n, Edifice on odd
  // deals), to replay games from the 2026-12-02 logs.
  if (s.set.rfind("legacy", 0) == 0) {
    Deal d;
    uint32_t seed0 = uint32_t(std::strtoul(s.set.c_str() + 6, nullptr, 10));
    d.seed = seed0 + uint32_t(index) * 2654435761u;
    d.seat = index % s.n;
    d.edifice = index % 2 == 1;
    Rng rng(d.seed ^ 0x0FFu);
    for (int i = 0; i < MAX_N; i++) d.opp[i] = s.pool[rng.below(int(s.pool.size()))];
    return d;
  }
  Rng rng(fnv(s.set) ^ (uint32_t(index) * 2654435761u) ^ (uint32_t(s.n) * 0x9E3779B9u));
  for (int k = 0; k < 4; k++) rng.next();
  Deal d;
  d.seed = uint32_t(rng.next() * 4294967296.0);
  d.seat = rng.below(s.n);
  d.edifice = rng.next() < 0.5;
  for (int i = 0; i < MAX_N; i++) d.opp[i] = s.pool[rng.below(int(s.pool.size()))];
  return d;
}

std::string canonStr(const Move& m, const GameState& st, int seat) {
  int c[5];
  canonOf(m, st, seat, c);
  char buf[64];
  std::snprintf(buf, sizeof buf, "[%d,%d,%d,%d,%d]", c[0], c[1], c[2], c[3], c[4]);
  return buf;
}

// Architect, but with probability 0.15 one of its top three card uses instead.
Move noisyArchitect(const GameState& st, int seat, Rng& rng) {
  MoveBuffer legal;
  static thread_local double values[MAX_MOVES];
  int best = architectRank(st, seat, legal, values);
  if (legal.count <= 1 || rng.next() >= 0.15) return legal.moves[best < 0 ? 0 : best];
  int order[MAX_MOVES];
  for (int i = 0; i < legal.count; i++) order[i] = i;
  std::sort(order, order + legal.count, [&](int a, int b) { return values[a] > values[b]; });
  return legal.moves[order[rng.below(std::min(3, legal.count))]];
}

struct GameRow {
  std::string json, line;
  bool win = false;
};

GameRow playDeal(const Settings& s, int index, FILE* traceFile, std::mutex& traceMu) {
  Deal d = dealFor(s, index);
  const int n = s.n, me = d.seat;
  GameState st = createInitialState(d.seed, SideMode::Random, d.edifice, n);
  std::string dealtSides, chosenSides;
  double sideDelta = 0;
  for (int i = 0; i < n; i++) dealtSides += st.players[i].side ? 'B' : 'A';
  if (s.sides != 0) {
    const GameState pub = st;  // picks are simultaneous: all from the dealt setup
    for (int i = 0; i < n; i++) {
      if (s.sides == 2 && i != me) continue;  // sides=me: only the measured seat chooses
      if (s.sides == 3 && i == me) continue;  // sides=opp: everyone but the measured seat
      Opp kind = i == me ? s.meKind : d.opp[i];
      int side = pub.players[i].side;
      if (kind == Opp::Strat) {
        SideConfig sc;
        sc.maxWorlds = sc.minWorlds = s.sideWorlds;
        sc.budgetMs = 1e18;
        sc.threads = 1;
        sc.marginWeight = s.cfg.marginWeight;
        sc.seed = d.seed ^ 0x51DEu ^ (uint32_t(i + 1) * 0x9E3779B9u) ^ (s.sseed * 0x85EBCA6Bu);
        sc.self = i == me ? s.cfg.self : nullptr;
        SideChoice c = chooseSide(pub, i, sc);
        side = c.side;
        if (i == me) sideDelta = c.delta;
      } else if (kind == Opp::Arch || kind == Opp::Noisy || kind == Opp::SciArch || kind == Opp::Tuned ||
                 kind == Opp::TunedX || kind == Opp::RlPol || kind == Opp::Policy) {
        // The policy players have no side model of their own: they pick by Architect's side table,
        // as a production port would.
        side = architectSide(pub, i);
      }
      st.players[i].side = uint8_t(side);
    }
  }
  for (int i = 0; i < n; i++) chosenSides += st.players[i].side ? 'B' : 'A';
  History hist;
  for (int i = 0; i < n; i++) hist.architect[i] = s.infer && i != me && d.opp[i] == Opp::Arch;
  Rng rng(d.seed ^ 0x5EEDu);
  StrategistConfig cfg = s.cfg;
  cfg.seed = d.seed ^ 0xA5A5A5A5u ^ (s.sseed * 0x9E3779B9u);
  std::vector<RootStat> root;
  cfg.root = &root;  // every decision's root statistics feed the game record
  PlanReport planRep;
  if (!cfg.plans.empty()) cfg.planReport = &planRep;
  std::vector<int> planPicks(cfg.plans.size(), 0);
  int offArch = 0;  // my decisions that aren't Architect's own move (action + card)
  StrategistConfig oppCfg = s.oppCfgSet ? s.oppCfg : s.cfg;  // a Strategist opponent: no trace
  oppCfg.root = nullptr;
  oppCfg.planReport = nullptr;

  int decisions = 0;
  double msTotal = 0, msMax = 0;
  std::vector<int> msEach;  // every measured decision, for latency percentiles
  // Decision noise (tree searches only): the most visited move's share of the
  // visits, the reward gap to the runner-up (by visits), and whether that gap
  // is within 2 standard errors (rewards ~ win/loss, se = sqrt(v(1-v)/visits)).
  int treeDecisions = 0, closeDecisions = 0;
  double shareSum = 0, gapSum = 0;
  InferStats before = inferStats;
  std::string traceBuf;

  auto playAs = [&](Opp kind, int seat) -> Move {
    switch (kind) {
      case Opp::Arch: return architectMove(st, seat);
      case Opp::Noisy: return noisyArchitect(st, seat, rng);
      case Opp::Sci: return heuristicMove(st, seat, Style::Science, rng);
      case Opp::Mil: return heuristicMove(st, seat, Style::Military, rng);
      case Opp::Civ: return heuristicMove(st, seat, Style::Civilian, rng);
      case Opp::Com: return heuristicMove(st, seat, Style::Commercial, rng);
      case Opp::Bal: return heuristicMove(st, seat, Style::Balanced, rng);
      case Opp::SciArch: return architectMove(st, seat, scienceArchitectWeights());
      case Opp::Tuned: return architectMove(st, seat, tunedWeights(n));
      case Opp::TunedX: return architectMove(st, seat, tunedWeights(tunedXSize(n)));
      // The measured seat plays its own net/policy; opponents opp.net/opp.policy when given.
      case Opp::NetPol:
        return opponentNetMove(st, seat, seat != me && oppCfg.net ? *oppCfg.net : *s.cfg.net);
      case Opp::Policy:
        return opponentPolicyMove(st, seat, seat != me && oppCfg.policy ? *oppCfg.policy : *s.cfg.policy);
      case Opp::RlPol:
        return rlPolicyMove(st, seat, seat != me && oppCfg.policy ? *oppCfg.policy : *s.cfg.policy, 0.0, nullptr);
      case Opp::Strat: {
        StrategistConfig c = oppCfg;
        c.seed = d.seed ^ (0x1234567u * uint32_t(seat + 1));
        return strategistMove(st, seat, c, hist);
      }
    }
    return architectMove(st, seat);
  };

  auto decide = [&](int seat) -> Move {
    if (seat == me) {
      auto t0 = std::chrono::steady_clock::now();
      root.clear();
      Move m = s.meKind == Opp::Strat ? strategistMove(st, seat, cfg, hist) : playAs(s.meKind, seat);
      double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
      decisions++;
      msTotal += ms;
      msMax = std::max(msMax, ms);
      msEach.push_back(int(ms + 0.5));
      if (s.meKind == Opp::Strat) {
        int cm[5], ca[5];
        canonOf(m, st, seat, cm);
        canonOf(architectMove(st, seat), st, seat, ca);
        offArch += cm[0] != ca[0] || cm[1] != ca[1];
        if (cfg.planReport && planRep.chosen >= 0) planPicks[planRep.chosen]++;
      }
      if (s.meKind == Opp::Strat && root.size() >= 2 && root[0].source == RootSource::Tree) {
        int a = -1, b = -1;
        long total = 0;
        for (int k = 0; k < int(root.size()); k++) {
          total += root[k].visits;
          if (a < 0 || root[k].visits > root[a].visits) b = a, a = k;
          else if (b < 0 || root[k].visits > root[b].visits) b = k;
        }
        if (total > 0 && root[b].visits > 0) {
          auto se = [](const RootStat& r) {
            double v = std::clamp(r.value, 0.0, 1.0);
            return std::sqrt(std::max(v * (1 - v), 1e-4) / r.visits);
          };
          double gap = root[a].value - root[b].value;
          treeDecisions++;
          shareSum += double(root[a].visits) / double(total);
          gapSum += gap;
          if (std::fabs(gap) < 2 * std::sqrt(se(root[a]) * se(root[a]) + se(root[b]) * se(root[b]))) closeDecisions++;
        }
      }
      if (traceFile) {
        char head[160];
        std::snprintf(head, sizeof head,
                      "{\"type\":\"decision\",\"set\":\"%s\",\"n\":%d,\"index\":%d,\"age\":%d,\"turn\":%d,"
                      "\"pending\":%s,\"ms\":%.1f,",
                      s.set.c_str(), n, index, st.age, st.turn, st.phase == Phase::Pending ? "true" : "false", ms);
        std::string row = head;
        row += "\"chosen\":" + canonStr(m, st, seat) + ",\"architect\":" + canonStr(architectMove(st, seat), st, seat);
        row += ",\"hand\":[";
        for (int k = 0; k < st.handCount[seat]; k++) row += (k ? "," : "") + std::to_string(st.hands[seat][k]);
        row += "],\"root\":[";
        for (size_t k = 0; k < root.size(); k++) {
          char b[96];
          std::snprintf(b, sizeof b, "%s{\"move\":%s,\"visits\":%d,\"value\":%.4f}", k ? "," : "",
                        canonStr(root[k].move, st, seat).c_str(), root[k].visits, root[k].value);
          row += b;
        }
        row += "]";
        if (cfg.planReport && planRep.chosen >= 0) {
          row += ",\"plan\":" + std::to_string(planRep.chosen) + ",\"plan_values\":[";
          for (size_t k = 0; k < planRep.value.size(); k++) {
            char b[32];
            std::snprintf(b, sizeof b, "%s%.4f", k ? "," : "", planRep.value[k]);
            row += b;
          }
          row += "]";
        }
        row += "}\n";
        traceBuf += row;
      }
      if (traceFile && s.leafcal > 0 && s.cfg.net && st.phase == Phase::Selecting && st.age < 3 &&
          root.size() >= 2) {
        Rng lrng(d.seed ^ 0x1EAFCA1u ^ uint32_t(st.age * 16 + st.turn));
        auto finishArch = [&](GameState& g, int age) {
          while (!isGameOver(g) && g.age == age) {
            if (g.phase == Phase::Selecting) {
              Move p[MAX_N];
              for (int i = 0; i < n; i++) p[i] = architectMove(g, i);
              for (int i = 0; i < n; i++) applySelection(g, i, p[i]);
              applyReveal(g);
            } else if (g.phase == Phase::Revealing) {
              applyReveal(g);
            } else {
              int ap = activePlayer(g);
              applyPendingAction(g, ap, architectMove(g, ap));
            }
          }
        };
        auto outcome = [&](const GameState& g, double& win, double& mar) {
          GameResult res = scoreFinal(g);
          int bo = -1000;
          for (int i = 0; i < n; i++)
            if (i != me) bo = std::max(bo, res.totals[i]);
          win = res.winner == me;
          mar = res.totals[me] - bo;
        };
        int am[5];
        canonOf(architectMove(st, seat), st, seat, am);
        for (size_t k = 0; k < root.size(); k++) {
          GameState g = st;
          Move p[MAX_N];
          for (int i = 0; i < n; i++) p[i] = i == me ? root[k].move : architectMove(g, i);
          for (int i = 0; i < n; i++) applySelection(g, i, p[i]);
          applyReveal(g);
          finishArch(g, st.age);
          if (isGameOver(g)) continue;
          double net = netValue(*s.cfg.net, g, me);
          GameState e = g;
          finishArch(e, 99);
          double ew, em;
          outcome(e, ew, em);
          double nw = 0, nm = 0;
          for (int t = 0; t < s.leafcal; t++) {
            GameState q = g;
            while (!isGameOver(q)) {
              if (q.phase == Phase::Selecting) {
                Move pp[MAX_N];
                for (int i = 0; i < n; i++) pp[i] = noisyArchitect(q, i, lrng);
                for (int i = 0; i < n; i++) applySelection(q, i, pp[i]);
                applyReveal(q);
              } else if (q.phase == Phase::Revealing) {
                applyReveal(q);
              } else {
                int ap = activePlayer(q);
                applyPendingAction(q, ap, noisyArchitect(q, ap, lrng));
              }
            }
            double w, mm;
            outcome(q, w, mm);
            nw += w;
            nm += mm;
          }
          int cc[5];
          canonOf(root[k].move, st, seat, cc);
          char b[400];
          std::snprintf(b, sizeof b,
                        "{\"type\":\"leaf\",\"n\":%d,\"index\":%d,\"edifice\":%s,\"age\":%d,\"turn\":%d,"
                        "\"move\":[%d,%d,%d,%d,%d],\"chosen\":%s,\"arch\":%s,\"visits\":%d,\"value\":%.4f,"
                        "\"net\":%.4f,\"exact_win\":%.0f,\"exact_margin\":%.0f,\"noisy_win\":%.4f,"
                        "\"noisy_margin\":%.3f}\n",
                        n, index, d.edifice ? "true" : "false", st.age, st.turn, cc[0], cc[1], cc[2], cc[3], cc[4],
                        root[k].move == m ? "true" : "false",
                        (cc[0] == am[0] && cc[1] == am[1]) ? "true" : "false", root[k].visits, root[k].value, net,
                        ew, em, nw / s.leafcal, nm / s.leafcal);
          traceBuf += b;
        }
      }
      return m;
    }
    return playAs(d.opp[seat], seat);
  };

  // Prediction diagnostic (diag=K): see the header. Its own random stream, and the
  // inference counters are restored, so the search and the game are untouched.
  struct PredAgg {
    int turns = 0;
    double model = 0, world = 0, recall = 0;
  };
  PredAgg pred[NUM_OPP];
  Rng diagRng(d.seed ^ 0xD1A60000u);
  auto sameUse = [](const Move& a, const GameState& sa, const Move& b, const GameState& sb, int seat) {
    int ca[5], cb[5];
    canonOf(a, sa, seat, ca);
    canonOf(b, sb, seat, cb);
    return ca[0] == cb[0] && ca[1] == cb[1];  // same action with the same card type
  };
  auto diagnose = [&](const Move* picks) {
    const InferStats keep = inferStats;
    InfoSet info = buildInfoSet(st, hist, me);
    info.age.tries = s.cfg.inferTries;  // the search's own sampler settings
    info.age.repairs = s.cfg.inferRepairs;
    info.age.mcmc = s.cfg.inferMcmc;
    std::vector<GameState> worlds;
    worlds.reserve(s.diag);
    for (int k = 0; k < s.diag; k++) worlds.push_back(sampleWorld(st, info, diagRng));
    for (int i = 0; i < n; i++) {
      if (i == me) continue;
      PredAgg& a = pred[int(d.opp[i])];
      a.turns++;
      a.model += sameUse(architectMove(st, i), st, picks[i], st, i) ? 1.0 : 0.0;
      int hits = 0;
      double rec = 0;
      for (const GameState& w : worlds) {
        hits += sameUse(architectMove(w, i), w, picks[i], st, i);
        bool used[MAX_HAND] = {};
        int found = 0;
        for (int c = 0; c < w.handCount[i]; c++)
          for (int t = 0; t < st.handCount[i]; t++)
            if (!used[t] && st.hands[i][t] == w.hands[i][c]) {
              used[t] = true;
              found++;
              break;
            }
        rec += st.handCount[i] ? double(found) / st.handCount[i] : 1.0;
      }
      a.world += double(hits) / std::max<size_t>(1, worlds.size());
      a.recall += rec / std::max<size_t>(1, worlds.size());
    }
    inferStats = keep;
  };

  while (!isGameOver(st)) {
    if (st.phase == Phase::Selecting) {
      Move picks[MAX_N];
      for (int i = 0; i < n; i++) picks[i] = decide(i);  // simultaneous: all on the same table
      if (s.diag > 0) diagnose(picks);
      for (int i = 0; i < n; i++) applySelection(st, i, picks[i]);
      recordReveal(hist, st);
      applyReveal(st);
    } else {
      int ap = activePlayer(st);
      Move m = decide(ap);
      recordPending(hist, st, ap, m);
      applyPendingAction(st, ap, m);
    }
  }
  GameResult r = scoreFinal(st);
  int best = -1000;
  for (int i = 0; i < n; i++)
    if (i != me) best = std::max(best, r.totals[i]);
  GameRow row;
  row.win = r.winner == me;
  std::string opps = "[", scores = "[";
  for (int i = 0; i < n; i++) {
    opps += std::string(i ? "," : "") + "\"" + (i == me ? "me" : OPP_NAMES[int(d.opp[i])]) + "\"";
    scores += (i ? "," : "") + std::to_string(r.totals[i]);
  }
  opps += "]";
  scores += "]";
  char buf[900];
  std::snprintf(buf, sizeof buf,
                "{\"type\":\"game\",\"set\":\"%s\",\"n\":%d,\"index\":%d,\"seed\":%u,\"seat\":%d,\"edifice\":%s,"
                "\"opponents\":%s,\"scores\":%s,\"me\":%d,\"best_other\":%d,\"margin\":%d,\"win\":%s,"
                "\"decisions\":%d,\"ms_total\":%.0f,\"ms_max\":%.0f,\"infer_fit\":%ld,\"infer_relaxed\":%ld,"
                "\"tree_decisions\":%d,\"close_decisions\":%d,\"top_share\":%.4f,\"top_gap\":%.5f}\n",
                s.set.c_str(), n, index, d.seed, me, d.edifice ? "true" : "false", opps.c_str(), scores.c_str(),
                r.totals[me], best, r.totals[me] - best, row.win ? "true" : "false", decisions, msTotal, msMax,
                inferStats.strict - before.strict, inferStats.relaxed - before.relaxed, treeDecisions, closeDecisions,
                treeDecisions ? shareSum / treeDecisions : 0.0, treeDecisions ? gapSum / treeDecisions : 0.0);
  row.json = buf;
  // Extra fields, spliced in before the closing brace: per-decision ms and the
  // prediction diagnostic per opponent kind ([turns, model, world, recall] means).
  // Every seat's score by category: [military, coins, wonder, civilian, commercial,
  // guilds, science, edifice] (scoring.hpp ScoreBreakdown), same seat order as "scores".
  std::string more = ",\"off_arch\":" + std::to_string(offArch);
  more += ",\"dealt_sides\":\"" + dealtSides + "\",\"sides\":\"" + chosenSides + "\"";
  if (s.sides != 0) {
    char sd[48];
    std::snprintf(sd, sizeof sd, ",\"side_delta\":%.5f", sideDelta);
    more += sd;
  }
  if (!planPicks.empty()) {
    more += ",\"plan_picks\":[";
    for (size_t k = 0; k < planPicks.size(); k++) more += (k ? "," : "") + std::to_string(planPicks[k]);
    more += "]";
  }
  more += ",\"parts\":[";
  for (int i = 0; i < n; i++) {
    const ScoreBreakdown& b = r.breakdowns[i];
    char pb[96];
    std::snprintf(pb, sizeof pb, "%s[%d,%d,%d,%d,%d,%d,%d,%d]", i ? "," : "", b.military, b.coins, b.wonder,
                  b.civilian, b.commercial, b.guilds, b.science, b.edifice);
    more += pb;
  }
  more += "],\"ms\":[";
  for (size_t k = 0; k < msEach.size(); k++) more += (k ? "," : "") + std::to_string(msEach[k]);
  more += "]";
  if (s.diag > 0) {
    more += ",\"pred\":{";
    bool first = true;
    for (int k = 0; k < NUM_OPP; k++) {
      const PredAgg& a = pred[k];
      if (!a.turns) continue;
      char pb[128];
      std::snprintf(pb, sizeof pb, "%s\"%s\":[%d,%.4f,%.4f,%.4f]", first ? "" : ",", OPP_NAMES[k], a.turns,
                    a.model / a.turns, a.world / a.turns, a.recall / a.turns);
      more += pb;
      first = false;
    }
    more += "}";
  }
  row.json.insert(row.json.size() - 2, more);  // before "}\n"
  char line[200];
  std::snprintf(line, sizeof line, "deal %3d seat %d ed %d: %s %d vs %d (%+d)  %.1fs/decision max %.1fs", index, me,
                int(d.edifice), row.win ? "WIN " : "LOSS", r.totals[me], best, r.totals[me] - best,
                decisions ? msTotal / decisions / 1000 : 0.0, msMax / 1000);
  row.line = line;
  if (traceFile && !traceBuf.empty()) {
    std::lock_guard<std::mutex> lk(traceMu);
    std::fputs(traceBuf.c_str(), traceFile);
    std::fflush(traceFile);
  }
  return row;
}

std::vector<std::string> splitComma(const std::string& v) {
  std::vector<std::string> out;
  size_t a = 0;
  while (a <= v.size()) {
    size_t b = v.find(',', a);
    if (b == std::string::npos) b = v.size();
    if (b > a) out.push_back(v.substr(a, b - a));
    a = b + 1;
  }
  return out;
}

std::string jsonEscape(const std::string& s) {
  std::string o;
  for (char c : s) {
    if (c == '"' || c == '\\') o += '\\';
    o += c;
  }
  return o;
}

}  // namespace

int arenaMain(int argc, char** argv) {
  Settings s;
  s.cfg.iterations = 3000;
  s.cfg.worlds = 300;
  s.cfg.candidates = 12;
  s.cfg.treeCandidates = 8;
  s.cfg.fastLater = true;
  static ValueNet net;
  static PolicyNet policy;
  std::string policyPath;
  std::string cmdline;
  std::vector<std::pair<std::string, std::string>> oppKeys;
  // Every policy net loaded (role, net): rlhide=1 hides the other hands from all of them; a net that
  // would still read every hand is refused unless allowpeek=1 (a benchmark ceiling, never a strength).
  std::vector<std::pair<std::string, PolicyNet*>> policies;
  bool rlhide = false, allowPeek = false;
  for (int i = 0; i < argc; i++) cmdline += std::string(i ? " " : "") + argv[i];
  for (int i = 2; i < argc; i++) {
    const char* a = argv[i];
    const char* eq = std::strchr(a, '=');
    if (!eq) {
      std::fprintf(stderr, "arena: expected key=value, got '%s'\n", a);
      return 2;
    }
    std::string k(a, eq - a), v(eq + 1);
    double x = std::atof(v.c_str());
    if (k.rfind("opp.", 0) == 0) {
      oppKeys.emplace_back(k.substr(4), v);
      continue;
    }
    if (k == "n") s.n = int(x);
    else if (k == "oppw") s.oppwName = v;
    else if (k == "rollpol") {
      static PolicyNet rollPol;
      if (!rollPol.load(v.c_str())) {
        std::fprintf(stderr, "arena: cannot load rollout policy '%s'\n", v.c_str());
        return 2;
      }
      s.rollPolPath = v;
      s.cfg.rolloutPolicy = &rollPol;
      policies.emplace_back("rollpol", &rollPol);
    } else if (k == "rlhide") {
      rlhide = v == "1";
    } else if (k == "allowpeek") {
      allowPeek = v == "1";
    } else if (k == "rollwho") {
      if (v != "all" && v != "me" && v != "opp") {
        std::fprintf(stderr, "arena: rollwho= takes all, me or opp\n");
        return 2;
      }
      s.rollWho = v;
      s.cfg.rolloutPolicyMe = v != "opp";
      s.cfg.rolloutPolicyOpp = v != "me";
    }
    else if (k == "games") s.games = int(x);
    else if (k == "threads") s.threads = int(x);
    else if (k == "sideworlds") s.sideWorlds = std::max(1, int(x));
    else if (k == "leafcal") s.leafcal = std::max(0, int(x));
    else if (k == "set") s.set = v;
    else if (k == "out") s.out = v;
    else if (k == "trace") s.trace = v;
    else if (k == "opp") s.opp = v;
    else if (k == "me") {
      if (!oppByName(v, s.meKind)) {
        std::fprintf(stderr, "arena: unknown player '%s' for me=\n", v.c_str());
        return 2;
      }
    }
    else if (k == "infer") s.infer = x != 0;
    else if (k == "iters") s.cfg.iterations = int(x);
    else if (k == "roots") s.cfg.roots = std::max(1, int(x));
    else if (k == "sseed") s.sseed = uint32_t(x);
    else if (k == "diag") s.diag = std::max(0, int(x));
    else if (k == "worlds") s.cfg.worlds = int(x);
    else if (k == "cands") s.cfg.candidates = int(x);
    else if (k == "tcands") s.cfg.treeCandidates = int(x);
    else if (k == "explore") s.cfg.explore = x;
    else if (k == "mw") s.cfg.marginWeight = x;
    else if (k == "fast") s.cfg.fastLater = x != 0, s.cfg.fastLevel = std::max(1, int(x));
    else if (k == "hybrid") s.cfg.netHybrid = x != 0;
    else if (k == "obs") s.cfg.branchObs = x != 0;
    else if (k == "peek") s.cfg.peek = int(x);
    else if (k == "endgame") s.cfg.endgameTurns = int(x);
    else if (k == "oppmodel") s.cfg.oppModel = int(x);
    else if (k == "netcands") s.cfg.netCands = x != 0;
    else if (k == "endnodes") s.cfg.endgameNodes = long(x);
    else if (k == "imcmc") s.cfg.inferMcmc = std::max(0, int(x));
    else if (k == "itries") s.cfg.inferTries = std::max(1, int(x));
    else if (k == "irepairs") s.cfg.inferRepairs = std::max(0, int(x));
    else if (k == "sides") {
      if (v == "choose") s.sides = 1;
      else if (v == "me") s.sides = 2;
      else if (v == "opp") s.sides = 3;
      else if (v == "dealt") s.sides = 0;
      else {
        std::fprintf(stderr, "arena: sides= takes dealt, choose, me or opp, not '%s'\n", v.c_str());
        return 2;
      }
    } else if (k == "sidetable") {
      if (!loadSideTable(v)) {
        std::fprintf(stderr, "arena: cannot read side table %s\n", v.c_str());
        return 2;
      }
    } else if (k == "self") {
      s.selfName = v;
      s.cfg.self = v == "tuned" ? &tunedWeights(5) : namedPlan(v);  // "tuned": this size's, set below
      if (!s.cfg.self) {
        std::fprintf(stderr, "arena: unknown plan '%s' for self=\n", v.c_str());
        return 2;
      }
    } else if (k == "plans") {
      s.plansSpec = v;
      s.cfg.plans.clear();
      for (const std::string& name : splitComma(v)) {
        const ArchitectWeights* w = namedPlan(name);
        if (!w) {
          std::fprintf(stderr, "arena: unknown plan '%s' in plans=\n", name.c_str());
          return 2;
        }
        s.cfg.plans.push_back(w);
      }
    } else if (k == "pnets") {
      // One value net per plan, aligned with plans= ("-" = the main net).
      static std::deque<ValueNet> store;
      s.planNetsSpec = v;
      s.cfg.planNets.clear();
      for (const std::string& path : splitComma(v)) {
        if (path == "-") {
          s.cfg.planNets.push_back(nullptr);
          continue;
        }
        store.emplace_back();
        if (!store.back().load(path.c_str())) {
          std::fprintf(stderr, "arena: cannot load plan net '%s'\n", path.c_str());
          return 2;
        }
        s.cfg.planNets.push_back(&store.back());
      }
    }
    else if (k == "piters") s.cfg.planIters = std::max(0, int(x));
    else if (k == "pmargin") s.cfg.planMargin = x;
    else if (k == "prollout") s.cfg.planRollout = x != 0;
    else if (k == "net") {
      if (!net.load(v.c_str())) {
        std::fprintf(stderr, "arena: cannot load value net '%s'\n", v.c_str());
        return 2;
      }
      s.netPath = v;
      s.cfg.net = &net;
    } else if (k == "policy") {
      if (!policy.load(v.c_str())) {
        std::fprintf(stderr, "arena: cannot load policy net '%s'\n", v.c_str());
        return 2;
      }
      policyPath = v;
      s.cfg.policy = &policy;
      policies.emplace_back("policy", &policy);
    } else if (k == "puct") {
      s.cfg.puct = x != 0;
    } else if (k == "only") {
      for (const char* p = v.c_str(); *p;) {
        s.only.push_back(std::atoi(p));
        const char* c = std::strchr(p, ',');
        if (!c) break;
        p = c + 1;
      }
    } else {
      std::fprintf(stderr, "arena: unknown setting '%s'\n", k.c_str());
      return 2;
    }
  }
  if (s.n < MIN_N || s.n > MAX_N || s.out.empty()) {
    std::fprintf(stderr, "arena: need n=3..7 and out=<file.jsonl>\n");
    return 2;
  }
  if (s.selfName == "tuned") s.cfg.self = &tunedWeights(s.n);  // self=tuned: the tuned weights of this size
  if (!s.oppwName.empty()) {
    if (s.oppwName == "tuned") s.cfg.oppWeights = &tunedWeights(s.n);
    else if (s.oppwName != "arch") {
      std::fprintf(stderr, "arena: oppw= takes arch or tuned, not '%s'\n", s.oppwName.c_str());
      return 2;
    }
  }
  // opp.<key>=value: the Strategist opponents' own search (starts from the
  // measured seat's settings; a net/policy given here is loaded separately).
  if (!oppKeys.empty()) {
    static std::deque<ValueNet> oppNets;
    static std::deque<PolicyNet> oppPols;
    s.oppCfgSet = true;
    s.oppCfg = s.cfg;
    s.oppCfg.root = nullptr;
    s.oppCfg.planReport = nullptr;
    for (const auto& [k, v] : oppKeys) {
      double x = std::atof(v.c_str());
      s.oppSpec += (s.oppSpec.empty() ? "" : " ") + k + "=" + v;
      if (k == "iters") s.oppCfg.iterations = int(x);
      else if (k == "worlds") s.oppCfg.worlds = int(x);
      else if (k == "hybrid") s.oppCfg.netHybrid = x != 0;
      else if (k == "endgame") s.oppCfg.endgameTurns = int(x);
      else if (k == "mw") s.oppCfg.marginWeight = x;
      else if (k == "oppmodel") s.oppCfg.oppModel = int(x);
      else if (k == "puct") s.oppCfg.puct = x != 0;
      else if (k == "netcands") s.oppCfg.netCands = x != 0;
      else if (k == "oppw") s.oppCfg.oppWeights = v == "tuned" ? &tunedWeights(s.n) : nullptr;
      else if (k == "self") {
        s.oppCfg.self = v == "none" ? nullptr : namedPlan(v);
        if (v != "none" && !s.oppCfg.self) {
          std::fprintf(stderr, "arena: unknown plan '%s' for opp.self=\n", v.c_str());
          return 2;
        }
      } else if (k == "net") {
        if (v == "none") {
          s.oppCfg.net = nullptr;
          s.oppCfg.netHybrid = false;
          continue;
        }
        oppNets.emplace_back();
        if (!oppNets.back().load(v.c_str())) {
          std::fprintf(stderr, "arena: cannot load opp.net '%s'\n", v.c_str());
          return 2;
        }
        s.oppCfg.net = &oppNets.back();
      } else if (k == "policy") {
        oppPols.emplace_back();
        if (!oppPols.back().load(v.c_str())) {
          std::fprintf(stderr, "arena: cannot load opp.policy '%s'\n", v.c_str());
          return 2;
        }
        s.oppCfg.policy = &oppPols.back();
        policies.emplace_back("opp.policy", &oppPols.back());
      } else {
        std::fprintf(stderr, "arena: unknown opponent setting 'opp.%s'\n", k.c_str());
        return 2;
      }
    }
    if (s.oppCfg.netHybrid && !s.oppCfg.net) {
      std::fprintf(stderr, "arena: opp.hybrid=1 needs a net\n");
      return 2;
    }
  }
  // Opponent pool: one kind, "mix" (every kind but Strategist), or a list.
  {
    std::vector<std::string> names;
    if (s.opp == "mix") names = {"arch", "noisy", "sci", "mil", "civ", "com", "bal"};
    else if (s.opp == "style") names = {"sci", "mil", "civ", "com", "bal"};
    else
      for (size_t p = 0; p <= s.opp.size();) {
        size_t c = s.opp.find(',', p);
        if (c == std::string::npos) c = s.opp.size();
        names.push_back(s.opp.substr(p, c - p));
        p = c + 1;
      }
    for (const std::string& nm : names) {
      Opp o;
      if (!oppByName(nm, o)) {
        std::fprintf(stderr, "arena: unknown opponent '%s'\n", nm.c_str());
        return 2;
      }
      s.pool.push_back(o);
    }
  }
  for (Opp o : s.pool)
    if ((((o == Opp::Policy || o == Opp::RlPol) && !(s.oppCfgSet && s.oppCfg.policy)) || s.meKind == Opp::Policy ||
         s.meKind == Opp::RlPol) && !s.cfg.policy) {
      std::fprintf(stderr, "arena: a policy player needs policy=<file>\n");
      return 2;
    }
  for (Opp o : s.pool)
    if ((o == Opp::NetPol || s.meKind == Opp::NetPol) && !s.cfg.net) {
      std::fprintf(stderr, "arena: opp=netpol needs net=<file>\n");
      return 2;
    }
  if (s.cfg.netHybrid && !s.cfg.net) {
    std::fprintf(stderr, "arena: hybrid=1 needs net=<file>\n");
    return 2;
  }
  std::string policyView;  // per policy role: "hidden" (SWP2), "hide" (SWP1, rlhide=1) or "PEEKS"
  for (auto& [role, pol] : policies) {
    if (rlhide) pol->hideHands();
    if (!pol->hidden && !allowPeek) {
      std::fprintf(stderr,
                   "arena: %s is an SWP1 net trained on every seat's hand; as given it would read hands a player\n"
                   "  never sees (the true table, or the sampled world inside the search). Use an SWP2 net\n"
                   "  (--hide-hands), rlhide=1 to hide them, or allowpeek=1 for a benchmark ceiling.\n",
                   role.c_str());
      return 2;
    }
    policyView += (policyView.empty() ? "" : ",") + role + ":" +
                  (pol->trainedHidden ? "hidden" : pol->hidden ? "hide" : "PEEKS");
  }
  if (!policyView.empty() && policyView.find("PEEKS") != std::string::npos)
    std::printf("WARNING: allowpeek=1 — a policy reads hidden hands (%s); a ceiling, not a strength\n",
                policyView.c_str());

  FILE* out = std::fopen(s.out.c_str(), "w");
  if (!out) {
    std::fprintf(stderr, "arena: cannot write '%s'\n", s.out.c_str());
    return 2;
  }
  FILE* traceFile = s.trace.empty() ? nullptr : std::fopen(s.trace.c_str(), "w");
  std::time_t now = std::time(nullptr);
  char when[32];
  std::strftime(when, sizeof when, "%Y-%m-%dT%H:%M:%SZ", std::gmtime(&now));
  std::string onlyJson = "[";
  for (size_t i = 0; i < s.only.size(); i++) onlyJson += (i ? "," : "") + std::to_string(s.only[i]);
  onlyJson += "]";
  std::fprintf(out,
               "{\"type\":\"config\",\"started\":\"%s\",\"src_hash\":\"%s\",\"git\":\"%s\",\"git_tree\":\"%s\","
               "\"cmdline\":\"%s\",\"n\":%d,\"games\":%d,\"set\":\"%s\",\"only\":%s,\"threads\":%d,\"opp\":\"%s\","
               "\"infer\":%s,\"iters\":%d,\"worlds\":%d,\"cands\":%d,\"tcands\":%d,\"explore\":%g,\"mw\":%g,"
               "\"fast\":%d,\"net\":\"%s\",\"hybrid\":%s,\"obs\":%s,\"peek\":%d,\"endgame\":%d,\"endnodes\":%ld,\"oppmodel\":%d,\"netcands\":%s,\"me\":\"%s\",\"policy\":\"%s\",\"puct\":%s,"
               "\"roots\":%d,\"sseed\":%u,\"diag\":%d,\"itries\":%d,\"irepairs\":%d,\"imcmc\":%d,"
               "\"self\":\"%s\",\"plans\":\"%s\",\"piters\":%d,\"pmargin\":%g,\"prollout\":%s,\"pnets\":\"%s\","
               "\"sides\":\"%s\",\"sideworlds\":%d,\"oppw\":\"%s\",\"oppcfg\":\"%s\",\"rollpol\":\"%s\","
               "\"rollwho\":\"%s\",\"policy_view\":\"%s\"}\n",
               when, SW7_SRC_HASH, SW7_GIT_SHA, SW7_GIT_DIRTY, jsonEscape(cmdline).c_str(), s.n, s.games,
               s.set.c_str(), onlyJson.c_str(), s.threads, s.opp.c_str(), s.infer ? "true" : "false",
               s.cfg.iterations, s.cfg.worlds, s.cfg.candidates, s.cfg.treeCandidates, s.cfg.explore,
               s.cfg.marginWeight, s.cfg.fastLater ? s.cfg.fastLevel : 0, jsonEscape(s.netPath).c_str(),
               s.cfg.netHybrid ? "true" : "false", s.cfg.branchObs ? "true" : "false", s.cfg.peek,
               s.cfg.endgameTurns, s.cfg.endgameNodes, s.cfg.oppModel, s.cfg.netCands ? "true" : "false",
               OPP_NAMES[int(s.meKind)], jsonEscape(policyPath).c_str(), s.cfg.puct ? "true" : "false", s.cfg.roots,
               s.sseed, s.diag, s.cfg.inferTries, s.cfg.inferRepairs, s.cfg.inferMcmc,
               jsonEscape(s.selfName).c_str(), jsonEscape(s.plansSpec).c_str(), s.cfg.planIters, s.cfg.planMargin,
               s.cfg.planRollout ? "true" : "false", jsonEscape(s.planNetsSpec).c_str(),
               s.sides == 1 ? "choose" : s.sides == 2 ? "me" : s.sides == 3 ? "opp" : "dealt", s.sideWorlds,
               jsonEscape(s.oppwName).c_str(), jsonEscape(s.oppSpec).c_str(), jsonEscape(s.rollPolPath).c_str(),
               s.rollWho.c_str(), policyView.c_str());
  std::fflush(out);
  if (s.cfg.peek)
    std::printf("WARNING: peek=%d — this run sees hidden cards; it is a ceiling, not Strategist's strength\n",
                s.cfg.peek);

  std::vector<int> indices;
  if (s.only.empty())
    for (int i = 0; i < s.games; i++) indices.push_back(i);
  else
    indices = s.only;
  std::atomic<size_t> next{0};
  std::mutex mu, traceMu;
  int wins = 0, done = 0;
  auto t0 = std::chrono::steady_clock::now();
  auto worker = [&] {
    while (true) {
      size_t k = next++;
      if (k >= indices.size()) return;
      GameRow row = playDeal(s, indices[k], traceFile, traceMu);
      std::lock_guard<std::mutex> lk(mu);
      std::fputs(row.json.c_str(), out);
      std::fflush(out);
      done++;
      wins += row.win;
      std::printf("%s  [%d/%d]\n", row.line.c_str(), wins, done);
      std::fflush(stdout);
    }
  };
  std::vector<std::thread> pool;
  for (int t = 0; t < std::max(1, s.threads); t++) pool.emplace_back(worker);
  for (auto& t : pool) t.join();
  double secs = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
  // Wilson 95% interval for the win rate.
  double p = done ? double(wins) / done : 0, z = 1.96, dn = done;
  double centre = (p + z * z / (2 * dn)) / (1 + z * z / dn);
  double half = z * std::sqrt(p * (1 - p) / dn + z * z / (4 * dn * dn)) / (1 + z * z / dn);
  std::fprintf(out, "{\"type\":\"summary\",\"games\":%d,\"wins\":%d,\"win_rate\":%.4f,\"ci95\":[%.4f,%.4f],\"secs\":%.0f}\n",
               done, wins, p, centre - half, centre + half, secs);
  std::fclose(out);
  if (traceFile) std::fclose(traceFile);
  std::printf("n=%d set=%s opp=%s: %d/%d wins (%.1f%%, 95%% CI %.1f-%.1f%%), %.0f s -> %s\n", s.n, s.set.c_str(),
              s.opp.c_str(), wins, done, 100 * p, 100 * (centre - half), 100 * (centre + half), secs, s.out.c_str());
  return 0;
}

}  // namespace sw
