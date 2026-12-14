#include "sw/sides.hpp"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <thread>
#include <vector>

#include "sw/engine.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/setup.hpp"

namespace sw {

bool loadSideTable(const std::string& path) {
  FILE* f = std::fopen(path.c_str(), "r");
  if (!f) return false;
  for (auto& a : SIDE_TABLE)
    for (auto& b : a)
      for (auto& e : b) e = SideEntry{};
  char line[256];
  while (std::fgets(line, sizeof line, f)) {
    int n, ed, w;
    float dw, dm;
    if (line[0] == '#' || std::sscanf(line, "%d %d %d %f %f", &n, &ed, &w, &dw, &dm) != 5) continue;
    if (n >= MIN_N && n <= MAX_N && (ed == 0 || ed == 1) && w >= 0 && w < NUM_WONDERS)
      SIDE_TABLE[n][ed][w] = SideEntry{dw, dm};
  }
  std::fclose(f);
  return true;
}

int tableSide(int n, bool edifice, int wonderId, int dealt) {
  const SideEntry& e = SIDE_TABLE[n][edifice ? 1 : 0][wonderId];
  if (e.dWin > 0) return 1;
  if (e.dWin < 0) return 0;
  if (e.dMargin > 0) return 1;
  if (e.dMargin < 0) return 0;
  return dealt;
}

int architectSide(const GameState& st, int seat) {
  const PlayerState& p = st.players[seat];
  return tableSide(st.n, st.edificeCount > 0, p.wonderId, p.side);
}

GameState playArchitectGame(GameState st, int me, const ArchitectWeights* self) {
  auto pick = [&](int seat) {
    return seat == me && self ? architectMove(st, seat, *self) : architectMove(st, seat);
  };
  while (!isGameOver(st)) {
    if (st.phase == Phase::Selecting) {
      for (int i = 0; i < st.n; i++)
        if (!st.hasSelection[i]) applySelection(st, i, pick(i));
      if (st.phase == Phase::Revealing) applyReveal(st);
    } else if (st.phase == Phase::Revealing) {
      applyReveal(st);
    } else {
      int ap = activePlayer(st);
      applyPendingAction(st, ap, pick(ap));
    }
  }
  return st;
}

namespace {

double sideReward(const GameState& st, int me, double marginWeight) {
  GameResult r = scoreFinal(st);
  int best = -1000;
  for (int i = 0; i < st.n; i++)
    if (i != me) best = std::max(best, r.totals[i]);
  return (r.winner == me ? 1.0 : 0.0) + marginWeight * (r.totals[me] - best);
}

// World k: a fresh deal for this table (cards from its own seed, never the real
// decks) with the public setup copied in.
GameState worldFor(const GameState& pub, uint32_t seed, int k) {
  GameState w = createInitialState(seed ^ (uint32_t(k + 1) * 2654435761u), SideMode::Random,
                                   pub.edificeCount > 0, pub.n);
  for (int i = 0; i < pub.n; i++) {
    w.players[i].wonderId = pub.players[i].wonderId;
    w.players[i].side = uint8_t(architectSide(pub, i));
  }
  for (int a = 0; a < pub.edificeCount; a++) w.edifices[a] = pub.edifices[a];
  return w;
}

}  // namespace

SideChoice chooseSide(const GameState& pub, int seat, const SideConfig& cfg) {
  auto t0 = std::chrono::steady_clock::now();
  auto elapsed = [&] {
    return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
  };
  const int threads = std::max(1, cfg.threads);
  const int batch = std::max(threads * 4, 8);
  std::vector<double> diffs;
  diffs.reserve(cfg.maxWorlds);
  double sum = 0, sum2 = 0;
  SideChoice out;
  while (int(diffs.size()) < cfg.maxWorlds) {
    int from = int(diffs.size());
    int to = std::min(cfg.maxWorlds, from + batch);
    std::vector<double> d(to - from);
    std::atomic<int> next{from};
    auto work = [&] {
      for (int k; (k = next++) < to;) {
        GameState w = worldFor(pub, cfg.seed, k);
        double r[2];
        for (int s = 0; s < 2; s++) {
          GameState g = w;
          g.players[seat].side = uint8_t(s);
          r[s] = sideReward(playArchitectGame(g, seat, cfg.self), seat, cfg.marginWeight);
        }
        d[k - from] = r[1] - r[0];
      }
    };
    std::vector<std::thread> pool;
    for (int t = 1; t < threads; t++) pool.emplace_back(work);
    work();
    for (auto& t : pool) t.join();
    for (double x : d) {
      diffs.push_back(x);
      sum += x;
      sum2 += x * x;
    }
    int k = int(diffs.size());
    double mean = sum / k;
    double var = k > 1 ? std::max(0.0, (sum2 - k * mean * mean) / (k - 1)) : 0;
    out.delta = mean;
    out.se = std::sqrt(var / k);
    out.worlds = k;
    if (k >= cfg.minWorlds && out.se > 0 && std::fabs(mean) > cfg.stopZ * out.se) break;
    if (k >= cfg.minWorlds && elapsed() > cfg.budgetMs) break;
  }
  // No signal at all (every world the same either way): keep the dealt side.
  out.side = out.delta > 0 ? 1 : out.delta < 0 ? 0 : pub.players[seat].side;
  out.ms = elapsed();
  return out;
}

}  // namespace sw
