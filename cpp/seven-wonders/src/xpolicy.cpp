// Scholar for Leaders / Cities / Armada: features, action indexes and the move (xpolicy.hpp).
#include "sw/xpolicy.hpp"

#include <algorithm>
#include <cmath>
#include <cstring>

#include "sw/rules.hpp"
#include "sw/scoring.hpp"
#include "sw/xdata.hpp"
#include "sw/xengine.hpp"

namespace sw {

void xFeatures(const GameState& st, int seat, float* out) {
  std::memset(out, 0, sizeof(float) * XFEATS);
  const int n = st.n;
  int shields[MAX_N];
  for (int i = 0; i < n; i++) shields[i] = xShieldsOf(st.players[i]);
  const GameResult score = scoreFinal(st);
  const EdSlot* ed = st.edificeCount > 0 && st.age >= 1 && st.age <= 3 ? &st.edifices[st.age - 1] : nullptr;
  for (int k = 0; k < n; k++) {
    const int i = (seat + k) % n;
    const PlayerState& p = st.players[i];
    float* f = out + k * XSEAT;
    const WonderSide& ws = wonderSide(p.wonderId, p.side);
    f[0] = p.coins / 10.0f;
    f[1] = p.stagesBuilt / 4.0f;
    f[2] = (ws.numStages - p.stagesBuilt) / 4.0f;
    f[3] = shields[i] / 10.0f;
    for (int c = 0; c < 8; c++) f[4 + c] = xCountCardColor(p, c) / 5.0f;
    int sci[3], wild;
    xScienceCounts(p, sci, wild);
    for (int s = 0; s < 3; s++) f[12 + s] = sci[s] / 4.0f;
    f[15] = wild / 2.0f;
    int mil = 0;
    for (int t = 0; t < p.numTokens; t++) mil += p.militaryTokens[t];
    f[16] = mil / 10.0f;
    const ScoreBreakdown& sb = score.breakdowns[i];
    f[17] = sb.total / 60.0f;
    f[18] = p.numTableau / 20.0f;
    uint8_t masks[64];
    int nm = xOwnMasks(p, masks, 64);
    for (int q = 0; q < nm; q++)
      for (int r = 0; r < NUM_RESOURCES; r++)
        if (masks[q] & (1u << r)) f[19 + r] += 0.25f;
    nm = xTradeableMasks(p, masks, 64);
    for (int q = 0; q < nm; q++)
      for (int r = 0; r < NUM_RESOURCES; r++)
        if (masks[q] & (1u << r)) f[26 + r] += 0.25f;
    if (ed)
      for (int q = 0; q < ed->numParticipants; q++)
        if (ed->participants[q] == i) f[33] = 1;
    int vic = 0, debt = 0;
    for (int t = 0; t < p.numVictory; t++) vic += p.victoryTokens[t];
    for (int t = 0; t < p.numDebt; t++) debt += p.debtTokens[t];
    f[34] = vic / 10.0f;
    f[35] = debt / 10.0f;
    f[36] = p.bonusShields / 5.0f;
    f[37] = st.handCount[i] / 9.0f;
    f[38] = 1;
    f[39] = (shields[i] - shields[leftOf(i, n)]) / 5.0f;
    f[40] = (shields[i] - shields[rightOf(i, n)]) / 5.0f;
    const int parts[14] = {sb.military, sb.coins,   sb.wonder, sb.civilian, sb.commercial, sb.guilds, sb.science,
                           sb.edifice,  sb.leaders, sb.black,  sb.debt,     sb.fleet,      sb.naval,  sb.islands};
    for (int q = 0; q < 14; q++) f[41 + q] = parts[q] / 20.0f;
    f[55] = p.debt / 10.0f;
    f[56] = float(p.diplomacy);
    f[57] = p.numLeaders / 4.0f;
    f[58] = p.numLeaderHand / 4.0f;
    f[59] = p.numEntombed / 2.0f;
    for (int fl = 0; fl < 4; fl++) f[60 + fl] = p.fleets[fl] / 6.0f;
    f[64] = xNavalStrengthOf(p) / 10.0f;
    f[65] = xCommercialLevelOf(p) / 3.0f;
    f[66] = p.numIslands / 4.0f;
    int naval = 0;
    for (int t = 0; t < p.numNaval; t++) naval += p.navalTokens[t];
    f[67] = naval / 10.0f;
    f[68] = p.freeBlackAge != 0 && p.freeBlackAge == st.age ? 1.0f : 0.0f;
    for (int b = 0; b < st.boardingCount; b++) {
      if (st.boardings[b].to == i) f[69] += 1;
      if (st.boardings[b].from == i) f[70] += 1;
    }
    if (p.wonderId < X_WONDERS_N) f[71 + p.wonderId] = 1;
    f[83] = float(p.side);
    if (p.shipyard >= 1 && p.shipyard <= NUM_SHIPYARDS) {
      f[84 + p.shipyard - 1] = 1;
      f[91 + SHIPYARDS[p.shipyard - 1].wonderTrack] = 1;
    }
    for (int l = 0; l < p.numLeaders; l++) f[95 + p.leaders[l]] = 1;
  }
  float* g = out + XSEAT * MAX_N;
  const PlayerState& me = st.players[seat];
  if (st.step != XStep::Draft)
    for (int h = 0; h < st.handCount[seat]; h++) g[st.hands[seat][h]] += 1;
  for (int l = 0; l < me.numLeaderHand; l++) g[146 + me.leaderHand[l]] = 1;
  if (st.hasDraft)
    for (int l = 0; l < st.draftCount[seat]; l++) g[201 + st.leaderDraft[seat][l]] = 1;
  for (int l = 0; l < st.islandOfferCount[seat]; l++) g[256 + st.islandOffers[seat][l]] = 1;
  const bool pendingMine = st.phase == Phase::Pending && st.pendingCount > 0 && st.pendingQueue[0].player == seat;
  if (pendingMine && (st.pendingQueue[0].kind == PendingKind::Halikarnassos ||
                      st.pendingQueue[0].kind == PendingKind::DiscardBuild))
    for (int d = 0; d < st.discardCount; d++) g[283 + st.discard[d]] += 0.5f;
  if (st.age >= 1 && st.age <= 3) g[429 + st.age - 1] = 1;
  g[432 + std::min<int>(st.turn, 9)] = 1;
  g[442 + (n - MIN_N)] = 1;
  if (ed) g[447 + int(ed->status)] = 1;
  g[450 + (passLeft(st.age) ? 0 : 1)] = 1;
  g[452] = (st.xflags & X_LEADERS) ? 1.0f : 0.0f;
  g[453] = (st.xflags & X_CITIES) ? 1.0f : 0.0f;
  g[454] = (st.xflags & X_ARMADA) ? 1.0f : 0.0f;
  g[455] = st.edificeCount > 0 ? 1.0f : 0.0f;
  g[456 + int(st.step)] = 1;
  if (pendingMine) {
    const PendingItem& pi = st.pendingQueue[0];
    g[460 + int(pi.kind)] = 1;
    g[469] = pi.count / 4.0f;
    if (pi.level >= 1 && pi.level <= 3) g[470 + pi.level - 1] = 1;
  }
  if (st.hasCoinLoss) g[473] = st.coinLoss[seat] / 10.0f;
  for (int l = 0; l < 3; l++) g[474 + l] = st.islandDeckCount[l] / 9.0f;
  g[477] = st.discardCount / 60.0f;
}

int xPolicyIndex(const GameState& st, int seat, const Move& m) {
  auto handType = [&]() { return int(st.hands[seat][m.card]); };
  switch (m.kind) {
    case MoveKind::PlayCard:
      return m.fleet >= 0 ? XA_CARDX + handType() * 3 : XA_CARD + handType() * 3;
    case MoveKind::BuildWonder:
      if (m.leaderCard) return XA_LEADER + m.card * 5 + (m.fleet >= 0 ? 2 : 1);
      return m.fleet >= 0 ? XA_CARDX + handType() * 3 + 1 : XA_CARD + handType() * 3 + 1;
    case MoveKind::Discard:
      if (m.leaderCard) return XA_LEADER + m.card * 5 + (m.sellYellow ? 4 : 3);
      return m.sellYellow ? XA_CARDX + handType() * 3 + 2 : XA_CARD + handType() * 3 + 2;
    case MoveKind::Recruit: return XA_LEADER + m.arg * 5;
    case MoveKind::DraftLeader: return XA_DRAFT + m.arg;
    case MoveKind::Entomb: return XA_ENTOMB + m.arg;
    case MoveKind::PickDiscard: return XA_DISCARD + st.discard[m.card];
    case MoveKind::SkipPending: return XA_SKIP;
    case MoveKind::ChooseFleet: return XA_FLEET + m.arg;
    case MoveKind::ChooseFleets: return XA_FLEETS + (m.arg & 15);
    case MoveKind::PickIsland: return XA_ISLAND + m.arg;
    case MoveKind::PayLoss: return XA_PAYLOSS + std::min<int>(m.arg, 24);
    case MoveKind::GiveVictory: return XA_VICTORY + std::min<int>(m.arg, 7);
  }
  return -1;
}

namespace {

int xPayRank(const Move& m) {
  if (m.kind != MoveKind::PlayCard && m.kind != MoveKind::BuildWonder) return 0;
  if (m.pay == PayKind::FreeBuild) return 0;
  if (m.pay == PayKind::Chain) return 1;
  return 2 + m.payLeft + m.payRight + m.farLeft + m.farRight + m.bank;
}

}  // namespace

bool XPolicyNet::load(const char* path) {
  std::FILE* f = std::fopen(path, "rb");
  if (!f) return false;
  bool ok = load(f);
  std::fclose(f);
  return ok;
}

bool XPolicyNet::load(std::FILE* f) {
  char magic[4];
  if (std::fread(magic, 1, 4, f) != 4 || std::memcmp(magic, "SWP3", 4) != 0) return false;
  wantIn = XFEATS;
  return loadBody(f, XPOLICY_OUT);
}

void XPolicyNet::logits(const GameState& st, int seat, float* out) const {
  float x[XFEATS];
  xFeatures(st, seat, x);
  forward(x, out);
}

void XPolicyNet::logitsSome(const GameState& st, int seat, const int* idx, int k, float* out) const {
  float x[XFEATS];
  xFeatures(st, seat, x);
  forwardSome(x, idx, k, out);
}

Move xPolicyGreedy(const GameState& st, int seat, const XPolicyNet& pol) {
  static thread_local XPolicyActions a;
  if (xPolicyActions(st, seat, a) == 0) {
    MoveBuffer legal;
    legalActions(st, seat, legal);
    return legal.count ? legal.moves[0] : Move{};
  }
  float lg[MAX_X_ACTIONS];
  pol.logitsSome(st, seat, a.index, a.count, lg);
  int best = 0;
  for (int k = 1; k < a.count; k++)
    if (lg[k] > lg[best]) best = k;
  return a.move[best];
}

Move xPolicySampled(const GameState& st, int seat, const XPolicyNet& pol, double tau, Rng& rng) {
  static thread_local XPolicyActions a;
  if (xPolicyActions(st, seat, a) == 0) {
    MoveBuffer legal;
    legalActions(st, seat, legal);
    return legal.count ? legal.moves[0] : Move{};
  }
  float lg[MAX_X_ACTIONS];
  pol.logitsSome(st, seat, a.index, a.count, lg);
  float mx = lg[0];
  for (int k = 1; k < a.count; k++) mx = std::max(mx, lg[k]);
  double p[MAX_X_ACTIONS], sum = 0;
  for (int k = 0; k < a.count; k++) sum += p[k] = std::exp((lg[k] - mx) / tau);
  double r = rng.next() * sum;
  for (int k = 0; k < a.count; k++)
    if ((r -= p[k]) < 0) return a.move[k];
  return a.move[a.count - 1];
}

int xPolicyActions(const GameState& st, int seat, XPolicyActions& out) {
  out.count = 0;
  static thread_local MoveBuffer legal;
  legalActions(st, seat, legal);
  for (int i = 0; i < legal.count; i++) {
    const Move& m = legal.moves[i];
    int idx = xPolicyIndex(st, seat, m);
    if (idx < 0) continue;
    int slot = -1;
    for (int k = 0; k < out.count; k++)
      if (out.index[k] == idx) slot = k;
    if (slot < 0) {
      if (out.count == MAX_X_ACTIONS) continue;
      out.index[out.count] = idx;
      out.move[out.count] = m;
      out.count++;
    } else if (xPayRank(m) < xPayRank(out.move[slot])) {
      out.move[slot] = m;
    }
  }
  return out.count;
}

Move xPolicyMove(const GameState& st, int seat, const XPolicyNet& pol, double tau, Rng* rng, XPolicyActions* acts,
                 int* chosen, double* logp) {
  XPolicyActions local;
  XPolicyActions& a = acts ? *acts : local;
  if (xPolicyActions(st, seat, a) == 0) {
    if (chosen) *chosen = -1;
    if (logp) *logp = 0;
    MoveBuffer legal;
    legalActions(st, seat, legal);
    return legal.count ? legal.moves[0] : Move{};
  }
  float logits[XPOLICY_OUT];
  pol.logits(st, seat, logits);
  int best = 0;
  for (int k = 1; k < a.count; k++)
    if (logits[a.index[k]] > logits[a.index[best]]) best = k;
  int k = best;
  double pk = 1.0;
  if (tau > 0 && rng) {
    double prob[MAX_X_ACTIONS];
    double mx = logits[a.index[best]] / tau, sum = 0;
    for (int j = 0; j < a.count; j++) sum += prob[j] = std::exp(logits[a.index[j]] / tau - mx);
    for (int j = 0; j < a.count; j++) prob[j] /= sum;
    double u = rng->next(), acc = 0;
    for (k = 0; k < a.count - 1; k++) {
      acc += prob[k];
      if (u < acc) break;
    }
    pk = prob[k];
  }
  if (chosen) *chosen = k;
  if (logp) *logp = std::log(std::max(pk, 1e-300));
  return a.move[k];
}

}  // namespace sw
