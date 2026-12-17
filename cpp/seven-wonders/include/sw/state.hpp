// Value-type game state — trivially copyable (no pointers/heap), so a search-tree
// node clone is `GameState next = cur;` and `apply(next, move)` mutates in place.
// Mirrors packages/core/src/games/7-wonders/types.ts GameState/PlayerState.
#pragma once
#include <cstdint>

#include "sw/cards.hpp"
#include "sw/move.hpp"
#include "sw/resources.hpp"
#include "sw/wonders.hpp"

namespace sw {

enum class Phase : uint8_t { Selecting, Revealing, Pending, GameOver };
enum class PendingKind : uint8_t {
  BabylonSeventh, Halikarnassos,
  // Leaders / Cities / Armada
  DiscardBuild, AdvanceFleet, AdvanceFleets, Island, Telesilla, Entomb, RecruitExtra,
};
// A simultaneous decision other than an Age card (expansions only).
enum class XStep : uint8_t { None = 0, Draft, Recruit, CoinLoss };
// Which expansions a game plays (GameState::xflags; 0 = the base engine).
inline constexpr uint8_t X_LEADERS = 1, X_CITIES = 2, X_ARMADA = 4;
enum class EdStatus : uint8_t { Project, Built, Failed };

// Fixed caps (sized for a 7-player game with head-room; asserted in setup/apply).
inline constexpr int MAX_HAND = 9;  // 7 base; 8 / 9 with Cities and Armada
inline constexpr int MAX_TABLEAU = 40;
inline constexpr int MAX_DISCARD = 200;
inline constexpr int MAX_DECK = 63;
inline constexpr int MAX_TOKENS = 24;
// Expansions
inline constexpr int MAX_LEADERS_HELD = 16;
inline constexpr int MAX_ISLANDS_HELD = 16;
inline constexpr int MAX_NAVAL = 4;
inline constexpr int MAX_PENDING = 48;
inline constexpr int MAX_LEADER_BOX = 56;
inline constexpr int MAX_BOARDINGS = 16;
inline constexpr int MAX_EXPLORATIONS = 16;
inline constexpr int MAX_ED_TOKENS = 8;
inline constexpr int MAX_BONUS_PROD = 4;
inline constexpr int DRAFT_HAND = 4;

struct PendingItem {
  PendingKind kind;
  uint8_t player;
  uint8_t count = 0;  // AdvanceFleets: how many different Fleets
  uint8_t level = 0;  // Island: the level offered
};

struct EdSlot {
  uint8_t age;
  uint8_t edificeId;  // index into EDIFICES
  uint8_t pawnsTotal;
  uint8_t pawnsLeft;
  EdStatus status;
  uint8_t numParticipants;
  uint8_t participants[MAX_N];
};

struct PlayerState {
  uint8_t wonderId = 0;
  uint8_t side = 0;  // 0=A, 1=B
  uint8_t stagesBuilt = 0;
  int16_t coins = 0;

  uint8_t numTableau = 0;
  uint8_t tableau[MAX_TABLEAU] = {};  // CardType ids
  uint64_t nameMask[3] = {0, 0, 0};   // played nameIds (dup/chain check)

  uint8_t numTokens = 0;
  int8_t militaryTokens[MAX_TOKENS] = {};

  // ── Edifice (all empty/0 in a base game) ──
  uint8_t bonusShields = 0;
  uint8_t numVictory = 0;
  int8_t victoryTokens[MAX_ED_TOKENS] = {};
  uint8_t numDebt = 0;
  int8_t debtTokens[MAX_ED_TOKENS] = {};
  uint8_t numBonusProd = 0;
  uint8_t bonusProd[MAX_BONUS_PROD] = {};  // each a resource mask (choose one)

  // ── Leaders / Cities / Armada (all empty/0 without them) ──
  uint8_t numLeaders = 0;                       // recruited, face up (LEADERS ids)
  uint8_t leaders[MAX_LEADERS_HELD] = {};
  uint8_t numLeaderHand = 0;                    // kept, not yet played
  uint8_t leaderHand[MAX_LEADERS_HELD] = {};
  uint8_t numEntombed = 0;                      // laid under Abu Simbel
  uint8_t entombed[MAX_LEADERS_HELD] = {};
  uint8_t diplomacy = 0;
  int16_t debt = 0;
  uint8_t stageOrder[MAX_STAGES] = {};          // stages in the order built (first stagesBuilt)
  uint8_t shipyard = 0;                         // 1..7 (0: none)
  uint8_t fleets[4] = {};                       // each Fleet's space 0..6 (Fleet order)
  uint8_t numIslands = 0;
  uint8_t islands[MAX_ISLANDS_HELD] = {};       // ISLANDS ids
  uint8_t numNaval = 0;
  int8_t navalTokens[MAX_NAVAL] = {};
  uint8_t freeBlackAge = 0;                     // Caligula: the Age his free build was used (0: none)
};

struct Boarding {
  uint8_t from, to;
};
struct Exploration {
  uint8_t seat, level;
};

struct GameState {
  uint32_t seed = 0;
  uint8_t n = 5;  // seats at this table (MIN_N..MAX_N)
  uint8_t age = 1;
  uint8_t turn = 1;
  Phase phase = Phase::Selecting;

  PlayerState players[MAX_N];

  uint8_t handCount[MAX_N] = {};
  uint8_t hands[MAX_N][MAX_HAND] = {};  // CardType ids

  bool hasSelection[MAX_N] = {};
  Move selections[MAX_N];

  uint16_t discardCount = 0;
  uint8_t discard[MAX_DISCARD] = {};  // CardType ids

  uint8_t pendingCount = 0;
  PendingItem pendingQueue[MAX_PENDING];

  uint8_t deck2Count = 0, deck3Count = 0;
  uint8_t deck2[MAX_DECK] = {};
  uint8_t deck3[MAX_DECK] = {};

  uint8_t edificeCount = 0;  // 0 (base) or 3
  EdSlot edifices[3];

  // ── Leaders / Cities / Armada (xflags == 0: the base engine, none of this is read) ──
  uint8_t xflags = 0;              // X_LEADERS | X_CITIES | X_ARMADA
  XStep step = XStep::None;
  uint32_t rngState = 0;           // mid-game draws (Island reshuffles), lib/rng carrier
  bool hasDraft = false;           // the Leaders draft is on
  uint8_t draftCount[MAX_N] = {};
  uint8_t leaderDraft[MAX_N][DRAFT_HAND] = {};
  uint8_t leaderBoxCount = 0;
  uint8_t leaderBox[MAX_LEADER_BOX] = {};
  uint8_t islandDeckCount[3] = {};
  uint8_t islandDecks[3][9] = {};
  int8_t islandOfferCount[MAX_N] = {-1, -1, -1, -1, -1, -1, -1};  // -1: none
  uint8_t islandOffers[MAX_N][9] = {};
  uint8_t boardingCount = 0;
  Boarding boardings[MAX_BOARDINGS] = {};
  // The current turn's bookkeeping (TS turnEffects; present between a reveal and its end).
  bool hasTurnEffects = false;
  int16_t owed[MAX_N] = {};
  uint8_t taxes[MAX_N] = {};
  uint8_t explCount = 0;
  Exploration explorations[MAX_EXPLORATIONS] = {};
  bool gained[MAX_N] = {};
  // Cities: each seat's Coin loss to settle in the CoinLoss step.
  bool hasCoinLoss = false;
  int16_t coinLoss[MAX_N] = {};
};

// ── nameMask helpers (dup-name / chain check) ────────────────────────────────
inline bool hasName(const PlayerState& p, int nameId) {
  return (p.nameMask[nameId >> 6] >> (nameId & 63)) & 1u;
}
inline void setName(PlayerState& p, int nameId) {
  p.nameMask[nameId >> 6] |= (uint64_t(1) << (nameId & 63));
}

// Add a played card to a tableau, keeping the nameMask in sync. Wonder-buried
// cards do NOT go through here (they are not part of the tableau).
inline void addTableauCard(PlayerState& p, uint8_t cardTypeId) {
  p.tableau[p.numTableau++] = cardTypeId;
  setName(p, cardType(cardTypeId).nameId);
}

}  // namespace sw
