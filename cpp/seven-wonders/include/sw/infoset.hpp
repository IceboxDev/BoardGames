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

// Turns an Age can hold (6 base, 8 with Cities and Armada) plus a spare; arrays
// indexed by turn are this size + 1.
inline constexpr int MAX_AGE_TURNS = 9;

// A revealed play: 0 = played face up (public), 1 = buried for a wonder stage,
// 2 = sold (discard), 3 = nothing (a skipped pending action).
struct HistPlay {
  uint8_t kind = 3;
  uint8_t card = 0;     // CardType id, or a LEADERS id when `leader`
  bool leader = false;  // Leaders: a Leader recruited (0), buried (1) or sold (2)
};

// A Leaders Recruitment turn is recorded with turn 0 (its plays are Leaders).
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
  // Leaders: the draft's deal (every seat's 4 Leaders before the first pick). It
  // is the truth; buildInfoSet only works out from it the hands this seat was
  // passed in the draft (what it saw), never another seat's own deal.
  bool hasDeal = false;
  uint8_t deal[MAX_N][DRAFT_HAND] = {};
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
  // Leaders / Cities / Armada: cards of a randomly drawn kind (guilds, each Age's
  // Black and Armada cards) the seat hasn't seen are redrawn from that kind.
  bool subst = false;
};

// One hand's path through the current Age, for inference: the cards known to
// have been in it when dealt, how many more it held that the seat never saw,
// who held it each turn, and what the seat saw whenever it held it.
struct HandPath {
  uint8_t seat = 0;  // who holds it now
  uint8_t holder[MAX_AGE_TURNS + 1] = {};
  std::vector<uint8_t> known;
  int unknown = 0;
  std::vector<std::vector<uint8_t>> sightings;  // by turn (empty = not held then)
  bool faceUp[MAX_AGE_TURNS + 1] = {};  // a sale since taken from the pile face up: known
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

// Leaders / Cities / Armada: what the seat knows of the hidden expansion state.
struct XKnowledge {
  bool on = false;
  // Age cards the seat has seen (own hand and plays, hands it held this Age,
  // every board, the pile when it looks through it): never redrawn.
  bool seen[NUM_ALL_CARD_TYPES_CT] = {};
  // Leaders it can't place: dealt into the other seats' hands, their draft
  // hands and the box. `mask` = seats that may hold it (bit per seat) and bit
  // 15 = it may be in the box; 0x80ff = anywhere (never seen).
  std::vector<uint8_t> leaderPool;
  std::vector<uint16_t> leaderMask;
  std::vector<uint8_t> boxKnown;  // Leaders it sold or buried: in the box
};
inline constexpr uint16_t BOX_OK = 0x8000;

struct InfoSet {
  int me = 0;
  AgeInference age;  // when on, it replaces this Age's groups
  std::vector<InfoGroup> groups;
  std::vector<uint8_t> guildCandidates;  // guilds the seat hasn't seen this game
  bool keepPile = false;                 // the seat is looking through the pile (Halikarnassos)
  XKnowledge x;                          // xflags only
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
// With expansions also: the other seats' Leaders (hands, draft hands) and the
// box redealt from the Leaders the seat can't place, the Island decks and the
// other seats' Island offers redealt per level, the mid-game RNG redrawn.
GameState sampleWorld(const GameState& st, const InfoSet& info, Rng& rng);

// The expansion half of buildInfoSet / sampleWorld (xinfoset.cpp).
void buildXKnowledge(InfoSet& info, const GameState& st, const History& h, int me);
void sampleXWorld(GameState& d, const GameState& st, const InfoSet& info, Rng& rng);
// Cards of a random kind the seat hasn't seen become a placeholder of their kind
// (KIND_MARK + kind) before they are dealt, so which ones the truth holds never
// shows; fillKinds then draws each placeholder from that kind's unseen cards.
inline constexpr uint8_t KIND_MARK = 200;
void markKinds(std::vector<uint8_t>& cards, const XKnowledge& x);
void fillKinds(const std::vector<uint8_t*>& slots, const GameState& st, const XKnowledge& x, Rng& rng);

}  // namespace sw
