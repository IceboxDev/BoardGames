#!/bin/bash
# Phase 1 A/B protocol: posterior sampler (mcmc) vs weighted deals — at the live likelihood and at
# sharper ones the weighted estimator cannot afford. 200 ms, 12 workers, tenka-prev = committed defaults.
cd /home/mantas/Documents/Projects/Personal/BoardGames
# runs alongside phase0b/collection: every arm here is Tenka vs Tenka-prev, so shared load cancels
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
for P in 3 5; do
  G=200; [ "$P" = 5 ] && G=240
  run tenka tenka-prev --protocol ${P}p --budget-ms 200 --workers 12 --games $G --tenka '{"sampler":"mcmc"}'
  run tenka tenka-prev --protocol ${P}p --budget-ms 200 --workers 12 --games $G --tenka '{"sampler":"mcmc","inference":1,"inferenceFloor":0.02}'
  run tenka tenka-prev --protocol ${P}p --budget-ms 200 --workers 12 --games $G --tenka '{"sampler":"weighted","inference":1,"inferenceFloor":0.02}'
  run tenka tenka-prev --protocol ${P}p --budget-ms 200 --workers 12 --games $G --tenka '{"sampler":"mcmc","inference":1.5,"inferenceFloor":0.05}'
done
run tenka tenka-prev --protocol 2p --budget-ms 200 --workers 12 --games 400 --tenka '{"sampler":"mcmc","samplerMinPlayers":2}'
run tenka tenka-prev --protocol 2p --budget-ms 200 --workers 12 --games 400 --tenka '{"sampler":"mcmc","samplerMinPlayers":2,"inference":1,"inferenceFloor":0.02}'
echo "PHASE1-DONE $(date +%H:%M:%S)"
