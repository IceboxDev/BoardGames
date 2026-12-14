// sw7 selfplay — games where every seat is a Strategist, recorded for training:
// the value net learns what strong play leads to, the policy net learns which
// moves the search chooses (expert iteration).
//
//   sw7 selfplay games=N out=f.bin [n=0 (3..7 at random)] [threads=12] [seed=1]
//                [iters=200 worlds=50 cands=12 tcands=8 explore=0.7 net=v.bin hybrid=1 fast=1]
//                [policy=p.bin oppmodel=3 netcands=1 puct=1]  [explore_turns=3] [roots=1]
//                [opp=self|arch|tuned|mix] [max_hours=H] [game0=0] [endgame=0 endnodes=400000 mw=0.002]
//                [rollpol=p.bin rollwho=all|me|opp] [rlhide=1] [allowpeek=1]
//
// rollpol: the rollouts' selections by a policy net (strategist.hpp rolloutPolicy) — the
// expert-iteration loop's search plays its own future and models the others with the learned
// policy instead of Architect. A policy net must read only its own hand (an SWP2 file, or rlhide=1);
// allowpeek=1 accepts an SWP1 net as it is (records say so in the manifest's policy_view).
//
// Data meant to train the value net for live play should be played by the live
// player: endgame=3 (the live exact endgame) and explore_turns=0 (no sampled
// moves, whose game results belong to a different, weaker player). The manifest
// records both, the number of sampled (explored) moves, and — with bots at the
// other seats — the recorded seat's win rate by how many of them were tuned.
//
// opp=self (default): every seat is a Strategist and every seat's decisions are
// recorded. opp=arch|tuned|mix: one seat (drawn per game) is the Strategist and
// the others are default Architect, tuned Architect, or either at random per
// seat — the games the benchmark actually plays — and only the Strategist's
// decisions are recorded. Known Architects feed hand inference, as in the arena.
// max_hours stops starting new games after H hours and abandons the games in
// play; SIGTERM / SIGINT do the same at once. Either way every finished game is
// in `out` and `out.json` says why it stopped. game0 offsets the game numbers
// (extra 3), so files generated separately can be joined without collisions.
//
// Every selection decision of every seat is one record (format "DSP2"):
//   features[VAL_FEATS] (that seat's view, value.hpp), then EXTRA floats:
//     0 won (0/1)            1 margin (my total - best other)
//     2 root value of the move played (the search's own estimate)
//     3 game number          4 seats
//     5 candidates stored    6 source (0 tree search, 1 exact endgame, 2 flat search)
//     7 total visits         8 slot of the move played (-1: not among the slots)
//   then POLICY_SLOTS x (card type, action 0 play / 1 wonder / 2 sell,
//                        visits, mean reward Q) — raw counts, not shares, so any
//   policy target (visit shares, sharpened visits, softmax over Q, one-hot) can be
//   derived offline without generating again.
// Early turns (Age I, the first `explore_turns`) sample the move in proportion to
// its visits so games differ; later turns play the most visited move.
// Beside `out`, `out.json` records every setting, the binary's source stamp, and
// at the end the counts and the root value against the result by seat count,
// split by source and by Age.
//
// What the root value is NOT: the searching seat's chance to win. The search's
// rollouts play that seat's own future as Architect (strategist.hpp), and its
// reward is win + marginWeight x margin, so the root value estimates "win if I
// play like Architect from here". Strategist wins more than that (H2 d6: root
// 0.330, won 0.645): the gap is the search beating its own rollout policy, not a
// miscalibrated value net. Judge a value net on held-out positions, never on this.
#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <csignal>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "sw/architect.hpp"
#include "sw/engine.hpp"
#include "sw/infoset.hpp"
#include "sw/rng.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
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

inline constexpr int POLICY_SLOTS = 16;
inline constexpr int SLOT_FIELDS = 4;
inline constexpr int EXTRA_HEAD = 9;

namespace {

int actionCode(const Move& m) {
  return m.kind == MoveKind::BuildWonder ? 1 : m.kind == MoveKind::Discard ? 2 : 0;
}

std::string utcNow() {
  char when[32];
  std::time_t now = std::time(nullptr);
  std::strftime(when, sizeof when, "%Y-%m-%dT%H:%M:%SZ", std::gmtime(&now));
  return when;
}

volatile std::sig_atomic_t gStop = 0;
void onSignal(int) { gStop = 1; }

// Who sits at the other seats (opp=).
enum class SpOpp { Self, Arch, Tuned, Mix };

// Per seat count: decisions, sum of the played move's root value, sum of wins.
struct Calib {
  long records = 0;
  double rootValue = 0, won = 0;
  long bySource[3] = {0, 0, 0};
  double rootBySource[3] = {0, 0, 0}, wonBySource[3] = {0, 0, 0};
  long byAge[4] = {0, 0, 0, 0};
  double rootByAge[4] = {0, 0, 0, 0}, wonByAge[4] = {0, 0, 0, 0};
  long explored = 0;  // moves sampled by visits instead of the most visited one
  // Bots at the other seats: games and the Strategist's wins, by number of tuned seats.
  long gamesByTuned[MAX_N] = {}, winsByTuned[MAX_N] = {};
};

}  // namespace

int selfplayMain(int argc, char** argv) {
  int games = 100, n0 = 0, threads = 12, exploreTurns = 3, game0 = 0;
  double maxHours = 0;
  SpOpp oppMode = SpOpp::Self;
  std::string oppName = "self";
  uint32_t seed = 1;
  std::string out, netPath, policyPath, cmdline;
  StrategistConfig base;
  base.iterations = 200;
  base.worlds = 50;
  base.candidates = 12;
  base.treeCandidates = 8;
  base.fastLater = true;
  static ValueNet net;
  static PolicyNet policy;
  static PolicyNet rollPol;
  std::string rollPolPath, rollWho = "all";
  bool rlhide = false, allowPeek = false;
  for (int i = 0; i < argc; i++) cmdline += (i ? " " : "") + std::string(argv[i]);
  for (int i = 2; i < argc; i++) {
    const char* a = argv[i];
    const char* eq = std::strchr(a, '=');
    if (!eq) {
      std::fprintf(stderr, "selfplay: expected key=value, got '%s'\n", a);
      return 2;
    }
    std::string k(a, eq - a), v(eq + 1);
    double x = std::atof(v.c_str());
    if (k == "games") games = int(x);
    else if (k == "out") out = v;
    else if (k == "n") n0 = int(x);
    else if (k == "threads") threads = int(x);
    else if (k == "seed") seed = uint32_t(x);
    else if (k == "explore_turns") exploreTurns = int(x);
    else if (k == "max_hours") maxHours = x;
    else if (k == "game0") game0 = int(x);
    else if (k == "roots") base.roots = std::max(1, int(x));
    else if (k == "endgame") base.endgameTurns = int(x);
    else if (k == "endnodes") base.endgameNodes = long(x);
    else if (k == "mw") base.marginWeight = x;
    else if (k == "opp") {
      oppName = v;
      if (v == "self") oppMode = SpOpp::Self;
      else if (v == "arch") oppMode = SpOpp::Arch;
      else if (v == "tuned") oppMode = SpOpp::Tuned;
      else if (v == "mix") oppMode = SpOpp::Mix;
      else {
        std::fprintf(stderr, "selfplay: opp must be self, arch, tuned or mix, not '%s'\n", v.c_str());
        return 2;
      }
    }
    else if (k == "iters") base.iterations = int(x);
    else if (k == "worlds") base.worlds = int(x);
    else if (k == "cands") base.candidates = int(x);
    else if (k == "tcands") base.treeCandidates = int(x);
    else if (k == "explore") base.explore = x;
    else if (k == "fast") base.fastLater = x != 0, base.fastLevel = std::max(1, int(x));
    else if (k == "hybrid") base.netHybrid = x != 0;
    else if (k == "oppmodel") base.oppModel = int(x);
    else if (k == "netcands") base.netCands = x != 0;
    else if (k == "puct") base.puct = x != 0;
    else if (k == "net") {
      if (!net.load(v.c_str())) {
        std::fprintf(stderr, "selfplay: cannot load value net '%s'\n", v.c_str());
        return 2;
      }
      base.net = &net;
      netPath = v;
    } else if (k == "policy") {
      if (!policy.load(v.c_str())) {
        std::fprintf(stderr, "selfplay: cannot load policy net '%s'\n", v.c_str());
        return 2;
      }
      base.policy = &policy;
      policyPath = v;
    } else if (k == "rollpol") {
      if (!rollPol.load(v.c_str())) {
        std::fprintf(stderr, "selfplay: cannot load rollout policy '%s'\n", v.c_str());
        return 2;
      }
      base.rolloutPolicy = &rollPol;
      rollPolPath = v;
    } else if (k == "rollwho") {
      if (v != "all" && v != "me" && v != "opp") {
        std::fprintf(stderr, "selfplay: rollwho= takes all, me or opp\n");
        return 2;
      }
      rollWho = v;
      base.rolloutPolicyMe = v != "opp";
      base.rolloutPolicyOpp = v != "me";
    } else if (k == "rlhide") {
      rlhide = x != 0;
    } else if (k == "allowpeek") {
      allowPeek = x != 0;
    } else {
      std::fprintf(stderr, "selfplay: unknown setting '%s'\n", k.c_str());
      return 2;
    }
  }
  if (out.empty() || (n0 != 0 && (n0 < MIN_N || n0 > MAX_N))) {
    std::fprintf(stderr, "selfplay: need out=<file> and n=0 or 3..7\n");
    return 2;
  }
  std::string policyView;
  for (auto [role, p] : {std::pair<const char*, PolicyNet*>{"policy", base.policy ? &policy : nullptr},
                         std::pair<const char*, PolicyNet*>{"rollpol", base.rolloutPolicy ? &rollPol : nullptr}}) {
    if (!p) continue;
    if (rlhide) p->hideHands();
    if (!p->hidden && !allowPeek) {
      std::fprintf(stderr, "selfplay: %s is an SWP1 net (trained on every hand): use an SWP2 net, rlhide=1 or "
                           "allowpeek=1\n", role);
      return 2;
    }
    policyView += std::string(policyView.empty() ? "" : ",") + role + ":" +
                  (p->trainedHidden ? "hidden" : p->hidden ? "hide" : "PEEKS");
  }
  FILE* f = std::fopen(out.c_str(), "wb");
  if (!f) return 2;
  const int extra = EXTRA_HEAD + SLOT_FIELDS * POLICY_SLOTS;
  int32_t header[4] = {0x32505344 /* "DSP2" */, VAL_FEATS, extra, POLICY_SLOTS};
  std::fwrite(header, 4, 4, f);
  const std::string started = utcNow();
  auto settingsJson = [&] {
    char buf[4096];
    std::snprintf(buf, sizeof buf,
                  "\"format\":\"DSP2\",\"features\":%d,\"extra\":%d,\"slots\":%d,\"games\":%d,\"n\":%d,"
                  "\"threads\":%d,\"seed\":%u,\"explore_turns\":%d,\"iters\":%d,\"worlds\":%d,\"cands\":%d,"
                  "\"tcands\":%d,\"explore\":%g,\"fast\":%d,\"hybrid\":%s,\"oppmodel\":%d,\"netcands\":%s,"
                  "\"puct\":%s,\"net\":\"%s\",\"policy\":\"%s\",\"src_hash\":\"%s\",\"git\":\"%s\",\"git_tree\":\"%s\","
                  "\"roots\":%d,\"opp\":\"%s\",\"max_hours\":%g,\"game0\":%d,\"endgame\":%d,"
                  "\"endnodes\":%ld,\"mw\":%g,\"rollpol\":\"%s\",\"rollwho\":\"%s\",\"policy_view\":\"%s\"",
                  VAL_FEATS, extra, POLICY_SLOTS, games, n0, threads, seed, exploreTurns, base.iterations,
                  base.worlds, base.candidates, base.treeCandidates, base.explore,
                  base.fastLater ? base.fastLevel : 0, base.netHybrid ? "true" : "false", base.oppModel,
                  base.netCands ? "true" : "false", base.puct ? "true" : "false", netPath.c_str(),
                  policyPath.c_str(), SW7_SRC_HASH, SW7_GIT_SHA, SW7_GIT_DIRTY, base.roots, oppName.c_str(),
                  maxHours, game0, base.endgameTurns, base.endgameNodes, base.marginWeight, rollPolPath.c_str(),
                  rollWho.c_str(), policyView.c_str());
    return std::string(buf);
  };

  std::atomic<int> next{0};
  std::mutex mu;
  long records = 0;
  int done = 0;
  Calib calib[MAX_N + 1];
  const auto t0 = std::chrono::steady_clock::now();
  auto printCalib = [&](FILE* to) {
    for (int k = MIN_N; k <= MAX_N; k++) {
      const Calib& c = calib[k];
      if (!c.records) continue;
      std::fprintf(to, "  n=%d: %ld decisions, root value %.3f (rollouts play me as Architect), won %.3f; "
                   "explored %ld\n",
                   k, c.records, c.rootValue / c.records, c.won / c.records, c.explored);
      static const char* kSrc[3] = {"tree", "endgame", "flat"};
      for (int s = 0; s < 3; s++)
        if (c.bySource[s])
          std::fprintf(to, "    %-7s %ld decisions: root %.3f, won %.3f\n", kSrc[s], c.bySource[s],
                       c.rootBySource[s] / c.bySource[s], c.wonBySource[s] / c.bySource[s]);
      for (int a = 1; a <= 3; a++)
        if (c.byAge[a])
          std::fprintf(to, "    Age %d   %ld decisions: root %.3f, won %.3f\n", a, c.byAge[a],
                       c.rootByAge[a] / c.byAge[a], c.wonByAge[a] / c.byAge[a]);
      for (int t = 0; t < k; t++)
        if (c.gamesByTuned[t])
          std::fprintf(to, "    %d tuned seat(s): %ld games, recorded seat won %.3f\n", t, c.gamesByTuned[t],
                       double(c.winsByTuned[t]) / c.gamesByTuned[t]);
    }
  };
  // out.json: settings, counts, calibration and why the run ended. Rewritten
  // every 50 games ("stopped":"running"), so a killed run still has one.
  auto writeManifest = [&](const char* stopped, double hours) {
    if (FILE* m = std::fopen((out + ".json.tmp").c_str(), "w")) {
    std::fprintf(m, "{%s,\"started\":\"%s\",\"finished\":\"%s\",\"stopped\":\"%s\",\"hours\":%.3f,"
                 "\"games_done\":%d,\"records\":%ld,\"cmdline\":\"",
                 settingsJson().c_str(), started.c_str(), utcNow().c_str(), stopped, hours, done, records);
    for (char ch : cmdline) {
      if (ch == '"' || ch == '\\') std::fputc('\\', m);
      std::fputc(ch, m);
    }
    std::fprintf(m, "\",\"by_seats\":{");
    bool first = true;
    for (int k = MIN_N; k <= MAX_N; k++) {
      const Calib& c = calib[k];
      if (!c.records) continue;
      std::fprintf(m, "%s\"%d\":{\"records\":%ld,\"root_value\":%.4f,\"won\":%.4f,\"tree\":%ld,\"endgame\":%ld,\"flat\":%ld,"
                   "\"explored\":%ld,\"by_tuned\":[",
                   first ? "" : ",", k, c.records, c.rootValue / c.records, c.won / c.records, c.bySource[0],
                   c.bySource[1], c.bySource[2], c.explored);
      for (int t = 0; t < k; t++)
        std::fprintf(m, "%s[%ld,%ld]", t ? "," : "", c.gamesByTuned[t], c.winsByTuned[t]);
      std::fprintf(m, "],\"root_note\":\"rollouts play this seat as Architect; not its win chance\",\"by_source\":{");
      static const char* kSrcJ[3] = {"tree", "endgame", "flat"};
      for (int s = 0, f1 = 1; s < 3; s++)
        if (c.bySource[s]) {
          std::fprintf(m, "%s\"%s\":[%ld,%.4f,%.4f]", f1 ? "" : ",", kSrcJ[s], c.bySource[s],
                       c.rootBySource[s] / c.bySource[s], c.wonBySource[s] / c.bySource[s]);
          f1 = 0;
        }
      std::fprintf(m, "},\"by_age\":{");
      for (int a = 1, f1 = 1; a <= 3; a++)
        if (c.byAge[a]) {
          std::fprintf(m, "%s\"%d\":[%ld,%.4f,%.4f]", f1 ? "" : ",", a, c.byAge[a], c.rootByAge[a] / c.byAge[a],
                       c.wonByAge[a] / c.byAge[a]);
          f1 = 0;
        }
      std::fprintf(m, "}}");
      first = false;
    }
    std::fprintf(m, "}}\n");
    std::fclose(m);
    std::rename((out + ".json.tmp").c_str(), (out + ".json").c_str());
  }
  };
  std::signal(SIGTERM, onSignal);
  std::signal(SIGINT, onSignal);
  std::atomic<bool> timeUp{false};
  auto elapsedHours = [&] {
    return std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count() / 3600;
  };
  auto stopping = [&] {
    if (gStop) return true;
    if (maxHours > 0 && elapsedHours() >= maxHours) timeUp = true;
    return bool(timeUp);
  };
  auto worker = [&] {
    std::vector<float> buf;
    std::vector<RootStat> root;
    while (true) {
      if (stopping()) return;
      int g = next++;
      if (g >= games) return;
      Rng rng(seed * 7919u + uint32_t(g) * 2654435761u + 17u);
      int n = n0 ? n0 : MIN_N + rng.below(MAX_N - MIN_N + 1);
      GameState st = createInitialState(uint32_t(rng.next() * 4294967296.0), SideMode::Random, rng.next() < 0.5, n);
      // opp=self: every seat a Strategist. Otherwise one Strategist seat and
      // Architect-family bots at the others (drawn from the game's own stream).
      int stratSeat = -1;
      bool tunedSeat[MAX_N] = {};
      History hist;
      if (oppMode != SpOpp::Self) {
        stratSeat = rng.below(n);
        for (int i = 0; i < n; i++) {
          if (i == stratSeat) continue;
          tunedSeat[i] = oppMode == SpOpp::Tuned || (oppMode == SpOpp::Mix && rng.next() < 0.5);
          hist.architect[i] = !tunedSeat[i];  // a known default Architect feeds inference
        }
      }
      auto botMove = [&](int seat) {
        return tunedSeat[seat] ? architectMove(st, seat, tunedWeights(n)) : architectMove(st, seat);
      };
      auto decideSeat = [&](int seat, auto& searchFn) -> Move {
        if (stratSeat < 0 || seat == stratSeat) return searchFn(seat);
        return botMove(seat);
      };
      bool abandoned = false;
      struct Pending {
        int seat;
        std::vector<float> feat;
        double rootValue;
        int source, totalVisits, played, age;
        bool explored = false;
        std::vector<std::array<float, SLOT_FIELDS>> pol;
      };
      std::vector<Pending> pend;
      auto search = [&](int seat) -> Move {
        StrategistConfig cfg = base;
        cfg.seed = rng.s ^ (uint32_t(seat) * 0x9E3779B9u);
        cfg.root = &root;
        Move m = strategistMove(st, seat, cfg, hist);
        if (st.phase != Phase::Selecting || root.empty()) return m;
        int total = 0;
        for (const RootStat& r : root) total += r.visits;
        if (total <= 0) return m;
        // Explore early by sampling the move in proportion to its visits (tree
        // search only: an endgame's single proven move has nothing to sample).
        const Move searched = m;
        if (st.age == 1 && st.turn <= exploreTurns && root[0].source == RootSource::Tree) {
          int x = rng.below(total);
          for (const RootStat& r : root) {
            if (x < r.visits) {
              m = r.move;
              break;
            }
            x -= r.visits;
          }
        }
        Pending p;
        p.seat = seat;
        p.explored = !(m == searched);
        p.feat.resize(VAL_FEATS);
        valueFeatures(st, seat, p.feat.data());
        p.rootValue = 0;
        p.source = int(root[0].source);
        p.age = st.age;
        p.totalVisits = total;
        p.played = -1;
        for (const RootStat& r : root) {
          if (r.move == m) {
            p.rootValue = r.value;
            if (p.pol.size() < size_t(POLICY_SLOTS)) p.played = int(p.pol.size());
          }
          float card = float(st.hands[seat][r.move.card]);
          p.pol.push_back({card, float(actionCode(r.move)), float(r.visits), float(r.value)});
        }
        pend.push_back(std::move(p));
        return m;
      };
      while (!isGameOver(st)) {
        if (stopping()) {
          abandoned = true;
          break;
        }
        if (st.phase == Phase::Selecting) {
          Move picks[MAX_N];
          for (int i = 0; i < n; i++) picks[i] = decideSeat(i, search);
          for (int i = 0; i < n; i++) applySelection(st, i, picks[i]);
          recordReveal(hist, st);
          applyReveal(st);
        } else {
          int ap = activePlayer(st);
          Move m = decideSeat(ap, search);
          recordPending(hist, st, ap, m);
          applyPendingAction(st, ap, m);
        }
      }
      if (abandoned) return;
      GameResult r = scoreFinal(st);
      buf.clear();
      Calib local;
      for (const Pending& p : pend) {
        int best = -1000;
        for (int o = 0; o < n; o++)
          if (o != p.seat) best = std::max(best, r.totals[o]);
        size_t at = buf.size();
        buf.resize(at + VAL_FEATS + extra, 0.0f);
        std::copy(p.feat.begin(), p.feat.end(), buf.begin() + at);
        float* e = &buf[at + VAL_FEATS];
        float won = r.winner == p.seat ? 1.0f : 0.0f;
        e[0] = won;
        e[1] = float(r.totals[p.seat] - best);
        e[2] = float(p.rootValue);
        e[3] = float(game0 + g);
        e[4] = float(n);
        e[5] = float(std::min<size_t>(p.pol.size(), POLICY_SLOTS));
        e[6] = float(p.source);
        e[7] = float(p.totalVisits);
        e[8] = float(p.played);
        for (size_t c = 0; c < p.pol.size() && c < size_t(POLICY_SLOTS); c++)
          for (int q = 0; q < SLOT_FIELDS; q++) e[EXTRA_HEAD + SLOT_FIELDS * c + q] = p.pol[c][q];
        local.records++;
        local.rootValue += p.rootValue;
        local.won += won;
        const int src = std::clamp(p.source, 0, 2), age = std::clamp(p.age, 1, 3);
        local.bySource[src]++;
        local.rootBySource[src] += p.rootValue;
        local.wonBySource[src] += won;
        local.byAge[age]++;
        local.rootByAge[age] += p.rootValue;
        local.wonByAge[age] += won;
        local.explored += p.explored;
      }
      if (stratSeat >= 0) {
        int tuned = 0;
        for (int i = 0; i < n; i++) tuned += tunedSeat[i];
        local.gamesByTuned[tuned]++;
        local.winsByTuned[tuned] += r.winner == stratSeat;
      }
      std::lock_guard<std::mutex> lk(mu);
      std::fwrite(buf.data(), 4, buf.size(), f);
      std::fflush(f);
      records += long(buf.size() / (VAL_FEATS + extra));
      Calib& c = calib[n];
      c.records += local.records;
      c.rootValue += local.rootValue;
      c.won += local.won;
      for (int s = 0; s < 3; s++) {
        c.bySource[s] += local.bySource[s];
        c.rootBySource[s] += local.rootBySource[s];
        c.wonBySource[s] += local.wonBySource[s];
      }
      for (int a = 0; a < 4; a++) {
        c.byAge[a] += local.byAge[a];
        c.rootByAge[a] += local.rootByAge[a];
        c.wonByAge[a] += local.wonByAge[a];
      }
      c.explored += local.explored;
      for (int t = 0; t < MAX_N; t++) c.gamesByTuned[t] += local.gamesByTuned[t], c.winsByTuned[t] += local.winsByTuned[t];
      if (++done % 50 == 0) {
        double h = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count() / 3600;
        std::printf("%d games, %ld records, %.2f h, %.0f games/h\n", done, records, h, done / std::max(h, 1e-9));
        if (done % 1000 == 0) printCalib(stdout);
        std::fflush(stdout);
        writeManifest("running", h);
      }
    }
  };
  std::vector<std::thread> pool;
  for (int t = 0; t < std::max(1, threads); t++) pool.emplace_back(worker);
  for (auto& t : pool) t.join();
  std::fclose(f);
  double hours = elapsedHours();
  const std::string stopReason = gStop ? "signal" : timeUp ? "max_hours" : "done";
  std::printf("stopped: %s\n", stopReason.c_str());
  std::printf("%ld records from %d self-play games in %.2f h (iters %d worlds %d explore %g net %s policy %s) -> %s\n",
              records, done, hours, base.iterations, base.worlds, base.explore, netPath.c_str(),
              policyPath.c_str(), out.c_str());
  printCalib(stdout);
  writeManifest(stopReason.c_str(), hours);
  return 0;
}

}  // namespace sw
