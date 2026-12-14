// sw7 leafdata / sw7 leafbench — the value net's own job, as data and as a test.
//
//   sw7 leafdata <games> <out> [seed] [threads] [sizes=34567] [cands=8] [p=0.35] [dev=0.4] [noisy=0.3] [fast=1]
//     Positions a hybrid search asks its net about (leafdata.hpp), labelled with
//     the reward the no-net search's play-out gives them. Writes format-2
//     valdata (LEAF_COLS columns after the features) and <out>.json describing
//     how it was made. One seat per game is the "searcher": it plays Architect's
//     pick, or with probability `dev` one of Architect's top three (Strategist
//     leaves Architect's move about half the time); the others play Architect,
//     with 15% top-3 noise in a `noisy` share of games. At each of the
//     searcher's Age I-II selections, with probability `p`, its top `cands`
//     candidates become one group of leaves.
//
//   sw7 leafbench <file> <net> [<net> ...] [json=<path>]
//     Scores nets on a leaf file, per table size and decision Age:
//     brier (vs the real label) against a constant's, the within-decision
//     correlation with the label, and regret — the best candidate's reward minus
//     the reward of the candidate the net ranks first — next to Architect's
//     first pick and a random pick. A perfect leaf has regret 0 and corr 1.
#include <algorithm>
#include <atomic>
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
#include "sw/leafdata.hpp"
#include "sw/rng.hpp"
#include "sw/engine.hpp"
#include "sw/rules.hpp"
#include "sw/setup.hpp"
#include "sw/value.hpp"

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

std::string jsonEscape(const std::string& s) {
  std::string o;
  for (char c : s) {
    if (c == '"' || c == '\\') o += '\\';
    o += c;
  }
  return o;
}

std::string nowUtc() {
  char buf[32];
  std::time_t t = std::time(nullptr);
  std::strftime(buf, sizeof buf, "%Y-%m-%dT%H:%M:%SZ", std::gmtime(&t));
  return buf;
}

int leafData(int argc, char** argv) {
  std::vector<std::string> pos;
  std::string sizes = "34567";
  int cands = 8;
  double p = 0.35, dev = 0.4, noisy = 0.3;
  StrategistConfig cfg;
  cfg.fastLater = true;  // the live search and every benchmark (arena default)
  cfg.fastLevel = 1;
  for (int i = 2; i < argc; i++) {
    const char* eq = std::strchr(argv[i], '=');
    if (!eq) {
      pos.push_back(argv[i]);
      continue;
    }
    std::string k(argv[i], eq - argv[i]);
    double x = std::atof(eq + 1);
    if (k == "sizes") {
      sizes = eq + 1;
      for (char c : sizes)
        if (c < '0' + MIN_N || c > '0' + MAX_N) {
          std::printf("sizes: digits %d..%d\n", MIN_N, MAX_N);
          return 1;
        }
    } else if (k == "cands")
      cands = std::max(2, int(x));
    else if (k == "p")
      p = x;
    else if (k == "dev")
      dev = x;
    else if (k == "noisy")
      noisy = x;
    else if (k == "fast")
      cfg.fastLater = x != 0, cfg.fastLevel = std::max(1, int(x));
    else {
      std::printf("leafdata: unknown setting %s\n", k.c_str());
      return 1;
    }
  }
  if (pos.size() < 2) {
    std::printf("usage: sw7 leafdata <games> <out> [seed] [threads] [sizes=..] [cands=8] [p=0.35] [dev=0.4] [noisy=0.3] [fast=1]\n");
    return 1;
  }
  const int games = std::atoi(pos[0].c_str());
  const std::string out = pos[1];
  const uint32_t seed0 = pos.size() > 2 ? uint32_t(std::strtoul(pos[2].c_str(), nullptr, 10)) : 1;
  const int threads = pos.size() > 3 ? std::max(1, std::atoi(pos[3].c_str())) : 4;
  FILE* f = std::fopen(out.c_str(), "wb");
  if (!f) return 1;
  int32_t header[3] = {0x32575644 /* "DVW2" */, VAL_FEATS, LEAF_COLS};
  std::fwrite(header, 4, 3, f);
  std::atomic<int> next{0};
  std::atomic<long> groupIds{0};
  std::mutex mu;
  long records = 0, groups = 0;
  auto worker = [&] {
    std::vector<float> buf;
    std::vector<Leaf> leaves;
    MoveBuffer legal;
    double values[MAX_MOVES];
    while (true) {
      int g = next++;
      if (g >= games) return;
      Rng rng(seed0 * 7919u + uint32_t(g) * 2654435761u + 0x1EAFu);
      int n = sizes[rng.below(int(sizes.size()))] - '0';
      GameState st = createInitialState(rng.s ^ 0x9E3779B9u, SideMode::Random, rng.next() < 0.5, n);
      const int searcher = rng.below(n);
      const bool noisyGame = rng.next() < noisy;
      auto pick = [&](const GameState& s, int seat) {
        int best = architectRank(s, seat, legal, values);
        double off = seat == searcher ? dev : noisyGame ? 0.15 : 0.0;
        if (legal.count <= 1 || rng.next() >= off) return legal.moves[best < 0 ? 0 : best];
        int order[MAX_MOVES];
        for (int i = 0; i < legal.count; i++) order[i] = i;
        std::sort(order, order + legal.count, [&](int a, int b) { return values[a] > values[b]; });
        return legal.moves[order[rng.below(std::min(3, legal.count))]];
      };
      buf.clear();
      long myGroups = 0;
      while (!isGameOver(st)) {
        if (st.phase == Phase::Selecting) {
          if (st.age < 3 && rng.next() < p && leafGroup(st, searcher, cfg, cands, leaves)) {
            long gid = groupIds++;
            myGroups++;
            for (const Leaf& lf : leaves) {
              size_t at = buf.size();
              buf.resize(at + VAL_FEATS + LEAF_COLS);
              valueFeatures(lf.state, searcher, &buf[at]);
              float* c = &buf[at + VAL_FEATS];
              c[0] = float(lf.win);
              c[1] = float(lf.margin);
              c[2] = float(g);
              c[3] = float(gid);
              c[4] = float(st.age);
              c[5] = float(lf.rank);
              c[6] = float(n);
            }
          }
          Move picks[MAX_N];
          for (int i = 0; i < n; i++) picks[i] = pick(st, i);
          for (int i = 0; i < n; i++) {
            st.selections[i] = picks[i];
            st.hasSelection[i] = true;
          }
          st.phase = Phase::Revealing;
          applyReveal(st);
        } else if (st.phase == Phase::Revealing) {
          applyReveal(st);
        } else {
          int ap = activePlayer(st);
          applyPendingAction(st, ap, pick(st, ap));
        }
      }
      std::lock_guard<std::mutex> lk(mu);
      std::fwrite(buf.data(), 4, buf.size(), f);
      records += long(buf.size() / (VAL_FEATS + LEAF_COLS));
      groups += myGroups;
    }
  };
  std::vector<std::thread> pool;
  for (int t = 0; t < threads; t++) pool.emplace_back(worker);
  for (auto& t : pool) t.join();
  std::fclose(f);
  // Group ids are handed out in thread order, so they are unique but not
  // reproducible across thread counts; the records themselves are (per game).
  FILE* j = std::fopen((out + ".json").c_str(), "w");
  if (j) {
    std::fprintf(j,
                 "{\n \"kind\": \"leaf\",\n \"created\": \"%s\",\n \"src_hash\": \"%s\",\n \"git\": \"%s\",\n"
                 " \"git_tree\": \"%s\",\n \"games\": %d,\n \"seed\": %u,\n \"sizes\": \"%s\",\n"
                 " \"records\": %ld,\n \"groups\": %ld,\n"
                 " \"positions\": {\"searcher\": \"one seat per game; Architect's pick, else (dev) one of its top 3\","
                 " \"dev\": %g, \"others\": \"Architect; 15%% top-3 noise in a 'noisy' share of games\", \"noisy\": %g,"
                 " \"point_rate\": %g, \"cands\": %d,"
                 " \"leaf\": \"candidate played, others answer as Architect, the Age finished by every seat as Architect\"},\n"
                 " \"labels\": {\"kind\": \"rollout\", \"policy\": \"every seat Architect from the leaf (rolloutReward)\","
                 " \"fast_later\": %s, \"fast_level\": %d, \"margin_weight\": %g, \"from\": \"true state\"},\n"
                 " \"cols\": [\"win\", \"margin\", \"game\", \"group\", \"age\", \"rank\", \"n\"]\n}\n",
                 nowUtc().c_str(), SW7_SRC_HASH, SW7_GIT_SHA, SW7_GIT_DIRTY, games, seed0, sizes.c_str(), records,
                 groups, dev, noisy, p, cands, cfg.fastLater ? "true" : "false", cfg.fastLevel, cfg.marginWeight);
    std::fclose(j);
  }
  std::printf("%ld leaves in %ld groups from %d games (seed %u, sizes %s, cands %d) -> %s\n", records, groups, games,
              seed0, sizes.c_str(), cands, out.c_str());
  return 0;
}

struct Row {
  float win, margin;
  long group;
  int age, rank, n;
  std::vector<double> p;  // per net
};

struct Stat {
  long leaves = 0, groups = 0;
  double sq = 0, y = 0, yy = 0;  // brier pieces
  double corr = 0;
  long corrN = 0;
  double regret = 0, regretArch = 0, regretRand = 0, top1 = 0;
};

double rowReward(const Row& r) { return r.win + 0.002 * r.margin; }

int leafBench(int argc, char** argv) {
  std::string file, jsonPath;
  std::vector<std::string> nets;
  for (int i = 2; i < argc; i++) {
    if (std::strncmp(argv[i], "json=", 5) == 0)
      jsonPath = argv[i] + 5;
    else if (file.empty())
      file = argv[i];
    else
      nets.push_back(argv[i]);
  }
  if (file.empty() || nets.empty()) {
    std::printf("usage: sw7 leafbench <leaf file> <net> [<net> ...] [json=<path>]\n");
    return 1;
  }
  std::vector<ValueNet> loaded(nets.size());
  for (size_t k = 0; k < nets.size(); k++)
    if (!loaded[k].load(nets[k].c_str())) {
      std::printf("cannot load %s\n", nets[k].c_str());
      return 1;
    }
  FILE* f = std::fopen(file.c_str(), "rb");
  if (!f) {
    std::printf("cannot open %s\n", file.c_str());
    return 1;
  }
  int32_t head[3];
  if (std::fread(head, 4, 3, f) != 3 || head[0] != 0x32575644 || head[1] != VAL_FEATS || head[2] != LEAF_COLS) {
    std::printf("%s: not a leaf file (format 2, %d features, %d columns)\n", file.c_str(), VAL_FEATS, LEAF_COLS);
    return 1;
  }
  const int cols = VAL_FEATS + LEAF_COLS;
  std::vector<float> rec(cols);
  std::vector<Row> rows;
  while (std::fread(rec.data(), 4, cols, f) == size_t(cols)) {
    const float* c = &rec[VAL_FEATS];
    Row r{c[0], c[1], long(c[3]), int(c[4]), int(c[5]), int(c[6]), {}};
    for (auto& net : loaded) r.p.push_back(net.eval(rec.data()));
    rows.push_back(std::move(r));
  }
  std::fclose(f);
  // Rows of a group are contiguous (one thread writes a whole game).
  std::vector<std::pair<size_t, size_t>> spans;
  for (size_t i = 0; i < rows.size();) {
    size_t j = i;
    while (j < rows.size() && rows[j].group == rows[i].group) j++;
    spans.push_back({i, j});
    i = j;
  }
  FILE* js = jsonPath.empty() ? nullptr : std::fopen(jsonPath.c_str(), "w");
  if (js) std::fprintf(js, "{\"file\": \"%s\", \"leaves\": %zu, \"groups\": %zu, \"nets\": [", jsonEscape(file).c_str(), rows.size(), spans.size());
  for (size_t k = 0; k < nets.size(); k++) {
    std::map<std::pair<int, int>, Stat> by;  // (n, age); n 0 = 6-7p pooled
    auto add = [&](int n, int age, size_t a, size_t b) {
      Stat& s = by[{n, age}];
      s.groups++;
      double best = -1e9, mean = 0, chosenR = 0, archR = 0, bestP = -1;
      for (size_t i = a; i < b; i++) {
        const Row& r = rows[i];
        double rw = rowReward(r);
        best = std::max(best, rw);
        mean += rw;
        if (r.rank == 0) archR = rw;
        if (r.p[k] > bestP) bestP = r.p[k], chosenR = rw;
        s.leaves++;
        s.sq += (r.p[k] - r.win) * (r.p[k] - r.win);
        s.y += r.win;
        s.yy += r.win * r.win;
      }
      mean /= double(b - a);
      s.regret += best - chosenR;
      s.regretArch += best - archR;
      s.regretRand += best - mean;
      s.top1 += chosenR >= best - 1e-9;
      if (b - a >= 3) {
        double mp = 0, mr = 0;
        for (size_t i = a; i < b; i++) mp += rows[i].p[k], mr += rowReward(rows[i]);
        mp /= double(b - a), mr /= double(b - a);
        double cov = 0, vp = 0, vr = 0;
        for (size_t i = a; i < b; i++) {
          double dp = rows[i].p[k] - mp, dr = rowReward(rows[i]) - mr;
          cov += dp * dr, vp += dp * dp, vr += dr * dr;
        }
        if (vp > 0 && vr > 0) s.corr += cov / std::sqrt(vp * vr), s.corrN++;
      }
    };
    for (auto [a, b] : spans) {
      int n = rows[a].n, age = rows[a].age;
      add(n, age, a, b);
      if (n >= 6) add(0, age, a, b);
    }
    std::printf("%s on %s\n  n age  leaves groups   brier  const  skill   corr  regret  arch   rand  top1\n",
                nets[k].c_str(), file.c_str());
    if (js) std::fprintf(js, "%s{\"net\": \"%s\", \"buckets\": [", k ? ", " : "", jsonEscape(nets[k]).c_str());
    bool first = true;
    for (auto& [key, s] : by) {
      double brier = s.sq / s.leaves, ym = s.y / s.leaves, bc = s.yy / s.leaves - ym * ym;
      double skill = bc > 0 ? 1 - brier / bc : 0, corr = s.corrN ? s.corr / s.corrN : 0;
      double g = double(s.groups);
      std::printf("  %s %d  %6ld %6ld  %.4f %.4f %+.3f  %.3f  %.4f %.4f %.4f %.3f\n",
                  key.first ? std::to_string(key.first).c_str() : "67", key.second, s.leaves, s.groups, brier, bc,
                  skill, corr, s.regret / g, s.regretArch / g, s.regretRand / g, s.top1 / g);
      if (js)
        std::fprintf(js,
                     "%s{\"n\": \"%s\", \"age\": %d, \"leaves\": %ld, \"groups\": %ld, \"brier\": %.5f, \"brier_const\": %.5f,"
                     " \"skill\": %.4f, \"corr\": %.4f, \"regret\": %.5f, \"regret_arch\": %.5f, \"regret_random\": %.5f, \"top1\": %.4f}",
                     first ? "" : ", ", key.first ? std::to_string(key.first).c_str() : "67", key.second, s.leaves,
                     s.groups, brier, bc, skill, corr, s.regret / g, s.regretArch / g, s.regretRand / g, s.top1 / g);
      first = false;
    }
    if (js) std::fprintf(js, "]}");
  }
  if (js) {
    std::fprintf(js, "]}\n");
    std::fclose(js);
  }
  return 0;
}

}  // namespace

int leafMain(int argc, char** argv) {
  if (std::strcmp(argv[1], "leafdata") == 0) return leafData(argc, argv);
  return leafBench(argc, argv);
}

}  // namespace sw
