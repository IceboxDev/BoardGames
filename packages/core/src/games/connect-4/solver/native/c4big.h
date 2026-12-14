/*
 * The big boards' engine: Connect 4 on boards whose bitboard needs more than
 * 64 bits (BGA's 9×8, 8×9, 9×9 and 10×10 — up to 11 × 10 = 110 bits). The
 * same bitboard scheme as c4core.h with 128-bit boards held as two 64-bit
 * words (freestanding wasm32 has no __int128 shifts), and two searches:
 *
 *   - exact: Pons' negamax on the score (non-losing moves, threat ordering,
 *     a transposition table) — the endgame, where it finishes;
 *   - heuristic: iterative-deepening alpha-beta with a threat-parity
 *     evaluation and its own table — everything before.
 *
 * Header-only, no libc, no allocation: the host provides the tables.
 */

#ifndef C4BIG_H
#define C4BIG_H

#include <stdint.h>

typedef struct {
  uint64_t lo, hi;
} b128;

static inline b128 bb(uint64_t lo, uint64_t hi) {
  b128 r = {lo, hi};
  return r;
}
static inline b128 b_or(b128 a, b128 b) { return bb(a.lo | b.lo, a.hi | b.hi); }
static inline b128 b_and(b128 a, b128 b) { return bb(a.lo & b.lo, a.hi & b.hi); }
static inline b128 b_xor(b128 a, b128 b) { return bb(a.lo ^ b.lo, a.hi ^ b.hi); }
static inline b128 b_not(b128 a) { return bb(~a.lo, ~a.hi); }
static inline int b_zero(b128 a) { return (a.lo | a.hi) == 0; }
static inline int b_eq(b128 a, b128 b) { return a.lo == b.lo && a.hi == b.hi; }
static inline b128 b_shl(b128 a, int n) {
  if (n == 0) return a;
  if (n >= 64) return bb(0, a.lo << (n - 64));
  return bb(a.lo << n, (a.hi << n) | (a.lo >> (64 - n)));
}
static inline b128 b_shr(b128 a, int n) {
  if (n == 0) return a;
  if (n >= 64) return bb(a.hi >> (n - 64), 0);
  return bb((a.lo >> n) | (a.hi << (64 - n)), a.hi >> n);
}
static inline b128 b_add(b128 a, b128 b) {
  uint64_t lo = a.lo + b.lo;
  return bb(lo, a.hi + b.hi + (lo < a.lo));
}
static inline b128 b_bit(int n) { return n >= 64 ? bb(0, (uint64_t)1 << (n - 64)) : bb((uint64_t)1 << n, 0); }
static inline int b_pop(b128 a) { return __builtin_popcountll(a.lo) + __builtin_popcountll(a.hi); }
/* Two or more bits set. */
static inline int b_many(b128 a) {
  if (a.lo && a.hi) return 1;
  uint64_t w = a.lo ? a.lo : a.hi;
  return (w & (w - 1)) != 0;
}

#define BIG_MAX_COLS 12
#define BIG_MAX_WINDOWS 512

static int G_COLS, G_ROWS, G_STRIDE, G_CELLS, G_MIN, G_MAX;
static b128 G_BOTTOM, G_BOARD, G_COL[BIG_MAX_COLS], G_ODD_ROWS;
static int G_ORDER[BIG_MAX_COLS];
static b128 G_WINDOWS[BIG_MAX_WINDOWS];
static int G_NWINDOWS;
static int G_CENTRE_WEIGHT[BIG_MAX_COLS];

static inline b128 possible(b128 mask) { return b_and(b_add(mask, G_BOTTOM), G_BOARD); }

/* Empty cells that would complete four for the discs `p`. */
static b128 winning(b128 p, b128 mask) {
  b128 r = b_and(b_and(b_shl(p, 1), b_shl(p, 2)), b_shl(p, 3));
  int dirs[3] = {G_STRIDE, G_STRIDE - 1, G_STRIDE + 1};
  for (int k = 0; k < 3; k++) {
    int d = dirs[k];
    b128 a = b_and(b_shl(p, d), b_shl(p, 2 * d));
    r = b_or(r, b_and(a, b_shl(p, 3 * d)));
    r = b_or(r, b_and(a, b_shr(p, d)));
    a = b_and(b_shr(p, d), b_shr(p, 2 * d));
    r = b_or(r, b_and(a, b_shl(p, d)));
    r = b_or(r, b_and(a, b_shr(p, 3 * d)));
  }
  return b_and(r, b_xor(G_BOARD, mask));
}

static b128 non_losing(b128 p, b128 mask) {
  b128 poss = possible(mask);
  b128 opp = winning(b_xor(p, mask), mask);
  b128 forced = b_and(poss, opp);
  if (!b_zero(forced)) {
    if (b_many(forced)) return bb(0, 0);
    poss = forced;
  }
  return b_and(poss, b_not(b_shr(opp, 1)));
}

static inline uint32_t hash128(b128 k, int bits) {
  uint64_t h = (k.lo * 0x9E3779B97F4A7C15ull) ^ (k.hi * 0xC2B2AE3D27D4EB4Full);
  h ^= h >> 29;
  return (uint32_t)((h * 0xBF58476D1CE4E5B9ull) >> (64 - bits));
}

static uint64_t g_nodes;
static uint64_t g_budget = ~(uint64_t)0;
static int g_aborted;

/* ── Exact (Pons) ───────────────────────────────────────────────────────── */

static int xt_bits;
static b128 *xt_key;
static int16_t *xt_val;

static int exact_negamax(b128 p, b128 mask, int nb, int alpha, int beta) {
  if (++g_nodes > g_budget) {
    g_aborted = 1;
    return 0;
  }
  b128 next = non_losing(p, mask);
  if (b_zero(next)) return -((G_CELLS - nb) >> 1);
  if (nb >= G_CELLS - 2) return 0;

  int min = -((G_CELLS - 2 - nb) >> 1);
  if (alpha < min) {
    alpha = min;
    if (alpha >= beta) return alpha;
  }
  int max = (G_CELLS - 1 - nb) >> 1;

  b128 key = b_add(p, mask);
  uint32_t idx = hash128(key, xt_bits);
  if (b_eq(xt_key[idx], key)) {
    int val = xt_val[idx];
    if (val != 0) {
      if (val > G_MAX - G_MIN + 1) {
        min = val + 2 * G_MIN - G_MAX - 2;
        if (alpha < min) {
          alpha = min;
          if (alpha >= beta) return alpha;
        }
      } else {
        max = val + G_MIN - 1;
        if (beta > max) {
          beta = max;
          if (alpha >= beta) return beta;
        }
      }
    }
  }

  b128 mv[BIG_MAX_COLS];
  int sc[BIG_MAX_COLS];
  int n = 0;
  for (int i = G_COLS - 1; i >= 0; i--) {
    b128 m = b_and(next, G_COL[G_ORDER[i]]);
    if (b_zero(m)) continue;
    int s = b_pop(winning(b_or(p, m), mask));
    int j = n++;
    while (j > 0 && sc[j - 1] > s) {
      mv[j] = mv[j - 1];
      sc[j] = sc[j - 1];
      j--;
    }
    mv[j] = m;
    sc[j] = s;
  }

  for (int i = n - 1; i >= 0; i--) {
    int score = -exact_negamax(b_xor(p, mask), b_or(mask, mv[i]), nb + 1, -beta, -alpha);
    if (g_aborted) return 0;
    if (score >= beta) {
      xt_key[idx] = key;
      xt_val[idx] = (int16_t)(score + G_MAX - 2 * G_MIN + 2);
      return score;
    }
    if (score > alpha) alpha = score;
  }
  xt_key[idx] = key;
  xt_val[idx] = (int16_t)(alpha - G_MIN + 1);
  return alpha;
}

/* The exact score of a position (Pons' scale), or 0 with g_aborted set. */
static int exact_solve(b128 p, b128 mask, int nb) {
  if (!b_zero(b_and(possible(mask), winning(p, mask)))) return (G_CELLS + 1 - nb) >> 1;
  if (nb >= G_CELLS) return 0;
  int min = -((G_CELLS - nb) >> 1);
  int max = (G_CELLS + 1 - nb) >> 1;
  while (min < max) {
    int med = min + (max - min) / 2;
    if (med <= 0 && min / 2 < med) med = min / 2;
    else if (med >= 0 && max / 2 > med) med = max / 2;
    int r = exact_negamax(p, mask, nb, med, med + 1);
    if (g_aborted) return 0;
    if (r <= med) max = r;
    else min = r;
  }
  return min;
}

/* ── Heuristic search ───────────────────────────────────────────────────── */

/* A win's score; the ply is taken off so a sooner win scores higher. */
#define H_WIN 100000
#define H_EXACT 1
#define H_LOWER 2
#define H_UPPER 3

typedef struct {
  b128 key;
  int32_t score;
  int8_t depth;
  int8_t flag;
  int8_t best;
  int8_t pad;
} HEntry;

static int ht_bits;
static HEntry *ht;

/*
 * The static value for the side to move. Threat cells (empty cells that
 * would complete a four) are what decides a Connect 4 middle game: a threat
 * on a row its owner will get to fill by parity (Red: odd rows counted from
 * 1, Yellow: even rows) is worth far more, and two threats stacked over each
 * other usually win. Open windows (three or two of a colour and nothing of
 * the other's) and the centre columns break the rest of the ties.
 */
static int evaluate(b128 p, b128 mask, int nb) {
  b128 opp = b_xor(p, mask);
  /* Red moves on even disc counts. */
  int meRed = (nb & 1) == 0;
  b128 mine = winning(p, mask);
  b128 theirs = winning(opp, mask);
  b128 shared = b_and(mine, theirs);
  b128 myGood = b_and(mine, meRed ? G_ODD_ROWS : b_not(G_ODD_ROWS));
  b128 theirGood = b_and(theirs, meRed ? b_not(G_ODD_ROWS) : G_ODD_ROWS);
  int score = 0;
  score += 24 * b_pop(mine) - 24 * b_pop(theirs);
  score += 40 * b_pop(myGood) - 40 * b_pop(theirGood);
  /* A threat with another right above it: whoever must fill below loses. */
  score += 90 * b_pop(b_and(mine, b_shr(mine, 1))) - 90 * b_pop(b_and(theirs, b_shr(theirs, 1)));
  score -= 10 * b_pop(shared);
  for (int w = 0; w < G_NWINDOWS; w++) {
    b128 win = G_WINDOWS[w];
    int a = b_pop(b_and(p, win));
    int b = b_pop(b_and(opp, win));
    if (b == 0) score += a == 3 ? 9 : a == 2 ? 3 : a;
    else if (a == 0) score -= b == 3 ? 9 : b == 2 ? 3 : b;
  }
  for (int c = 0; c < G_COLS; c++) {
    int wgt = G_CENTRE_WEIGHT[c];
    if (!wgt) continue;
    score += wgt * (b_pop(b_and(p, G_COL[c])) - b_pop(b_and(opp, G_COL[c])));
  }
  return score;
}

static int h_negamax(b128 p, b128 mask, int nb, int depth, int alpha, int beta, int ply) {
  if (++g_nodes > g_budget) {
    g_aborted = 1;
    return 0;
  }
  if (!b_zero(b_and(possible(mask), winning(p, mask)))) return H_WIN - ply - 1;
  b128 next = non_losing(p, mask);
  if (b_zero(next)) return -(H_WIN - ply - 2);
  if (nb >= G_CELLS - 1) return 0;
  if (depth <= 0) return evaluate(p, mask, nb);

  int alpha0 = alpha;
  b128 key = b_add(p, mask);
  uint32_t idx = hash128(key, ht_bits);
  int ttBest = -1;
  HEntry *e = &ht[idx];
  if (b_eq(e->key, key)) {
    ttBest = e->best;
    if (e->depth >= depth) {
      int s = e->score;
      if (e->flag == H_EXACT) return s;
      if (e->flag == H_LOWER && s > alpha) alpha = s;
      else if (e->flag == H_UPPER && s < beta) beta = s;
      if (alpha >= beta) return s;
    }
  }

  int cols[BIG_MAX_COLS];
  int sc[BIG_MAX_COLS];
  int n = 0;
  for (int i = 0; i < G_COLS; i++) {
    int c = G_ORDER[i];
    b128 m = b_and(next, G_COL[c]);
    if (b_zero(m)) continue;
    int s = c == ttBest ? 1000 : b_pop(winning(b_or(p, m), mask)) * 4 - i;
    int j = n++;
    while (j > 0 && sc[j - 1] < s) {
      cols[j] = cols[j - 1];
      sc[j] = sc[j - 1];
      j--;
    }
    cols[j] = c;
    sc[j] = s;
  }

  int best = -H_WIN * 2;
  int bestCol = cols[0];
  for (int i = 0; i < n; i++) {
    b128 m = b_and(next, G_COL[cols[i]]);
    int score = -h_negamax(b_xor(p, mask), b_or(mask, m), nb + 1, depth - 1, -beta, -alpha, ply + 1);
    if (g_aborted) return 0;
    if (score > best) {
      best = score;
      bestCol = cols[i];
    }
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  e->key = key;
  e->score = best;
  e->depth = (int8_t)(depth > 127 ? 127 : depth);
  e->flag = best <= alpha0 ? H_UPPER : best >= beta ? H_LOWER : H_EXACT;
  e->best = (int8_t)bestCol;
  return best;
}

/* ── Configuration ──────────────────────────────────────────────────────── */

static int big_configure(int cols, int rows) {
  if (cols < 4 || rows < 4 || cols > BIG_MAX_COLS || (rows + 1) * cols > 128) return 0;
  G_COLS = cols;
  G_ROWS = rows;
  G_STRIDE = rows + 1;
  G_CELLS = cols * rows;
  G_MIN = -(G_CELLS >> 1) + 3;
  G_MAX = ((G_CELLS + 1) >> 1) - 3;
  G_BOTTOM = bb(0, 0);
  G_BOARD = bb(0, 0);
  G_ODD_ROWS = bb(0, 0);
  for (int c = 0; c < cols; c++) {
    G_COL[c] = bb(0, 0);
    for (int r = 0; r < rows; r++) {
      b128 bit = b_bit(c * G_STRIDE + r);
      G_COL[c] = b_or(G_COL[c], bit);
      /* Row r (0-based) is the (r + 1)-th: odd rows counted from 1 are even here. */
      if ((r & 1) == 0) G_ODD_ROWS = b_or(G_ODD_ROWS, bit);
    }
    G_BOTTOM = b_or(G_BOTTOM, b_bit(c * G_STRIDE));
    G_BOARD = b_or(G_BOARD, G_COL[c]);
  }
  for (int c = 0; c < cols; c++) G_ORDER[c] = c;
  for (int i = 0; i < cols; i++)
    for (int j = i + 1; j < cols; j++) {
      int di = 2 * G_ORDER[i] - (cols - 1), dj = 2 * G_ORDER[j] - (cols - 1);
      di = di < 0 ? -di : di;
      dj = dj < 0 ? -dj : dj;
      if (dj < di || (dj == di && G_ORDER[j] < G_ORDER[i])) {
        int t = G_ORDER[i];
        G_ORDER[i] = G_ORDER[j];
        G_ORDER[j] = t;
      }
    }
  for (int c = 0; c < cols; c++) {
    int d2 = 2 * c - (cols - 1);
    d2 = d2 < 0 ? -d2 : d2;
    int w = 3 - d2 / 2;
    G_CENTRE_WEIGHT[c] = w > 0 ? w : 0;
  }
  G_NWINDOWS = 0;
  int dc[4] = {1, 0, 1, 1}, dr[4] = {0, 1, 1, -1};
  for (int c = 0; c < cols; c++)
    for (int r = 0; r < rows; r++)
      for (int k = 0; k < 4; k++) {
        int ec = c + 3 * dc[k], er = r + 3 * dr[k];
        if (ec < 0 || ec >= cols || er < 0 || er >= rows) continue;
        b128 w = bb(0, 0);
        for (int s = 0; s < 4; s++) w = b_or(w, b_bit((c + s * dc[k]) * G_STRIDE + r + s * dr[k]));
        if (G_NWINDOWS < BIG_MAX_WINDOWS) G_WINDOWS[G_NWINDOWS++] = w;
      }
  return 1;
}

#endif
