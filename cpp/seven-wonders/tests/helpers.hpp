#pragma once
#include <array>
#include <cstring>
#include <initializer_list>

#include "sw/move.hpp"
#include "sw/state.hpp"

namespace tsw {

using Canon = std::array<int, 5>;

// Engine-neutral canonical action: [code, cardTypeId, left, right, participate].
inline Canon canonMove(const sw::Move& m, const sw::GameState& st, int player) {
  using namespace sw;
  int off = m.seventh ? 10 : 0;
  int card = m.kind == MoveKind::PickDiscard  ? st.discard[m.card]
             : m.kind == MoveKind::SkipPending ? 0
                                                : st.hands[player][m.card];
  switch (m.kind) {
    case MoveKind::Discard: return {0 + off, card, 0, 0, 0};
    case MoveKind::PlayCard:
      if (m.pay == PayKind::Resources) return {1 + off, card, m.payLeft, m.payRight, 0};
      if (m.pay == PayKind::Chain) return {2 + off, card, 0, 0, 0};
      return {3 + off, card, 0, 0, 0};
    case MoveKind::BuildWonder:
      return {4 + off, card, m.payLeft, m.payRight, m.participate ? 1 : 0};
    case MoveKind::PickDiscard: return {5, card, 0, 0, 0};
    case MoveKind::SkipPending: return {6, 0, 0, 0, 0};
    default: break;  // expansion moves (canonX in wire.hpp)
  }
  return {0, 0, 0, 0, 0};
}


inline int cardByName(const char* name) {
  for (int i = 0; i < sw::NUM_CARD_TYPES; i++)
    if (std::strcmp(sw::nameOf(sw::cardType(i).nameId), name) == 0) return i;
  return -1;
}

// All players on the same wonder/side, given coins, empty tableaux.
inline sw::GameState blankState(int wonder = sw::Giza, int side = 0, int coins = 10) {
  sw::GameState st;
  st.n = 5;
  for (int i = 0; i < st.n; i++) {
    st.players[i] = sw::PlayerState{};
    st.players[i].wonderId = uint8_t(wonder);
    st.players[i].side = uint8_t(side);
    st.players[i].coins = int16_t(coins);
  }
  return st;
}

inline void give(sw::GameState& st, int p, const char* name) {
  sw::addTableauCard(st.players[p], uint8_t(cardByName(name)));
}

inline void setHand(sw::GameState& st, int p, std::initializer_list<const char*> names) {
  st.handCount[p] = 0;
  for (auto n : names) st.hands[p][st.handCount[p]++] = uint8_t(cardByName(n));
}

}  // namespace tsw
