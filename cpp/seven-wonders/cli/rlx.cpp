// Scholar for Leaders / Cities / Armada (SWP3, include/sw/xpolicy.hpp): self-play data and
// the paired evaluation.
//
//   sw7 rlgenx games=N out=F.rld policy=gen.policy.bin [tau=1] [league=a.bin,b.bin] [ltau=0.3]
//              [pool=league:1,mason:1] [lshare=0.5] [sizes=34567] [sweights=1,1,1,2,2]
//              [sets=1234567] [edifice=0.5] [seed=1] [threads=4] [mason=1] [teacher=mason]
//
// teacher=mason (behaviour cloning, no policy needed): a learner plays Mason's move and records
// it as its action (logp 0) — the warm start.
// Each game draws its table size, its expansion set (a digit of `sets`: 1 Leaders, 2 Cities,
// 4 Armada, sums for several; uniform) and Edifice. Every seat is a LEARNER with probability
// lshare (at least one per game), else a kind from `pool`: a past generation (league, each its
// own file, sampled at ltau) or Mason (the C++ tuned Architect, architectMove with
// tunedWeights; only with mason=1 — the C++ Mason must know the expansions). A learner plays
// every one of its decisions (draft, Recruitment, cards, Coin loss, pending choices) with the
// policy at tau and records each with two or more actions, in rlgen's RLD1 format with XFEATS
// features (cli/rl.cpp header; train/rl_train.py reads it and writes SWP3).
//
//   sw7 xeval a=A.policy.bin b=B.policy.bin|mason games=N [sizes=34567] [sweights=1,1,1,2,2]
//             [sets=1234567] [edifice=0.5] [seed=7] [threads=4] [out=F.jsonl]
//
// Paired: every deal is played twice, A on the even seats and B on the odd ones, then
// swapped; both play greedily. Per pair (independent samples): A's share of the game wins
// (a shared top place split) and the margin (A's mean seat minus B's), 95 % normal
// intervals, overall and per table size and expansion set. One JSON line per game in out.
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <deque>
#include <map>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "sw/architect.hpp"
#include "sw/engine.hpp"
#include "sw/rng.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/setup.hpp"
#include "sw/tuned.hpp"
#include "sw/xpolicy.hpp"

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

std::vector<std::string> splitList(const std::string& v) {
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

struct Deals {
  std::vector<int> sizes, sets;
  double sweight[8] = {0, 0, 0, 1, 1, 1, 2, 2};
  double edifice = 0.5;
  bool parse(const std::string& k, const std::string& v) {
    if (k == "sizes") {
      sizes.clear();
      for (char ch : v)
        if (ch >= '3' && ch <= '7') sizes.push_back(ch - '0');
    } else if (k == "sets") {
      sets.clear();
      for (char ch : v)
        if (ch >= '1' && ch <= '7') sets.push_back(ch - '0');
    } else if (k == "sweights") {
      auto w = splitList(v);
      if (w.size() != 5) return false;
      for (int n = 3; n <= 7; n++) sweight[n] = std::atof(w[n - 3].c_str());
    } else if (k == "edifice") {
      edifice = std::atof(v.c_str());
    } else {
      return false;
    }
    return true;
  }
  struct Deal {
    int n, flags;
    bool edifice;
    uint32_t seed;
  };
  Deal draw(Rng& rng) const {
    double total = 0;
    for (int s : sizes) total += sweight[s];
    double u = rng.next() * total;
    int n = sizes.back();
    for (int s : sizes) {
      if (u < sweight[s]) {
        n = s;
        break;
      }
      u -= sweight[s];
    }
    int flags = sets[rng.below(int(sets.size()))];
    bool ed = rng.next() < edifice;
    return {n, flags, ed, uint32_t(rng.next() * 4294967296.0)};
  }
};

template <class T>
void put(std::string& buf, T v) {
  buf.append(reinterpret_cast<const char*>(&v), sizeof v);
}

// Drive one game; `decide(gs, seat)` returns each move.
template <class F>
GameResult playX(GameState& gs, F decide) {
  int guard = 0;
  while (!isGameOver(gs) && guard++ < 6000) {
    if (gs.phase == Phase::Selecting) {
      Move picks[MAX_N];
      bool has[MAX_N] = {};
      for (int i = 0; i < gs.n; i++)
        if (!gs.hasSelection[i]) picks[i] = decide(gs, i), has[i] = true;
      for (int i = 0; i < gs.n; i++)
        if (has[i]) applySelection(gs, i, picks[i]);
      if (gs.phase == Phase::Revealing) applyReveal(gs);
    } else if (gs.phase == Phase::Revealing) {
      applyReveal(gs);
    } else {
      int ap = activePlayer(gs);
      applyPendingAction(gs, ap, decide(gs, ap));
    }
  }
  return scoreFinal(gs);
}

enum Kind : int { Learner = 0, League = 1, Mason = 2, NUM_KINDS = 3 };
const char* const KIND_NAMES[NUM_KINDS] = {"learner", "league", "mason"};

}  // namespace

int rlxMain(int argc, char** argv) {
  long games = 1000;
  std::string out, policyPath, leagueSpec, poolSpec = "league:1", teacher;
  double tau = 1.0, ltau = 0.3, lshare = 0.5;
  int threads = 4;
  bool masonOk = false;
  uint32_t seed = 1;
  Deals deals;
  deals.sizes = {3, 4, 5, 6, 7};
  deals.sets = {1, 2, 3, 4, 5, 6, 7};
  for (int i = 2; i < argc; i++) {
    const char* eq = std::strchr(argv[i], '=');
    if (!eq) {
      std::fprintf(stderr, "rlgenx: expected key=value, got '%s'\n", argv[i]);
      return 2;
    }
    std::string k(argv[i], eq - argv[i]), v(eq + 1);
    double x = std::atof(v.c_str());
    if (k == "games") games = long(x);
    else if (k == "out") out = v;
    else if (k == "policy") policyPath = v;
    else if (k == "tau") tau = x;
    else if (k == "league") leagueSpec = v;
    else if (k == "ltau") ltau = x;
    else if (k == "pool") poolSpec = v;
    else if (k == "lshare") lshare = x;
    else if (k == "seed") seed = uint32_t(x);
    else if (k == "threads") threads = std::max(1, int(x));
    else if (k == "mason") masonOk = x != 0;
    else if (k == "teacher") teacher = v;
    else if (!deals.parse(k, v)) {
      std::fprintf(stderr, "rlgenx: unknown setting '%s'\n", k.c_str());
      return 2;
    }
  }
  static XPolicyNet policy;
  if (!teacher.empty() && teacher != "mason") {
    std::fprintf(stderr, "rlgenx: teacher= takes mason\n");
    return 2;
  }
  if (out.empty() || games <= 0 || (teacher.empty() && (policyPath.empty() || !policy.load(policyPath.c_str())))) {
    std::fprintf(stderr, "rlgenx: need games=N out=<file.rld> and policy=<SWP3 file> or teacher=mason\n");
    return 2;
  }
  static std::deque<XPolicyNet> league;
  for (const std::string& f : splitList(leagueSpec)) {
    league.emplace_back();
    if (!league.back().load(f.c_str())) {
      std::fprintf(stderr, "rlgenx: cannot load league policy '%s' (SWP3)\n", f.c_str());
      return 2;
    }
  }
  double pool[NUM_KINDS] = {};
  for (const std::string& e : splitList(poolSpec)) {
    size_t colon = e.find(':');
    std::string name = e.substr(0, colon);
    double w = colon == std::string::npos ? 1.0 : std::atof(e.c_str() + colon + 1);
    if (name == "league") pool[League] = w;
    else if (name == "mason") pool[Mason] = w;
    else {
      std::fprintf(stderr, "rlgenx: unknown pool kind '%s' (league, mason)\n", name.c_str());
      return 2;
    }
  }
  if (league.empty()) pool[League] = 0;
  if (pool[Mason] > 0 && !masonOk) {
    std::fprintf(stderr, "rlgenx: pool kind mason needs mason=1 (a C++ Mason that knows the expansions)\n");
    return 2;
  }
  double poolTotal = pool[League] + pool[Mason];
  if (deals.sizes.empty() || deals.sets.empty()) {
    std::fprintf(stderr, "rlgenx: no table size or expansion set to play\n");
    return 2;
  }
  FILE* fo = std::fopen(out.c_str(), "wb");
  if (!fo) {
    std::fprintf(stderr, "rlgenx: cannot write '%s'\n", out.c_str());
    return 2;
  }
  std::fwrite("RLD1", 1, 4, fo);
  int32_t feats = XFEATS;
  std::fwrite(&feats, 4, 1, fo);
  std::mutex mu;
  std::atomic<long> next{0};
  long totGames = 0, totRecords = 0, totNnz = 0;
  double kindReward[NUM_KINDS] = {}, kindWins[NUM_KINDS] = {};
  long kindSeats[NUM_KINDS] = {};
  auto t0 = std::time(nullptr);

  auto worker = [&]() {
    std::string buf;
    long records = 0, nnz = 0, played = 0;
    double reward[NUM_KINDS] = {}, wins[NUM_KINDS] = {};
    long seats[NUM_KINDS] = {};
    static thread_local float x[XFEATS];
    struct Rec {
      int seat, age, turn, chosen;
      double logp;
      std::vector<uint16_t> acts, fi;
      std::vector<float> fv;
    };
    std::vector<Rec> recs;
    for (;;) {
      long g = next++;
      if (g >= games) break;
      Rng rng(seed * 2654435761u ^ uint32_t(g) * 0x9E3779B9u ^ 0x7A5EEDu);
      Deals::Deal d = deals.draw(rng);
      GameState gs = createInitialState(d.seed, SideMode::Random, d.edifice, d.n, uint8_t(d.flags));
      int kind[MAX_N], leagueIdx[MAX_N] = {};
      int learners = 0;
      for (int i = 0; i < d.n; i++) {
        if (rng.next() < lshare || poolTotal <= 0) {
          kind[i] = Learner;
          learners++;
          continue;
        }
        kind[i] = rng.next() * poolTotal < pool[League] ? League : Mason;
        if (kind[i] == League) leagueIdx[i] = rng.below(int(league.size()));
      }
      if (learners == 0) kind[rng.below(d.n)] = Learner;
      const ArchitectWeights& tw = tunedWeights(d.n);
      recs.clear();
      GameResult res = playX(gs, [&](const GameState& s, int seat) -> Move {
        if (kind[seat] == Mason) return architectMove(s, seat, tw);
        if (kind[seat] == League) return xPolicyMove(s, seat, league[leagueIdx[seat]], ltau, &rng);
        XPolicyActions acts;
        int chosen = -1;
        double logp = 0;
        Move m;
        if (!teacher.empty()) {  // behaviour cloning: Mason's move, recorded as its action (logp 0)
          m = architectMove(s, seat, tw);
          xPolicyActions(s, seat, acts);
          int want = xPolicyIndex(s, seat, m);
          for (int q = 0; q < acts.count; q++)
            if (acts.index[q] == want) chosen = q;
        } else {
          m = xPolicyMove(s, seat, policy, tau, &rng, &acts, &chosen, &logp);
        }
        if (chosen >= 0 && acts.count >= 2) {
          Rec r;
          r.seat = seat;
          r.age = s.age;
          r.turn = s.turn;
          r.chosen = chosen;
          r.logp = logp;
          for (int k = 0; k < acts.count; k++) r.acts.push_back(uint16_t(acts.index[k]));
          xFeatures(s, seat, x);
          for (int f = 0; f < XFEATS; f++)
            if (x[f] != 0.0f) {
              r.fi.push_back(uint16_t(f));
              r.fv.push_back(x[f]);
            }
          recs.push_back(std::move(r));
        }
        return m;
      });
      double rw[MAX_N], wn[MAX_N];
      for (int i = 0; i < d.n; i++) {
        int rank = 1;
        for (int j = 0; j < d.n; j++)
          if (j != i && res.totals[j] > res.totals[i]) rank++;
        wn[i] = res.winner == i ? 1.0 : 0.0;
        rw[i] = 0.5 * wn[i] + 0.5 * double(d.n - rank) / double(d.n - 1);
        reward[kind[i]] += rw[i];
        wins[kind[i]] += wn[i];
        seats[kind[i]]++;
      }
      for (const Rec& r : recs) {
        put<int32_t>(buf, int32_t(g));
        put<uint8_t>(buf, uint8_t(d.n));
        put<uint8_t>(buf, uint8_t(r.seat));
        put<uint8_t>(buf, uint8_t(r.age));
        put<uint8_t>(buf, uint8_t(r.turn));
        put<float>(buf, float(rw[r.seat]));
        put<float>(buf, float(wn[r.seat]));
        put<float>(buf, float(r.logp));
        put<uint8_t>(buf, uint8_t(std::min<size_t>(r.acts.size(), 255)));
        put<uint8_t>(buf, uint8_t(r.chosen));
        for (size_t k = 0; k < r.acts.size() && k < 255; k++) put<uint16_t>(buf, r.acts[k]);
        put<uint16_t>(buf, uint16_t(r.fi.size()));
        buf.append(reinterpret_cast<const char*>(r.fi.data()), r.fi.size() * 2);
        buf.append(reinterpret_cast<const char*>(r.fv.data()), r.fv.size() * 4);
        nnz += long(r.fi.size());
      }
      records += long(recs.size());
      played++;
      if (buf.size() > (1u << 22)) {
        std::lock_guard<std::mutex> lk(mu);
        std::fwrite(buf.data(), 1, buf.size(), fo);
        buf.clear();
      }
    }
    std::lock_guard<std::mutex> lk(mu);
    std::fwrite(buf.data(), 1, buf.size(), fo);
    totGames += played;
    totRecords += records;
    totNnz += nnz;
    for (int k = 0; k < NUM_KINDS; k++) {
      kindReward[k] += reward[k];
      kindWins[k] += wins[k];
      kindSeats[k] += seats[k];
    }
  };
  std::vector<std::thread> ts;
  for (int t = 0; t < threads; t++) ts.emplace_back(worker);
  for (auto& t : ts) t.join();
  std::fclose(fo);
  long secs = long(std::time(nullptr) - t0);
  std::string kinds = "{";
  for (int k = 0; k < NUM_KINDS; k++) {
    char b[200];
    std::snprintf(b, sizeof b, "%s\"%s\":{\"seats\":%ld,\"win_rate\":%.4f,\"mean_reward\":%.4f}", k ? "," : "",
                  KIND_NAMES[k], kindSeats[k], kindSeats[k] ? kindWins[k] / kindSeats[k] : 0.0,
                  kindSeats[k] ? kindReward[k] / kindSeats[k] : 0.0);
    kinds += b;
  }
  kinds += "}";
  std::string sets, sizes;
  for (int s : deals.sets) sets += char('0' + s);
  for (int s : deals.sizes) sizes += char('0' + s);
  std::string jpath = out + ".json";
  if (FILE* j = std::fopen(jpath.c_str(), "w")) {
    std::fprintf(j,
                 "{\"kind\":\"rld\",\"format\":\"RLD1\",\"producer\":\"sw7 rlgenx\",\"feats\":%d,\"src_hash\":\"%s\","
                 "\"git\":\"%s\",\"git_tree\":\"%s\",\"games\":%ld,\"records\":%ld,\"mean_nnz\":%.1f,\"seconds\":%ld,"
                 "\"policy\":\"%s\",\"teacher\":\"%s\",\"tau\":%g,\"league\":\"%s\",\"ltau\":%g,\"pool\":\"%s\",\"lshare\":%g,"
                 "\"sizes\":\"%s\",\"sets\":\"%s\",\"edifice\":%g,\"seed\":%u,\"kinds\":%s,"
                 "\"policy_view\":\"learner:hidden,league:hidden\"}\n",
                 XFEATS, SW7_SRC_HASH, SW7_GIT_SHA, SW7_GIT_DIRTY, totGames, totRecords,
                 totRecords ? double(totNnz) / totRecords : 0.0, secs, policyPath.c_str(), teacher.c_str(), tau, leagueSpec.c_str(),
                 ltau, poolSpec.c_str(), lshare, sizes.c_str(), sets.c_str(), deals.edifice, seed, kinds.c_str());
    std::fclose(j);
  }
  std::printf("rlgenx: %ld games, %ld records in %ld s -> %s\n", totGames, totRecords, secs, out.c_str());
  for (int k = 0; k < NUM_KINDS; k++)
    if (kindSeats[k])
      std::printf("  %-8s %6ld seats  win %.3f  reward %.3f\n", KIND_NAMES[k], kindSeats[k],
                  kindWins[k] / kindSeats[k], kindReward[k] / kindSeats[k]);
  return 0;
}

int xevalMain(int argc, char** argv) {
  long games = 200;
  std::string aPath, bPath, outPath;
  int threads = 4;
  uint32_t seed = 7;
  Deals deals;
  deals.sizes = {3, 4, 5, 6, 7};
  deals.sets = {1, 2, 3, 4, 5, 6, 7};
  for (int i = 2; i < argc; i++) {
    const char* eq = std::strchr(argv[i], '=');
    if (!eq) {
      std::fprintf(stderr, "xeval: expected key=value, got '%s'\n", argv[i]);
      return 2;
    }
    std::string k(argv[i], eq - argv[i]), v(eq + 1);
    double x = std::atof(v.c_str());
    if (k == "games") games = long(x);
    else if (k == "a") aPath = v;
    else if (k == "b") bPath = v;
    else if (k == "out") outPath = v;
    else if (k == "seed") seed = uint32_t(x);
    else if (k == "threads") threads = std::max(1, int(x));
    else if (!deals.parse(k, v)) {
      std::fprintf(stderr, "xeval: unknown setting '%s'\n", k.c_str());
      return 2;
    }
  }
  static XPolicyNet a, b;
  if (!a.load(aPath.c_str())) {
    std::fprintf(stderr, "xeval: cannot load a=%s (SWP3)\n", aPath.c_str());
    return 2;
  }
  const bool bMason = bPath == "mason";
  if (!bMason && !b.load(bPath.c_str())) {
    std::fprintf(stderr, "xeval: cannot load b=%s (SWP3, or b=mason)\n", bPath.c_str());
    return 2;
  }
  FILE* fo = outPath.empty() ? nullptr : std::fopen(outPath.c_str(), "w");
  struct Pair {
    int n, flags;
    bool ed;
    double win, margin;
  };
  std::vector<Pair> pairs(games);
  std::mutex mu;
  std::atomic<long> next{0};
  auto worker = [&]() {
    for (;;) {
      long g = next++;
      if (g >= games) break;
      Rng rng(seed * 2654435761u ^ uint32_t(g) * 0x9E3779B9u ^ 0xE7A1u);
      Deals::Deal d = deals.draw(rng);
      double win = 0, margin = 0;
      for (int swap = 0; swap < 2; swap++) {
        auto isA = [&](int i) { return (i % 2 == 0) != (swap == 1); };
        GameState gs = createInitialState(d.seed, SideMode::Random, d.edifice, d.n, uint8_t(d.flags));
        const ArchitectWeights& tw = tunedWeights(d.n);
        GameResult r = playX(gs, [&](const GameState& s, int seat) -> Move {
          if (isA(seat)) return xPolicyMove(s, seat, a, 0.0, nullptr);
          return bMason ? architectMove(s, seat, tw) : xPolicyMove(s, seat, b, 0.0, nullptr);
        });
        double sa = 0, sb = 0;
        int na = 0, nb = 0, top = -1000, topA = 0, topAll = 0;
        for (int i = 0; i < d.n; i++) {
          (isA(i) ? sa : sb) += r.totals[i];
          (isA(i) ? na : nb)++;
          top = std::max(top, r.totals[i]);
        }
        for (int i = 0; i < d.n; i++)
          if (r.totals[i] == top) topAll++, topA += isA(i);
        win += double(topA) / topAll;
        margin += sa / na - sb / nb;
        if (fo) {
          std::lock_guard<std::mutex> lk(mu);
          std::fprintf(fo, "{\"deal\":%ld,\"n\":%d,\"flags\":%d,\"edifice\":%d,\"swap\":%d,\"totals\":[", g, d.n,
                       d.flags, d.edifice ? 1 : 0, swap);
          for (int i = 0; i < d.n; i++) std::fprintf(fo, "%s%d", i ? "," : "", r.totals[i]);
          std::fprintf(fo, "],\"winner\":%d}\n", r.winner);
        }
      }
      pairs[g] = {d.n, d.flags, d.edifice, win / 2, margin / 2};
    }
  };
  std::vector<std::thread> ts;
  for (int t = 0; t < threads; t++) ts.emplace_back(worker);
  for (auto& t : ts) t.join();
  if (fo) std::fclose(fo);
  auto report = [&](const char* label, auto keep) {
    double sw = 0, sm = 0, sw2 = 0, sm2 = 0;
    long k = 0;
    for (const Pair& p : pairs)
      if (keep(p)) {
        sw += p.win, sm += p.margin, sw2 += p.win * p.win, sm2 += p.margin * p.margin;
        k++;
      }
    if (!k) return;
    double mw = sw / k, mm = sm / k;
    double hw = k > 1 ? 1.96 * std::sqrt(std::max(0.0, (sw2 - k * mw * mw) / (k - 1)) / k) : 0;
    double hm = k > 1 ? 1.96 * std::sqrt(std::max(0.0, (sm2 - k * mm * mm) / (k - 1)) / k) : 0;
    std::printf("%-10s pairs %5ld  win %5.1f%% +- %4.1f  margin %+6.2f +- %4.2f\n", label, k, 100 * mw, 100 * hw, mm,
                hm);
  };
  std::printf("xeval a=%s b=%s games=%ld (pairs) seed=%u\n", aPath.c_str(), bPath.c_str(), games, seed);
  report("all", [](const Pair&) { return true; });
  for (int n = 3; n <= 7; n++) {
    char l[16];
    std::snprintf(l, sizeof l, "n=%d", n);
    report(l, [n](const Pair& p) { return p.n == n; });
  }
  const char* setName[8] = {"", "L", "C", "LC", "A", "LA", "CA", "LCA"};
  for (int f = 1; f <= 7; f++) {
    char l[16];
    std::snprintf(l, sizeof l, "set=%s", setName[f]);
    report(l, [f](const Pair& p) { return p.flags == f; });
  }
  return 0;
}

}  // namespace sw
