// A learned value function: one seat's chance of winning from a position when
// every seat plays on as Architect — what a rollout estimates, without playing
// the rest of the game. Trained offline (train/value_train.py) on positions from
// noisy all-Architect games labelled with how they ended (`sw7 valdata`).
//
// The features read the whole state: the search only ever asks it about a
// sampled world (one consistent with what the searching seat knows), never
// about the true table.
#pragma once
#include <cstdint>
#include <vector>

#include "sw/state.hpp"

namespace sw {

// v2: each seat's block also carries its score by category and the hand it
// holds (by card type), seats in order round the table from `seat`.
inline constexpr int VAL_SEAT_FEATS = 44 + 8 + 80;
inline constexpr int VAL_FEATS = VAL_SEAT_FEATS * MAX_N  // seats, from `seat` round the table
                                 + 3 + 6 + 5              // age, turn, table size (3..7)
                                 + 3                      // this Age's Edifice: open / built / failed
                                 + 2;                     // hands pass left / right this Age

void valueFeatures(const GameState& st, int seat, float* out);

// A fully connected ReLU network loaded from a weights file: magic (4 bytes),
// input count, layer count, layer widths, then each layer's weights (out x in,
// row-major) and biases, float32.
struct Mlp {
  int in = 0;
  std::vector<int> sizes;                  // hidden layer widths, then the outputs
  std::vector<std::vector<float>> W, b;    // W[l] is out x in, row-major (as stored)
  std::vector<std::vector<float>> WT;      // W[l] transposed (in x out): the forward pass reads it
  bool load(const char* path, const char* magic, int outputs);  // outputs <= 0: any
  // The last layer's raw outputs into `out` (sizes.back() floats).
  void forward(const float* x, float* out) const;
};

struct ValueNet : Mlp {
  bool load(const char* path) { return Mlp::load(path, "SWV1", 1); }
  double eval(const float* x) const;       // win probability
};

// Card type x action (0 play, 1 wonder stage, 2 sell): logits of the moves the
// search would choose (sw7 selfplay, train/policy_train.py).
inline constexpr int POLICY_OUT = 80 * 3;
struct PolicyNet : Mlp {
  bool load(const char* path) { return Mlp::load(path, "SWP1", POLICY_OUT); }
};

// The seat's value from the net (0..1), or a finished game's result.
double netValue(const ValueNet& net, const GameState& st, int seat);

}  // namespace sw
