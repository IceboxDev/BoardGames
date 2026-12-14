#include "sw/rl.hpp"

#include <algorithm>
#include <cmath>
#include <limits>

#include "sw/architect.hpp"
#include "sw/rules.hpp"

namespace sw {

namespace {

int indexOf(const GameState& st, int seat, const Move& m) {
  if (m.kind == MoveKind::PickDiscard || m.kind == MoveKind::SkipPending) return -1;
  int action = m.kind == MoveKind::BuildWonder ? 1 : m.kind == MoveKind::Discard ? 2 : 0;
  return st.hands[seat][m.card] * 3 + action;
}

// Lower is better: free build, chain, then the cheapest trade.
int payRank(const Move& m) {
  if (m.kind != MoveKind::PlayCard && m.kind != MoveKind::BuildWonder) return 0;
  if (m.pay == PayKind::FreeBuild) return 0;
  if (m.pay == PayKind::Chain) return 1;
  return 2 + m.payLeft + m.payRight;
}

}  // namespace

int policyActions(const GameState& st, int seat, PolicyActions& out) {
  out.count = 0;
  if (st.phase != Phase::Selecting || st.hasSelection[seat]) return 0;
  MoveBuffer legal;
  legalActions(st, seat, legal);
  for (int i = 0; i < legal.count; i++) {
    const Move& m = legal.moves[i];
    int idx = indexOf(st, seat, m);
    if (idx < 0) continue;
    int slot = actionOf(out, idx);
    if (slot < 0) {
      if (out.count == MAX_POLICY_ACTIONS) continue;  // cannot happen (21 at most)
      out.index[out.count] = idx;
      out.move[out.count] = m;
      out.count++;
    } else if (payRank(m) < payRank(out.move[slot])) {
      out.move[slot] = m;
    }
  }
  return out.count;
}

int actionOf(const PolicyActions& acts, int index) {
  for (int k = 0; k < acts.count; k++)
    if (acts.index[k] == index) return k;
  return -1;
}

void policyProbs(const GameState& st, int seat, const PolicyNet& pol, const PolicyActions& acts, double tau,
                 double* prob) {
  float logits[POLICY_OUT];
  pol.logits(st, seat, logits);
  if (acts.count == 0) return;
  int best = 0;
  for (int k = 1; k < acts.count; k++)
    if (logits[acts.index[k]] > logits[acts.index[best]]) best = k;
  if (tau <= 0) {
    for (int k = 0; k < acts.count; k++) prob[k] = k == best ? 1.0 : 0.0;
    return;
  }
  double mx = logits[acts.index[best]] / tau, sum = 0;
  for (int k = 0; k < acts.count; k++) sum += prob[k] = std::exp(logits[acts.index[k]] / tau - mx);
  for (int k = 0; k < acts.count; k++) prob[k] /= sum;
}

Move rlPolicyMove(const GameState& st, int seat, const PolicyNet& pol, double tau, Rng* rng, PolicyActions* acts,
                  int* chosen, double* logp) {
  PolicyActions local;
  PolicyActions& a = acts ? *acts : local;
  if (policyActions(st, seat, a) == 0) {
    if (chosen) *chosen = -1;
    if (logp) *logp = 0;
    return architectMove(st, seat);
  }
  double prob[MAX_POLICY_ACTIONS];
  policyProbs(st, seat, pol, a, tau, prob);
  int k = 0;
  if (tau <= 0 || !rng) {
    k = int(std::max_element(prob, prob + a.count) - prob);  // greedy (first of equals)
  } else {
    double u = rng->next(), acc = 0;
    for (k = 0; k < a.count - 1; k++) {
      acc += prob[k];
      if (u < acc) break;
    }
  }
  if (chosen) *chosen = k;
  if (logp) *logp = std::log(std::max(prob[k], 1e-300));
  return a.move[k];
}

}  // namespace sw
