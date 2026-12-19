// sw7 xoracle — Oracle (the Strategist, `sw7 move profile=live`) in Leaders / Cities /
// Armada games: positions for timing `sw7 move`, and a paired strength bench
// against Mason (the tuned heuristic, expansion-aware) or Scholar-X (the SWP3 net).
//
//   sw7 xoracle dump n=7 flags=7 edifice=1 games=4 seed=1 out=DIR
//       Plays all-Mason games and writes, at the decisions worth timing (the draft's
//       first pick, Age I Recruitment, Age I turn 1, Age II turn 3, Age III turn 2,
//       and the first pending choice of each kind), the exact stdin `sw7 move`
//       reads: DIR/g<game>-<label>-s<seat>.txt.
//
//   sw7 xoracle bench n=5 flags=1 edifice=0 pairs=40 from=0 threads=4 seed=1 [me=oracle|scholar|mason]
//         [field=mason|scholar] [net=X.policy.bin] [fieldnet=Y.policy.bin] [out=F.jsonl]
//         [xopptau=T xoppmason=P xadapt=1|2|3 xadaptprior=P xaltnets=a,b] [xold=1] [xiters= xworlds= xleaf= xscale= xopp=0|1 xme=0|1 xcands=K xpuct=C cands= tcands=]
//       Substitution, paired by deal: per deal and seat k, the game with `me` at k (the
//       field elsewhere) against the same deal with the field everywhere; the seat
//       rotates with the deal. Reports me's win share and margin (own score - best
//       other), the field's at the same seat, and the paired difference, each with a
//       95% interval, and the discordant deals (for the exact sign test); a `row` line
//       per deal as it finishes, and a JSON line in `out` (deals already there are
//       skipped: a rerun resumes). Scholar-X (net=) plays greedily. Oracle is the live
//       profile: with net= Scholar-X is in its search (liveExpansionScholar), xold=1
//       drops it (the search before M7); the x* settings override single fields.
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <mutex>
#include <string>
#include <sys/stat.h>
#include <thread>
#include <vector>

#include "sw/architect.hpp"
#include "sw/engine.hpp"
#include "sw/infoset.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/setup.hpp"
#include "sw/strategist.hpp"
#include "sw/tuned.hpp"
#include "sw/wire.hpp"
#include "sw/xengine.hpp"
#include "sw/xpolicy.hpp"

namespace sw {

// The live profile's settings for an expansion game (cli/main.cpp cmdMove); null
// Scholar-X = the search before M7 (every other seat Mason).
void liveExpansionConfig(StrategistConfig& cfg, int n, const XPolicyNet* scholarX);

namespace {

std::string arg(int argc, char** argv, const char* key, const char* dflt) {
  const size_t k = std::strlen(key);
  for (int i = 2; i < argc; i++)
    if (std::strncmp(argv[i], key, k) == 0 && argv[i][k] == '=') return argv[i] + k + 1;
  return dflt;
}

// `sw7 move`'s history block (ai/cpp-bridge.ts serializeHistory): reveals, then
// pending plays; a Leader is 200 + its LEADERS id.
void writeHistory(const History& h, int n, std::string& out) {
  auto card = [](const HistPlay& p) { return p.leader ? 200 + p.card : int(p.card); };
  out += std::to_string(h.turns.size());
  for (const HistTurn& t : h.turns) {
    out += " " + std::to_string(t.age) + " " + std::to_string(t.turn);
    for (int i = 0; i < n; i++) out += " " + std::to_string(t.plays[i].kind) + " " + std::to_string(card(t.plays[i]));
  }
  out += " " + std::to_string(h.pendings.size());
  for (const HistPending& p : h.pendings)
    out += " " + std::to_string(p.age) + " " + std::to_string(p.seat) + " " + std::to_string(p.halikarnassos ? 1 : 0) +
           " " + std::to_string(p.play.kind) + " " + std::to_string(card(p.play));
}

std::string moveInput(const GameState& st, int seat, const History& h) {
  std::vector<int> pos;
  writePosition(st, seat, pos);
  std::string out;
  for (size_t i = 0; i < pos.size(); i++) out += (i ? " " : "") + std::to_string(pos[i]);
  out += "\n";
  writeHistory(h, st.n, out);
  out += "\n";
  for (int i = 0; i < st.n; i++) out += "0 ";
  out += "0\n";  // no Architect seats, no snapshots
  if (h.hasDeal) {
    out += "1";
    for (int i = 0; i < st.n; i++)
      for (int k = 0; k < DRAFT_HAND; k++) out += " " + std::to_string(h.deal[i][k]);
    out += "\n";
  } else {
    out += "0\n";
  }
  return out;
}

int decisionKind(const GameState& st) {
  if (st.phase == Phase::Pending) return 4 + int(st.pendingQueue[0].kind);
  if (st.step == XStep::Draft) return 1;
  if (st.step == XStep::Recruit) return 2;
  if (st.step == XStep::CoinLoss) return 3;
  return 0;
}

// Who plays a seat: Mason (the tuned heuristic), Scholar-X (the SWP3 net, greedy) or
// Oracle (the Strategist with `cfg`).
enum class Bot { Mason, Scholar, Oracle };

struct Players {
  Bot field = Bot::Mason;    // every seat but `seat`
  Bot me = Bot::Oracle;      // the measured seat
  int seat = -1;             // -1: the field everywhere
  const XPolicyNet* net = nullptr;
  const XPolicyNet* fieldNet = nullptr;  // fieldnet=: the field's Scholar-X when it differs from net= (a held-out opponent)
  const StrategistConfig* cfg = nullptr;
  bool check = false;  // check=1: every Scholar-X move also through xPolicyGreedy, must agree
};

// A game. `onDecision(st, hist, seat)` is called at every decision before it is made
// (dump). Returns the result.
template <class F>
GameResult playGame(uint32_t seed, int n, uint8_t flags, bool edifice, const Players& pl, F onDecision,
                    double* oracleSecs = nullptr, int* oracleMoves = nullptr, double* maxSecs = nullptr) {
  GameState st = createInitialState(seed, SideMode::Random, edifice, n, flags);
  History hist;
  const ArchitectWeights& mason = tunedWeights(n);
  uint32_t calls = 0;
  auto choose = [&](int seat) -> Move {
    onDecision(st, hist, seat);
    const Bot b = seat == pl.seat ? pl.me : pl.field;
    if (b == Bot::Mason) return architectMove(st, seat, mason);
    if (b == Bot::Scholar) {
      const XPolicyNet& sn = seat != pl.seat && pl.fieldNet ? *pl.fieldNet : *pl.net;
      Move m = xPolicyMove(st, seat, sn, 0.0, nullptr);
      if (pl.check && !(xPolicyGreedy(st, seat, sn) == m)) {
        std::fprintf(stderr, "xoracle: xPolicyGreedy differs from xPolicyMove\n");
        std::abort();
      }
      return m;
    }
    MoveBuffer legal;
    legalActions(st, seat, legal);
    if (legal.count == 1) return legal.moves[0];
    StrategistConfig c = *pl.cfg;
    c.seed = seed * 31u + ++calls;
    auto t0 = std::chrono::steady_clock::now();
    Move m = strategistMove(st, seat, c, hist);
    const double dt = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
    if (oracleSecs) *oracleSecs += dt;
    if (maxSecs) *maxSecs = std::max(*maxSecs, dt);
    if (oracleMoves) ++*oracleMoves;
    return m;
  };
  int guard = 0;
  while (!isGameOver(st) && guard++ < 4000) {
    if (st.phase == Phase::Selecting) {
      Move picks[MAX_N];
      for (int i = 0; i < n; i++)
        if (!st.hasSelection[i]) picks[i] = choose(i);
      for (int i = 0; i < n; i++)
        if (!st.hasSelection[i]) applySelection(st, i, picks[i]);
      recordReveal(hist, st);
      applyReveal(st);
    } else if (st.phase == Phase::Revealing) {
      recordReveal(hist, st);
      applyReveal(st);
    } else {
      int ap = activePlayer(st);
      Move m = choose(ap);
      recordPending(hist, st, ap, m);
      applyPendingAction(st, ap, m);
    }
  }
  return scoreFinal(st);
}

int cmdDump(int argc, char** argv) {
  const int n = std::atoi(arg(argc, argv, "n", "7").c_str());
  const uint8_t flags = uint8_t(std::atoi(arg(argc, argv, "flags", "7").c_str()));
  const bool edifice = arg(argc, argv, "edifice", "1") == "1";
  const int games = std::atoi(arg(argc, argv, "games", "4").c_str());
  const uint32_t seed = uint32_t(std::strtoul(arg(argc, argv, "seed", "1").c_str(), nullptr, 10));
  const std::string dir = arg(argc, argv, "out", "xoracle-positions");
  mkdir(dir.c_str(), 0755);
  int written = 0;
  for (int g = 0; g < games; g++) {
    bool pendingSeen[32] = {};
    const int seat = g % n;  // the timed seat
    playGame(seed + uint32_t(g) * 7919u, n, flags, edifice, Players{},
             [&](const GameState& st, const History& h, int who) {
               if (who != seat) return;
               MoveBuffer legal;
               legalActions(st, who, legal);
               if (legal.count <= 1) return;
               const int k = decisionKind(st);
               std::string label;
               if (k == 1 && st.draftCount[who] == DRAFT_HAND) label = "draft";
               else if (k == 2 && st.age == 1) label = "recruit";
               else if (k == 0 && st.age == 1 && st.turn == 1) label = "a1t1";
               else if (k == 0 && st.age == 2 && st.turn == 3) label = "a2t3";
               else if (k == 0 && st.age == 3 && st.turn == 2) label = "a3t2";
               else if (k >= 3 && !pendingSeen[k]) {
                 pendingSeen[k] = true;
                 label = "kind" + std::to_string(k);
               }
               if (label.empty()) return;
               const std::string path = dir + "/g" + std::to_string(g) + "-" + label + "-s" + std::to_string(who) + ".txt";
               FILE* f = std::fopen(path.c_str(), "w");
               if (!f) return;
               const std::string s = moveInput(st, who, h);
               std::fwrite(s.data(), 1, s.size(), f);
               std::fclose(f);
               written++;
             });
  }
  std::printf("xoracle dump: %d positions in %s (n=%d flags=%d edifice=%d)\n", written, dir.c_str(), n, int(flags),
              int(edifice));
  return 0;
}

struct Stat {
  double s1 = 0, s2 = 0;
  int k = 0;
  void add(double v) { s1 += v, s2 += v * v, k++; }
  double mean() const { return k ? s1 / k : 0; }
  double ci() const {
    if (k < 2) return 0;
    const double m = mean();
    return 1.96 * std::sqrt(std::max(0.0, (s2 - k * m * m) / (k - 1)) / k);
  }
};

int cmdBench(int argc, char** argv) {
  const int n = std::atoi(arg(argc, argv, "n", "5").c_str());
  const uint8_t flags = uint8_t(std::atoi(arg(argc, argv, "flags", "1").c_str()));
  const bool edifice = arg(argc, argv, "edifice", "0") == "1";
  const int pairs = std::atoi(arg(argc, argv, "pairs", "40").c_str());
  const int from = std::atoi(arg(argc, argv, "from", "0").c_str());  // deals from..from+pairs-1
  const int threads = std::max(1, std::atoi(arg(argc, argv, "threads", "4").c_str()));
  const uint32_t seed = uint32_t(std::strtoul(arg(argc, argv, "seed", "1").c_str(), nullptr, 10));
  const std::string outPath = arg(argc, argv, "out", "");
  auto botOf = [](const std::string& v, Bot dflt) {
    return v == "mason" ? Bot::Mason : v == "scholar" ? Bot::Scholar : v == "oracle" ? Bot::Oracle : dflt;
  };
  Players pl;
  pl.me = botOf(arg(argc, argv, "me", "oracle"), Bot::Oracle);
  pl.field = botOf(arg(argc, argv, "field", "mason"), Bot::Mason);
  if (pl.field == Bot::Oracle) {
    std::fprintf(stderr, "xoracle bench: field=mason|scholar\n");
    return 2;
  }
  static XPolicyNet net;
  const std::string netPath = arg(argc, argv, "net", "");
  if (!netPath.empty() && !net.load(netPath.c_str())) {
    std::fprintf(stderr, "xoracle bench: cannot load net=%s (SWP3)\n", netPath.c_str());
    return 2;
  }
  if (!netPath.empty()) pl.net = &net;
  static XPolicyNet fnet;
  const std::string fnetPath = arg(argc, argv, "fieldnet", "");
  if (!fnetPath.empty()) {
    if (!fnet.load(fnetPath.c_str())) {
      std::fprintf(stderr, "xoracle bench: cannot load fieldnet=%s (SWP3)\n", fnetPath.c_str());
      return 1;
    }
    pl.fieldNet = &fnet;
  }
  StrategistConfig cfg;
  // Oracle = the live profile (with Scholar-X when net= is given); xold=1: the search
  // before M7 (Mason-modelled), as benched on 2026-12-16 before the change.
  liveExpansionConfig(cfg, n, arg(argc, argv, "xold", "0") == "1" ? nullptr : pl.net);
  const std::string xi = arg(argc, argv, "xiters", ""), xw = arg(argc, argv, "xworlds", "");
  if (!xi.empty()) cfg.xIterations = std::atoi(xi.c_str());
  if (!xw.empty()) cfg.xWorlds = std::atoi(xw.c_str());
  const std::string xl = arg(argc, argv, "xleaf", ""), xs = arg(argc, argv, "xscale", "");
  if (!xl.empty()) cfg.xLeafRounds = std::atoi(xl.c_str());
  if (!xs.empty()) cfg.xLeafScale = std::atof(xs.c_str());
  const std::string xopp = arg(argc, argv, "xopp", ""), xme = arg(argc, argv, "xme", ""),
                    xc = arg(argc, argv, "xcands", "");
  if (!xopp.empty()) cfg.xPolicyOpp = xopp == "1";
  if (!xme.empty()) cfg.xPolicyMe = xme == "1";
  if (!xc.empty()) cfg.xPolicyCands = std::atoi(xc.c_str());
  const std::string xp = arg(argc, argv, "xpuct", "");
  if (!xp.empty()) cfg.xPuct = std::atof(xp.c_str());
  const std::string xt = arg(argc, argv, "xopptau", ""), xm = arg(argc, argv, "xoppmason", "");
  if (!xt.empty()) cfg.xOppTau = std::atof(xt.c_str());
  if (!xm.empty()) cfg.xOppMason = std::atof(xm.c_str());
  const std::string xa = arg(argc, argv, "xadapt", ""), xap = arg(argc, argv, "xadaptprior", "");
  if (!xa.empty()) cfg.xAdapt = std::atoi(xa.c_str());
  if (!xap.empty()) cfg.xAdaptPrior = std::atof(xap.c_str());
  static std::vector<XPolicyNet> altNets;  // xaltnets=a.bin,b.bin: xadapt=3's alternatives
  {
    std::string list = arg(argc, argv, "xaltnets", ""), item;
    std::vector<std::string> paths;
    for (char ch : list + ",")
      if (ch == ',') {
        if (!item.empty()) paths.push_back(item);
        item.clear();
      } else
        item += ch;
    altNets.resize(paths.size());
    for (size_t k = 0; k < paths.size(); k++) {
      if (!altNets[k].load(paths[k].c_str())) {
        std::fprintf(stderr, "xoracle bench: cannot load xaltnets %s\n", paths[k].c_str());
        return 1;
      }
      cfg.xAltNets.push_back(&altNets[k]);
    }
  }
  const std::string tc = arg(argc, argv, "tcands", ""), cc = arg(argc, argv, "cands", "");
  if (!tc.empty()) cfg.treeCandidates = std::atoi(tc.c_str());
  if (!cc.empty()) cfg.candidates = std::atoi(cc.c_str());
  if ((cfg.xPolicyOpp || cfg.xPolicyMe || cfg.xPolicyCands > 0 || cfg.xPuct > 0) && !cfg.xPolicy) cfg.xPolicy = pl.net;
  const bool needNet = pl.me == Bot::Scholar || pl.field == Bot::Scholar || cfg.xPolicyOpp || cfg.xPolicyMe ||
                       cfg.xPolicyCands > 0 || cfg.xPuct > 0;
  if (needNet && !pl.net) {
    std::fprintf(stderr, "xoracle bench: Scholar-X needs net=PATH\n");
    return 2;
  }
  pl.cfg = &cfg;
  pl.check = arg(argc, argv, "check", "0") == "1";

  // Resume: deals already in `out` are skipped.
  std::vector<char> done(pairs, 0);
  if (!outPath.empty())
    if (FILE* f = std::fopen(outPath.c_str(), "r")) {
      char line[1024];
      while (std::fgets(line, sizeof line, f)) {
        const char* q = std::strstr(line, "\"d\":");
        if (!q) continue;
        const int d = std::atoi(q + 4) - from;
        if (d >= 0 && d < pairs) done[d] = 1;
      }
      std::fclose(f);
    }
  FILE* fo = outPath.empty() ? nullptr : std::fopen(outPath.c_str(), "a");
  std::mutex mu;

  struct Row {
    double win, margin, baseWin, baseMargin, secs, maxSecs;
    int moves;
    bool have = false;
  };
  std::vector<Row> rows(pairs);
  std::atomic<int> next{0};
  auto share = [&](const GameResult& r, int seat) { return r.winner == seat ? 1.0 : 0.0; };
  auto margin = [&](const GameResult& r, int seat) {
    int best = -1000;
    for (int i = 0; i < n; i++)
      if (i != seat) best = std::max(best, r.totals[i]);
    return double(r.totals[seat] - best);
  };
  auto worker = [&] {
    while (true) {
      const int i = next++;
      if (i >= pairs) return;
      if (done[i]) continue;
      const int d = from + i;
      const uint32_t s = seed * 2246822519u + uint32_t(d) * 2654435761u + 0x5eed0u;
      const int seat = d % n;
      auto none = [](const GameState&, const History&, int) {};
      Players basePl = pl;
      basePl.seat = -1;
      GameResult base = playGame(s, n, flags, edifice, basePl, none);
      double secs = 0, maxSecs = 0;
      int moves = 0;
      Players subPl = pl;
      subPl.seat = seat;
      GameResult with = playGame(s, n, flags, edifice, subPl, none, &secs, &moves, &maxSecs);
      rows[i] = {share(with, seat), margin(with, seat), share(base, seat), margin(base, seat), secs, maxSecs, moves,
                 true};
      std::lock_guard<std::mutex> lk(mu);
      std::printf("row %d seat %d me %.0f %+.0f field %.0f %+.0f secs %.1f max %.1f moves %d\n", d, seat, rows[i].win,
                  rows[i].margin, rows[i].baseWin, rows[i].baseMargin, secs, maxSecs, moves);
      std::fflush(stdout);
      if (fo) {
        std::fprintf(fo,
                     "{\"d\":%d,\"seat\":%d,\"n\":%d,\"flags\":%d,\"ed\":%d,\"win\":%.0f,\"margin\":%.0f,\"bwin\":%.0f,"
                     "\"bmargin\":%.0f,\"secs\":%.2f,\"maxs\":%.2f,\"moves\":%d}\n",
                     d, seat, n, int(flags), int(edifice), rows[i].win, rows[i].margin, rows[i].baseWin,
                     rows[i].baseMargin, secs, maxSecs, moves);
        std::fflush(fo);
      }
    }
  };
  auto t0 = std::chrono::steady_clock::now();
  std::vector<std::thread> pool;
  for (int t = 0; t < threads; t++) pool.emplace_back(worker);
  for (auto& t : pool) t.join();
  if (fo) std::fclose(fo);
  const double wall = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
  Stat win, mar, bwin, bmar, dwin, dmar;
  double secs = 0;
  int moves = 0, up = 0, down = 0;
  for (const Row& r : rows) {
    if (!r.have) continue;
    win.add(r.win), mar.add(r.margin), bwin.add(r.baseWin), bmar.add(r.baseMargin);
    dwin.add(r.win - r.baseWin), dmar.add(r.margin - r.baseMargin);
    secs += r.secs, moves += r.moves;
    up += r.win > r.baseWin, down += r.win < r.baseWin;
  }
  std::printf(
      "xoracle bench me=%s field=%s n=%d flags=%d edifice=%d pairs=%d (run %d) seed=%u xiters=%d xworlds=%d xleaf=%d "
      "xscale=%.1f xopp=%d xme=%d xcands=%d xpuct=%.2f opptau=%.2f oppmason=%.2f cands=%d tcands=%d (%.0f s wall, %.2f s/Oracle move over %d)\n",
      arg(argc, argv, "me", "oracle").c_str(), arg(argc, argv, "field", "mason").c_str(), n, int(flags),
      int(edifice), pairs, win.k, seed, cfg.xIterations, cfg.xWorlds, cfg.xLeafRounds, cfg.xLeafScale,
      int(cfg.xPolicyOpp), int(cfg.xPolicyMe), cfg.xPolicyCands, cfg.xPuct, cfg.xOppTau, cfg.xOppMason, cfg.candidates, cfg.treeCandidates, wall, moves ? secs / moves : 0.0, moves);
  std::printf("  me    win %.1f%% ±%.1f  margin %+.2f ±%.2f\n", 100 * win.mean(), 100 * win.ci(), mar.mean(), mar.ci());
  std::printf("  field win %.1f%% ±%.1f  margin %+.2f ±%.2f   (same seat, all-field deal)\n", 100 * bwin.mean(),
              100 * bwin.ci(), bmar.mean(), bmar.ci());
  std::printf("  paired Δwin %+.1f pts ±%.1f  Δmargin %+.2f ±%.2f  discordant %d up %d down\n", 100 * dwin.mean(),
              100 * dwin.ci(), dmar.mean(), dmar.ci(), up, down);
  std::fflush(stdout);
  return 0;
}

}  // namespace

int xoracleMain(int argc, char** argv) {
  const std::string mode = argc > 2 ? argv[2] : "";
  if (mode == "dump") return cmdDump(argc, argv);
  if (mode == "bench") return cmdBench(argc, argv);
  std::fprintf(stderr, "usage: sw7 xoracle dump|bench key=value ...\n");
  return 1;
}

}  // namespace sw
