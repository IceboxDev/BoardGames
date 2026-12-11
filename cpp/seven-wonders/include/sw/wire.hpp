// The `sw7 move` wire format: a position, then the game so far, as whitespace
// integers (packages/core/src/games/7-wonders/ai/cpp-bridge.ts writes it), and
// the canonical move tuple that goes back. Counts and ids are clamped, so a
// malformed payload yields a harmless state, never an overflow.
#pragma once
#include <iosfwd>

#include "sw/infoset.hpp"
#include "sw/move.hpp"
#include "sw/state.hpp"

namespace sw {

// [code, cardType, left, right, participate] (cpp-bridge.ts canonOfAction).
void canonOf(const Move& m, const GameState& st, int seat, int out[5]);

bool readPosition(std::istream& in, GameState& st, int& seat);
bool readHistory(std::istream& in, const GameState& st, History& h);
void readModels(std::istream& in, const GameState& st, History& h);

}  // namespace sw
