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
#include <cstdio>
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
  int wantIn = VAL_FEATS;                  // the input count a file must have (SWP3: XFEATS)
  std::vector<int> sizes;                  // hidden layer widths, then the outputs
  std::vector<std::vector<float>> W, b;    // W[l] is out x in, row-major (as stored)
  std::vector<std::vector<float>> WT;      // W[l] transposed (in x out): the forward pass reads it
  bool load(const char* path, const char* magic, int outputs);  // outputs <= 0: any
  bool load(std::FILE* f, const char* magic, int outputs);      // from an open stream (not closed)
  // The rest of the file after its magic (input count, layers, weights).
  bool loadBody(std::FILE* f, int outputs);
  // The last layer's raw outputs into `out` (sizes.back() floats).
  void forward(const float* x, float* out) const;
  // Only the last layer's outputs idx[0..k): out[j] = forward's out[idx[j]], bit for bit
  // (each output summed in the same order), without the other outputs' cost.
  void forwardSome(const float* x, const int* idx, int k, float* out) const;
};

struct ValueNet : Mlp {
  bool load(const char* path) { return Mlp::load(path, "SWV1", 1); }
  double eval(const float* x) const;       // win probability
};

// Card type x action (0 play, 1 wonder stage, 2 sell): logits of the moves the
// search would choose (sw7 selfplay, train/policy_train.py).
inline constexpr int POLICY_OUT = 80 * 3;
// Feature offset of seat block k's hand (by card type, 80 values): the other seats' hands are
// blocks k = 1..MAX_N-1, which a fair player never sees.
inline constexpr int VAL_HAND_OFFSET = 52, VAL_HAND_WIDTH = 80;

// Zero the other seats' hand blocks of a feature vector (what a seat can't see).
void hideOtherHands(float* x);

// Two file formats, same layout: "SWP1" = a net trained on features with EVERY seat's true hand
// (sw7 selfplay / rlgen record the whole state), "SWP2" = trained with the other hands zeroed
// (train/*_train.py --hide-hands). A policy acts on what it is shown: an SWP1 net handed the true
// table PEEKS at every hand (the gen052 discovery, 2026-12-14), and inside the search it reads
// the sampled world's hands. `hidden` = this net is fed only its own hand: set by an SWP2 file,
// or forced on an SWP1 net with hideHands() (arena rlhide=1, the TS Scholar's inference).
struct PolicyNet : Mlp {
  bool hidden = false;         // features() zeroes the other hands
  bool trainedHidden = false;  // an SWP2 file: trained that way, so hiding is its own input space
  bool load(const char* path);
  bool load(std::FILE* f);
  void hideHands() { hidden = true; }
  // A fair player's features for `seat`: valueFeatures, the other hands zeroed when hidden.
  void features(const GameState& st, int seat, float* x) const;
  // The 240 logits for `seat` (features() then forward()).
  void logits(const GameState& st, int seat, float* out) const;
};

// The seat's value from the net (0..1), or a finished game's result.
double netValue(const ValueNet& net, const GameState& st, int seat);

}  // namespace sw
