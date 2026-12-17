// Compact, flat move. `card` indexes the acting player's hand (or the discard
// pile for PickDiscard). `seventh` marks a Babylon-B pending inner action, which
// reuses the same fields. Equality is used for legality validation.
#pragma once
#include <cstdint>

namespace sw {

enum class MoveKind : uint8_t {
  PlayCard, BuildWonder, Discard, PickDiscard, SkipPending,
  // Leaders / Cities / Armada: the value rides in `arg`.
  DraftLeader,   // arg = LEADERS id kept
  Recruit,       // arg = LEADERS id
  PayLoss,       // arg = Coins paid of the turn's loss
  ChooseFleet,   // arg = Fleet
  ChooseFleets,  // arg = Fleet bitmask (advanced in Fleet order)
  PickIsland,    // arg = ISLANDS id
  GiveVictory,   // arg = token value
  Entomb,        // arg = LEADERS id
};
enum class PayKind : uint8_t { Resources, Chain, FreeBuild };

struct Move {
  MoveKind kind = MoveKind::Discard;
  uint8_t card = 0;       // hand index; discard index for PickDiscard
  uint8_t payLeft = 0;    // coins paid to left neighbour (Resources)
  uint8_t payRight = 0;   // coins paid to right neighbour (Resources)
  PayKind pay = PayKind::Resources;
  bool participate = false;  // Edifice: also join this age's project (BuildWonder)
  bool seventh = false;      // Babylon-B: this is the wrapped 7th-card action

  // ── Leaders / Cities / Armada (defaults in a base game) ──
  bool leaderCard = false;   // Discard / BuildWonder of a Leader: `card` is its LEADERS id
  bool sellYellow = false;   // Discard: a free Yellow Fleet step instead of 3 Coins
  int8_t fleet = -1;         // Play / BuildWonder: Naval Construction of this Fleet
  uint8_t via = 0;           // Play with a Fleet: 1 the card came by chain, 2 free
  int8_t stage = -1;         // BuildWonder on an any-order side (Siracusa): the stage
  uint8_t farLeft = 0, farRight = 0, bank = 0;  // Resources: two seats away / the reserve
  uint8_t arg = 0;           // the new kinds' value

  bool operator==(const Move& o) const {
    if (kind != o.kind || seventh != o.seventh) return false;
    if (kind == MoveKind::SkipPending) return true;
    if (kind == MoveKind::PickDiscard) return card == o.card;
    if (kind == MoveKind::Discard)
      return card == o.card && leaderCard == o.leaderCard && sellYellow == o.sellYellow;
    if (kind != MoveKind::PlayCard && kind != MoveKind::BuildWonder) return arg == o.arg;
    // Play / BuildWonder
    if (card != o.card || pay != o.pay || leaderCard != o.leaderCard) return false;
    if (pay == PayKind::Resources && (payLeft != o.payLeft || payRight != o.payRight)) return false;
    if (pay == PayKind::Resources && (farLeft != o.farLeft || farRight != o.farRight || bank != o.bank))
      return false;
    if (fleet != o.fleet || via != o.via || stage != o.stage) return false;
    if (kind == MoveKind::BuildWonder && participate != o.participate) return false;
    return true;
  }
};

}  // namespace sw
