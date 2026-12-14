// Wonder side choice (sides.hpp): the table rule, Strategist's Monte Carlo pick
// (deterministic, never reads the real deal) and the all-Architect play-out.
#include "sw/engine.hpp"
#include "sw/scoring.hpp"
#include "sw/setup.hpp"
#include "sw/sides.hpp"
#include "tinytest.hpp"

using namespace sw;

namespace {

struct TableGuard {  // restores the global table after a test edits it
  SideEntry saved[MAX_N + 1][2][NUM_WONDERS];
  TableGuard() { std::copy(&SIDE_TABLE[0][0][0], &SIDE_TABLE[0][0][0] + sizeof saved / sizeof(SideEntry), &saved[0][0][0]); }
  ~TableGuard() { std::copy(&saved[0][0][0], &saved[0][0][0] + sizeof saved / sizeof(SideEntry), &SIDE_TABLE[0][0][0]); }
};

SideConfig quick() {
  SideConfig c;
  c.maxWorlds = c.minWorlds = 24;
  c.budgetMs = 1e9;
  c.threads = 2;
  c.seed = 77;
  return c;
}

}  // namespace

TEST_CASE("sides: the table picks by win delta, then margin, else the dealt side") {
  TableGuard g;
  SIDE_TABLE[5][0][2] = SideEntry{0.03f, -4.0f};
  SIDE_TABLE[5][0][3] = SideEntry{0.0f, -1.5f};
  SIDE_TABLE[5][0][4] = SideEntry{};
  CHECK(tableSide(5, false, 2, 0) == 1);
  CHECK(tableSide(5, false, 3, 1) == 0);
  CHECK(tableSide(5, false, 4, 1) == 1);
  CHECK(tableSide(5, false, 4, 0) == 0);
  CHECK(tableSide(5, true, 2, 0) == 0);  // Edifice has its own entries
}

TEST_CASE("sides: an all-Architect play-out ends the game") {
  GameState st = createInitialState(4242, SideMode::Random, true, 6);
  GameState end = playArchitectGame(st);
  CHECK(isGameOver(end));
  CHECK(end.players[0].wonderId == st.players[0].wonderId);
}

TEST_CASE("sides: Strategist's pick is deterministic and never reads the deal") {
  for (int n : {3, 7}) {
    GameState a = createInitialState(1000u + n, SideMode::Random, n == 7, n);
    SideChoice c1 = chooseSide(a, 1, quick());
    SideChoice c2 = chooseSide(a, 1, quick());
    CHECK(c1.side == c2.side);
    CHECK(c1.delta == c2.delta);
    CHECK(c1.worlds == 24);
    // Same public setup, a completely different deal: hands, decks, discard.
    GameState b = createInitialState(999999u + n, SideMode::Random, n == 7, n);
    for (int i = 0; i < n; i++) b.players[i] = a.players[i];
    for (int e = 0; e < a.edificeCount; e++) b.edifices[e] = a.edifices[e];
    SideChoice c3 = chooseSide(b, 1, quick());
    CHECK(c3.side == c1.side);
    CHECK(c3.delta == c1.delta);
  }
}

TEST_CASE("sides: other seats are predicted by the table") {
  TableGuard g;
  GameState a = createInitialState(31337, SideMode::Random, false, 4);
  SideChoice before = chooseSide(a, 0, quick());
  // Flip every other seat's predicted side: the worlds change, so the delta does.
  for (int i = 1; i < 4; i++) {
    int w = a.players[i].wonderId;
    SIDE_TABLE[4][0][w] = SideEntry{a.players[i].side == 0 ? 0.5f : -0.5f, 0};
  }
  SideChoice after = chooseSide(a, 0, quick());
  CHECK(after.delta != before.delta);
}
