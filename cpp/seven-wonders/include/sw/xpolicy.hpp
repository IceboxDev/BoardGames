// Scholar for Leaders / Cities / Armada (SWP3): a policy net that reads only what its
// seat can see and acts at EVERY decision of an expansion game — the Leaders draft,
// Recruitment, Age cards (± a Naval Construction, a Yellow sale), the Coin-loss
// choice and every pending choice (builds from the discard, Fleets, Islands,
// Telesilla, Abu Simbel, Roma Night's extra recruit, Babylon's seventh card).
//
// Mirrored bit for bit by packages/core/src/games/7-wonders/ai/learned/x-features.ts
// and x-policy.ts (parity: tests/xpolicy_test.cpp on tests/fixtures/scholar-x.txt).
// The base game keeps its SWP2 net (value.hpp PolicyNet); nothing here runs in one.
//
// FEATURES (XFEATS floats). Seven seat blocks of XSEAT, seats in order round the table
// from the deciding seat (blocks past the table size stay zero), then the global block:
//   seat block (public information):
//     0 coins/10 · 1 stages built/4 · 2 stages left/4 · 3 shields/10 · 4..11 cards per
//     colour (brown grey blue yellow red green purple black)/5 · 12..14 science symbols
//     (gear compass tablet)/4 · 15 wildcards/2 · 16 military token sum/10 · 17 score/60 ·
//     18 cards built/20 · 19..25 own production (+0.25 per unit that can make the
//     resource) · 26..32 production its neighbours can buy · 33 joined this Age's
//     Edifice · 34 Edifice Victory tokens/10 · 35 Edifice debt tokens/10 · 36 bonus
//     shields/5 · 37 hand size/9 · 38 a seat is here · 39,40 shields minus the left /
//     right neighbour's /5 · 41..54 score by category/20 (military coins wonder civilian
//     commercial guilds science edifice leaders black debt fleet naval islands) ·
//     55 Debt tokens/10 · 56 Diplomacy tokens · 57 Leaders recruited/4 · 58 Leaders held
//     face down/4 (a count: their names are hidden) · 59 Leaders entombed/2 · 60..63
//     Fleet spaces (red yellow blue green)/6 · 64 naval strength/10 · 65 commercial
//     level/3 · 66 Islands/4 · 67 naval token sum/10 · 68 Caligula's free build used
//     this Age · 69 Boarding tokens aimed at the seat · 70 Boarding tokens it gave ·
//     71..82 board (12 wonders) · 83 side B · 84..90 Shipyard (1..7) · 91..94 the
//     Shipyard's Wonder track · 95..149 recruited Leaders (by LEADERS id)
//   global block (the deciding seat's own view):
//     0..145 own hand by card type (zero during the draft: the Age I hand is face down)
//     · 146..200 own face-down Leaders · 201..255 own draft hand · 256..282 own Island
//     offer · 283..428 the discard pile by card type × 0.5, ONLY while this seat
//     resolves a build from the discard (it is face down otherwise) · 429..431 Age ·
//     432..441 turn 0..9 · 442..446 table size 3..7 · 447..449 this Age's Edifice
//     project / built / failed · 450,451 hands pass left / right · 452..454 Leaders,
//     Cities, Armada in play · 455 Edifice in play · 456..459 step (card, draft,
//     recruit, coin loss) · 460..468 the pending choice this seat resolves (PendingKind
//     order) · 469 its count/4 · 470..472 its Island level · 473 own Coin loss/10 ·
//     474..476 Island decks/9 · 477 discard size/60
//
// ACTIONS (XPOLICY_OUT logits). One index per kind of move; at a decision each index
// present in the legal moves is one action, played by its first legal move of least
// payment rank (free build, chain, then the fewest Coins paid to anyone), as SWP2 does:
//   [0, 438)      Age card type × {play, Wonder stage, sell}
//   [438, 876)    Age card type × {play + Naval Construction, stage + Naval
//                 Construction, sell for a Yellow step}
//   [876, 1151)   Leader × {recruit, stage, stage + Naval Construction, sell, sell
//                 for a Yellow step} (recruit also = Roma Night's extra recruit)
//   [1151, 1206)  draft: keep Leader · [1206, 1261) Abu Simbel: entomb Leader
//   [1261, 1407)  build this card type from the discard · 1407 skip / pass
//   [1408, 1412)  advance Fleet · [1412, 1428) advance these Fleets (bit mask)
//   [1428, 1455)  keep Island · [1455, 1480) pay this many Coins of a loss (24 = 24+)
//   [1480, 1488)  give up the Victory token of this value (Telesilla)
// Babylon's seventh card maps as an Age card; an Edifice pawn and Siracusa's stage
// order follow the representative (first legal) move.
#pragma once
#include "sw/move.hpp"
#include "sw/rng.hpp"
#include "sw/state.hpp"
#include "sw/value.hpp"

namespace sw {

inline constexpr int X_CARD_TYPES = 146, X_LEADERS_N = 55, X_ISLANDS_N = 27, X_WONDERS_N = 12;
inline constexpr int XSEAT = 150;
inline constexpr int XGLOBAL = 478;
inline constexpr int XFEATS = XSEAT * MAX_N + XGLOBAL;  // 1528

inline constexpr int XA_CARD = 0, XA_CARDX = 438, XA_LEADER = 876, XA_DRAFT = 1151, XA_ENTOMB = 1206,
                     XA_DISCARD = 1261, XA_SKIP = 1407, XA_FLEET = 1408, XA_FLEETS = 1412, XA_ISLAND = 1428,
                     XA_PAYLOSS = 1455, XA_VICTORY = 1480;
inline constexpr int XPOLICY_OUT = 1488;

// The deciding seat's features (XFEATS floats).
void xFeatures(const GameState& st, int seat, float* out);

// The policy index of a legal move of `seat` (-1: none, e.g. a side choice).
int xPolicyIndex(const GameState& st, int seat, const Move& m);

// "SWP3": valueFeatures' format (value.hpp Mlp) over XFEATS inputs and XPOLICY_OUT outputs.
struct XPolicyNet : Mlp {
  XPolicyNet() { wantIn = XFEATS; }
  bool load(const char* path);
  bool load(std::FILE* f);
  void logits(const GameState& st, int seat, float* out) const;
  // Only the logits of idx[0..k) (out[j] = logits' out[idx[j]], bit for bit).
  void logitsSome(const GameState& st, int seat, const int* idx, int k, float* out) const;
};

inline constexpr int MAX_X_ACTIONS = 256;
struct XPolicyActions {
  int count = 0;
  int index[MAX_X_ACTIONS];
  Move move[MAX_X_ACTIONS];
};

// The seat's actions at its current decision (any phase it has a move in).
int xPolicyActions(const GameState& st, int seat, XPolicyActions& out);

// The policy's move (sampled at tau, argmax when tau <= 0 or rng is null — first of
// equals). With no legal move indexed, the first legal move. `chosen` / `logp` as rl.hpp.
// xPolicyMove's greedy move (tau 0) computing only the legal actions' logits: the same
// move, cheaper (the search's play-outs use it).
Move xPolicyGreedy(const GameState& st, int seat, const XPolicyNet& pol);
// The policy's move sampled at temperature `tau` (> 0) over the legal actions' logits
// only (the search's opponent model when StrategistConfig::xOppTau > 0).
Move xPolicySampled(const GameState& st, int seat, const XPolicyNet& pol, double tau, Rng& rng);

Move xPolicyMove(const GameState& st, int seat, const XPolicyNet& pol, double tau, Rng* rng,
                 XPolicyActions* acts = nullptr, int* chosen = nullptr, double* logp = nullptr);

}  // namespace sw
