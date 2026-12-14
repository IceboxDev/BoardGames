#!/bin/bash
# 3p: replicate/isolate "opponent model = Shōgun-distilled per-table net"; robustness vs Daimyō.
cd /home/mantas/Documents/Projects/Personal/BoardGames
# runs alongside phase1e/1g (paired arms)
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
run tenka tenka-prev --protocol 3p --budget-ms 200 --workers 12 --games 200 --tenka '{"opponentModel":"playout","playoutModel":"per-table"}'
run tenka tenka-prev --protocol 3p --budget-ms 200 --workers 12 --games 200 --tenka '{"opponentModel":"playout"}'
run tenka tenka-prev --protocol 3p --budget-ms 200 --workers 12 --games 200 --tenka '{"opponentModel":"playout","playoutModel":"per-table","sampler":"mcmc","inference":2,"inferenceFloor":0.05}'
run tenka heuristic-v1 --protocol 3p --budget-ms 200 --workers 12 --games 200 --tenka '{"opponentModel":"playout","playoutModel":"per-table"}'
run tenka-prev heuristic-v1 --protocol 3p --budget-ms 200 --workers 12 --games 200
run tenka shogun --protocol 3p --budget-ms 200 --workers 12 --games 200 --tenka '{"opponentModel":"playout","playoutModel":"per-table"}'
echo "PHASE1H-DONE $(date +%H:%M:%S)"
