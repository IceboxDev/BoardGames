#include <fstream>
#include <sstream>
#include <vector>

#include "helpers.hpp"
#include "sw/architect.hpp"
#include "sw/rl.hpp"
#include "sw/value.hpp"
#include "sw/tuned.hpp"
#include "sw/engine.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/infoset.hpp"
#include "sw/setup.hpp"
#include "sw/wire.hpp"
#include "tinytest.hpp"

using namespace sw;
using tsw::Canon;
using tsw::canonMove;

// Replays all-Architect games played by the TS heuristic (fixtures/architect.txt,
// from scripts/dump-7wonders-parity.ts): the C++ port must choose the same move —
// same card slot, same payment — at every decision, and the games end level.
// `tuned`: every seat plays the tuned Architect (tuned.hpp = tuned.gen.ts).
// `scholar`: every seat plays the learned policy (rlPolicyMove, hidden hands) with the net the
// TS module embeds; outside selections that is Architect, as in TS.
static void replayArchitect(const char* file, bool tuned, const PolicyNet* scholar = nullptr) {
  std::ifstream in(file);
  if (!in.good()) {
    std::fprintf(stderr, "  [skipped: run `pnpm tsx scripts/dump-7wonders-parity.ts` first]\n");
    return;
  }
  int games = 0;
  in >> games;
  REQUIRE(games > 0);
  int decisions = 0, differ = 0, scoreMismatch = 0, wireChecks = 0, wireBad = 0;
  for (int g = 0; g < games; g++) {
    long seed = 0;
    int sideMode = 0, edifice = 0, n = 0, dcount = 0;
    in >> seed >> sideMode >> edifice >> n >> dcount;
    GameState st = createInitialState(uint32_t(seed), SideMode(sideMode), edifice != 0, n);
    History hist;
    std::vector<std::pair<GameState, History>> atWire;  // the C++ side of each TS wire dump
    auto decide = [&](int player) -> Move {
      if (player == 0 && (st.phase == Phase::Pending || st.turn == 4)) atWire.push_back({st, hist});
      int fplayer = 0, slot = -1;
      Canon ts{};
      in >> fplayer;
      for (int k = 0; k < 5; k++) in >> ts[k];
      in >> slot;
      decisions++;
      Move mine = scholar  ? rlPolicyMove(st, player, *scholar, 0.0, nullptr)
                  : tuned ? architectMove(st, player, tunedWeights(n))
                          : architectMove(st, player);
      bool same = canonMove(mine, st, player) == ts &&
                  (slot < 0 || mine.kind == MoveKind::PickDiscard || mine.card == slot);
      if (!same && differ++ == 0) {
        Canon c = canonMove(mine, st, player);
        std::fprintf(stderr,
                     "  first difference: seed %ld n %d age %d turn %d seat %d: ts [%d %d %d %d %d]@%d"
                     " c++ [%d %d %d %d %d]@%d\n",
                     seed, n, st.age, st.turn, player, ts[0], ts[1], ts[2], ts[3], ts[4], slot,
                     c[0], c[1], c[2], c[3], c[4], int(mine.card));
      }
      // Follow the TS game either way.
      MoveBuffer b;
      legalActions(st, player, b);
      for (int i = 0; i < b.count; i++)
        if (canonMove(b.moves[i], st, player) == ts &&
            (slot < 0 || b.moves[i].kind == MoveKind::PickDiscard || b.moves[i].card == slot))
          return b.moves[i];
      return mine;
    };
    while (!isGameOver(st)) {
      if (st.phase == Phase::Selecting) {
        for (int i = 0; i < st.n; i++)
          if (!st.hasSelection[i]) applySelection(st, i, decide(i));
        if (st.phase == Phase::Revealing) {
          recordReveal(hist, st);
          applyReveal(st);
        }
      } else {
        int ap = activePlayer(st);
        Move m = decide(ap);
        recordPending(hist, st, ap, m);
        applyPendingAction(st, ap, m);
      }
    }
    GameResult r = scoreFinal(st);
    for (int i = 0; i < n; i++) {
      int t = 0;
      in >> t;
      if (r.totals[i] != t) scoreMismatch++;
    }
    // The bridge's wire: the position and history `sw7 move` reads must be the
    // C++ engine's own state and its own record of the game.
    int wires = 0;
    in >> wires;
    for (int k = 0; k < wires; k++) {
      int len = 0;
      in >> len;
      std::string text;
      for (int j = 0; j < len; j++) {
        int v;
        in >> v;
        text += std::to_string(v) + " ";
      }
      if (k >= int(atWire.size())) {
        wireBad++;
        continue;
      }
      const GameState& want = atWire[k].first;
      const History& wantH = atWire[k].second;
      std::istringstream ws(text);
      GameState got;
      History gotH;
      int seat = -1;
      bool ok = readPosition(ws, got, seat) && readHistory(ws, got, gotH) && seat == 0;
      readModels(ws, got, gotH);
      for (int i = 0; ok && i < n; i++) ok = gotH.architect[i] == (i != 0);
      // The bridge's replayed snapshots: every turn so far, as the C++ recorded them.
      std::vector<const GameState*> mine;
      for (const GameState& g2 : wantH.snaps) mine.push_back(&g2);
      ok = ok && gotH.snaps.size() == mine.size();
      for (size_t k2 = 0; ok && k2 < mine.size(); k2++) {
        const GameState &a = gotH.snaps[k2], &b = *mine[k2];
        ok = a.age == b.age && a.turn == b.turn && a.discardCount == b.discardCount;
        for (int i = 0; ok && i < n; i++) {
          ok = a.players[i].coins == b.players[i].coins && a.players[i].numTableau == b.players[i].numTableau &&
               a.players[i].stagesBuilt == b.players[i].stagesBuilt && a.handCount[i] == b.handCount[i];
          for (int t = 0; ok && t < a.handCount[i]; t++) ok = a.hands[i][t] == b.hands[i][t];
        }
      }
      ok = ok && got.n == want.n && got.age == want.age && got.turn == want.turn &&
           got.discardCount == want.discardCount && got.pendingCount == want.pendingCount;
      for (int i = 0; ok && i < n; i++) {
        const PlayerState &a = got.players[i], &b = want.players[i];
        ok = a.wonderId == b.wonderId && a.side == b.side && a.stagesBuilt == b.stagesBuilt &&
             a.coins == b.coins && a.numTableau == b.numTableau && got.handCount[i] == want.handCount[i];
        for (int t = 0; ok && t < a.numTableau; t++) ok = a.tableau[t] == b.tableau[t];
        for (int t = 0; ok && t < got.handCount[i]; t++) ok = got.hands[i][t] == want.hands[i][t];
      }
      for (int d = 0; ok && d < got.discardCount; d++) ok = got.discard[d] == want.discard[d];
      ok = ok && gotH.turns.size() == wantH.turns.size() && gotH.pendings.size() == wantH.pendings.size();
      for (size_t t = 0; ok && t < gotH.turns.size(); t++) {
        ok = gotH.turns[t].age == wantH.turns[t].age && gotH.turns[t].turn == wantH.turns[t].turn;
        for (int i = 0; ok && i < n; i++)
          ok = gotH.turns[t].plays[i].kind == wantH.turns[t].plays[i].kind &&
               gotH.turns[t].plays[i].card == wantH.turns[t].plays[i].card;
      }
      for (size_t p = 0; ok && p < gotH.pendings.size(); p++) {
        const HistPending &a = gotH.pendings[p], &b = wantH.pendings[p];
        ok = a.age == b.age && a.seat == b.seat && a.halikarnassos == b.halikarnassos &&
             a.play.kind == b.play.kind && (a.play.kind == 3 || a.play.card == b.play.card);
      }
      wireChecks++;
      if (!ok && wireBad++ == 0)
        std::fprintf(stderr, "  first wire mismatch: seed %ld n %d dump %d\n", seed, n, k);
    }
  }
  std::fprintf(stderr, "  bridge wire: %d positions read back, %d differ\n", wireChecks, wireBad);
  CHECK(wireChecks > 50);
  CHECK_EQ(wireBad, 0);
  std::fprintf(stderr, "  %s parity%s: %d decisions, %d differ\n", scholar ? "scholar" : "architect",
               tuned ? " (tuned)" : "", decisions,
               differ);
  CHECK_EQ(differ, 0);
  CHECK_EQ(scoreMismatch, 0);
}

TEST_CASE("architect: C++ port chooses exactly as the TS Architect (3-7 seats)") {
  replayArchitect("tests/fixtures/architect.txt", false);
}

TEST_CASE("architect: the tuned Architect is the same player in TS and C++ (3-7 seats)") {
  replayArchitect("tests/fixtures/architect_tuned.txt", true);
}

// The TS module's base64 net (packages/core/.../ai/learned/nets/learned.gen.ts), decoded.
static bool loadScholar(PolicyNet& net) {
  std::ifstream in("../../packages/core/src/games/7-wonders/ai/learned/nets/learned.gen.ts");
  if (!in.good()) return false;
  std::stringstream ss;
  ss << in.rdbuf();
  std::string text = ss.str();
  size_t at = text.find("NET_BASE64 =");
  if (at == std::string::npos) return false;
  size_t q0 = text.find('"', at), q1 = text.find('"', q0 + 1);
  std::string b64 = text.substr(q0 + 1, q1 - q0 - 1);
  auto val = [](char c) -> int {
    if (c >= 'A' && c <= 'Z') return c - 'A';
    if (c >= 'a' && c <= 'z') return c - 'a' + 26;
    if (c >= '0' && c <= '9') return c - '0' + 52;
    return c == '+' ? 62 : c == '/' ? 63 : -1;
  };
  std::vector<unsigned char> bytes;
  int acc = 0, bits = 0;
  for (char c : b64) {
    int v = val(c);
    if (v < 0) continue;  // padding
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push_back((unsigned char)((acc >> bits) & 0xFF));
    }
  }
  std::FILE* f = fmemopen(bytes.data(), bytes.size(), "rb");
  if (!f) return false;
  bool ok = net.load(f);
  std::fclose(f);
  return ok;
}

TEST_CASE("learned: the TS Scholar plays exactly as the C++ policy with hidden hands (3-7 seats)") {
  static PolicyNet net;
  if (!loadScholar(net)) {
    std::fprintf(stderr, "  [skipped: no learned.gen.ts net]\n");
    return;
  }
  if (!net.trainedHidden) net.hideHands();  // the TS port feeds only the own hand, whatever the file
  replayArchitect("tests/fixtures/scholar.txt", false, &net);
}
