#!/bin/bash
# Opponent model = the per-table Shōgun-distilled playout net (sharper on Shōgun's play than the population nets).
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "PHASE1D-DONE" scratch/bench/p0/phase1d.log 2>/dev/null; do sleep 30; done
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 12 --games 240 --tenka '{"opponentModel":"playout","playoutModel":"per-table"}'
run tenka tenka-prev --protocol 3p --budget-ms 200 --workers 12 --games 200 --tenka '{"opponentModel":"playout","playoutModel":"per-table"}'
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 12 --games 240 --tenka '{"opponentModel":"playout","playoutModel":"per-table","sampler":"mcmc"}'
echo "PHASE1F-DONE $(date +%H:%M:%S)"
