#!/bin/bash
# Final regression gate for the UNCHANGED defaults on the new code path (inference.ts now reveals voids
# incrementally during the replay; redeterminize has an exact fallback): the plan's pass table.
cd /home/mantas/Documents/Projects/Personal/BoardGames
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
run tenka shogun --protocol 2p --budget-ms 200 --workers 12 --games 400
run tenka heuristic-v1 --protocol 2p --budget-ms 200 --workers 12 --games 200
run tenka shogun --protocol 5p --budget-ms 200 --workers 12 --games 240
run tenka shogun --protocol 3p --budget-ms 200 --workers 12 --games 200
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 12 --games 240 --tenka '{"epsilon":0.5}'
run tenka tenka-prev --protocol 3p --budget-ms 200 --workers 12 --games 200 --tenka '{"epsilon":0.5}'
echo "FINAL-GATE-DONE $(date +%H:%M:%S)"
