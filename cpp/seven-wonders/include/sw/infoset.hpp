// What one seat may know about the hidden cards, and worlds sampled from it.
//
// Played cards are public; a card sold (discard) or buried under a wonder is
// face down. A seat sees every hand it holds, so for a hand it has held this Age
// it knows the cards it passed on, minus the ones played since; which of them
// went face down it doesn't know. A hand it hasn't held is any mix of the cards
// it can't place. The game's history (every reveal, every pending play) is the
// truth this is worked out from; `sampleWorld` then deals a world that agrees
// with everything the seat saw and nothing else — so a search over such worlds
// can't peek. Earlier Ages' face-down cards are pooled (the seat forgets which
// hand they came from — fair, slightly less informed), and Age III's guild
// draw is resampled from the guilds the seat hasn't seen.
#pragma once
#include <cstdint>
#include <vector>

#include "sw/move.hpp"
#include "sw/rng.hpp"
#include "sw/state.hpp"

namespace sw {

// A revealed play: 0 = played face up (public), 1 = buried for a wonder stage,
// 2 = sold (discard), 3 = nothing (a skipped pending action).
struct HistPlay {
  uint8_t kind = 3;
  uint8_t card = 0;  // CardType id
};

struct HistTurn {
  uint8_t age = 1, turn = 1;
  HistPlay plays[MAX_N];
};

// Babylon's seventh card or a Halikarnassos pick.
struct HistPending {
  uint8_t age = 1, seat = 0;
  bool halikarnassos = false;
  HistPlay play;
};

struct History {
  std::vector<HistTurn> turns;
  std::vector<HistPending> pendings;
  // The table at the start of every turn so far (filled by recordReveal), in
  // order. Everything public about a past turn; a seat's decision there depends
  // only on that and its own hand. Readers filter by Age.
  std::vector<GameState> snaps;
  // Seats known to play as Architect (deterministic, so their past picks are
  // evidence about the hands they held). Others are never read that way.
  bool architect[MAX_N] = {};
};

// Record a reveal before `applyReveal(st)` runs (reads the selections + hands).
void recordReveal(History& h, const GameState& st);
// Record a pending action before `applyPendingAction(st, seat, m)` runs.
void recordPending(History& h, const GameState& st, int seat, const Move& m);

struct HandSlot {
  uint8_t seat, idx;
};

// A set of cards the seat can't tell apart, and the places they fill: hand
// slots, discard-pile entries (taken out of the pile by value, refilled), and
// face-down burials (the rest).
struct InfoGroup {
  std::vector<uint8_t> cards;
  std::vector<HandSlot> hand;
  std::vector<uint8_t> pileTrue;
  bool guilds = false;  // Age III's unknown pool: which guilds are in the game is unknown too
};

// One hand's path through the current Age, for inference: the cards known to
// have been in it when dealt, how many more it held that the seat never saw,
// who held it each turn, and what the seat saw whenever it held it.
struct HandPath {
  uint8_t seat = 0;  // who holds it now
  uint8_t holder[TURNS_PER_AGE + 1] = {};
  std::vector<uint8_t> known;
  int unknown = 0;
  std::vector<std::vector<uint8_t>> sightings;  // by turn (empty = not held then)
  bool faceUp[TURNS_PER_AGE + 1] = {};  // a sale since taken from the pile face up: known
};

struct AgeInference {
  bool on = false;
  int lastTurn = 0;
  std::vector<GameState> snaps;               // start of turns 1..lastTurn
  std::vector<HistTurn> turns;                // by turn 1..lastTurn (index turn-1)
  std::vector<HandPath> paths;                // one per physical hand, most constrained first
  std::vector<uint8_t> pool;                  // cards the seat can't place (true, sorted)
  bool guilds = false;
  std::vector<uint8_t> pileTrue;              // this Age's face-down sales (true cards)
  bool architect[MAX_N] = {};
  int tries = 32;                             // proposals per hand before relaxing
  int repairs = 200;                          // card swaps to make every hand fit
  // Metropolis steps after the deal fits: swap two unseen slots (a hand's unseen
  // card or a pool card), picked uniformly, and keep the swap only if every hand
  // still fits. The proposal is symmetric and the likelihood is 0/1 (Architect
  // is deterministic), so the chain's target is the exact posterior: uniform over
  // the deals that agree with everything seen. The deal-then-repair sampler above
  // is not (a hand that fits early is kept whatever it costs the hands after it).
  // 0 = off. Only run when the deal fits strictly.
  int mcmc = 0;
};

struct InfoSet {
  int me = 0;
  AgeInference age;  // when on, it replaces this Age's groups
  std::vector<InfoGroup> groups;
  std::vector<uint8_t> guildCandidates;  // guilds the seat hasn't seen this game
  bool keepPile = false;                 // the seat is looking through the pile (Halikarnassos)
};

InfoSet buildInfoSet(const GameState& st, const History& h, int me);

// A pick another seat made from a hand `me` knew exactly at the time: the hand
// had passed through `me` earlier that Age and everything taken from it since
// was played face up. `snap` is the table then (that seat's hand included).
struct PickObs {
  int seat;
  const GameState* snap;
  HistPlay play;
};
std::vector<PickObs> observedPicks(const History& h, int me, int n);

// Per thread: hands with unseen cards that met every constraint vs fell back.
struct InferStats {
  long strict = 0, relaxed = 0;
  long mcmcTried = 0, mcmcMoved = 0;  // Metropolis swaps proposed (cards differ) / kept
};
extern thread_local InferStats inferStats;

// A full state consistent with `info`: the seat's own hand and everything public
// unchanged; every hidden card redealt within its group; later Ages' decks redrawn.
GameState sampleWorld(const GameState& st, const InfoSet& info, Rng& rng);

}  // namespace sw
