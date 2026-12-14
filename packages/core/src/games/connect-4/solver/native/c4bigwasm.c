/*
 * The big boards' engine (c4big.h) as WebAssembly, for big-engine.ts.
 * Freestanding (no imports); both tables live in this module's memory.
 *
 *   init(cols, rows)       set the board size, clear the tables (0: unsupported)
 *   clear()                forget everything the tables learned
 *   cells_ptr()            the host writes the board here: cols × rows bytes,
 *                          column-major from the bottom, 0 empty / 1 Red / 2 Yellow
 *   order_ptr()            the host may write a root move order here (cols bytes)
 *   load(toMove, ordered)  read the board with `toMove` (0 Red, 1 Yellow) to play;
 *                          `ordered`: search the root in order_ptr's order
 *   can_play(col) / is_winning(col) / play(col)   on the loaded position
 *   exact(budget)          its exact score (Pons' scale), or ABORTED
 *   exact_window(a, b, budget)  its bound on [a, b], or ABORTED
 *   search(maxDepth, budget)    the heuristic search's score (H_WIN scale) of
 *                          the deepest finished iteration; best_col(), depth()
 *   nodes()                nodes the last call searched
 *
 * Build (wasi-sdk): pnpm --filter @boardgames/core c4-wasm
 */

#include "c4big.h"

#define XT_BITS 20
#define HT_BITS 19
#define ABORTED 1000000

static b128 xt_key_store[1u << XT_BITS];
static int16_t xt_val_store[1u << XT_BITS];
static HEntry ht_store[1u << HT_BITS];

static uint8_t cells[BIG_MAX_COLS * 16];
static uint8_t root_order[BIG_MAX_COLS];
static int use_order;

static b128 cur_p, cur_mask;
static int cur_nb;
static int last_best = -1, last_depth = 0;

__attribute__((export_name("clear"))) void wasm_clear(void) {
  for (uint32_t i = 0; i < (1u << XT_BITS); i++) xt_val_store[i] = 0;
  for (uint32_t i = 0; i < (1u << HT_BITS); i++) {
    ht_store[i].key = bb(0, 0);
    ht_store[i].depth = -1;
  }
}

__attribute__((export_name("init"))) int wasm_init(int cols, int rows) {
  xt_bits = XT_BITS;
  xt_key = xt_key_store;
  xt_val = xt_val_store;
  ht_bits = HT_BITS;
  ht = ht_store;
  if (!big_configure(cols, rows)) return 0;
  wasm_clear();
  return 1;
}

__attribute__((export_name("cells_ptr"))) uint8_t *wasm_cells_ptr(void) { return cells; }
__attribute__((export_name("order_ptr"))) uint8_t *wasm_order_ptr(void) { return root_order; }

__attribute__((export_name("load"))) int wasm_load(int to_move, int ordered) {
  cur_p = bb(0, 0);
  cur_mask = bb(0, 0);
  cur_nb = 0;
  use_order = ordered;
  int side = to_move + 1;
  for (int c = 0; c < G_COLS; c++)
    for (int r = 0; r < G_ROWS; r++) {
      int v = cells[c * G_ROWS + r];
      if (!v) break;
      b128 bit = b_bit(c * G_STRIDE + r);
      cur_mask = b_or(cur_mask, bit);
      if (v == side) cur_p = b_or(cur_p, bit);
      cur_nb++;
    }
  return cur_nb;
}

__attribute__((export_name("can_play"))) int wasm_can_play(int col) {
  return !b_eq(b_and(cur_mask, G_COL[col]), G_COL[col]);
}

__attribute__((export_name("is_winning"))) int wasm_is_winning(int col) {
  return !b_zero(b_and(b_and(possible(cur_mask), G_COL[col]), winning(cur_p, cur_mask)));
}

__attribute__((export_name("play"))) void wasm_play(int col) {
  b128 m = b_and(possible(cur_mask), G_COL[col]);
  cur_p = b_xor(cur_p, cur_mask);
  cur_mask = b_or(cur_mask, m);
  cur_nb++;
}

static void set_budget(double budget) {
  g_nodes = 0;
  g_budget = budget >= 18446744073709551615.0 ? ~(uint64_t)0 : (uint64_t)budget;
  g_aborted = 0;
}

__attribute__((export_name("exact"))) int wasm_exact(double budget) {
  set_budget(budget);
  int s = exact_solve(cur_p, cur_mask, cur_nb);
  return g_aborted ? ABORTED : s;
}

__attribute__((export_name("exact_window"))) int wasm_exact_window(int alpha, int beta,
                                                                   double budget) {
  set_budget(budget);
  int s = exact_negamax(cur_p, cur_mask, cur_nb, alpha, beta);
  return g_aborted ? ABORTED : s;
}

__attribute__((export_name("search"))) int wasm_search(int max_depth, double budget) {
  set_budget(budget);
  int cand[BIG_MAX_COLS];
  int n = 0;
  for (int i = 0; i < G_COLS; i++) {
    int c = use_order ? root_order[i] : G_ORDER[i];
    if (!wasm_can_play(c)) continue;
    if (wasm_is_winning(c)) {
      last_best = c;
      last_depth = 1;
      return H_WIN - 1;
    }
    cand[n++] = c;
  }
  last_depth = 0;
  if (n == 0) {
    last_best = -1;
    return 0;
  }
  b128 next = non_losing(cur_p, cur_mask);
  int safe[BIG_MAX_COLS];
  int ns = 0;
  for (int i = 0; i < n; i++)
    if (!b_zero(b_and(next, G_COL[cand[i]]))) safe[ns++] = cand[i];
  if (ns == 0) {
    /* Every move loses at once: play the first. */
    last_best = cand[0];
    last_depth = 1;
    return -(H_WIN - 2);
  }
  last_best = safe[0];
  int last_score = evaluate(cur_p, cur_mask, cur_nb);
  for (int d = 1; d <= max_depth; d++) {
    int alpha = -H_WIN * 2;
    int best = safe[0];
    for (int i = 0; i < ns; i++) {
      b128 m = b_and(possible(cur_mask), G_COL[safe[i]]);
      int s = -h_negamax(b_xor(cur_p, cur_mask), b_or(cur_mask, m), cur_nb + 1, d - 1, -H_WIN * 2,
                         -alpha, 1);
      if (g_aborted) break;
      if (s > alpha) {
        alpha = s;
        best = safe[i];
      }
    }
    if (g_aborted) break;
    last_best = best;
    last_score = alpha;
    last_depth = d;
    /* Best first next time, the rest keep their order. */
    int k = 0;
    while (safe[k] != best) k++;
    for (; k > 0; k--) safe[k] = safe[k - 1];
    safe[0] = best;
    if (alpha > H_WIN / 2 || alpha < -H_WIN / 2) break;
    if (cur_nb + d >= G_CELLS) break;
  }
  return last_score;
}

__attribute__((export_name("best_col"))) int wasm_best_col(void) { return last_best; }
__attribute__((export_name("depth"))) int wasm_depth(void) { return last_depth; }
__attribute__((export_name("nodes"))) double wasm_nodes(void) { return (double)g_nodes; }
