// sw7 rlgen — league self-play games for policy learning (include/sw/rl.hpp).
//
//   sw7 rlgen games=N out=F.rld [policy=gen.policy.bin] [teacher=tuned|arch] [tau=1]
//             [league=a.policy.bin,b.policy.bin] [ltau=0.3] [pool=league:0.4,arch:0.2,tuned:0.3,noisy:0.1]
//             [lshare=0.5] [sizes=34567] [sweights=1,1,1,2,2] [edifice=0.5] [seed=1] [threads=4]
//             [rlhide=1] [allowpeek=1] [strat.<key>=value ...] [maxlearners=0]
//
// Every policy (learner and league) must read only its own hand: an SWP2 file, or rlhide=1 to hide
// the other hands from SWP1 nets. allowpeek=1 accepts SWP1 nets as they are (the 2026-12-13 run,
// whose nets peeked at every hand). The records always carry the full features; the trainer
// hides them (rl_train.py --hide-hands), and the manifest's policy_view says what the players saw.
//
// Pool kind "strat" (the exploiter probe, /train-review 2026-12-14 Fix 4): the seat is a
// Strategist with settings strat.iters= strat.worlds= strat.net= strat.hybrid= strat.endgame=
// strat.cands= strat.tcands= (defaults: the live profile — iters 3000, worlds 1000, endgame 3,
// candidates 12/8; no net unless strat.net=). Known Architect seats feed its hand inference, as in
// the arena. maxlearners=K caps the learners per game (1 = one exploiter against the rest).
//
// Each game draws a table size (sweights, for 3..7), the Edifice flag, and for
// every seat a player: with probability lshare a LEARNER (at least one per game),
// else a kind from `pool` — a past generation from `league` (each its own file,
// sampled at temperature ltau), Architect, the tuned Architect of this size, or
// noisy Architect (15% top-3). A pool entry with nothing behind it (league
// without files) gives its share to the others.
//
// A learner plays the policy sampled at temperature tau and records each of its
// selections: its features, its actions, the action taken and that action's
// log-probability. With teacher= (behaviour cloning, no policy needed) a learner
// plays the teacher's move and records its action (logp 0). Pending decisions are
// Architect's and are not recorded.
//
// Output (little-endian): "RLD1", int32 VAL_FEATS, then per decision
//   int32 game, uint8 n, seat, age, turn, float32 reward, win, logp,
//   uint8 actions, chosen, uint16 index[actions],
//   uint16 nnz, uint16 feature[nnz], float32 value[nnz]
// where reward = 0.5 * win + 0.5 * (n - rank) / (n - 1) for that seat at the end
// (rank 1 + seats with a strictly higher total). <out>.json is the manifest:
// settings, git stamp, record counts and how each kind of seat did.
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <deque>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "sw/architect.hpp"
#include "sw/engine.hpp"
#include "sw/rl.hpp"
#include "sw/rng.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/infoset.hpp"
#include "sw/setup.hpp"
#include "sw/strategist.hpp"
#include "sw/tuned.hpp"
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

enum Kind : int { Learner = 0, League = 1, ArchK = 2, TunedK = 3, NoisyK = 4, StratK = 5, NUM_KINDS = 6 };
const char* const KIND_NAMES[NUM_KINDS] = {"learner", "league", "arch", "tuned", "noisy", "strat"};

struct Cfg {
  long games = 1000;
  std::string out, policyPath, teacher, leagueSpec, poolSpec = "league:0.4,arch:0.2,tuned:0.3,noisy:0.1";
  double tau = 1.0, ltau = 0.3, lshare = 0.5, edifice = 0.5;
  int threads = 4, maxLearners = 0;
  bool rlhide = false, allowPeek = false;
  StrategistConfig strat;
  std::string stratSpec, stratNetPath;
  uint32_t seed = 1;
  std::string sizes = "34567";
  double sweight[8] = {0, 0, 0, 1, 1, 1, 2, 2};
  double pool[NUM_KINDS] = {};
};

struct Stats {
  long games = 0, records = 0, nnz = 0;
  double reward[NUM_KINDS] = {}, wins[NUM_KINDS] = {};
  long seats[NUM_KINDS] = {};
  long learnerSeatsBySize[8] = {}, learnerWinsBySize[8] = {};
};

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

Move noisyArch(const GameState& st, int seat, Rng& rng) {
  MoveBuffer legal;
  static thread_local double values[MAX_MOVES];
  int best = architectRank(st, seat, legal, values);
  if (legal.count <= 1 || rng.next() >= 0.15) return legal.moves[best < 0 ? 0 : best];
  int order[MAX_MOVES];
  for (int i = 0; i < legal.count; i++) order[i] = i;
  std::sort(order, order + legal.count, [&](int a, int b) { return values[a] > values[b]; });
  return legal.moves[order[rng.below(std::min(3, legal.count))]];
}

template <class T>
void put(std::string& buf, T v) {
  buf.append(reinterpret_cast<const char*>(&v), sizeof v);
}

struct Rec {
  int seat, age, turn, chosen;
  double logp;
  std::vector<uint16_t> acts, fi;
  std::vector<float> fv;
};

}  // namespace

int rlMain(int argc, char** argv) {
  Cfg c;
  c.strat.iterations = 3000;
  c.strat.worlds = 1000;
  c.strat.candidates = 12;
  c.strat.treeCandidates = 8;
  c.strat.fastLater = true;
  c.strat.endgameTurns = 3;
  static ValueNet stratNet;
  for (int i = 2; i < argc; i++) {
    const char* a = argv[i];
    const char* eq = std::strchr(a, '=');
    if (!eq) {
      std::fprintf(stderr, "rlgen: expected key=value, got '%s'\n", a);
      return 2;
    }
    std::string k(a, eq - a), v(eq + 1);
    double x = std::atof(v.c_str());
    if (k == "games") c.games = long(x);
    else if (k == "out") c.out = v;
    else if (k == "policy") c.policyPath = v;
    else if (k == "teacher") c.teacher = v;
    else if (k == "tau") c.tau = x;
    else if (k == "league") c.leagueSpec = v;
    else if (k == "ltau") c.ltau = x;
    else if (k == "pool") c.poolSpec = v;
    else if (k == "lshare") c.lshare = x;
    else if (k == "sizes") c.sizes = v;
    else if (k == "edifice") c.edifice = x;
    else if (k == "seed") c.seed = uint32_t(x);
    else if (k == "threads") c.threads = std::max(1, int(x));
    else if (k == "rlhide") c.rlhide = x != 0;
    else if (k == "allowpeek") c.allowPeek = x != 0;
    else if (k == "maxlearners") c.maxLearners = std::max(0, int(x));
    else if (k.rfind("strat.", 0) == 0) {
      std::string sk = k.substr(6);
      c.stratSpec += (c.stratSpec.empty() ? "" : " ") + sk + "=" + v;
      if (sk == "iters") c.strat.iterations = int(x);
      else if (sk == "worlds") c.strat.worlds = int(x);
      else if (sk == "cands") c.strat.candidates = int(x);
      else if (sk == "tcands") c.strat.treeCandidates = int(x);
      else if (sk == "endgame") c.strat.endgameTurns = int(x);
      else if (sk == "hybrid") c.strat.netHybrid = x != 0;
      else if (sk == "net") {
        if (!stratNet.load(v.c_str())) {
          std::fprintf(stderr, "rlgen: cannot load strat.net '%s'\n", v.c_str());
          return 2;
        }
        c.strat.net = &stratNet;
        c.stratNetPath = v;
      } else {
        std::fprintf(stderr, "rlgen: unknown setting 'strat.%s'\n", sk.c_str());
        return 2;
      }
    }
    else if (k == "sweights") {
      auto w = splitComma(v);
      if (w.size() != 5) {
        std::fprintf(stderr, "rlgen: sweights takes 5 numbers (3..7 seats)\n");
        return 2;
      }
      for (int n = 3; n <= 7; n++) c.sweight[n] = std::atof(w[n - 3].c_str());
    } else {
      std::fprintf(stderr, "rlgen: unknown setting '%s'\n", k.c_str());
      return 2;
    }
  }
  if (c.out.empty() || c.games <= 0) {
    std::fprintf(stderr, "rlgen: need games=N and out=<file.rld>\n");
    return 2;
  }
  static PolicyNet policy;
  if (!c.policyPath.empty() && !policy.load(c.policyPath.c_str())) {
    std::fprintf(stderr, "rlgen: cannot load policy '%s'\n", c.policyPath.c_str());
    return 2;
  }
  if (c.teacher.empty() && c.policyPath.empty()) {
    std::fprintf(stderr, "rlgen: need policy=<file> or teacher=tuned|arch\n");
    return 2;
  }
  if (!c.teacher.empty() && c.teacher != "tuned" && c.teacher != "arch") {
    std::fprintf(stderr, "rlgen: teacher= takes tuned or arch\n");
    return 2;
  }
  static std::deque<PolicyNet> league;
  for (const std::string& f : splitComma(c.leagueSpec)) {
    league.emplace_back();
    if (!league.back().load(f.c_str())) {
      std::fprintf(stderr, "rlgen: cannot load league policy '%s'\n", f.c_str());
      return 2;
    }
  }
  for (const std::string& e : splitComma(c.poolSpec)) {
    size_t colon = e.find(':');
    std::string name = e.substr(0, colon);
    double w = colon == std::string::npos ? 1.0 : std::atof(e.c_str() + colon + 1);
    int k = -1;
    for (int j = 1; j < NUM_KINDS; j++)
      if (name == KIND_NAMES[j]) k = j;
    if (k < 0) {
      std::fprintf(stderr, "rlgen: unknown pool kind '%s' (league, arch, tuned, noisy, strat)\n", name.c_str());
      return 2;
    }
    c.pool[k] = w;
  }
  if (league.empty()) c.pool[League] = 0;
  if (c.strat.netHybrid && !c.strat.net) {
    std::fprintf(stderr, "rlgen: strat.hybrid=1 needs strat.net=<file>\n");
    return 2;
  }
  // What each policy sees (see the header): hidden (SWP2), hide (SWP1 + rlhide=1) or PEEKS.
  std::string policyView;
  {
    std::vector<std::pair<std::string, PolicyNet*>> nets;
    if (!c.policyPath.empty()) nets.emplace_back("learner", &policy);
    for (PolicyNet& p : league) nets.emplace_back("league", &p);
    for (auto& [role, p] : nets) {
      if (c.rlhide) p->hideHands();
      if (!p->hidden && !c.allowPeek) {
        std::fprintf(stderr, "rlgen: a %s policy is an SWP1 net (trained on every hand): use SWP2 nets, rlhide=1 or "
                             "allowpeek=1\n", role.c_str());
        return 2;
      }
      std::string v = p->trainedHidden ? "hidden" : p->hidden ? "hide" : "PEEKS";
      if (policyView.find(role + ":" + v) == std::string::npos)
        policyView += (policyView.empty() ? "" : ",") + role + ":" + v;
    }
  }
  // Teacher mode (behaviour cloning): the learner's records are the teacher's moves; whether the
  // trained net hides the other hands is the trainer's flag.
  double poolTotal = 0;
  for (int k = 1; k < NUM_KINDS; k++) poolTotal += c.pool[k];
  if (poolTotal <= 0) {
    std::fprintf(stderr, "rlgen: the pool is empty\n");
    return 2;
  }
  std::vector<int> sizes;
  for (char ch : c.sizes)
    if (ch >= '3' && ch <= '7') sizes.push_back(ch - '0');
  double sizeTotal = 0;
  for (int n : sizes) sizeTotal += c.sweight[n];
  if (sizes.empty() || sizeTotal <= 0) {
    std::fprintf(stderr, "rlgen: no table size to play\n");
    return 2;
  }

  FILE* out = std::fopen(c.out.c_str(), "wb");
  if (!out) {
    std::fprintf(stderr, "rlgen: cannot write '%s'\n", c.out.c_str());
    return 2;
  }
  std::fwrite("RLD1", 1, 4, out);
  int32_t feats = VAL_FEATS;
  std::fwrite(&feats, 4, 1, out);
  std::mutex mu;
  std::atomic<long> next{0};
  Stats total;
  auto t0 = std::time(nullptr);

  auto worker = [&]() {
    std::string buf;
    Stats st;
    std::vector<Rec> recs;
    float x[VAL_FEATS];
    for (;;) {
      long g = next++;
      if (g >= c.games) break;
      Rng rng(c.seed * 2654435761u ^ uint32_t(g) * 0x9E3779B9u ^ 0x51ED5EEDu);
      double u = rng.next() * sizeTotal;
      int n = sizes.back();
      for (int s : sizes) {
        if (u < c.sweight[s]) {
          n = s;
          break;
        }
        u -= c.sweight[s];
      }
      bool ed = rng.next() < c.edifice;
      uint32_t dealSeed = uint32_t(rng.next() * 4294967296.0);
      GameState gs = createInitialState(dealSeed, SideMode::Random, ed, n);
      int kind[MAX_N], leagueIdx[MAX_N] = {};
      int learners = 0;
      for (int i = 0; i < n; i++) {
        if (rng.next() < c.lshare && (c.maxLearners == 0 || learners < c.maxLearners)) {
          kind[i] = Learner;
          learners++;
          continue;
        }
        double v = rng.next() * poolTotal;
        int k = NUM_KINDS - 1;
        for (int j = 1; j < NUM_KINDS; j++) {
          if (v < c.pool[j]) {
            k = j;
            break;
          }
          v -= c.pool[j];
        }
        kind[i] = k;
        if (k == League) leagueIdx[i] = rng.below(int(league.size()));
      }
      if (learners == 0) kind[rng.below(n)] = Learner;
      const ArchitectWeights& tw = tunedWeights(n);
      History hist;  // for Strategist seats: known Architects feed their hand inference
      for (int i = 0; i < n; i++) hist.architect[i] = kind[i] == ArchK;
      recs.clear();
      auto decide = [&](int seat, bool select) -> Move {
        switch (kind[seat]) {
          case Learner: {
            if (!select) return architectMove(gs, seat);
            PolicyActions acts;
            int chosen = -1;
            double logp = 0;
            Move m;
            if (!c.teacher.empty()) {
              m = c.teacher == "tuned" ? architectMove(gs, seat, tw) : architectMove(gs, seat);
              policyActions(gs, seat, acts);
              int idx = m.kind == MoveKind::PickDiscard || m.kind == MoveKind::SkipPending
                            ? -1
                            : gs.hands[seat][m.card] * 3 +
                                  (m.kind == MoveKind::BuildWonder ? 1 : m.kind == MoveKind::Discard ? 2 : 0);
              chosen = idx < 0 ? -1 : actionOf(acts, idx);
            } else {
              m = rlPolicyMove(gs, seat, policy, c.tau, &rng, &acts, &chosen, &logp);
            }
            if (chosen >= 0 && acts.count >= 2) {  // a forced move teaches nothing
              Rec r;
              r.seat = seat;
              r.age = gs.age;
              r.turn = gs.turn;
              r.chosen = chosen;
              r.logp = logp;
              for (int k = 0; k < acts.count; k++) r.acts.push_back(uint16_t(acts.index[k]));
              valueFeatures(gs, seat, x);
              for (int f = 0; f < VAL_FEATS; f++)
                if (x[f] != 0.0f) {
                  r.fi.push_back(uint16_t(f));
                  r.fv.push_back(x[f]);
                }
              recs.push_back(std::move(r));
            }
            return m;
          }
          case League:
            if (!select) return architectMove(gs, seat);
            return rlPolicyMove(gs, seat, league[leagueIdx[seat]], c.ltau, &rng);
          case ArchK: return architectMove(gs, seat);
          case TunedK: return architectMove(gs, seat, tw);
          case StratK: {
            StrategistConfig sc = c.strat;
            sc.seed = dealSeed ^ (0x1234567u * uint32_t(seat + 1));
            return strategistMove(gs, seat, sc, hist);
          }
          default: return noisyArch(gs, seat, rng);
        }
      };
      while (!isGameOver(gs)) {
        if (gs.phase == Phase::Selecting) {
          Move picks[MAX_N];
          for (int i = 0; i < n; i++) picks[i] = decide(i, true);
          for (int i = 0; i < n; i++) applySelection(gs, i, picks[i]);
          recordReveal(hist, gs);
          applyReveal(gs);
        } else if (gs.phase == Phase::Revealing) {
          applyReveal(gs);
        } else {
          int ap = activePlayer(gs);
          Move m = decide(ap, false);
          recordPending(hist, gs, ap, m);
          applyPendingAction(gs, ap, m);
        }
      }
      GameResult res = scoreFinal(gs);
      double reward[MAX_N], win[MAX_N];
      for (int i = 0; i < n; i++) {
        int rank = 1;
        for (int j = 0; j < n; j++)
          if (j != i && res.totals[j] > res.totals[i]) rank++;
        win[i] = res.winner == i ? 1.0 : 0.0;
        reward[i] = 0.5 * win[i] + 0.5 * double(n - rank) / double(n - 1);
        st.reward[kind[i]] += reward[i];
        st.wins[kind[i]] += win[i];
        st.seats[kind[i]]++;
        if (kind[i] == Learner) st.learnerSeatsBySize[n]++, st.learnerWinsBySize[n] += res.winner == i;
      }
      for (const Rec& r : recs) {
        put<int32_t>(buf, int32_t(g));
        put<uint8_t>(buf, uint8_t(n));
        put<uint8_t>(buf, uint8_t(r.seat));
        put<uint8_t>(buf, uint8_t(r.age));
        put<uint8_t>(buf, uint8_t(r.turn));
        put<float>(buf, float(reward[r.seat]));
        put<float>(buf, float(win[r.seat]));
        put<float>(buf, float(r.logp));
        put<uint8_t>(buf, uint8_t(r.acts.size()));
        put<uint8_t>(buf, uint8_t(r.chosen));
        for (uint16_t a : r.acts) put<uint16_t>(buf, a);
        put<uint16_t>(buf, uint16_t(r.fi.size()));
        buf.append(reinterpret_cast<const char*>(r.fi.data()), r.fi.size() * 2);
        buf.append(reinterpret_cast<const char*>(r.fv.data()), r.fv.size() * 4);
        st.nnz += long(r.fi.size());
      }
      st.records += long(recs.size());
      st.games++;
      if (buf.size() > (1u << 22) || next >= c.games) {
        std::lock_guard<std::mutex> lk(mu);
        std::fwrite(buf.data(), 1, buf.size(), out);
        buf.clear();
      }
    }
    std::lock_guard<std::mutex> lk(mu);
    std::fwrite(buf.data(), 1, buf.size(), out);
    total.games += st.games;
    total.records += st.records;
    total.nnz += st.nnz;
    for (int k = 0; k < NUM_KINDS; k++) {
      total.reward[k] += st.reward[k];
      total.wins[k] += st.wins[k];
      total.seats[k] += st.seats[k];
    }
    for (int n = 0; n < 8; n++) {
      total.learnerSeatsBySize[n] += st.learnerSeatsBySize[n];
      total.learnerWinsBySize[n] += st.learnerWinsBySize[n];
    }
  };
  std::vector<std::thread> pool;
  for (int t = 0; t < c.threads; t++) pool.emplace_back(worker);
  for (auto& t : pool) t.join();
  std::fclose(out);

  long secs = long(std::time(nullptr) - t0);
  std::string kinds = "{";
  for (int k = 0; k < NUM_KINDS; k++) {
    char b[200];
    std::snprintf(b, sizeof b, "%s\"%s\":{\"seats\":%ld,\"win_rate\":%.4f,\"mean_reward\":%.4f}", k ? "," : "",
                  KIND_NAMES[k], total.seats[k], total.seats[k] ? total.wins[k] / total.seats[k] : 0.0,
                  total.seats[k] ? total.reward[k] / total.seats[k] : 0.0);
    kinds += b;
  }
  kinds += "}";
  std::string bySize = "{";
  bool first = true;
  for (int n = 3; n <= 7; n++) {
    if (!total.learnerSeatsBySize[n]) continue;
    char b[96];
    std::snprintf(b, sizeof b, "%s\"%d\":{\"seats\":%ld,\"win_rate\":%.4f}", first ? "" : ",", n,
                  total.learnerSeatsBySize[n], double(total.learnerWinsBySize[n]) / total.learnerSeatsBySize[n]);
    bySize += b;
    first = false;
  }
  bySize += "}";
  std::string jpath = c.out + ".json";
  if (FILE* j = std::fopen(jpath.c_str(), "w")) {
    std::fprintf(j,
                 "{\"kind\":\"rld\",\"format\":\"RLD1\",\"src_hash\":\"%s\",\"git\":\"%s\",\"git_tree\":\"%s\","
                 "\"games\":%ld,\"records\":%ld,\"mean_nnz\":%.1f,\"seconds\":%ld,\"policy\":\"%s\","
                 "\"teacher\":\"%s\",\"tau\":%g,\"league\":\"%s\",\"ltau\":%g,\"pool\":\"%s\",\"lshare\":%g,"
                 "\"sizes\":\"%s\",\"sweights\":[%g,%g,%g,%g,%g],\"edifice\":%g,\"seed\":%u,"
                 "\"reward\":\"0.5*win + 0.5*(n-rank)/(n-1)\",\"kinds\":%s,\"learner_by_size\":%s,"
                 "\"policy_view\":\"%s\",\"maxlearners\":%d,\"strat\":\"%s\",\"strat_net\":\"%s\"}\n",
                 SW7_SRC_HASH, SW7_GIT_SHA, SW7_GIT_DIRTY, total.games, total.records,
                 total.records ? double(total.nnz) / total.records : 0.0, secs, c.policyPath.c_str(),
                 c.teacher.c_str(), c.tau, c.leagueSpec.c_str(), c.ltau, c.poolSpec.c_str(), c.lshare,
                 c.sizes.c_str(), c.sweight[3], c.sweight[4], c.sweight[5], c.sweight[6], c.sweight[7], c.edifice,
                 c.seed, kinds.c_str(), bySize.c_str(), policyView.c_str(), c.maxLearners, c.stratSpec.c_str(),
                 c.stratNetPath.c_str());
    std::fclose(j);
  }
  std::printf("rlgen: %ld games, %ld records (mean %.0f nonzero features) in %ld s -> %s\n", total.games,
              total.records, total.records ? double(total.nnz) / total.records : 0.0, secs, c.out.c_str());
  for (int k = 0; k < NUM_KINDS; k++)
    if (total.seats[k])
      std::printf("  %-8s %6ld seats  win %.3f  reward %.3f\n", KIND_NAMES[k], total.seats[k],
                  total.wins[k] / total.seats[k], total.reward[k] / total.seats[k]);
  return 0;
}

}  // namespace sw
