// The "tuned" opponent: Architect with the weights CMA-ES tuned to beat default
// Architect at each table size. Shared by `sw7 arena` (opp=tuned) and
// `sw7 selfplay` (opp=tuned), so both play the same bot.
#pragma once

#include "sw/architect.hpp"

namespace sw {

// Log-multipliers of Architect's weights from `sw7 tune` (logs in
// scratch/bench/7-wonders/runs/2026-12-02-vm/logs/tune<n>.log, final generation).
inline const double TUNED_X[MAX_N + 1][ARCHITECT_TUNABLES] = {
    {}, {}, {},
    {0.624, 0.218, 0.434, -0.457, 1.829, -0.017, -0.242, 0.360, -0.194, 0.314, -0.284, -0.271,
     -1.160, -0.730, -0.763, -0.321, 1.358, -1.933, 0.460, -0.485, 1.631, -0.341, 1.131, -0.680},
    {0.306, 0.278, 0.333, 0.076, 0.399, -1.040, 0.464, 0.858, -0.442, 0.093, -0.437, 0.303,
     -1.373, -0.600, -0.029, 0.081, -0.340, -0.581, 0.138, -1.125, -0.722, -1.746, 0.516, -0.215},
    {-0.077, 0.508, 0.001, -0.606, -1.197, -0.251, -0.762, 0.545, -0.928, 0.333, 0.422, -0.288,
     -3.650, -0.205, -0.455, -0.315, 0.236, -0.420, 0.167, -0.554, -0.082, -0.895, -0.921, 0.979},
    {0.655, 0.604, 0.725, -0.067, 0.850, -0.445, -0.276, 0.382, -0.434, 0.351, 0.238, 0.288,
     -2.275, -0.633, -0.829, -0.968, 0.042, -0.138, -0.666, -0.481, -0.385, -1.079, 0.212, -0.164},
    {-0.111, 0.123, -0.131, 0.318, 2.484, 0.183, -1.378, 0.045, -1.583, 0.869, -1.199, 0.822,
     -0.875, 0.986, -3.682, -2.714, 1.374, -2.574, -0.258, -0.434, -1.216, -5.437, 0.190, -0.984},
};

inline const ArchitectWeights& tunedWeights(int n) {
  struct Table {
    ArchitectWeights w[MAX_N + 1];
    Table() {
      for (int k = 0; k <= MAX_N; k++) w[k] = architectWeightsFromLog(TUNED_X[k]);
    }
  };
  static const Table t;
  return t.w[n];
}

}  // namespace sw
