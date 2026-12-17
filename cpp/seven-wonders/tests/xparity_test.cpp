// Leaders / Cities / Armada parity with the TS engine (expansions/*.ts): replays the
// random-legal-move games of tests/fixtures/xtraces.txt (scripts/dump-7wonders-parity.ts
// --expansions) and checks, at every decision, the legal set (canonX tuples in engine
// order, hashed), the position's hash (wire.cpp writePosition == cpp-bridge.ts
// positionInts) and at the end the totals and the winner. Also plays random games of
// every combination to the end and round-trips the wire format.
#include <cstdio>
#include <fstream>
#include <sstream>
#include <vector>

#include "sw/engine.hpp"
#include "sw/rng.hpp"
#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/setup.hpp"
#include "sw/wire.hpp"
#include "tinytest.hpp"

using namespace sw;

namespace {

uint32_t legalHash(const GameState& st, int player, const MoveBuffer& b) {
  uint32_t h = 0x811c9dc5u;
  for (int i = 0; i < b.count; i++) {
    int c[10];
    canonX(b.moves[i], st, player, c);
    for (int v : c) h = (h ^ uint32_t(v)) * 0x01000193u;
  }
  return h;
}

const char* comboName(int flags, bool edifice) {
  static char buf[64];
  std::snprintf(buf, sizeof buf, "%s%s%s%s", (flags & 1) ? "L" : "", (flags & 2) ? "C" : "",
                (flags & 4) ? "A" : "", edifice ? "+E" : "");
  return buf;
}

// Drive one game; `pick` chooses an index into the legal set at each decision.
template <class Pick>
void playGame(GameState& st, Pick pick) {
  MoveBuffer b;
  int guard = 0;
  while (st.phase != Phase::GameOver && guard++ < 5000) {
    if (st.phase == Phase::Selecting) {
      for (int i = 0; i < st.n; i++) {
        if (st.hasSelection[i]) continue;
        legalActions(st, i, b);
        if (b.count == 0) return;
        int k = pick(st, i, b);
        if (k < 0) return;
        applySelection(st, i, b.moves[k]);
      }
      if (st.phase == Phase::Revealing) applyReveal(st);
    } else if (st.phase == Phase::Revealing) {
      applyReveal(st);
    } else {
      int ap = st.pendingQueue[0].player;
      legalActions(st, ap, b);
      if (b.count == 0) return;
      int k = pick(st, ap, b);
      if (k < 0) return;
      applyPendingAction(st, ap, b.moves[k]);
    }
  }
}

}  // namespace

TEST_CASE("xparity: Leaders / Cities / Armada == TS engine (legal sets, positions, scores)") {
  std::ifstream in("tests/fixtures/xtraces.txt");
  if (!in.good()) {
    std::fprintf(stderr, "  [skipped: run `pnpm tsx scripts/dump-7wonders-parity.ts --expansions` first]\n");
    return;
  }
  int games = 0;
  in >> games;
  REQUIRE(games > 0);
  int legalMismatch = 0, stateMismatch = 0, endMismatch = 0, decisions = 0;
  for (int g = 0; g < games; g++) {
    long seed = 0;
    int flags = 0, edifice = 0, n = 0, dcount = 0;
    in >> seed >> flags >> edifice >> n >> dcount;
    GameState st = createInitialState(uint32_t(seed), SideMode::Random, edifice != 0, n, uint8_t(flags));
    bool failed = false;
    int done = 0;
    playGame(st, [&](const GameState& s, int player, const MoveBuffer& b) {
      if (done >= dcount) {
        failed = true;
        return -1;
      }
      long fplayer, count, lhash, pick, shash;
      in >> fplayer >> count >> lhash >> pick >> shash;
      done++;
      decisions++;
      const uint32_t myState = positionHash(s);
      if (myState != uint32_t(shash)) {
        if (stateMismatch++ == 0 && legalMismatch == 0)
          std::fprintf(stderr, "  first position mismatch: game %d (%s, n %d) decision %d age %d turn %d\n", g,
                       comboName(flags, edifice), n, done, s.age, s.turn);
        failed = true;
        return -1;
      }
      if (fplayer != player || count != b.count || uint32_t(lhash) != legalHash(s, player, b)) {
        if (legalMismatch++ == 0 && stateMismatch == 0) {
          std::fprintf(stderr,
                       "  first legal mismatch: game %d (%s, n %d) decision %d age %d turn %d player %d/%ld: "
                       "%d moves vs TS %ld\n",
                       g, comboName(flags, edifice), n, done, s.age, s.turn, player, fplayer, b.count, count);
          for (int i = 0; i < b.count && i < 40; i++) {
            int c[10];
            canonX(b.moves[i], s, player, c);
            std::fprintf(stderr, "    [%d %d %d %d %d %d %d %d %d %d]\n", c[0], c[1], c[2], c[3], c[4], c[5], c[6],
                         c[7], c[8], c[9]);
          }
        }
        failed = true;
        return -1;
      }
      return int(pick);
    });
    if (failed || done != dcount || st.phase != Phase::GameOver) {
      // Skip the rest of this game's record.
      for (; done < dcount; done++) {
        long a, b2, c, d, e;
        in >> a >> b2 >> c >> d >> e;
      }
      if (!failed) endMismatch++;
      for (int i = 0; i < n + 2; i++) {
        long x;
        in >> x;
      }
      continue;
    }
    GameResult r = scoreFinal(st);
    bool ok = true;
    for (int i = 0; i < n; i++) {
      long t;
      in >> t;
      if (t != r.totals[i]) ok = false;
    }
    long winner, fhash;
    in >> winner >> fhash;
    if (winner != r.winner || uint32_t(fhash) != positionHash(st)) ok = false;
    if (!ok && endMismatch++ == 0)
      std::fprintf(stderr, "  first end mismatch: game %d (%s, n %d)\n", g, comboName(flags, edifice), n);
  }
  std::fprintf(stderr, "  %d games, %d decisions replayed\n", games, decisions);
  CHECK_EQ(legalMismatch, 0);
  CHECK_EQ(stateMismatch, 0);
  CHECK_EQ(endMismatch, 0);
}

TEST_CASE("xsmoke: random games of every combination reach the end; the wire round-trips") {
  int played = 0, wireFail = 0, maxLegal = 0;
  for (int flags = 1; flags < 8; flags++)
    for (int ed = 0; ed < 2; ed++)
      for (int n = 3; n <= 7; n++)
        for (int rep = 0; rep < 3; rep++) {
          const uint32_t seed = uint32_t(flags * 7919 + ed * 104729 + n * 1299709 + rep * 15485863);
          GameState st = createInitialState(seed, SideMode::Random, ed != 0, n, uint8_t(flags));
          Rng rng(seed ^ 0xabcdefu);
          int step = 0;
          playGame(st, [&](const GameState& s, int, const MoveBuffer& b) {
            if (b.count > maxLegal) maxLegal = b.count;
            if (step++ % 7 == 0) {  // wire: write → read → write is the identity
              std::vector<int> a, c;
              writePosition(s, 0, a);
              std::ostringstream os;
              for (int v : a) os << v << ' ';
              std::istringstream is(os.str());
              GameState back;
              int seat = 0;
              if (!readPosition(is, back, seat)) wireFail++;
              writePosition(back, 0, c);
              if (a != c) wireFail++;
            }
            return rng.below(b.count);
          });
          CHECK(st.phase == Phase::GameOver);
          if (st.phase == Phase::GameOver) played++;
        }
  std::fprintf(stderr, "  %d random expansion games, widest legal set %d\n", played, maxLegal);
  CHECK(maxLegal < MAX_MOVES);
  CHECK_EQ(wireFail, 0);
}
