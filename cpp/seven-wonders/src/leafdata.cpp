#include "sw/leafdata.hpp"

#include <algorithm>
#include <cmath>

#include "sw/architect.hpp"
#include "sw/engine.hpp"
#include "sw/rules.hpp"

namespace sw {

void finishAgeAsArchitect(GameState& st) {
  const int age = st.age;
  while (!isGameOver(st) && st.age == age) {
    if (st.phase == Phase::Selecting) {
      Move picks[MAX_N];
      for (int i = 0; i < st.n; i++)
        if (!st.hasSelection[i]) picks[i] = architectMove(st, i);
      for (int i = 0; i < st.n; i++)
        if (!st.hasSelection[i]) {
          st.selections[i] = picks[i];
          st.hasSelection[i] = true;
        }
      st.phase = Phase::Revealing;
      applyReveal(st);
    } else if (st.phase == Phase::Revealing) {
      applyReveal(st);
    } else {
      int ap = activePlayer(st);
      applyPendingAction(st, ap, architectMove(st, ap));
    }
  }
}

bool leafGroup(const GameState& st, int seat, const StrategistConfig& cfg, int maxCands, std::vector<Leaf>& out) {
  out.clear();
  if (st.phase != Phase::Selecting || st.age >= 3 || st.hasSelection[seat] || isGameOver(st)) return false;
  MoveBuffer legal;
  double values[MAX_MOVES];
  if (architectRank(st, seat, legal, values) < 0 || legal.count == 0) return false;
  // Architect's order, then one move per card use (kind + card type + 7th),
  // the best-valued split of each — the search's root candidates.
  int order[MAX_MOVES];
  for (int i = 0; i < legal.count; i++) order[i] = i;
  std::stable_sort(order, order + legal.count, [&](int a, int b) { return values[a] > values[b]; });
  std::vector<uint32_t> seen;
  std::vector<Move> cands;
  for (int k = 0; k < legal.count && int(cands.size()) < maxCands; k++) {
    const Move& m = legal.moves[order[k]];
    int card = m.kind == MoveKind::PickDiscard ? 1000 + m.card : st.hands[seat][m.card];
    uint32_t use = uint32_t(m.kind) << 24 | uint32_t(m.seventh) << 20 | uint32_t(card);
    if (std::find(seen.begin(), seen.end(), use) != seen.end()) continue;
    seen.push_back(use);
    cands.push_back(m);
  }
  // The other seats answer as Architect would, from the same position.
  Move others[MAX_N];
  for (int i = 0; i < st.n; i++)
    if (i != seat && !st.hasSelection[i]) others[i] = architectMove(st, i);
  for (size_t c = 0; c < cands.size(); c++) {
    Leaf leaf;
    leaf.move = cands[c];
    leaf.rank = int(c);
    GameState g = st;
    for (int i = 0; i < g.n; i++) {
      if (g.hasSelection[i]) continue;
      g.selections[i] = i == seat ? cands[c] : others[i];
      g.hasSelection[i] = true;
    }
    g.phase = Phase::Revealing;
    applyReveal(g);
    finishAgeAsArchitect(g);
    if (isGameOver(g)) continue;  // cannot happen before Age III; kept safe
    leaf.state = g;
    leaf.reward = rolloutReward(g, seat, cfg, g.age - 1, &leaf.win, &leaf.margin);
    out.push_back(leaf);
  }
  return !out.empty();
}

}  // namespace sw
