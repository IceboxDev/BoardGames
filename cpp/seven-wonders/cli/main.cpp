// sw7 — demo/benchmark harness for the 7 Wonders engine.
//   sw7 deal <seed> [edifice]     print the dealt game
//   sw7 moves <seed> [player]     list legal moves at the opening position
//   sw7 playout <seed> [edifice]  random self-play to game-over, print scores
//   sw7 bench [games]             throughput: full random playouts/sec + moves/sec
#include <ctime>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <algorithm>
#include <atomic>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include <unistd.h>

#include "sw/edifice.hpp"
#include "sw/architect.hpp"
#include "sw/infoset.hpp"
#include "sw/wire.hpp"
#include "sw/strategist.hpp"
#include "sw/tuned.hpp"
#include "sw/xarchitect.hpp"
#include "sw/xpolicy.hpp"
#include "sw/value.hpp"
#include "sw/engine.hpp"
#include "sw/heuristic.hpp"
#include "sw/mcts.hpp"
#include "sw/rng.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/setup.hpp"
#include "sw/sides.hpp"
#include "sw/wonders.hpp"

#ifndef SW7_SRC_HASH
#define SW7_SRC_HASH "unknown"
#endif
#ifndef SW7_GIT_SHA
#define SW7_GIT_SHA "unknown"
#endif
#ifndef SW7_GIT_DIRTY
#define SW7_GIT_DIRTY "unknown"
#endif

using namespace sw;

// The legacy experiment commands (eval, selfplay, evalpop…) play 5-seat games.
static constexpr int N = 5;

static const char* cardName(int typeId) { return nameOf(cardType(typeId).nameId); }

static void printMove(const Move& m, const GameState& st, int player) {
  const char* c = m.kind == MoveKind::PickDiscard  ? cardName(st.discard[m.card])
                  : m.kind == MoveKind::SkipPending ? "-"
                                                    : cardName(st.hands[player][m.card]);
  const char* s = m.seventh ? "[7th] " : "";
  switch (m.kind) {
    case MoveKind::Discard: std::printf("  %sdiscard %s\n", s, c); break;
    case MoveKind::PlayCard:
      if (m.pay == PayKind::Resources)
        std::printf("  %splay %s (pay L%d R%d)\n", s, c, m.payLeft, m.payRight);
      else if (m.pay == PayKind::Chain)
        std::printf("  %splay %s (chain)\n", s, c);
      else
        std::printf("  %splay %s (free)\n", s, c);
      break;
    case MoveKind::BuildWonder:
      std::printf("  %sbuild-wonder w/ %s (pay L%d R%d)%s\n", s, c, m.payLeft, m.payRight,
                  m.participate ? " +edifice" : "");
      break;
    case MoveKind::PickDiscard: std::printf("  pick-discard %s\n", c); break;
    case MoveKind::SkipPending: std::printf("  skip\n"); break;
    default: std::printf("  expansion move %d (arg %d)\n", int(m.kind), m.arg); break;
  }
}

static void printState(const GameState& st) {
  std::printf("Age %d, Turn %d\n", st.age, st.turn);
  for (int i = 0; i < N; i++) {
    const PlayerState& p = st.players[i];
    std::printf("  P%d %-32s [%c]  coins=%d stages=%d\n", i, WONDER_NAMES[p.wonderId],
                p.side ? 'B' : 'A', p.coins, p.stagesBuilt);
    std::printf("     hand:");
    for (int k = 0; k < st.handCount[i]; k++) std::printf(" %s,", cardName(st.hands[i][k]));
    std::printf("\n");
  }
}

static Move randomLegal(const GameState& st, int player, Rng& rng) {
  MoveBuffer b;
  legalActions(st, player, b);
  return b.moves[rng.below(b.count)];
}

static GameResult playout(uint32_t seed, bool edifice, uint64_t& moves) {
  GameState st = createInitialState(seed, SideMode::Random, edifice);
  Rng rng(seed ^ 0x811c9dc5u);
  while (!isGameOver(st)) {
    if (st.phase == Phase::Selecting) {
      for (int i = 0; i < N; i++)
        if (!st.hasSelection[i]) {
          applySelection(st, i, randomLegal(st, i, rng));
          moves++;
        }
      if (st.phase == Phase::Revealing) applyReveal(st);
    } else if (st.phase == Phase::Revealing) {
      applyReveal(st);
    } else {
      int ap = activePlayer(st);
      applyPendingAction(st, ap, randomLegal(st, ap, rng));
      moves++;
    }
  }
  return scoreFinal(st);
}

static int cmdDeal(uint32_t seed, bool edifice) {
  GameState st = createInitialState(seed, SideMode::Random, edifice);
  printState(st);
  return 0;
}

static int cmdMoves(uint32_t seed, int player) {
  GameState st = createInitialState(seed, SideMode::Random, false);
  MoveBuffer b;
  legalActions(st, player, b);
  std::printf("P%d legal moves at opening (%d):\n", player, b.count);
  for (int i = 0; i < b.count; i++) printMove(b.moves[i], st, player);
  return 0;
}

static int cmdPlayout(uint32_t seed, bool edifice) {
  uint64_t moves = 0;
  GameResult r = playout(seed, edifice, moves);
  std::printf("Final scores (seed %u%s):\n", seed, edifice ? ", edifice" : "");
  for (int i = 0; i < N; i++) {
    const ScoreBreakdown& s = r.breakdowns[i];
    std::printf("  P%d total=%3d  [mil %d, coin %d, won %d, civ %d, com %d, gld %d, sci %d, ed %d]%s\n",
                i, s.total, s.military, s.coins, s.wonder, s.civilian, s.commercial, s.guilds,
                s.science, s.edifice, i == r.winner ? "  <- winner" : "");
  }
  return 0;
}

static int cmdBench(int games) {
  using clock = std::chrono::steady_clock;
  uint64_t moves = 0;
  volatile int sink = 0;
  auto t0 = clock::now();
  for (int g = 0; g < games; g++) {
    GameResult r = playout(uint32_t(g) * 2654435761u + 1u, g & 1, moves);
    sink += r.totals[r.winner];
  }
  auto t1 = clock::now();
  double sec = std::chrono::duration<double>(t1 - t0).count();
  std::printf("bench: %d full games in %.3f s\n", games, sec);
  std::printf("  %.0f games/sec\n", games / sec);
  std::printf("  %.2f M moves/sec  (%llu moves total)\n", moves / sec / 1e6,
              (unsigned long long)moves);
  (void)sink;
  return 0;
}

// Per-seat rank reward in [0,1] (matches the search's reward signal).
static void rankRewards(const GameState& st, double out[N]) {
  GameResult r = scoreFinal(st);
  for (int i = 0; i < N; i++) {
    double b = 0;
    for (int j = 0; j < N; j++) {
      if (j == i) continue;
      if (r.totals[i] > r.totals[j]) b += 1;
      else if (r.totals[i] == r.totals[j]) b += 0.5;
    }
    out[i] = b / (N - 1);
  }
}

// Seat 0 = MCTS (net if given), seats 1..4 = uniform random. dets>1 => the seat-0
// agent is imperfect-information (ensemble over `dets` determinizations).
static int cmdEvalAgent(int games, int iters, const Net* net, const char* label, int dets) {
  int rankHist[N] = {};
  int wins = 0;
  double rankSum = 0;
  Rng rng(0xEEEE01u);
  MctsConfig cfg;
  cfg.iterations = iters;
  auto seat0Move = [&](const GameState& st) {
    return dets > 1 ? ismctsChooseMove(st, 0, cfg, net, dets) : mctsChooseMove(st, 0, cfg, net);
  };
  for (int g = 0; g < games; g++) {
    GameState st = createInitialState(uint32_t(g) * 2654435761u + 1u, SideMode::Random, false);
    while (!isGameOver(st)) {
      if (st.phase == Phase::Selecting) {
        for (int i = 0; i < N; i++)
          if (!st.hasSelection[i]) {
            Move m;
            if (i == 0) {
              cfg.seed = 0x1234u + uint32_t(g) * 131u + st.turn * 17u + st.age;
              m = seat0Move(st);
            } else {
              MoveBuffer b;
              legalActions(st, i, b);
              m = b.moves[rng.below(b.count)];
            }
            applySelection(st, i, m);
          }
        if (st.phase == Phase::Revealing) applyReveal(st);
      } else if (st.phase == Phase::Revealing) {
        applyReveal(st);
      } else {
        int ap = activePlayer(st);
        Move m;
        if (ap == 0) {
          cfg.seed = 0x99u + uint32_t(g) * 7u + st.turn;
          m = seat0Move(st);
        } else {
          MoveBuffer b;
          legalActions(st, ap, b);
          m = b.moves[rng.below(b.count)];
        }
        applyPendingAction(st, ap, m);
      }
    }
    GameResult r = scoreFinal(st);
    int better = 0;
    for (int j = 1; j < N; j++)
      if (r.totals[j] > r.totals[0]) better++;
    rankHist[better]++;
    rankSum += better + 1;
    if (r.winner == 0) wins++;
  }
  std::printf("%s(seat 0, %d iters%s) vs 4 random  —  %d games\n", label, iters,
              dets > 1 ? ", imperfect-info" : "", games);
  std::printf("  win rate: %.1f%%   (random baseline 20.0%%)\n", 100.0 * wins / games);
  std::printf("  avg rank: %.2f     (1=best..5=worst; random baseline 3.00)\n", rankSum / games);
  std::printf("  finishes: ");
  for (int k = 0; k < N; k++) std::printf("%d%s=%d ", k + 1, k == 0 ? "st" : "th", rankHist[k]);
  std::printf("\n");
  return 0;
}

// Seat 0 = search agent (net if given, dets>1 = imperfect-info); seats 1..4 =
// diverse heuristic archetypes (the held-out population). onlyStyle>=0 makes seat
// 0 itself that heuristic (baseline reference), ignoring the search.
static int cmdEvalPop(int games, int iters, const Net* net, int dets, int seat0Style,
                      const char* label) {
  int rankHist[N] = {};
  int wins = 0;
  double rankSum = 0;
  Rng rng(0x9911u);
  MctsConfig cfg;
  cfg.iterations = iters;
  auto seat0Move = [&](const GameState& st) {
    if (seat0Style >= 0) return heuristicMove(st, 0, Style(seat0Style), rng);
    return dets > 1 ? ismctsChooseMove(st, 0, cfg, net, dets) : mctsChooseMove(st, 0, cfg, net);
  };
  for (int g = 0; g < games; g++) {
    GameState st = createInitialState(uint32_t(g) * 2654435761u + 1u, SideMode::Random, false);
    Style sty[N];
    for (int j = 1; j < N; j++) sty[j] = Style((g + j) % NUM_STYLES);
    while (!isGameOver(st)) {
      if (st.phase == Phase::Selecting) {
        for (int i = 0; i < N; i++)
          if (!st.hasSelection[i]) {
            Move m;
            if (i == 0) {
              cfg.seed = 0x1234u + uint32_t(g) * 131u + st.turn * 17u + st.age;
              m = seat0Move(st);
            } else {
              m = heuristicMove(st, i, sty[i], rng);
            }
            applySelection(st, i, m);
          }
        if (st.phase == Phase::Revealing) applyReveal(st);
      } else if (st.phase == Phase::Revealing) {
        applyReveal(st);
      } else {
        int ap = activePlayer(st);
        Move m;
        if (ap == 0) {
          cfg.seed = 0x99u + uint32_t(g) * 7u + st.turn;
          m = seat0Move(st);
        } else {
          m = heuristicMove(st, ap, sty[ap], rng);
        }
        applyPendingAction(st, ap, m);
      }
    }
    GameResult r = scoreFinal(st);
    int better = 0;
    for (int j = 1; j < N; j++)
      if (r.totals[j] > r.totals[0]) better++;
    rankHist[better]++;
    rankSum += better + 1;
    if (r.winner == 0) wins++;
  }
  std::printf("%s(seat 0) vs 4 heuristic archetypes  —  %d games\n", label, games);
  std::printf("  win rate: %.1f%%   (even share = 20.0%%)\n", 100.0 * wins / games);
  std::printf("  avg rank: %.2f     (1=best..5=worst)\n", rankSum / games);
  std::printf("  finishes: ");
  for (int k = 0; k < N; k++) std::printf("%d%s=%d ", k + 1, k == 0 ? "st" : "th", rankHist[k]);
  std::printf("\n");
  return 0;
}

// Generate AlphaZero-style self-play samples (features, MCTS policy target,
// per-seat outcome) to a binary file. Rollout mode if no weights, else PUCT.
static int cmdSelfPlay(int games, int iters, const char* out, const char* weights, uint32_t seed) {
  Net net;
  const Net* netP = (weights && net.load(weights)) ? &net : nullptr;
  std::fprintf(stderr, "selfplay: %s mode, %d games x %d iters\n",
               netP ? "PUCT(net)" : "rollout(M0)", games, iters);
  MctsConfig cfg;
  cfg.iterations = iters;
  Rng rng(seed);
  std::vector<float> F, P, V;  // struct-of-arrays for the sample file
  int nSamples = 0;

  for (int g = 0; g < games; g++) {
    bool edifice = (g % 2) == 0;
    GameState st = createInitialState(rng.s ^ (uint32_t(g) * 2654435761u + 1u), SideMode::Random, edifice);
    struct Smp { std::vector<float> f, p; int seat; };
    std::vector<Smp> gs;

    while (!isGameOver(st)) {
      if (st.phase == Phase::Selecting) {
        cfg.seed = rng.s ^ (uint32_t(g) * 7919u + st.age * 131u + st.turn * 17u);
        cfg.temperature = st.turn <= 2 ? 1.0 : 0.5;
        RootStats r = mctsSearch(st, cfg, netP);
        int chosen[N] = {};
        for (int a = 0; a < r.numActive; a++) {
          int seat = r.active[a];
          const auto& mv = r.moves[seat];
          const auto& nv = r.visits[seat];
          int total = 0;
          for (int v : nv) total += v;
          Smp s;
          s.seat = seat;
          s.f.resize(FEAT_DIM);
          encodeFeatures(st, seat, s.f.data());
          s.p.assign(POLICY_DIM, 0.0f);
          for (size_t i = 0; i < mv.size(); i++) s.p[policyIndex(st, seat, mv[i])] += nv[i];
          if (total > 0)
            for (float& x : s.p) x /= total;
          gs.push_back(std::move(s));
          // sample this seat's move ~ visits^(1/T)
          double T = cfg.temperature > 0 ? cfg.temperature : 1e-3;
          double tot = 0;
          std::vector<double> w(nv.size());
          for (size_t i = 0; i < nv.size(); i++) {
            w[i] = std::pow(double(nv[i]) + 1e-9, 1.0 / T);
            tot += w[i];
          }
          double pick = rng.next() * tot, acc = 0;
          int ci = int(nv.size()) - 1;
          for (size_t i = 0; i < nv.size(); i++) {
            acc += w[i];
            if (pick <= acc) { ci = int(i); break; }
          }
          chosen[seat] = ci;
        }
        for (int a = 0; a < r.numActive; a++) {
          int seat = r.active[a];
          applySelection(st, seat, r.moves[seat][chosen[seat]]);
        }
        if (st.phase == Phase::Revealing) applyReveal(st);
      } else if (st.phase == Phase::Revealing) {
        applyReveal(st);
      } else {
        int ap = activePlayer(st);
        cfg.seed = rng.s ^ (uint32_t(g) * 331u + st.turn);
        cfg.temperature = 0.0;
        applyPendingAction(st, ap, mctsChooseMove(st, ap, cfg, netP));
      }
    }

    double rew[N];
    rankRewards(st, rew);
    for (auto& s : gs) {
      for (float x : s.f) F.push_back(x);
      for (float x : s.p) P.push_back(x);
      for (int k = 0; k < N; k++) V.push_back(float(rew[(s.seat + k) % N]));
      nSamples++;
    }
    if ((g + 1) % 10 == 0)
      std::fprintf(stderr, "  game %d/%d, %d samples\n", g + 1, games, nSamples);
  }

  std::FILE* f = std::fopen(out, "wb");
  if (!f) {
    std::fprintf(stderr, "cannot open %s\n", out);
    return 1;
  }
  uint32_t magic = 0x53575350u;  // "SWSP"
  int32_t hdr[4] = {nSamples, FEAT_DIM, POLICY_DIM, VALUE_DIM};
  std::fwrite(&magic, 4, 1, f);
  std::fwrite(hdr, 4, 4, f);
  std::fwrite(F.data(), 4, F.size(), f);
  std::fwrite(P.data(), 4, P.size(), f);
  std::fwrite(V.data(), 4, V.size(), f);
  std::fclose(f);
  std::printf("wrote %d samples -> %s\n", nSamples, out);
  return 0;
}

// Population self-play: seat 0 = learner (search, samples collected); seats 1..4
// = heuristic archetypes. Shifts the training distribution onto realistic
// opponents so the net learns a robust best-response (PSRO-lite).
static int cmdSelfPlayPop(int games, int iters, const char* out, const char* weights,
                          uint32_t seed) {
  Net net;
  const Net* netP = (weights && net.load(weights)) ? &net : nullptr;
  std::fprintf(stderr, "selfplay-pop: %s learner vs heuristic archetypes, %d games x %d iters\n",
               netP ? "PUCT(net)" : "rollout(M0)", games, iters);
  MctsConfig cfg;
  cfg.iterations = iters;
  Rng rng(seed);
  std::vector<float> F, P, V;
  int nSamples = 0;

  for (int g = 0; g < games; g++) {
    bool edifice = (g % 2) == 0;
    GameState st = createInitialState(rng.s ^ (uint32_t(g) * 2654435761u + 1u), SideMode::Random, edifice);
    Style sty[N];
    for (int j = 1; j < N; j++) sty[j] = Style((g + j) % NUM_STYLES);
    struct Smp { std::vector<float> f, p; };
    std::vector<Smp> gs;

    while (!isGameOver(st)) {
      if (st.phase == Phase::Selecting) {
        cfg.seed = rng.s ^ (uint32_t(g) * 7919u + st.age * 131u + st.turn * 17u);
        cfg.temperature = st.turn <= 2 ? 1.0 : 0.5;
        RootStats r = mctsSearch(st, cfg, netP);  // learner = seat 0
        const auto& mv = r.moves[0];
        const auto& nv = r.visits[0];
        int total = 0;
        for (int v : nv) total += v;
        Smp s;
        s.f.resize(FEAT_DIM);
        encodeFeatures(st, 0, s.f.data());
        s.p.assign(POLICY_DIM, 0.0f);
        for (size_t i = 0; i < mv.size(); i++) s.p[policyIndex(st, 0, mv[i])] += nv[i];
        if (total > 0)
          for (float& x : s.p) x /= total;
        gs.push_back(std::move(s));
        // seat 0 plays a sampled move; opponents play their archetype.
        double T = cfg.temperature, tot = 0;
        std::vector<double> w(nv.size());
        for (size_t i = 0; i < nv.size(); i++) {
          w[i] = std::pow(double(nv[i]) + 1e-9, 1.0 / T);
          tot += w[i];
        }
        double pick = rng.next() * tot, acc = 0;
        int ci = int(nv.size()) - 1;
        for (size_t i = 0; i < nv.size(); i++) {
          acc += w[i];
          if (pick <= acc) { ci = int(i); break; }
        }
        for (int i = 0; i < N; i++)
          if (!st.hasSelection[i])
            applySelection(st, i, i == 0 ? mv[ci] : heuristicMove(st, i, sty[i], rng));
        if (st.phase == Phase::Revealing) applyReveal(st);
      } else if (st.phase == Phase::Revealing) {
        applyReveal(st);
      } else {
        int ap = activePlayer(st);
        Move m;
        if (ap == 0) {
          cfg.seed = rng.s ^ (uint32_t(g) * 331u + st.turn);
          cfg.temperature = 0.0;
          m = mctsChooseMove(st, 0, cfg, netP);
        } else {
          m = heuristicMove(st, ap, sty[ap], rng);
        }
        applyPendingAction(st, ap, m);
      }
    }

    double rew[N];
    rankRewards(st, rew);
    for (auto& s : gs) {
      for (float x : s.f) F.push_back(x);
      for (float x : s.p) P.push_back(x);
      for (int k = 0; k < N; k++) V.push_back(float(rew[k % N]));  // seat 0 relative
      nSamples++;
    }
    if ((g + 1) % 20 == 0)
      std::fprintf(stderr, "  game %d/%d, %d samples\n", g + 1, games, nSamples);
  }

  std::FILE* f = std::fopen(out, "wb");
  if (!f) return 1;
  uint32_t magic = 0x53575350u;
  int32_t hdr[4] = {nSamples, FEAT_DIM, POLICY_DIM, VALUE_DIM};
  std::fwrite(&magic, 4, 1, f);
  std::fwrite(hdr, 4, 4, f);
  std::fwrite(F.data(), 4, F.size(), f);
  std::fwrite(P.data(), 4, P.size(), f);
  std::fwrite(V.data(), 4, V.size(), f);
  std::fclose(f);
  std::printf("wrote %d samples -> %s\n", nSamples, out);
  return 0;
}

// ── Deployment bridge: read a position (integers) from stdin, return the chosen
// move as a canonical tuple. Mirrors the TS serializer in ai/cpp-bridge.ts. ──

// sw7 move [profile=live|live-r2|flat] [nets=DIR] [key=value ...]
// Position + history on stdin -> the Strategist's canonical move on stdout.
//
// The profile is the configuration the benchmark (`sw7 arena`, bench/gate.py)
// measured, so what the server plays is what was gated:
//   live     (default) tree search, 3000 passes over 1000 sampled worlds, value
//            net4 at the leaves after the current Age (hybrid), exact endgame in
//            the last 3 turns; 12 root / 8 tree candidates, fast rollouts;
//            seats not known to be Architect modelled as tuned (oppw=tuned).
//   live-r2  live, plus at 6-7 seats PUCT with the R2 policy net as prior and
//            as candidate ranker (gates polR2 / polR2c / bothR2c, 2026-12-07).
//   flat     the old default: the flat one-move search, 32 worlds, no nets.
// Nets are read from DIR (nets=, else $SW7_NETS, else ../nets beside the binary).
// Any key=value after the profile overrides it. A profile net that can't be
// loaded prints the "no move" sentinel, so the seat plays Architect instead of
// a silently weaker search.
namespace {
std::string netsDir(const std::string& given) {
  if (!given.empty()) return given;
  if (const char* e = std::getenv("SW7_NETS")) return e;
  char buf[4096];
  ssize_t len = readlink("/proc/self/exe", buf, sizeof buf - 1);
  if (len <= 0) return "nets";
  std::string exe(buf, size_t(len));
  size_t slash = exe.rfind('/');
  return (slash == std::string::npos ? std::string(".") : exe.substr(0, slash)) + "/../nets";
}
}  // namespace

// `sw7 tunedts` — the tuned Architect weights (tuned.hpp, per table size) as the
// TS module packages/core/src/games/7-wonders/ai/heuristic/tuned.gen.ts, exact
// to the last bit (17 significant digits), so TS and C++ play the same tuned bot.
static int cmdTunedTs() {
  auto d = [](double x) {
    char b[40];
    std::snprintf(b, sizeof b, "%.17g", x);
    return std::string(b);
  };
  std::printf("// Generated by `sw7 tunedts` from cpp/seven-wonders/include/sw/tuned.hpp — do not edit.\n");
  std::printf("// Architect with the weights CMA-ES tuned to beat default Architect at each table size\n");
  std::printf("// (research/7-wonders/runs/2026-12-02-vm/logs/tune<n>.log).\n");
  std::printf("import type { ExpansionWeights } from \"./expansion-weights\";\n");
  std::printf("import type { HeuristicWeights } from \"./weights\";\n\n");
  std::printf("export const TUNED_WEIGHTS: Readonly<Record<3 | 4 | 5 | 6 | 7, HeuristicWeights>> = {\n");
  for (int n = 3; n <= 7; n++) {
    const ArchitectWeights& w = tunedWeights(n);
    std::printf("  %d: {\n", n);
    std::printf("    coinPerVP: { 1: %s, 2: %s, 3: %s },\n", d(w.coinPerVP[1]).c_str(), d(w.coinPerVP[2]).c_str(),
                d(w.coinPerVP[3]).c_str());
    std::printf("    liquidityPerCoin: { 1: %s, 2: %s, 3: %s },\n", d(w.liquidityPerCoin[1]).c_str(),
                d(w.liquidityPerCoin[2]).c_str(), d(w.liquidityPerCoin[3]).c_str());
    const std::pair<const char*, double> f[] = {
        {"liquidityCap", w.liquidityCap}, {"buildRate", w.buildRate}, {"stageWeight", w.stageWeight},
        {"impossibleVP", w.impossibleVP}, {"tauNow", w.tauNow}, {"tauPerPick", w.tauPerPick},
        {"tauPerAge", w.tauPerAge}, {"pSci", w.pSci}, {"sciGreensPerPick", w.sciGreensPerPick},
        {"pChain", w.pChain}, {"chainBaseVP", w.chainBaseVP}, {"freeBuildVP", w.freeBuildVP},
        {"seventhVP", w.seventhVP}, {"discardPickVP", w.discardPickVP}, {"edificeJoinRate", w.edificeJoinRate}};
    for (const auto& [name, v] : f) std::printf("    %s: %s,\n", name, d(v).c_str());
    std::printf("    denial: { 3: %s, 4: %s, 5: %s, 6: %s, 7: %s },\n", d(w.denial[3]).c_str(),
                d(w.denial[4]).c_str(), d(w.denial[5]).c_str(), d(w.denial[6]).c_str(), d(w.denial[7]).c_str());
    std::printf("    feeding: %s,\n    leaderBoost: %s,\n  },\n", d(w.feeding).c_str(), d(w.leaderBoost).c_str());
  }
  std::printf("};\n");
  // Mason's Leaders / Cities / Armada block per table size (TUNED_XX; a row of zeros
  // is expansion-weights.ts EXPANSION_WEIGHTS to the last bit).
  std::printf("\n// Mason's Leaders / Cities / Armada weights per table size (tuned.hpp TUNED_XX, `sw7 xtune`;\n");
  std::printf("// research/7-wonders/data/2026-12-16-xtune: only the Armada-only weights moved). A zero row is\n");
  std::printf("// EXPANSION_WEIGHTS exactly.\n");
  std::printf("export const TUNED_EXPANSION: Readonly<Record<3 | 4 | 5 | 6 | 7, ExpansionWeights>> = {\n");
  for (int n = 3; n <= 7; n++) {
    const ExpansionWeights& x = tunedWeights(n).x;
    std::printf("  %d: {\n", n);
    const std::pair<const char*, double> f[] = {
        {"buildShare", x.buildShare}, {"navalTauNow", x.navalTauNow}, {"navalTauPerPick", x.navalTauPerPick},
        {"navalTauPerAge", x.navalTauPerAge}, {"discountVP", x.discountVP}, {"freeCardVP", x.freeCardVP},
        {"growthShare", x.growthShare}, {"chainRate", x.chainRate}, {"gainRate", x.gainRate},
        {"buyRate", x.buyRate}, {"advanceRate", x.advanceRate}, {"fleetStepVP", x.fleetStepVP},
        {"commercialVP", x.commercialVP}, {"immunityVP", x.immunityVP}, {"owedVP", x.owedVP},
        {"harmShare", x.harmShare}, {"holdShare", x.holdShare}, {"discardBuildVP", x.discardBuildVP},
        {"mostTauPerPick", x.mostTauPerPick}};
    for (const auto& [name, v] : f) std::printf("    %s: %s,\n", name, d(v).c_str());
    std::printf("    islandVP: { 1: %s, 2: %s, 3: %s },\n", d(x.islandVP[1]).c_str(), d(x.islandVP[2]).c_str(),
                d(x.islandVP[3]).c_str());
    std::printf("    islandReach: %s,\n  },\n", d(x.islandReach).c_str());
  }
  std::printf("};\n");
  return 0;
}

namespace sw {
// Leaders / Cities / Armada under the live profile: the same search without the
// value net (trained on base positions only), the endgame solver or plans — see
// strategist.cpp expansionConfig — at its own budget (passes, worlds), sized so a
// 7-seat decision stays well inside the server's 30 s (SW7_TIMEOUT_MS).
// A pass costs about in proportion to the seats (each opponent's reply is a Mason
// move). Measured on the laptop (2026-12-16, all three expansions + Edifice, 42
// positions per size: draft, Recruitment, Age I-III turns, every pending kind met):
// 7 seats at 250 passes median 5.2 s, p95 8.3 s, max 8.6 s (400 passes: p95 13.4 s);
// 3 seats at 583 passes median 3.6 s, p95 5.6 s, but one Age II turn took 14.9 s
// (10.0 s at 400), hence the cap.
void liveExpansionBudget(StrategistConfig& cfg, int n) {
  cfg.xIterations = std::min(400, 1750 / std::max(3, n));
  cfg.xWorlds = cfg.xIterations;
}

// Scholar-X in the expansion search (2026-12-16, M7): every other seat answers with the
// net's greedy move, my own play-on follows it too, a leaf is played on to its Age's end
// and then valued by Mason's evaluation, the net's top 4 card uses join Mason's
// candidates, and PUCT with the net's priors (c = 1) chooses among them. Against a field
// of Scholar-X (40 dev deals per cell, research/7-wonders/runs/2026-12-16-expansion-ladder):
// 3 seats all three expansions 85 % wins v the old Mason-modelled search's 5 % (field 25 %),
// 5 seats Armada 32.5 % v 12.5 % (field 10 %). Laptop, 7 seats all + Edifice, 42 positions:
// median 6.7 s, p95 11.6 s, max 15.1 s.
void liveExpansionScholar(StrategistConfig& cfg, const XPolicyNet* scholarX) {
  if (!scholarX) return;
  cfg.xPolicy = scholarX;
  cfg.xPolicyOpp = true;
  cfg.xPolicyMe = true;
  cfg.xPolicyCands = 4;
  // A leaf is played on with Scholar-X to the GAME's end and valued by the real final
  // scores (end2, 2026-12-18, research/7-wonders/runs/2026-12-17-oracle-robust): against a
  // held-out Scholar-X field (gen030) 400 deals per size, wins 51.6 -> 57.0 %, deals up/down
  // 193/129 (sign p 0.0004), margin +2.3; against the gen060 field (seed 777) 165/129
  // (p 0.041), no cell worse. About 2x the think time: idle VM 7 seats median 6.6 s, max 7.9 s.
  cfg.xLeafRounds = -2;
  cfg.xPuct = 1.0;
}

// The live profile as an expansion game sees it (cli/xoracle.cpp benches it). Without
// the Scholar-X net (null): the search as it was before M7, every other seat Mason.
void liveExpansionConfig(StrategistConfig& cfg, int n, const XPolicyNet* scholarX) {
  cfg.iterations = 3000;
  cfg.worlds = 1000;
  cfg.candidates = 12;
  cfg.treeCandidates = 8;
  cfg.fastLater = true;
  cfg.netHybrid = true;
  cfg.endgameTurns = 3;
  cfg.oppWeights = &tunedWeights(n);
  liveExpansionBudget(cfg, n);
  liveExpansionScholar(cfg, scholarX);
}
}  // namespace sw

static int cmdMove(int argc, char** argv) {
  static ValueNet netStore;
  static PolicyNet policyStore;
  std::string profile = "live", nets;
  std::vector<std::pair<std::string, std::string>> overrides;
  // allowpeek=1: accept an SWP1 policy (trained on every hand) that would read the sampled world's
  // hands; rlhide=1: feed such a net only its own hand. live-r2 was gated with its SWP1 prior.
  bool allowPeek = false, rlhide = false;
  for (int i = 2; i < argc; i++) {
    const char* a = argv[i];
    const char* eq = std::strchr(a, '=');
    if (!eq) continue;
    std::string key(a, eq - a), val(eq + 1);
    if (key == "profile") profile = val;
    else if (key == "nets") nets = val;
    else overrides.push_back({key, val});
  }
  GameState st;
  int seat = 0;
  History hist;
  if (!readPosition(std::cin, st, seat) || !readHistory(std::cin, st, hist)) {
    std::printf("6 0 0 0 0\n");  // sentinel -> unmatched -> the server plays Architect instead
    return 0;
  }
  readModels(std::cin, st, hist);

  StrategistConfig cfg;
  const std::string dir = netsDir(nets);
  auto fail = [&](const std::string& why) {
    std::fprintf(stderr, "sw7 move: %s\n", why.c_str());
    std::printf("6 0 0 0 0\n");
    return 0;
  };
  if (profile == "live" || profile == "live-r2") {
    cfg.iterations = 3000;
    cfg.worlds = 1000;
    cfg.candidates = 12;
    cfg.treeCandidates = 8;
    cfg.fastLater = true;
    cfg.netHybrid = true;
    cfg.endgameTurns = 3;
    // Seats not known to be Architect (Mason, Scholar, people) are modelled as the
    // tuned heuristic, which IS Mason: L1 2026-12-14, +2.7 VP margin v tuned fields,
    // null elsewhere, same time per move. Override with oppw=arch.
    cfg.oppWeights = &tunedWeights(st.n);
    liveExpansionBudget(cfg, st.n);
    if (!netStore.load((dir + "/value-net4.bin").c_str())) return fail("cannot load " + dir + "/value-net4.bin");
    cfg.net = &netStore;
    if (st.xflags) {
      // Leaders / Cities / Armada: Scholar-X in the search (liveExpansionScholar);
      // without its net the search models every other seat as Mason, as before M7.
      static XPolicyNet scholarX;
      if (scholarX.load((dir + "/scholar-x.bin").c_str())) liveExpansionScholar(cfg, &scholarX);
      else std::fprintf(stderr, "sw7 move: no %s/scholar-x.bin, expansion search without Scholar-X\n", dir.c_str());
    }
    if (profile == "live-r2" && st.n >= 6) {
      if (!policyStore.load((dir + "/policy-r2p4.bin").c_str()))
        return fail("cannot load " + dir + "/policy-r2p4.bin");
      cfg.policy = &policyStore;
      cfg.puct = true;
      cfg.netCands = true;
      allowPeek = true;  // the gated profile (2026-12-07), reproduced as measured
    }
  } else if (profile != "flat") {
    return fail("unknown profile '" + profile + "' (live, live-r2, flat)");
  }
  for (const auto& [key, val] : overrides) {
    double v = atof(val.c_str());
    if (key == "iters") cfg.iterations = int(v);
    else if (key == "worlds") cfg.worlds = int(v);
    else if (key == "xiters") cfg.xIterations = std::max(0, int(v));
    else if (key == "xworlds") cfg.xWorlds = std::max(0, int(v));
    else if (key == "xleaf") cfg.xLeafRounds = std::max(-2, int(v));
    else if (key == "xscale") cfg.xLeafScale = v;
    else if (key == "roots") cfg.roots = std::max(1, int(v));
    else if (key == "cands") cfg.candidates = int(v);
    else if (key == "tcands") cfg.treeCandidates = int(v);
    else if (key == "explore") cfg.explore = v;
    else if (key == "mw") cfg.marginWeight = v;
    else if (key == "seed") cfg.seed = uint32_t(v);
    else if (key == "allowpeek") allowPeek = v != 0;
    else if (key == "rlhide") rlhide = v != 0;
    else if (key == "net") {
      if (!netStore.load(val.c_str())) return fail("cannot load value net " + val);
      cfg.net = &netStore;
    } else if (key == "hybrid") cfg.netHybrid = v != 0;
    else if (key == "endgame") cfg.endgameTurns = int(v);
    else if (key == "oppmodel") cfg.oppModel = int(v);
    else if (key == "imcmc") cfg.inferMcmc = std::max(0, int(v));
    else if (key == "itries") cfg.inferTries = std::max(1, int(v));
    else if (key == "irepairs") cfg.inferRepairs = std::max(0, int(v));
    else if (key == "netcands") cfg.netCands = v != 0;
    else if (key == "puct") cfg.puct = v != 0;
    else if (key == "policy") {
      if (!policyStore.load(val.c_str())) return fail("cannot load policy net " + val);
      cfg.policy = &policyStore;
    } else if (key == "fast") cfg.fastLater = v != 0, cfg.fastLevel = std::max(1, int(v));
    else if (key == "self") {
      cfg.self = val == "tuned" ? &tunedWeights(st.n) : namedPlan(val);
      if (!cfg.self) return fail("unknown plan '" + val + "'");
    } else if (key == "plans") {
      cfg.plans.clear();
      size_t a = 0;
      while (a <= val.size()) {
        size_t b = val.find(',', a);
        if (b == std::string::npos) b = val.size();
        if (b > a) {
          const ArchitectWeights* w = namedPlan(val.substr(a, b - a));
          if (!w) return fail("unknown plan '" + val.substr(a, b - a) + "'");
          cfg.plans.push_back(w);
        }
        a = b + 1;
      }
    } else if (key == "piters") cfg.planIters = std::max(0, int(v));
    else if (key == "pmargin") cfg.planMargin = v;
    else if (key == "prollout") cfg.planRollout = v != 0;
    else if (key == "rollpol") {
      static PolicyNet rollPol;
      if (!rollPol.load(val.c_str())) return fail("cannot load rollout policy " + val);
      cfg.rolloutPolicy = &rollPol;
    } else if (key == "rollwho") {
      if (val != "all" && val != "me" && val != "opp") return fail("rollwho= takes all, me or opp");
      cfg.rolloutPolicyMe = val != "opp";
      cfg.rolloutPolicyOpp = val != "me";
    }
    else if (key == "xnet") {
      // Scholar-X (SWP3) for the expansion search's xopp / xme / xcands.
      static XPolicyNet xnet;
      if (!xnet.load(val.c_str())) return fail("cannot load Scholar-X net " + val);
      cfg.xPolicy = &xnet;
    } else if (key == "xopp") cfg.xPolicyOpp = v != 0;
    else if (key == "xme") cfg.xPolicyMe = v != 0;
    else if (key == "xcands") cfg.xPolicyCands = std::max(0, int(v));
    else if (key == "xpuct") cfg.xPuct = std::max(0.0, v);
    else if (key == "oppw") {
      // Unknown seats (people, other AIs) modelled with the tuned weights (b43).
      if (val == "tuned") cfg.oppWeights = &tunedWeights(st.n);
      else if (val == "arch") cfg.oppWeights = nullptr;
      else return fail("oppw= takes arch or tuned, not '" + val + "'");
    }
    else return fail("unknown setting '" + key + "'");
  }
  if ((cfg.xPolicyOpp || cfg.xPolicyMe || cfg.xPolicyCands > 0 || cfg.xPuct > 0) && !cfg.xPolicy)
    return fail("xopp / xme / xcands need a Scholar-X net (xnet=)");
  for (const PolicyNet* p : {cfg.policy, cfg.rolloutPolicy}) {
    if (!p) continue;
    if (rlhide) const_cast<PolicyNet*>(p)->hideHands();
    if (!p->hidden && !allowPeek)
      return fail("an SWP1 policy (trained on every hand) would read hands a player never sees: use an SWP2 net, "
                  "rlhide=1 or allowpeek=1");
  }
  cfg.seed ^= uint32_t(st.age) * 131u + uint32_t(st.turn) * 17u + uint32_t(seat);
  Move m = strategistMove(st, seat, cfg, hist);
  if (st.xflags) {
    // Leaders / Cities / Armada: the expansion tuple (cpp-bridge.ts canonXOfAction).
    int c[10];
    canonX(m, st, seat, c);
    for (int k = 0; k < 10; k++) std::printf(k ? " %d" : "%d", c[k]);
    std::printf("\n");
    return 0;
  }
  int c[5];
  canonOf(m, st, seat, c);
  std::printf("%d %d %d %d %d\n", c[0], c[1], c[2], c[3], c[4]);
  return 0;
}

// All-Architect games at one table size: decisions/sec and mean scores.
static int cmdArchBench(int n, int games) {
  auto t0 = std::chrono::steady_clock::now();
  long decisions = 0;
  double total = 0;
  for (int g = 0; g < games; g++) {
    GameState st = createInitialState(uint32_t(g) * 2654435761u + 7u, SideMode::Random, g % 2 == 1, n);
    while (!isGameOver(st)) {
      if (st.phase == Phase::Selecting) {
        for (int i = 0; i < st.n; i++) {
          applySelection(st, i, architectMove(st, i));
          decisions++;
        }
        applyReveal(st);
      } else {
        int ap = activePlayer(st);
        applyPendingAction(st, ap, architectMove(st, ap));
        decisions++;
      }
    }
    GameResult r = scoreFinal(st);
    for (int i = 0; i < n; i++) total += r.totals[i];
  }
  double secs = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
  std::printf("n=%d: %d games, %.1f us/decision, %.1f ms/game, mean score %.1f\n", n, games,
              1e6 * secs / decisions, 1e3 * secs / games, total / (games * n));
  return 0;
}

// Strategist at one seat (rotating) against n-1 Architects, games fanned over
// threads. Prints one line per game and the win rate.
static int cmdDuel(int n, int games, int worlds, int cands, int threads, uint32_t seed0, double mw,
                   int iters, double explore, int treeCands) {
  // SW7_NET=weights.bin: score tree leaves with the value net.
  static ValueNet netStore;
  const ValueNet* valueNet = nullptr;
  if (const char* np = std::getenv("SW7_NET")) {
    if (!netStore.load(np)) {
      std::printf("cannot load value net %s\n", np);
      return 1;
    }
    valueNet = &netStore;
  }
  // SW7_SELFX="x0,x1,…" (log-multipliers) tries a weight set for Strategist's own seat;
  // SW7_SELFX=0 forces plain Architect weights.
  ArchitectWeights selfW = ARCHITECT_WEIGHTS;
  bool selfOverride = false;
  if (const char* sx = std::getenv("SW7_SELFX")) {
    selfOverride = true;
    double x[ARCHITECT_TUNABLES] = {};
    int i = 0;
    for (const char* p = sx; *p && i < ARCHITECT_TUNABLES; i++) {
      x[i] = atof(p);
      const char* c = std::strchr(p, ',');
      if (!c) break;
      p = c + 1;
    }
    selfW = architectWeightsFromLog(x);
  }
  // SW7_GAMES="6,36" replays just those game numbers (games = how many to play).
  std::vector<int> only;
  if (const char* og = std::getenv("SW7_GAMES"))
    for (const char* p = og; *p;) {
      only.push_back(atoi(p));
      const char* c = std::strchr(p, ',');
      if (!c) break;
      p = c + 1;
    }
  std::atomic<int> next{0};
  std::mutex mu;
  int wins = 0, done = 0;
  double marginSum = 0;
  auto t0 = std::chrono::steady_clock::now();
  auto worker = [&] {
    while (true) {
      int gi = next++;
      if (gi >= games) return;
      int g = only.empty() ? gi : only[gi % only.size()];
      uint32_t seed = seed0 + uint32_t(g) * 2654435761u;
      bool edifice = g % 2 == 1;
      int me = g % n;
      GameState st = createInitialState(seed, SideMode::Random, edifice, n);
      StrategistConfig cfg;
      cfg.worlds = worlds;
      cfg.candidates = cands;
      cfg.marginWeight = mw;
      cfg.iterations = iters;
      cfg.explore = explore;
      cfg.treeCandidates = treeCands;
      cfg.peek = std::getenv("SW7_PEEK") ? atoi(std::getenv("SW7_PEEK")) : 0;
      cfg.self = selfOverride ? &selfW : strategistSelfWeights(n);
      cfg.fastLater = std::getenv("SW7_FAST") != nullptr;
      cfg.fastLevel = std::getenv("SW7_FAST") ? std::max(1, atoi(std::getenv("SW7_FAST"))) : 1;
      cfg.net = valueNet;
      cfg.netHybrid = std::getenv("SW7_HYBRID") != nullptr;
      cfg.branchObs = std::getenv("SW7_OBS") != nullptr;
      cfg.seed = seed ^ 0xA5A5A5A5u;
      History hist;
      // The others are Architects; SW7_NOINFER=1 keeps their picks from being read.
      for (int i = 0; i < n; i++) hist.architect[i] = i != me && !std::getenv("SW7_NOINFER");
      while (!isGameOver(st)) {
        if (st.phase == Phase::Selecting) {
          Move picks[MAX_N];
          for (int i = 0; i < n; i++)
            picks[i] = i == me ? strategistMove(st, i, cfg, hist) : architectMove(st, i);
          for (int i = 0; i < n; i++) applySelection(st, i, picks[i]);
          recordReveal(hist, st);
          applyReveal(st);
        } else {
          int ap = activePlayer(st);
          Move m = ap == me ? strategistMove(st, ap, cfg, hist) : architectMove(st, ap);
          recordPending(hist, st, ap, m);
          applyPendingAction(st, ap, m);
        }
      }
      GameResult r = scoreFinal(st);
      int best = -1000;
      for (int i = 0; i < n; i++)
        if (i != me) best = std::max(best, r.totals[i]);
      std::lock_guard<std::mutex> lk(mu);
      done++;
      bool won = r.winner == me;
      wins += won;
      marginSum += r.totals[me] - best;
      std::printf("game %d seed %u ed %d seat %d: %s %d vs best %d  [%d/%d]\n", g, seed, int(edifice), me,
                  won ? "WIN " : "LOSS", r.totals[me], best, wins, done);
      std::fflush(stdout);
    }
  };
  std::vector<std::thread> pool;
  for (int t = 0; t < threads; t++) pool.emplace_back(worker);
  for (auto& t : pool) t.join();
  double secs = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
  std::printf("n=%d worlds=%d cands=%d iters=%d: %d/%d wins (%.1f%%), mean margin %+.1f, %.0f s\n", n,
              worlds, cands, iters, wins, games, 100.0 * wins / games, marginSum / games, secs);
  return 0;
}

// ── Tuning a weight set for one seat against default Architects (sep-CMA-ES) ──
// One game: seat `me` plays `mine`, everyone else default Architect.
static void tunedGame(uint32_t seed, int n, bool edifice, int me, const ArchitectWeights& mine,
                      bool& won, int& margin) {
  GameState st = createInitialState(seed, SideMode::Random, edifice, n);
  while (!isGameOver(st)) {
    if (st.phase == Phase::Selecting) {
      Move picks[MAX_N];
      for (int i = 0; i < n; i++) picks[i] = architectMove(st, i, i == me ? mine : ARCHITECT_WEIGHTS);
      for (int i = 0; i < n; i++) {
        st.selections[i] = picks[i];
        st.hasSelection[i] = true;
      }
      st.phase = Phase::Revealing;
      applyReveal(st);
    } else {
      int ap = activePlayer(st);
      applyPendingAction(st, ap, architectMove(st, ap, ap == me ? mine : ARCHITECT_WEIGHTS));
    }
  }
  GameResult r = scoreFinal(st);
  int best = -1000;
  for (int i = 0; i < n; i++)
    if (i != me) best = std::max(best, r.totals[i]);
  won = r.winner == me;
  margin = r.totals[me] - best;
}

// Fitness of each candidate over the same `games` seeds (paired), in parallel.
static void tuneEval(const std::vector<std::vector<double>>& xs, const std::vector<int>& ns, int games,
                     uint32_t seed0, int threads, std::vector<double>& fit, std::vector<double>& wr) {
  int C = int(xs.size());
  std::vector<ArchitectWeights> ws(C);
  for (int c = 0; c < C; c++) ws[c] = architectWeightsFromLog(xs[c].data());
  std::vector<std::atomic<int>> wins(C), marg(C);
  for (int c = 0; c < C; c++) wins[c] = 0, marg[c] = 0;
  std::atomic<long> next{0};
  long total = long(C) * games;
  auto worker = [&] {
    while (true) {
      long t = next++;
      if (t >= total) return;
      int c = int(t / games), g = int(t % games);
      int n = ns[g % ns.size()];
      bool won;
      int m;
      tunedGame(seed0 + uint32_t(g) * 2654435761u, n, (g / ns.size()) % 2 == 1, (g / 2) % n, ws[c], won, m);
      wins[c] += won;
      marg[c] += m;
    }
  };
  std::vector<std::thread> pool;
  for (int t = 0; t < threads; t++) pool.emplace_back(worker);
  for (auto& t : pool) t.join();
  fit.assign(C, 0);
  wr.assign(C, 0);
  for (int c = 0; c < C; c++) {
    wr[c] = double(wins[c]) / games;
    fit[c] = wr[c] + 0.01 * double(marg[c]) / games;
  }
}

static int cmdTune(const char* sizes, int gens, int lambda, int games, int threads, uint32_t seed) {
  std::vector<int> ns;
  for (const char* p = sizes; *p; p++)
    if (*p >= '3' && *p <= '7') ns.push_back(*p - '0');
  const int N = ARCHITECT_TUNABLES;
  int mu = lambda / 2;
  std::vector<double> wts(mu);
  double sw = 0, sw2 = 0;
  for (int i = 0; i < mu; i++) wts[i] = std::log(mu + 0.5) - std::log(i + 1.0), sw += wts[i];
  for (double& w : wts) w /= sw, sw2 += w * w;
  double mueff = 1 / sw2;
  double cs = (mueff + 2) / (N + mueff + 5);
  double ds = 1 + 2 * std::max(0.0, std::sqrt((mueff - 1) / (N + 1)) - 1) + cs;
  double cc = (4 + mueff / N) / (N + 4 + 2 * mueff / N);
  double c1 = 2 / ((N + 1.3) * (N + 1.3) + mueff) * (N + 2) / 3.0;
  double cmu = std::min(1 - c1, 2 * (mueff - 2 + 1 / mueff) / ((N + 2) * (N + 2) + mueff) * (N + 2) / 3.0);
  double chiN = std::sqrt(double(N)) * (1 - 1.0 / (4 * N) + 1.0 / (21.0 * N * N));
  std::vector<double> m(N, 0.0), C(N, 1.0), pc(N, 0.0), ps(N, 0.0);
  double sigma = 0.3;
  Rng rng(seed * 7919u + 13u);
  auto gauss = [&] {
    double u1 = std::max(1e-12, rng.next()), u2 = rng.next();
    return std::sqrt(-2 * std::log(u1)) * std::cos(6.283185307179586 * u2);
  };
  for (int gen = 0; gen < gens; gen++) {
    std::vector<std::vector<double>> z(lambda, std::vector<double>(N)), y = z, x = z;
    for (int k = 0; k < lambda; k++)
      for (int i = 0; i < N; i++) {
        z[k][i] = gauss();
        y[k][i] = std::sqrt(C[i]) * z[k][i];
        x[k][i] = m[i] + sigma * y[k][i];
      }
    std::vector<std::vector<double>> evalX = x;
    evalX.push_back(m);
    evalX.push_back(std::vector<double>(N, 0.0));
    std::vector<double> fit, wr;
    tuneEval(evalX, ns, games, seed * 1000003u + uint32_t(gen) * 7777u, threads, fit, wr);
    std::vector<int> idx(lambda);
    for (int k = 0; k < lambda; k++) idx[k] = k;
    std::sort(idx.begin(), idx.end(), [&](int a, int b) { return fit[a] > fit[b]; });
    std::vector<double> yw(N, 0.0), zw(N, 0.0);
    for (int j = 0; j < mu; j++)
      for (int i = 0; i < N; i++) {
        yw[i] += wts[j] * y[idx[j]][i];
        zw[i] += wts[j] * z[idx[j]][i];
      }
    double psn = 0;
    for (int i = 0; i < N; i++) {
      m[i] += sigma * yw[i];
      ps[i] = (1 - cs) * ps[i] + std::sqrt(cs * (2 - cs) * mueff) * zw[i];
      psn += ps[i] * ps[i];
    }
    psn = std::sqrt(psn);
    bool hsig = psn / std::sqrt(1 - std::pow(1 - cs, 2.0 * (gen + 1))) / chiN < 1.4 + 2.0 / (N + 1);
    for (int i = 0; i < N; i++) {
      pc[i] = (1 - cc) * pc[i] + (hsig ? std::sqrt(cc * (2 - cc) * mueff) * yw[i] : 0);
      double rank = 0;
      for (int j = 0; j < mu; j++) rank += wts[j] * y[idx[j]][i] * y[idx[j]][i];
      C[i] = (1 - c1 - cmu) * C[i] + c1 * (pc[i] * pc[i] + (hsig ? 0 : cc * (2 - cc) * C[i])) + cmu * rank;
    }
    sigma *= std::exp((cs / ds) * (psn / chiN - 1));
    std::printf("gen %3d  best %.3f  mean-x %.3f (win %.3f)  default %.3f (win %.3f)  sigma %.3f\n", gen,
                fit[idx[0]], fit[lambda], wr[lambda], fit[lambda + 1], wr[lambda + 1], sigma);
    std::printf("  x:");
    for (int i = 0; i < N; i++) std::printf(" %s=%.3f", ARCHITECT_TUNABLE_NAMES[i], m[i]);
    std::printf("\n");
    std::fflush(stdout);
  }
  return 0;
}

// ── Tuning Mason's Leaders / Cities / Armada weights (sep-CMA-ES, `sw7 xtune`) ──
// Each game's expansions are drawn from the seed: one of the 7 non-empty Leaders /
// Cities / Armada sets, Edifice half the time. One seat plays the candidate
// expansion block on Mason's tuned base weights, every other seat Mason itself
// (tunedWeights(n), tuned.hpp), so a candidate is judged against the current bot.
static uint8_t xGameFlags(uint32_t seed, bool& edifice) {
  Rng r(seed ^ 0x51ed27a5u);
  uint8_t flags = uint8_t(1 + r.below(7));
  edifice = r.next() < 0.5;
  return flags;
}

static ArchitectWeights masonWith(int n, const double* xlog) {
  ArchitectWeights w = tunedWeights(n);
  w.x = expansionWeightsFromLog(xlog);
  return w;
}

// Plays one expansion game; `weightsOf(seat)` names each seat's weights. Totals out.
template <class F>
static GameResult xMasonGame(uint32_t seed, int n, uint8_t flags, bool edifice, F weightsOf) {
  GameState st = createInitialState(seed, SideMode::Random, edifice, n, flags);
  while (!isGameOver(st)) {
    if (st.phase == Phase::Selecting) {
      Move picks[MAX_N];
      bool pick[MAX_N] = {};
      for (int i = 0; i < n; i++)
        if (!st.hasSelection[i]) {
          picks[i] = architectMove(st, i, weightsOf(i));
          pick[i] = true;
        }
      for (int i = 0; i < n; i++)
        if (pick[i]) applySelection(st, i, picks[i]);
      if (st.phase == Phase::Revealing) applyReveal(st);
    } else if (st.phase == Phase::Revealing) {
      applyReveal(st);
    } else {
      int ap = activePlayer(st);
      applyPendingAction(st, ap, architectMove(st, ap, weightsOf(ap)));
    }
  }
  return scoreFinal(st);
}

static int cmdXTune(int n, int gens, int lambda, int games, int threads, uint32_t seed) {
  if (n < MIN_N || n > MAX_N) return std::fprintf(stderr, "xtune: table size 3-7\n"), 1;
  const int N = EXPANSION_TUNABLES;
  std::printf("xtune n=%d gens=%d lambda=%d games=%d seed=%u (src %s, git %s %s)\n", n, gens, lambda, games, seed,
              SW7_SRC_HASH, SW7_GIT_SHA, SW7_GIT_DIRTY);
  const ArchitectWeights field = tunedWeights(n);
  auto evaluate = [&](const std::vector<std::vector<double>>& xs, uint32_t seed0, std::vector<double>& fit,
                      std::vector<double>& wr) {
    int C = int(xs.size());
    std::vector<ArchitectWeights> ws(C);
    for (int c = 0; c < C; c++) ws[c] = masonWith(n, xs[c].data());
    std::vector<std::atomic<int>> wins(C), marg(C);
    for (int c = 0; c < C; c++) wins[c] = 0, marg[c] = 0;
    std::atomic<long> next{0};
    long total = long(C) * games;
    auto worker = [&] {
      while (true) {
        long t = next++;
        if (t >= total) return;
        int c = int(t / games), g = int(t % games);
        uint32_t s = seed0 + uint32_t(g) * 2654435761u;
        bool edifice;
        uint8_t flags = xGameFlags(s, edifice);
        int me = (g / 2) % n;
        GameResult r = xMasonGame(s, n, flags, edifice, [&](int i) -> const ArchitectWeights& {
          return i == me ? ws[c] : field;
        });
        int best = -1000;
        for (int i = 0; i < n; i++)
          if (i != me) best = std::max(best, r.totals[i]);
        wins[c] += r.winner == me;
        marg[c] += r.totals[me] - best;
      }
    };
    std::vector<std::thread> pool;
    for (int t = 0; t < threads; t++) pool.emplace_back(worker);
    for (auto& t : pool) t.join();
    fit.assign(C, 0);
    wr.assign(C, 0);
    for (int c = 0; c < C; c++) {
      wr[c] = double(wins[c]) / games;
      fit[c] = wr[c] + 0.01 * double(marg[c]) / games;
    }
  };
  // sep-CMA-ES, as cmdTune.
  int mu = lambda / 2;
  std::vector<double> wts(mu);
  double sw = 0, sw2 = 0;
  for (int i = 0; i < mu; i++) wts[i] = std::log(mu + 0.5) - std::log(i + 1.0), sw += wts[i];
  for (double& w : wts) w /= sw, sw2 += w * w;
  double mueff = 1 / sw2;
  double cs = (mueff + 2) / (N + mueff + 5);
  double ds = 1 + 2 * std::max(0.0, std::sqrt((mueff - 1) / (N + 1)) - 1) + cs;
  double cc = (4 + mueff / N) / (N + 4 + 2 * mueff / N);
  double c1 = 2 / ((N + 1.3) * (N + 1.3) + mueff) * (N + 2) / 3.0;
  double cmu = std::min(1 - c1, 2 * (mueff - 2 + 1 / mueff) / ((N + 2) * (N + 2) + mueff) * (N + 2) / 3.0);
  double chiN = std::sqrt(double(N)) * (1 - 1.0 / (4 * N) + 1.0 / (21.0 * N * N));
  std::vector<double> m(N, 0.0), C(N, 1.0), pc(N, 0.0), ps(N, 0.0);
  double sigma = 0.3;
  Rng rng(seed * 7919u + 13u);
  auto gauss = [&] {
    double u1 = std::max(1e-12, rng.next()), u2 = rng.next();
    return std::sqrt(-2 * std::log(u1)) * std::cos(6.283185307179586 * u2);
  };
  auto t0 = std::chrono::steady_clock::now();
  for (int gen = 0; gen < gens; gen++) {
    std::vector<std::vector<double>> z(lambda, std::vector<double>(N)), y = z, x = z;
    for (int k = 0; k < lambda; k++)
      for (int i = 0; i < N; i++) {
        z[k][i] = gauss();
        y[k][i] = std::sqrt(C[i]) * z[k][i];
        x[k][i] = m[i] + sigma * y[k][i];
      }
    std::vector<std::vector<double>> evalX = x;
    evalX.push_back(m);
    evalX.push_back(std::vector<double>(N, 0.0));
    std::vector<double> fit, wr;
    evaluate(evalX, seed * 1000003u + uint32_t(gen) * 7777u, fit, wr);
    std::vector<int> idx(lambda);
    for (int k = 0; k < lambda; k++) idx[k] = k;
    std::sort(idx.begin(), idx.end(), [&](int a, int b) { return fit[a] > fit[b]; });
    std::vector<double> yw(N, 0.0), zw(N, 0.0);
    for (int j = 0; j < mu; j++)
      for (int i = 0; i < N; i++) {
        yw[i] += wts[j] * y[idx[j]][i];
        zw[i] += wts[j] * z[idx[j]][i];
      }
    double psn = 0;
    for (int i = 0; i < N; i++) {
      m[i] += sigma * yw[i];
      ps[i] = (1 - cs) * ps[i] + std::sqrt(cs * (2 - cs) * mueff) * zw[i];
      psn += ps[i] * ps[i];
    }
    psn = std::sqrt(psn);
    bool hsig = psn / std::sqrt(1 - std::pow(1 - cs, 2.0 * (gen + 1))) / chiN < 1.4 + 2.0 / (N + 1);
    for (int i = 0; i < N; i++) {
      pc[i] = (1 - cc) * pc[i] + (hsig ? std::sqrt(cc * (2 - cc) * mueff) * yw[i] : 0);
      double rank = 0;
      for (int j = 0; j < mu; j++) rank += wts[j] * y[idx[j]][i] * y[idx[j]][i];
      C[i] = (1 - c1 - cmu) * C[i] + c1 * (pc[i] * pc[i] + (hsig ? 0 : cc * (2 - cc) * C[i])) + cmu * rank;
    }
    sigma *= std::exp((cs / ds) * (psn / chiN - 1));
    double secs = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
    std::printf("gen %3d  best %.3f  mean-x %.3f (win %.3f)  default %.3f (win %.3f)  sigma %.3f  %.0f s\n", gen,
                fit[idx[0]], fit[lambda], wr[lambda], fit[lambda + 1], wr[lambda + 1], sigma, secs);
    std::printf("  x:");
    for (int i = 0; i < N; i++) std::printf(" %s=%.3f", EXPANSION_TUNABLE_NAMES[i], m[i]);
    std::printf("\n  xvec:");
    for (int i = 0; i < N; i++) std::printf("%s%.6f", i ? "," : "", m[i]);
    std::printf("\n");
    std::fflush(stdout);
  }
  return 0;
}

// `sw7 xbench <n> <a-xvec|0> <b-xvec|0> [deals] [threads] [seed] [flags]` — paired bench of two
// expansion blocks on Mason's tuned base weights (xvec = EXPANSION_TUNABLES comma-separated
// log-multipliers, `0` = the defaults). Every deal is played twice, side a on the even seats
// then on the odd ones, so a holds half the seats over the pair (par = 50 % of games won by a
// seat of a). Flags: one set (1-7, Edifice drawn half the time) or 0 = drawn per deal as xtune
// does. Per pair: a's win share and the margin (a's mean seat minus b's), with 95 % intervals,
// overall and per flag set.
static bool parseXVec(const char* s, std::vector<double>& out) {
  out.assign(EXPANSION_TUNABLES, 0.0);
  if (std::strcmp(s, "0") == 0) return true;
  const char* p = s;
  for (int i = 0; i < EXPANSION_TUNABLES; i++) {
    char* end;
    out[i] = std::strtod(p, &end);
    if (end == p) return false;
    p = end;
    if (*p == ',') p++;
  }
  return true;
}

static int cmdXBench(int argc, char** argv) {
  if (argc < 5) return std::fprintf(stderr, "xbench <n> <a-xvec|0> <b-xvec|0> [deals] [threads] [seed] [flags]\n"), 1;
  int n = atoi(argv[2]);
  std::vector<double> xa, xb;
  if (n < MIN_N || n > MAX_N || !parseXVec(argv[3], xa) || !parseXVec(argv[4], xb))
    return std::fprintf(stderr, "xbench: bad arguments\n"), 1;
  int deals = argc > 5 ? atoi(argv[5]) : 400;
  int threads = argc > 6 ? atoi(argv[6]) : 8;
  uint32_t seed = argc > 7 ? uint32_t(strtoul(argv[7], nullptr, 10)) : 1;
  int onlyFlags = argc > 8 ? atoi(argv[8]) : 0;
  const ArchitectWeights wa = masonWith(n, xa.data()), wb = masonWith(n, xb.data());
  struct Pair {
    int flags;
    double share, margin;
  };
  std::vector<Pair> pairs(deals);
  std::atomic<int> next{0};
  auto worker = [&] {
    while (true) {
      int d = next++;
      if (d >= deals) return;
      uint32_t s = seed * 2246822519u + uint32_t(d) * 2654435761u + 0x7f4a7c15u;
      bool edifice;
      uint8_t flags = xGameFlags(s, edifice);
      if (onlyFlags) flags = uint8_t(onlyFlags);
      double share = 0, margin = 0;
      for (int side = 0; side < 2; side++) {
        auto isA = [&](int i) { return i % 2 == side; };
        GameResult r = xMasonGame(s, n, flags, edifice, [&](int i) -> const ArchitectWeights& {
          return isA(i) ? wa : wb;
        });
        double sa = 0, sb = 0;
        int na = 0, nb = 0;
        for (int i = 0; i < n; i++)
          if (isA(i)) sa += r.totals[i], na++;
          else sb += r.totals[i], nb++;
        share += isA(r.winner) ? 0.5 : 0;
        margin += 0.5 * (sa / na - sb / nb);
      }
      pairs[d] = {flags, share, margin};
    }
  };
  auto t0 = std::chrono::steady_clock::now();
  std::vector<std::thread> pool;
  for (int t = 0; t < threads; t++) pool.emplace_back(worker);
  for (auto& t : pool) t.join();
  double secs = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
  auto report = [&](const char* label, int flags) {
    double s1 = 0, s2 = 0, m1 = 0, m2 = 0;
    int k = 0;
    for (const Pair& p : pairs)
      if (flags < 0 || p.flags == flags) s1 += p.share, s2 += p.share * p.share, m1 += p.margin, m2 += p.margin * p.margin, k++;
    if (k < 2) return;
    double sm = s1 / k, mm = m1 / k;
    double ss = std::sqrt(std::max(0.0, (s2 - k * sm * sm) / (k - 1)) / k);
    double ms = std::sqrt(std::max(0.0, (m2 - k * mm * mm) / (k - 1)) / k);
    std::printf("%-8s pairs %4d  a-win %.1f%% ±%.1f  margin %+.2f ±%.2f\n", label, k, 100 * sm, 196 * ss, mm, 1.96 * ms);
  };
  std::printf("xbench n=%d deals=%d seed=%u flags=%d (%.0f s; src %s)\n", n, deals, seed, onlyFlags, secs, SW7_SRC_HASH);
  report("all", -1);
  static const char* const NAMES[8] = {"", "L", "C", "LC", "A", "LA", "CA", "LCA"};
  for (int f = 1; f < 8; f++) report(NAMES[f], f);
  return 0;
}

// Training data for the value net: noisy all-Architect games (each pick is,
// with probability 0.15, one of Architect's top three card uses instead),
// sampling ~1/3 of the selection points; every seat's view of a sampled point is
// one record: VAL_FEATS floats, then won (0/1), then margin over the best other.
// Format 2: header {magic "DVW2", features, columns after the features}; each
// record = features, won share, margin, game number (for a split by game).
// With `net`: each seat of a game plays the net's strong-play policy (60%) or
// Architect (40%), 15% top-3 noise either way — self-play data for the next net.
// With `plan` (valdata ... plan=<name>): one seat per game, drawn at random,
// follows that plan's weights (architect.hpp namedPlan) in the game and in every
// label play-out, and only its own view is recorded — the leaf values a plan
// tree needs ("I follow the plan, the others are Architects"). `sizes` limits
// the table sizes (e.g. 67).
static int cmdValData(int games, const char* out, uint32_t seed0, int threads, int soft, const ValueNet* net,
                      const ArchitectWeights* plan = nullptr, const std::string& sizes = "") {
  FILE* f = std::fopen(out, "wb");
  if (!f) return 1;
  int32_t header[3] = {0x32575644 /* "DVW2" */, VAL_FEATS, 3};
  std::fwrite(header, 4, 3, f);
  std::atomic<int> next{0};
  std::mutex mu;
  long records = 0;
  auto worker = [&] {
    std::vector<float> buf;
    while (true) {
      int g = next++;
      if (g >= games) return;
      Rng rng(seed0 * 7919u + uint32_t(g) * 2654435761u + 1u);
      int n = MIN_N + rng.below(MAX_N - MIN_N + 1);
      if (!sizes.empty()) n = sizes[rng.below(int(sizes.size()))] - '0';
      GameState st = createInitialState(rng.s ^ 0x9E3779B9u, SideMode::Random, rng.next() < 0.5, n);
      const int planner = plan ? rng.below(n) : -1;
      std::vector<GameState> points;
      MoveBuffer legal;
      static thread_local double values[MAX_MOVES];
      bool usesNet[MAX_N] = {};
      for (int i = 0; i < n; i++) usesNet[i] = net && rng.next() < 0.6;
      auto pick = [&](const GameState& s, int seat) {
        int best = usesNet[seat]       ? opponentNetRank(s, seat, *net, legal, values)
                   : seat == planner ? architectRank(s, seat, legal, values, *plan)
                                     : architectRank(s, seat, legal, values);
        if (legal.count <= 1 || rng.next() >= 0.15) return legal.moves[best < 0 ? 0 : best];
        int order[MAX_MOVES];
        for (int i = 0; i < legal.count; i++) order[i] = i;
        std::sort(order, order + legal.count, [&](int a, int b) { return values[a] > values[b]; });
        return legal.moves[order[rng.below(std::min(3, legal.count))]];
      };
      while (!isGameOver(st)) {
        if (st.phase == Phase::Selecting) {
          if (rng.next() < 0.35) points.push_back(st);
          Move p[MAX_N];
          for (int i = 0; i < n; i++) p[i] = pick(st, i);
          for (int i = 0; i < n; i++) {
            st.selections[i] = p[i];
            st.hasSelection[i] = true;
          }
          st.phase = Phase::Revealing;
          applyReveal(st);
        } else {
          int ap = activePlayer(st);
          applyPendingAction(st, ap, pick(st, ap));
        }
      }
      GameResult r = scoreFinal(st);
      buf.clear();
      // Labels: the game's own end plus `soft` more noisy play-outs from the
      // point, averaged (win share and margin per seat).
      for (const GameState& pt : points) {
        double win[MAX_N] = {}, mar[MAX_N] = {};
        auto add = [&](const GameResult& res) {
          for (int s = 0; s < n; s++) {
            int best = -1000;
            for (int o = 0; o < n; o++)
              if (o != s) best = std::max(best, res.totals[o]);
            win[s] += res.winner == s;
            mar[s] += res.totals[s] - best;
          }
        };
        add(r);
        for (int k = 0; k < soft; k++) {
          GameState g = pt;
          while (!isGameOver(g)) {
            if (g.phase == Phase::Selecting) {
              Move p[MAX_N];
              for (int i = 0; i < n; i++) p[i] = pick(g, i);
              for (int i = 0; i < n; i++) {
                g.selections[i] = p[i];
                g.hasSelection[i] = true;
              }
              g.phase = Phase::Revealing;
              applyReveal(g);
            } else {
              int ap = activePlayer(g);
              applyPendingAction(g, ap, pick(g, ap));
            }
          }
          add(scoreFinal(g));
        }
        for (int s = 0; s < n; s++) {
          if (plan && s != planner) continue;
          size_t at = buf.size();
          buf.resize(at + VAL_FEATS + 3);
          valueFeatures(pt, s, &buf[at]);
          buf[at + VAL_FEATS] = float(win[s] / (soft + 1));
          buf[at + VAL_FEATS + 1] = float(mar[s] / (soft + 1));
          buf[at + VAL_FEATS + 2] = float(g);  // game number in this file (exact below 2^24)
        }
      }
      std::lock_guard<std::mutex> lk(mu);
      std::fwrite(buf.data(), 4, buf.size(), f);
      records += long(buf.size() / (VAL_FEATS + 3));
    }
  };
  std::vector<std::thread> pool;
  for (int t = 0; t < threads; t++) pool.emplace_back(worker);
  for (auto& t : pool) t.join();
  std::fclose(f);
  std::printf("%ld records from %d games (labels: game + %d play-outs, seed %u%s%s%s%s) -> %s\n", records, games,
              soft, seed0, plan ? ", plan seat only" : "", sizes.empty() ? "" : ", sizes ", sizes.c_str(),
              net ? ", net seats" : "", out);
  return 0;
}

namespace sw {
int arenaMain(int argc, char** argv);     // cli/arena.cpp
int selfplayMain(int argc, char** argv);  // cli/selfplay.cpp
int inferbenchMain(int argc, char** argv);  // cli/inferbench.cpp
int leafMain(int argc, char** argv);        // cli/leaf.cpp (leafdata, leafbench)
int rlMain(int argc, char** argv);          // cli/rl.cpp (rlgen)
int rlxMain(int argc, char** argv);         // cli/rlx.cpp (rlgenx: Scholar-X self-play)
int xevalMain(int argc, char** argv);       // cli/rlx.cpp (xeval)
int xoracleMain(int argc, char** argv);     // cli/xoracle.cpp (Oracle in expansion games)
}

// <out>.json beside a valdata file: how its positions were played and what its
// labels mean, so a net trained on it can say what it learned (value_train.py
// copies it into the net's report).
static void writeValDataManifest(const char* out, int games, uint32_t seed, int soft, const std::string& net,
                                 const std::string& plan, const std::string& sizes) {
  FILE* j = std::fopen((std::string(out) + ".json").c_str(), "w");
  if (!j) return;
  char when[32];
  std::time_t t = std::time(nullptr);
  std::strftime(when, sizeof when, "%Y-%m-%dT%H:%M:%SZ", std::gmtime(&t));
  std::fprintf(j,
               "{\n \"kind\": \"valdata\",\n \"created\": \"%s\",\n \"src_hash\": \"%s\",\n \"git\": \"%s\",\n"
               " \"git_tree\": \"%s\",\n \"games\": %d,\n \"seed\": %u,\n \"sizes\": \"%s\",\n"
               " \"positions\": {\"point_rate\": 0.35, \"seats\": \"%s\", \"noise\": 0.15, \"plan\": \"%s\"},\n"
               " \"labels\": {\"kind\": \"noisy\", \"policy\": \"the game's own end plus %d play-outs by the same"
               " seat policies, 15%% top-3 noise\", \"soft\": %d, \"net\": \"%s\", \"net_share\": %g},\n"
               " \"cols\": [\"win\", \"margin\", \"game\"]\n}\n",
               when, SW7_SRC_HASH, SW7_GIT_SHA, SW7_GIT_DIRTY, games, seed, sizes.empty() ? "34567" : sizes.c_str(),
               net.empty() ? "Architect" : "net strong-play 60% / Architect 40%", plan.c_str(), soft, soft, net.c_str(),
               net.empty() ? 0.0 : 0.6);
  std::fclose(j);
}

// A saved value net scored on a fixed valdata file: loss against its (averaged)
// labels and a calibration table — the same numbers the trainer prints, from
// the C++ forward pass the search uses.
static int cmdValTest(const char* netPath, const char* dataPath) {
  ValueNet net;
  if (!net.load(netPath)) {
    std::printf("cannot load %s\n", netPath);
    return 1;
  }
  FILE* f = std::fopen(dataPath, "rb");
  if (!f) return 1;
  int32_t head[3];
  if (std::fread(head, 4, 3, f) != 3 || head[0] != 0x32575644 || head[1] != VAL_FEATS) {
    std::printf("%s: not a format-2 valdata file with %d features\n", dataPath, VAL_FEATS);
    return 1;
  }
  int cols = VAL_FEATS + head[2];
  std::vector<float> row(cols);
  double loss = 0;
  long n = 0, bucketN[10] = {};
  double bucketY[10] = {};
  while (std::fread(row.data(), 4, cols, f) == size_t(cols)) {
    double p = std::min(1 - 1e-7, std::max(1e-7, net.eval(row.data())));
    double y = row[VAL_FEATS];
    loss -= y * std::log(p) + (1 - y) * std::log(1 - p);
    int b = std::min(9, int(p * 10));
    bucketN[b]++;
    bucketY[b] += y;
    n++;
  }
  std::fclose(f);
  std::printf("%s on %s: loss %.4f over %ld records\n", netPath, dataPath, loss / std::max(1L, n), n);
  for (int b = 0; b < 10; b++)
    if (bucketN[b]) std::printf("  predicted %.1f-%.1f: actual %.3f (%ld)\n", b / 10.0, (b + 1) / 10.0, bucketY[b] / bucketN[b], bucketN[b]);
  return 0;
}

// `sw7 side [threads= budget= worlds= seed= self= table=]` — Strategist's wonder
// side. stdin: "n edifice seat", n wonder ids, n dealt sides (0=A 1=B), and with
// Edifice the 3 project ids. stdout: "A" or "B", then a JSON line.
static int cmdSide(int argc, char** argv) {
  SideConfig cfg;
  for (int i = 2; i < argc; i++) {
    const char* eq = std::strchr(argv[i], '=');
    if (!eq) continue;
    std::string k(argv[i], eq - argv[i]), v(eq + 1);
    if (k == "threads") cfg.threads = std::max(1, std::atoi(v.c_str()));
    else if (k == "budget") cfg.budgetMs = std::atof(v.c_str());
    else if (k == "worlds") cfg.maxWorlds = std::max(1, std::atoi(v.c_str()));
    else if (k == "minworlds") cfg.minWorlds = std::max(1, std::atoi(v.c_str()));
    else if (k == "seed") cfg.seed = uint32_t(std::strtoul(v.c_str(), nullptr, 10));
    else if (k == "self") {
      cfg.self = namedPlan(v);
      if (!cfg.self) return std::fprintf(stderr, "sw7 side: unknown plan '%s'\n", v.c_str()), 1;
    } else if (k == "table" && !loadSideTable(v))
      return std::fprintf(stderr, "sw7 side: cannot read %s\n", v.c_str()), 1;
  }
  int n = 0, ed = 0, seat = 0;
  if (!(std::cin >> n >> ed >> seat) || n < MIN_N || n > MAX_N || seat < 0 || seat >= n) {
    std::fprintf(stderr, "sw7 side: bad header\n");
    return 1;
  }
  GameState pub = createInitialState(1, SideMode::Random, ed != 0, n);
  for (int i = 0; i < n; i++) {
    int w = 0;
    std::cin >> w;
    pub.players[i].wonderId = uint8_t(w);
  }
  for (int i = 0; i < n; i++) {
    int s = 0;
    std::cin >> s;
    pub.players[i].side = uint8_t(s != 0);
  }
  if (ed)
    for (int a = 0; a < 3; a++) {
      int id = 0;
      std::cin >> id;
      pub.edifices[a].edificeId = uint8_t(id);
    }
  if (!std::cin) {
    std::fprintf(stderr, "sw7 side: truncated input\n");
    return 1;
  }
  SideChoice c = chooseSide(pub, seat, cfg);
  std::printf("%s\n{\"side\":\"%s\",\"delta\":%.5f,\"se\":%.5f,\"worlds\":%d,\"ms\":%.0f}\n",
              c.side ? "B" : "A", c.side ? "B" : "A", c.delta, c.se, c.worlds, c.ms);
  return 0;
}

// `sw7 sidetable [sizes=3,4,5,6,7] [games=2000] [threads=] [table=<prior>] [seed=]` —
// Architect's side table by paired all-Architect self-play: per size, Edifice
// off/on and wonder, `games` deals with that wonder in seat 0, each played with
// side A and side B (other seats pick by the prior table, else keep the dealt
// side). Prints "n edifice wonder dWin dMargin seWin seMargin games" lines; a
// win delta inside 2 SE is written as 0 so the margin decides.
static int cmdSideTable(int argc, char** argv) {
  std::vector<int> sizes = {3, 4, 5, 6, 7};
  int games = 2000, threads = 1;
  uint32_t seed = 0x51DE5u;
  for (int i = 2; i < argc; i++) {
    const char* eq = std::strchr(argv[i], '=');
    if (!eq) continue;
    std::string k(argv[i], eq - argv[i]), v(eq + 1);
    if (k == "games") games = std::max(2, std::atoi(v.c_str()));
    else if (k == "threads") threads = std::max(1, std::atoi(v.c_str()));
    else if (k == "seed") seed = uint32_t(std::strtoul(v.c_str(), nullptr, 10));
    else if (k == "sizes") {
      sizes.clear();
      for (const char* p = v.c_str(); *p;) {
        sizes.push_back(std::atoi(p));
        while (*p && *p != ',') p++;
        if (*p) p++;
      }
    } else if (k == "table" && !loadSideTable(v))
      return std::fprintf(stderr, "sw7 sidetable: cannot read %s\n", v.c_str()), 1;
  }
  std::printf("# n edifice wonder dWin dMargin seWin seMargin games\n");
  for (int n : sizes)
    for (int ed = 0; ed < 2; ed++)
      for (int w = 0; w < NUM_WONDERS; w++) {
        std::vector<double> dw(games), dm(games);
        std::atomic<int> next{0};
        auto work = [&] {
          for (int g; (g = next++) < games;) {
            uint32_t s = seed ^ uint32_t(n * 131 + ed * 17 + w) * 0x9E3779B9u ^
                         uint32_t(g + 1) * 2654435761u;
            GameState st = createInitialState(s, SideMode::Random, ed != 0, n);
            for (int i = 1; i < n; i++)
              if (st.players[i].wonderId == w) std::swap(st.players[0], st.players[i]);
            st.players[0].wonderId = uint8_t(w);
            for (int i = 1; i < n; i++) st.players[i].side = uint8_t(architectSide(st, i));
            double win[2], mar[2];
            for (int side = 0; side < 2; side++) {
              GameState g2 = st;
              g2.players[0].side = uint8_t(side);
              GameState end = playArchitectGame(g2);
              GameResult r = scoreFinal(end);
              int best = -1000;
              for (int i = 1; i < n; i++) best = std::max(best, r.totals[i]);
              win[side] = r.winner == 0 ? 1 : 0;
              mar[side] = r.totals[0] - best;
            }
            dw[g] = win[1] - win[0];
            dm[g] = mar[1] - mar[0];
          }
        };
        std::vector<std::thread> pool;
        for (int t = 1; t < threads; t++) pool.emplace_back(work);
        work();
        for (auto& t : pool) t.join();
        auto stats = [&](const std::vector<double>& x, double& mean, double& se) {
          double s = 0, s2 = 0;
          for (double v : x) s += v, s2 += v * v;
          mean = s / games;
          se = std::sqrt(std::max(0.0, (s2 - games * mean * mean) / (games - 1)) / games);
        };
        double mw, sw, mm, sm;
        stats(dw, mw, sw);
        stats(dm, mm, sm);
        double tw = std::fabs(mw) > 2 * sw ? mw : 0;
        double tm = std::fabs(mm) > 2 * sm ? mm : 0;
        std::printf("%d %d %d %.4f %.3f %.4f %.3f %d\n", n, ed, w, tw, tm, sw, sm, games);
        std::fflush(stdout);
      }
  return 0;
}

int main(int argc, char** argv) {
  const char* cmd = argc > 1 ? argv[1] : "help";
  auto u32 = [&](int i, uint32_t def) { return uint32_t(i < argc ? strtoul(argv[i], nullptr, 10) : def); };

  if (std::strcmp(cmd, "duel") == 0)
    return cmdDuel(int(u32(2, 5)), int(u32(3, 20)), int(u32(4, 32)), int(u32(5, 10)), int(u32(6, 4)),
                   u32(7, 1), argc > 8 ? atof(argv[8]) : 0.002, int(u32(9, 0)),
                   argc > 10 ? atof(argv[10]) : 0.7, int(u32(11, 6)));
  if (std::strcmp(cmd, "tune") == 0)
    return cmdTune(argc > 2 ? argv[2] : "5", int(u32(3, 60)), int(u32(4, 16)), int(u32(5, 400)),
                   int(u32(6, 12)), u32(7, 1));
  if (std::strcmp(cmd, "xtune") == 0)
    return cmdXTune(int(u32(2, 5)), int(u32(3, 30)), int(u32(4, 16)), int(u32(5, 400)), int(u32(6, 12)), u32(7, 1));
  if (std::strcmp(cmd, "xbench") == 0) return cmdXBench(argc, argv);
  if (std::strcmp(cmd, "arena") == 0) return sw::arenaMain(argc, argv);
  if (std::strcmp(cmd, "selfplay") == 0) return sw::selfplayMain(argc, argv);
  if (std::strcmp(cmd, "inferbench") == 0) return sw::inferbenchMain(argc, argv);
  if (std::strcmp(cmd, "leafdata") == 0 || std::strcmp(cmd, "leafbench") == 0) return sw::leafMain(argc, argv);
  if (std::strcmp(cmd, "rlgen") == 0) return sw::rlMain(argc, argv);
  if (std::strcmp(cmd, "rlgenx") == 0) return sw::rlxMain(argc, argv);
  if (std::strcmp(cmd, "xeval") == 0) return sw::xevalMain(argc, argv);
  if (std::strcmp(cmd, "xoracle") == 0) return sw::xoracleMain(argc, argv);
  if (std::strcmp(cmd, "valtest") == 0 && argc > 3) return cmdValTest(argv[2], argv[3]);
  if (std::strcmp(cmd, "valdata") == 0 && argc > 3) {
    // valdata <games> <out> [seed] [threads] [soft] [net|-] [plan=<name>] [sizes=67]
    static ValueNet selfNet;
    const ValueNet* np = nullptr;
    const ArchitectWeights* plan = nullptr;
    std::string sizes, planArg;
    std::vector<char*> pos;
    for (int i = 0; i < argc; i++) {
      const char* eq = i >= 4 ? std::strchr(argv[i], '=') : nullptr;
      if (!eq) {
        pos.push_back(argv[i]);
        continue;
      }
      std::string k(argv[i], eq - argv[i]), v(eq + 1);
      if (k == "plan") {
        planArg = v;
        plan = namedPlan(v);
        if (!plan) {
          std::printf("unknown plan %s\n", v.c_str());
          return 1;
        }
      } else if (k == "sizes") {
        for (char c : v)
          if (c < '0' + MIN_N || c > '0' + MAX_N) {
            std::printf("sizes: digits %d..%d\n", MIN_N, MAX_N);
            return 1;
          }
        sizes = v;
      } else {
        std::printf("valdata: unknown setting %s\n", k.c_str());
        return 1;
      }
    }
    auto at = [&](size_t i, uint32_t d) { return i < pos.size() ? uint32_t(std::strtoul(pos[i], nullptr, 10)) : d; };
    if (pos.size() > 7 && std::strcmp(pos[7], "-") != 0) {
      if (!selfNet.load(pos[7])) {
        std::printf("cannot load %s\n", pos[7]);
        return 1;
      }
      np = &selfNet;
    }
    int rc = cmdValData(int(at(2, 1000)), pos[3], at(4, 1), int(at(5, 12)), int(at(6, 0)), np, plan, sizes);
    if (rc == 0) writeValDataManifest(pos[3], int(at(2, 1000)), at(4, 1), int(at(6, 0)),
                                      pos.size() > 7 && np ? pos[7] : "", plan ? planArg : "", sizes);
    return rc;
  }
  if (std::strcmp(cmd, "archbench") == 0) return cmdArchBench(int(u32(2, 5)), int(u32(3, 20)));
  if (std::strcmp(cmd, "deal") == 0) return cmdDeal(u32(2, 1), argc > 3 && argv[3][0] == '1');
  if (std::strcmp(cmd, "moves") == 0) return cmdMoves(u32(2, 1), int(u32(3, 0)));
  if (std::strcmp(cmd, "playout") == 0) return cmdPlayout(u32(2, 1), argc > 3 && argv[3][0] == '1');
  if (std::strcmp(cmd, "bench") == 0) return cmdBench(int(u32(2, 5000)));
  if (std::strcmp(cmd, "eval") == 0)
    return cmdEvalAgent(int(u32(2, 100)), int(u32(3, 800)), nullptr, "MCTS", 1);
  if (std::strcmp(cmd, "evalnet") == 0) {
    if (argc < 3) {
      std::printf("usage: sw7 evalnet <weights.bin> [games] [iters]\n");
      return 1;
    }
    Net net;
    if (!net.load(argv[2])) {
      std::printf("failed to load weights: %s\n", argv[2]);
      return 1;
    }
    return cmdEvalAgent(int(u32(3, 100)), int(u32(4, 400)), &net, "PUCT-net", 1);
  }
  if (std::strcmp(cmd, "evalii") == 0) {
    if (argc < 3) {
      std::printf("usage: sw7 evalii <weights.bin|-> [games] [iters] [dets]\n");
      return 1;
    }
    Net net;
    bool useNet = std::strcmp(argv[2], "-") != 0 && net.load(argv[2]);
    return cmdEvalAgent(int(u32(3, 60)), int(u32(4, 300)), useNet ? &net : nullptr,
                        useNet ? "PUCT-net-II" : "MCTS-II", int(u32(5, 8)));
  }
  if (std::strcmp(cmd, "selfplay") == 0) {
    if (argc < 5) {
      std::printf("usage: sw7 selfplay <games> <iters> <out.bin> [weights.bin] [seed]\n");
      return 1;
    }
    const char* weights = argc > 5 ? argv[5] : nullptr;
    return cmdSelfPlay(int(u32(2, 50)), int(u32(3, 200)), argv[4], weights, u32(6, 1));
  }
  if (std::strcmp(cmd, "selfplay-pop") == 0) {
    if (argc < 5) {
      std::printf("usage: sw7 selfplay-pop <games> <iters> <out.bin> [weights.bin] [seed]\n");
      return 1;
    }
    return cmdSelfPlayPop(int(u32(2, 50)), int(u32(3, 200)), argv[4], argc > 5 ? argv[5] : nullptr,
                          u32(6, 1));
  }
  if (std::strcmp(cmd, "move") == 0) return cmdMove(argc, argv);
  if (std::strcmp(cmd, "tunedts") == 0) return cmdTunedTs();
  if (std::strcmp(cmd, "side") == 0) return cmdSide(argc, argv);
  if (std::strcmp(cmd, "sidetable") == 0) return cmdSideTable(argc, argv);
  if (std::strcmp(cmd, "evalpop") == 0) {
    if (argc < 3) {
      std::printf("usage: sw7 evalpop <weights.bin|-|heN> [games] [iters] [dets]\n");
      return 1;
    }
    int seat0Style = -1;
    Net net;
    bool useNet = false;
    if (std::strncmp(argv[2], "he", 2) == 0)
      seat0Style = atoi(argv[2] + 2);
    else if (std::strcmp(argv[2], "-") != 0)
      useNet = net.load(argv[2]);
    const char* lbl = seat0Style >= 0 ? "heuristic" : (useNet ? "PUCT-net" : "MCTS");
    return cmdEvalPop(int(u32(3, 60)), int(u32(4, 300)), useNet ? &net : nullptr, int(u32(5, 1)),
                      seat0Style, lbl);
  }

  std::printf("sw7 — 7 Wonders engine (5 players)\n");
  std::printf("usage:\n");
  std::printf("  sw7 deal <seed> [edifice]     print the dealt game\n");
  std::printf("  sw7 moves <seed> [player]     legal moves at the opening\n");
  std::printf("  sw7 playout <seed> [edifice]  random self-play + final scores\n");
  std::printf("  sw7 bench [games]             throughput benchmark\n");
  std::printf("  sw7 eval [games] [iters]      MCTS(seat0) vs 4 random win-rate\n");
  std::printf("  sw7 evalnet <w.bin> [g] [it]  PUCT-net(seat0) vs 4 random win-rate\n");
  std::printf("  sw7 selfplay <g> <it> <out.bin> [w.bin] [seed]   generate training data\n");
  std::printf("  sw7 evalii <w.bin|-> [g] [it] [dets]   imperfect-info (determinized) eval\n");
  std::printf("  sw7 evalpop <w.bin|-|heN> [g] [it] [dets]   vs heuristic population\n");
  std::printf("  sw7 move [iters=N worlds=N cands=N ...]  position + history (stdin) -> Strategist move\n");
  std::printf("  sw7 arena n=N games=N set=A out=x.jsonl [...]  the benchmark (see cli/arena.cpp)\n");
  std::printf("  sw7 inferbench n=N games=N worlds=K v=tries:repairs:mcmc ...  hand-sampler quality (cli/inferbench.cpp)\n");
  return 0;
}
