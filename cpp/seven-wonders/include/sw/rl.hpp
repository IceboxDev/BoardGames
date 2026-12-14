// Self-play reinforcement learning of a policy (the /train-review of 2026-12-13,
// Fix 4). Everything the search knew about good play came from Architect, so it
// could only find moves whose value shows when Architect plays the rest of the
// game. A policy trained by self-play against a league of past generations and
// the bots learns play Architect does not have; once it beats the tuned
// Architect it can drive the search's rollouts, opponent model and prior.
//
// The policy net is an SWP1/SWP2 file (value.hpp PolicyNet: valueFeatures -> 240
// logits, card type x play/wonder/sell). Its ACTIONS at a selection are one per
// policy index present in the legal moves; each action is played by one
// representative move: Olympia's free build, else the chain, else the cheapest
// trade (fewest coins to neighbours, then the engine's order). Pending
// decisions (a Halikarnassos discard pick, a skip) are Architect's.
#pragma once
#include "sw/move.hpp"
#include "sw/rng.hpp"
#include "sw/state.hpp"
#include "sw/value.hpp"

namespace sw {

// What the policy sees is the net's own property (value.hpp PolicyNet::hidden): an SWP2 net reads
// only its own hand; an SWP1 net reads every hand unless hideHands() was called on it.

// At most 7 hand cards x play/wonder/sell = 21 actions.
inline constexpr int MAX_POLICY_ACTIONS = 32;

struct PolicyActions {
  int count = 0;
  int index[MAX_POLICY_ACTIONS];  // policy index (0..POLICY_OUT-1), distinct
  Move move[MAX_POLICY_ACTIONS];  // the representative move of each action
};

// The policy's actions for `seat` (Selecting phase only; count 0 otherwise).
int policyActions(const GameState& st, int seat, PolicyActions& out);

// The action of `acts` whose policy index is `index` (-1 if absent).
int actionOf(const PolicyActions& acts, int index);

// Softmax of the net's logits over the actions at temperature `tau` into
// `prob` (count entries). tau <= 0: one-hot on the best (ties: first).
void policyProbs(const GameState& st, int seat, const PolicyNet& pol, const PolicyActions& acts, double tau,
                 double* prob);

// The policy's move: sampled at temperature tau (rng needed when tau > 0), or
// the argmax when tau <= 0. Outside a selection, Architect's move. When given,
// `chosen` gets the action's slot in `acts` (-1 for Architect's) and `logp` its
// log-probability under the policy at tau.
Move rlPolicyMove(const GameState& st, int seat, const PolicyNet& pol, double tau, Rng* rng,
                  PolicyActions* acts = nullptr, int* chosen = nullptr, double* logp = nullptr);

}  // namespace sw
