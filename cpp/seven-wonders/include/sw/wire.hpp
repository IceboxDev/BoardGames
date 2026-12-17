// The `sw7 move` wire format: a position, then the game so far, as whitespace
// integers (packages/core/src/games/7-wonders/ai/cpp-bridge.ts writes it), and
// the canonical move tuple that goes back. Counts and ids are clamped, so a
// malformed payload yields a harmless state, never an overflow.
#pragma once
#include <cstdint>
#include <iosfwd>
#include <vector>

#include "sw/infoset.hpp"
#include "sw/move.hpp"
#include "sw/state.hpp"

namespace sw {

// [code, cardType, left, right, participate] (cpp-bridge.ts canonOfAction).
void canonOf(const Move& m, const GameState& st, int seat, int out[5]);

// The expansion-aware tuple [code, card, left, right, farLeft, farRight, bank, x1, x2, x3]
// (scripts/dump-7wonders-parity.ts canonX; a Leader card is 200 + its id).
void canonX(const Move& m, const GameState& st, int seat, int out[10]);

bool readPosition(std::istream& in, GameState& st, int& seat);
// The inverse of readPosition (cpp-bridge.ts positionInts), and its FNV-1a hash for seat 0.
void writePosition(const GameState& st, int seat, std::vector<int>& out);
uint32_t positionHash(const GameState& st);
bool readHistory(std::istream& in, const GameState& st, History& h);
void readModels(std::istream& in, const GameState& st, History& h);

}  // namespace sw
