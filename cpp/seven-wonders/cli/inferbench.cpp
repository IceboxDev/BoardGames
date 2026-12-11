// sw7 inferbench — how good is the hand sampler, measured on positions alone.
//
// No search, no arena: every seat plays Architect (deterministic, so the
// observer's model of the others is exact and only inference is measured).
// At every selection turn each seat in turn is the observer: it builds its
// information set from the history (the same buildInfoSet the search uses),
// marks every other seat as a known Architect, and each sampler variant draws K
// worlds. Per other seat, against the TRUE position:
//   world  share of worlds where Architect's move for that seat (in the world)
//          is the move it really makes (same action, same card type) — what the
//          search plays against;
//   recall share of the true hand present in the sampled hand;
//   exact  share of worlds whose sampled hand is the true hand (as a multiset).
// "hidden" rows count only hands some world got wrong (hands the observer can't
// work out). Variants are paired: the same positions, the same random stream.
//
//   sw7 inferbench n=6 games=64 worlds=32 threads=12 set=IB v=32:200:0 v=32:200:50 v=32:200:2000
//
// A variant is tries:repairs:mcmc (AgeInference). A long chain (mcmc in the
// thousands) approximates the exact posterior: if it predicts no better than the
// live sampler, hand inference has no headroom left and the gap to peek=2 is the
// width of the posterior itself.
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "sw/architect.hpp"
#include "sw/engine.hpp"
#include "sw/infoset.hpp"
#include "sw/rng.hpp"
#include "sw/rules.hpp"
#include "sw/setup.hpp"
#include "sw/wire.hpp"

namespace sw {
namespace {

struct Variant {
  int tries = 32, repairs = 200, mcmc = 0;
  std::string name;
};

// Sums for one (variant, bucket).
struct Acc {
  long hands = 0, hidden = 0, worlds = 0, hiddenWorlds = 0;
  double world = 0, recall = 0, exact = 0;           // over every hand
  double hWorld = 0, hRecall = 0, hExact = 0;        // over hidden hands
  double us = 0;                                     // sampling time
  long strict = 0, relaxed = 0, tried = 0, moved = 0;
  void add(const Acc& o) {
    hands += o.hands, hidden += o.hidden, worlds += o.worlds, hiddenWorlds += o.hiddenWorlds;
    world += o.world, recall += o.recall, exact += o.exact;
    hWorld += o.hWorld, hRecall += o.hRecall, hExact += o.hExact;
    us += o.us, strict += o.strict, relaxed += o.relaxed, tried += o.tried, moved += o.moved;
  }
};

uint32_t fnv(const std::string& s) {
  uint32_t h = 2166136261u;
  for (char c : s) h = (h ^ uint8_t(c)) * 16777619u;
  return h;
}

bool sameUse(const Move& a, const GameState& sa, const Move& b, const GameState& sb, int seat) {
  int ca[5], cb[5];
  canonOf(a, sa, seat, ca);
  canonOf(b, sb, seat, cb);
  return ca[0] == cb[0] && ca[1] == cb[1];
}

int overlap(const GameState& truth, const GameState& w, int i) {
  bool used[MAX_HAND] = {};
  int found = 0;
  for (int c = 0; c < w.handCount[i]; c++)
    for (int t = 0; t < truth.handCount[i]; t++)
      if (!used[t] && truth.hands[i][t] == w.hands[i][c]) {
        used[t] = true;
        found++;
        break;
      }
  return found;
}

}  // namespace

int inferbenchMain(int argc, char** argv) {
  int n = 6, games = 32, K = 32, threads = 4;
  std::string set = "IB";
  std::vector<Variant> vs;
  for (int i = 2; i < argc; i++) {
    const char* eq = std::strchr(argv[i], '=');
    if (!eq) continue;
    std::string k(argv[i], eq - argv[i]), v(eq + 1);
    if (k == "n") n = std::atoi(v.c_str());
    else if (k == "games") games = std::atoi(v.c_str());
    else if (k == "worlds") K = std::max(1, std::atoi(v.c_str()));
    else if (k == "threads") threads = std::max(1, std::atoi(v.c_str()));
    else if (k == "set") set = v;
    else if (k == "v") {
      Variant x;
      if (std::sscanf(v.c_str(), "%d:%d:%d", &x.tries, &x.repairs, &x.mcmc) != 3) {
        std::fprintf(stderr, "inferbench: v=tries:repairs:mcmc, got '%s'\n", v.c_str());
        return 2;
      }
      x.name = v;
      vs.push_back(x);
    } else {
      std::fprintf(stderr, "inferbench: unknown setting '%s'\n", k.c_str());
      return 2;
    }
  }
  if (n < MIN_N || n > MAX_N) return std::fprintf(stderr, "inferbench: n=%d out of range\n", n), 2;
  if (vs.empty()) vs.push_back({32, 200, 0, "32:200:0"});
  const int V = int(vs.size());
  // bucket 0 = all; 1..3 = Age; 4.. = turn 1..TURNS_PER_AGE (+1 for the 7th turn)
  const int B = 4 + TURNS_PER_AGE + 1;
  std::vector<Acc> total(size_t(V) * B);
  std::mutex mu;
  std::atomic<int> next{0};
  const auto t0 = std::chrono::steady_clock::now();
  auto worker = [&]() {
    std::vector<Acc> acc(size_t(V) * B);
    for (int g = next++; g < games; g = next++) {
      uint32_t seed = fnv(set) ^ (uint32_t(g) * 2654435761u) ^ (uint32_t(n) * 0x9E3779B9u);
      GameState st = createInitialState(seed, SideMode::Random, (seed >> 7) & 1, n);
      History hist;
      while (!isGameOver(st)) {
        if (st.phase == Phase::Selecting) {
          Move picks[MAX_N];
          for (int i = 0; i < n; i++) picks[i] = architectMove(st, i);
          for (int me = 0; me < n; me++) {
            History h = hist;
            for (int i = 0; i < n; i++) h.architect[i] = i != me;
            InfoSet base = buildInfoSet(st, h, me);
            for (int vi = 0; vi < V; vi++) {
              InfoSet info = base;
              info.age.tries = vs[vi].tries;
              info.age.repairs = vs[vi].repairs;
              info.age.mcmc = vs[vi].mcmc;
              Rng rng(seed ^ (uint32_t(st.age * 16 + st.turn) * 0x01000193u) ^ (uint32_t(me) * 0x9E3779B9u));
              const InferStats keep = inferStats;
              inferStats = InferStats{};
              auto s0 = std::chrono::steady_clock::now();
              std::vector<GameState> worlds;
              worlds.reserve(K);
              for (int k = 0; k < K; k++) worlds.push_back(sampleWorld(st, info, rng));
              double us = std::chrono::duration<double, std::micro>(std::chrono::steady_clock::now() - s0).count();
              Acc one;
              one.us = us;
              one.strict = inferStats.strict;
              one.relaxed = inferStats.relaxed;
              one.tried = inferStats.mcmcTried;
              one.moved = inferStats.mcmcMoved;
              inferStats = keep;
              for (int i = 0; i < n; i++) {
                if (i == me) continue;
                int hits = 0, exact = 0;
                double rec = 0;
                for (const GameState& w : worlds) {
                  hits += sameUse(architectMove(w, i), w, picks[i], st, i);
                  int f = overlap(st, w, i);
                  rec += st.handCount[i] ? double(f) / st.handCount[i] : 1.0;
                  exact += f == st.handCount[i] && w.handCount[i] == st.handCount[i];
                }
                const double wr = double(hits) / K, rr = rec / K, er = double(exact) / K;
                one.hands++;
                one.worlds += K;
                one.world += wr, one.recall += rr, one.exact += er;
                if (exact < K) {
                  one.hidden++;
                  one.hiddenWorlds += K;
                  one.hWorld += wr, one.hRecall += rr, one.hExact += er;
                }
              }
              const int buckets[3] = {0, st.age, 3 + std::min<int>(st.turn, TURNS_PER_AGE + 1)};
              for (int b : buckets) acc[size_t(vi) * B + b].add(one);
            }
          }
          for (int i = 0; i < n; i++) applySelection(st, i, picks[i]);
          recordReveal(hist, st);
          applyReveal(st);
        } else {
          int ap = activePlayer(st);
          Move m = architectMove(st, ap);
          recordPending(hist, st, ap, m);
          applyPendingAction(st, ap, m);
        }
      }
    }
    std::lock_guard<std::mutex> lk(mu);
    for (size_t i = 0; i < acc.size(); i++) total[i].add(acc[i]);
  };
  std::vector<std::thread> pool;
  for (int t = 0; t < threads; t++) pool.emplace_back(worker);
  for (auto& t : pool) t.join();
  const double secs = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();

  std::printf("inferbench n=%d games=%d worlds=%d set=%s (all seats Architect; every seat observes): %.0f s\n", n,
              games, K, set.c_str(), secs);
  auto row = [&](const char* label, const Acc& a) {
    if (!a.hands) return;
    std::printf("  %-8s hands %6ld: world %.4f recall %.4f exact %.4f | hidden %6ld: world %.4f recall %.4f exact %.4f"
                " | %.0f us/world, relaxed %.2f%%, mcmc kept %.1f%% of %ld\n",
                label, a.hands, a.world / a.hands, a.recall / a.hands, a.exact / a.hands, a.hidden,
                a.hidden ? a.hWorld / a.hidden : 0, a.hidden ? a.hRecall / a.hidden : 0,
                a.hidden ? a.hExact / a.hidden : 0, a.worlds ? a.us / (a.worlds / double(n - 1)) : 0,
                a.strict + a.relaxed ? 100.0 * a.relaxed / double(a.strict + a.relaxed) : 0,
                a.tried ? 100.0 * a.moved / double(a.tried) : 0, a.tried);
  };
  for (int vi = 0; vi < V; vi++) {
    std::printf("variant %s (tries %d, repairs %d, mcmc %d)\n", vs[vi].name.c_str(), vs[vi].tries, vs[vi].repairs,
                vs[vi].mcmc);
    row("all", total[size_t(vi) * B]);
    for (int a = 1; a <= 3; a++) {
      char l[16];
      std::snprintf(l, sizeof l, "age %d", a);
      row(l, total[size_t(vi) * B + a]);
    }
    for (int t = 1; t <= TURNS_PER_AGE + 1; t++) {
      char l[16];
      std::snprintf(l, sizeof l, "turn %d", t);
      row(l, total[size_t(vi) * B + 3 + t]);
    }
  }
  // Paired: each variant's hidden-hand world rate minus the first's.
  for (int vi = 1; vi < V; vi++) {
    const Acc &a = total[0], &b = total[size_t(vi) * B];
    if (a.hidden && b.hidden)
      std::printf("delta %s - %s: world (all hands) %+.4f, recall %+.4f, exact %+.4f\n", vs[vi].name.c_str(),
                  vs[0].name.c_str(), b.world / b.hands - a.world / a.hands, b.recall / b.hands - a.recall / a.hands,
                  b.exact / b.hands - a.exact / a.hands);
  }
  return 0;
}

}  // namespace sw
