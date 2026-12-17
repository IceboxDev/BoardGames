#include "sw/value.hpp"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>

#include "sw/board.hpp"
#include "sw/cards.hpp"
#include "sw/payment.hpp"
#include "sw/prof.hpp"
#include "sw/scoring.hpp"
#include "sw/wonders.hpp"

namespace sw {

namespace {

uint8_t discounts(const PlayerState& p) {
  uint8_t f = 0;
  auto scan = [&](const Effect& e) {
    if (e.kind != EffectKind::TradeDiscount) return;
    int base = e.tradeRaw ? 0 : 2;
    if (e.neighbors & 1) f |= uint8_t(1u << base);
    if (e.neighbors & 2) f |= uint8_t(1u << (base + 1));
  };
  for (int t = 0; t < p.numTableau; t++) {
    const Card& c = cardType(p.tableau[t]);
    for (int e = 0; e < c.numEffects; e++) scan(c.effects[e]);
  }
  const WonderSide& ws = wonderSide(p.wonderId, p.side);
  for (int s = 0; s < p.stagesBuilt; s++)
    for (int e = 0; e < ws.stages[s].numEffects; e++) scan(ws.stages[s].effects[e]);
  return f;
}

}  // namespace

void valueFeatures(const GameState& st, int seat, float* out) {
  std::memset(out, 0, sizeof(float) * VAL_FEATS);
  const int n = st.n;
  int shields[MAX_N];
  for (int i = 0; i < n; i++) shields[i] = countShields(st.players[i]);
  const EdSlot* ed = st.edificeCount > 0 && st.age >= 1 && st.age <= 3 ? &st.edifices[st.age - 1] : nullptr;
  for (int k = 0; k < n; k++) {
    int i = (seat + k) % n;
    const PlayerState& p = st.players[i];
    float* f = out + k * VAL_SEAT_FEATS;
    const WonderSide& ws = wonderSide(p.wonderId, p.side);
    f[0] = p.coins / 10.0f;
    f[1] = p.stagesBuilt / 4.0f;
    f[2] = (ws.numStages - p.stagesBuilt) / 4.0f;
    f[3] = shields[i] / 10.0f;
    for (int c = 0; c < NUM_COLORS; c++) f[4 + c] = countColor(p, c) / 5.0f;
    int sci[3], wild;
    scienceProfile(p, sci, wild);
    for (int s = 0; s < 3; s++) f[11 + s] = sci[s] / 4.0f;
    f[14] = wild / 2.0f;
    int mil = 0;
    for (int t = 0; t < p.numTokens; t++) mil += p.militaryTokens[t];
    f[15] = mil / 10.0f;
    ScoreBreakdown sb = scoreSeat(st, i);
    f[16] = sb.total / 60.0f;
    f[17] = p.numTableau / 20.0f;
    uint8_t pool[PAY_MAX_POOL];
    int np = collectOwn(st, i, pool);
    for (int q = 0; q < np; q++)
      for (int r = 0; r < NUM_RESOURCES; r++)
        if (pool[q] & (1u << r)) f[18 + r] += 0.25f;
    np = collectTradeable(st, i, pool);
    for (int q = 0; q < np; q++)
      for (int r = 0; r < NUM_RESOURCES; r++)
        if (pool[q] & (1u << r)) f[25 + r] += 0.25f;
    uint8_t d = discounts(p);
    for (int b = 0; b < 4; b++) f[32 + b] = (d >> b) & 1;
    if (ed)
      for (int q = 0; q < ed->numParticipants; q++)
        if (ed->participants[q] == i) f[36] = 1;
    int vic = 0, debt = 0;
    for (int t = 0; t < p.numVictory; t++) vic += p.victoryTokens[t];
    for (int t = 0; t < p.numDebt; t++) debt += p.debtTokens[t];
    f[37] = vic / 10.0f;
    f[38] = debt / 10.0f;
    f[39] = p.bonusShields / 5.0f;
    f[40] = st.handCount[i] / 7.0f;
    f[41] = 1;  // a seat is here
    f[42] = (shields[i] - shields[leftOf(i, n)]) / 5.0f;
    f[43] = (shields[i] - shields[rightOf(i, n)]) / 5.0f;
    const int parts[8] = {sb.military, sb.coins, sb.wonder, sb.civilian, sb.commercial, sb.guilds, sb.science, sb.edifice};
    for (int q = 0; q < 8; q++) f[44 + q] = parts[q] / 20.0f;
    for (int c = 0; c < st.handCount[i]; c++) f[52 + st.hands[i][c]] += 1;
  }
  float* g = out + VAL_SEAT_FEATS * MAX_N;
  if (st.age >= 1 && st.age <= 3) g[st.age - 1] = 1;
  if (st.turn >= 1 && st.turn <= 6) g[3 + st.turn - 1] = 1;
  g[9 + (n - MIN_N)] = 1;
  if (ed) g[14 + int(ed->status)] = 1;
  g[17 + (passLeft(st.age) ? 0 : 1)] = 1;
}

bool Mlp::load(const char* path, const char* magicWanted, int outputs) {
  FILE* f = std::fopen(path, "rb");
  if (!f) return false;
  bool ok = load(f, magicWanted, outputs);
  std::fclose(f);
  return ok;
}

bool Mlp::load(FILE* f, const char* magicWanted, int outputs) {
  char magic[4];
  if (std::fread(magic, 1, 4, f) != 4 || std::memcmp(magic, magicWanted, 4) != 0) return false;
  return loadBody(f, outputs);
}

bool Mlp::loadBody(FILE* f, int outputs) {
  int32_t layers = 0, inDim = 0;
  bool ok = std::fread(&inDim, 4, 1, f) == 1 && std::fread(&layers, 4, 1, f) == 1 && inDim == wantIn &&
            layers >= 1 && layers <= 8;
  sizes.clear();
  W.clear();
  b.clear();
  for (int l = 0; ok && l < layers; l++) {
    int32_t s = 0;
    ok = std::fread(&s, 4, 1, f) == 1 && s > 0 && s <= 4096;
    sizes.push_back(s);
  }
  int prev = inDim;
  for (int l = 0; ok && l < layers; l++) {
    W.emplace_back(size_t(sizes[l]) * prev);
    b.emplace_back(sizes[l]);
    ok = std::fread(W.back().data(), 4, W.back().size(), f) == W.back().size() &&
         std::fread(b.back().data(), 4, b.back().size(), f) == b.back().size();
    prev = sizes[l];
  }
  ok = ok && !sizes.empty() && (outputs <= 0 || sizes.back() == outputs);
  in = ok ? inDim : 0;
  // Transposed copies: each layer is then "z += x_i * row_i" over the outputs,
  // which vectorises without reordering any sum, and zero inputs are skipped.
  WT.clear();
  prev = inDim;
  for (size_t l = 0; ok && l < sizes.size(); l++) {
    int m = sizes[l];
    WT.emplace_back(size_t(prev) * m);
    for (int o = 0; o < m; o++)
      for (int i = 0; i < prev; i++) WT.back()[size_t(i) * m + o] = W[l][size_t(o) * prev + i];
    prev = m;
  }
  return ok;
}

void Mlp::forward(const float* x, float* out) const {
  thread_local std::vector<float> a, z;
  a.assign(x, x + in);
  int prev = in;
  for (size_t l = 0; l < sizes.size(); l++) {
    const int m = sizes[l];
    z.assign(b[l].begin(), b[l].end());
    float* __restrict zp = z.data();
    const float* wt = WT[l].data();
    for (int i = 0; i < prev; i++) {
      const float xi = a[i];
      if (xi == 0.0f) continue;  // most inputs (hands) are zero
      const float* __restrict row = wt + size_t(i) * m;
      for (int o = 0; o < m; o++) zp[o] += xi * row[o];
    }
    if (l + 1 < sizes.size())
      for (int o = 0; o < m; o++) zp[o] = zp[o] > 0 ? zp[o] : 0;
    a.swap(z);
    prev = m;
  }
  std::copy(a.begin(), a.begin() + prev, out);
}

void Mlp::forwardSome(const float* x, const int* idx, int k, float* out) const {
  thread_local std::vector<float> a, z;
  a.assign(x, x + in);
  int prev = in;
  const size_t L = sizes.size();
  for (size_t l = 0; l + 1 < L; l++) {
    const int m = sizes[l];
    z.assign(b[l].begin(), b[l].end());
    float* __restrict zp = z.data();
    const float* wt = WT[l].data();
    for (int i = 0; i < prev; i++) {
      const float xi = a[i];
      if (xi == 0.0f) continue;
      const float* __restrict row = wt + size_t(i) * m;
      for (int o = 0; o < m; o++) zp[o] += xi * row[o];
    }
    for (int o = 0; o < m; o++) zp[o] = zp[o] > 0 ? zp[o] : 0;
    a.swap(z);
    prev = m;
  }
  // The last layer, output by output: z[o] = b[o], then += a[i] * W[o][i] for i
  // ascending, skipping zero inputs — the same sequence of operations as forward.
  const float* w = W[L - 1].data();
  for (int j = 0; j < k; j++) {
    const int o = idx[j];
    float acc = b[L - 1][o];
    const float* row = w + size_t(o) * prev;
    for (int i = 0; i < prev; i++) {
      const float xi = a[i];
      if (xi == 0.0f) continue;
      acc += xi * row[i];
    }
    out[j] = acc;
  }
}

double ValueNet::eval(const float* x) const {
  float o;
  forward(x, &o);
  return 1.0 / (1.0 + std::exp(-double(o)));
}

double netValue(const ValueNet& net, const GameState& st, int seat) {
  SW_PROF(Net);
  float x[VAL_FEATS];
  valueFeatures(st, seat, x);
  return net.eval(x);
}

}  // namespace sw

namespace sw {

void hideOtherHands(float* x) {
  for (int k = 1; k < MAX_N; k++)
    std::fill(x + k * VAL_SEAT_FEATS + VAL_HAND_OFFSET, x + k * VAL_SEAT_FEATS + VAL_HAND_OFFSET + VAL_HAND_WIDTH,
              0.0f);
}

bool PolicyNet::load(const char* path) {
  FILE* f = std::fopen(path, "rb");
  if (!f) return false;
  bool ok = load(f);
  std::fclose(f);
  return ok;
}

bool PolicyNet::load(FILE* f) {
  char magic[4];
  if (std::fread(magic, 1, 4, f) != 4) return false;
  if (std::memcmp(magic, "SWP1", 4) == 0) trainedHidden = hidden = false;
  else if (std::memcmp(magic, "SWP2", 4) == 0) trainedHidden = hidden = true;
  else return false;
  return loadBody(f, POLICY_OUT);
}

void PolicyNet::features(const GameState& st, int seat, float* x) const {
  valueFeatures(st, seat, x);
  if (hidden) hideOtherHands(x);
}

void PolicyNet::logits(const GameState& st, int seat, float* out) const {
  float x[VAL_FEATS];
  features(st, seat, x);
  forward(x, out);
}

}  // namespace sw
