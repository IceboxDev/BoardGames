#!/bin/bash
# Phase 0.3 follow-up + the plan's 5p evaluation note: strength tie-break magnitude, exact leaf at 5p.
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "PHASE0B-DONE" scratch/bench/p0/phase0b.log 2>/dev/null; do sleep 20; done
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
CLONE0='{"maxNodes":1,"leaf":"tier","playout":"daimyo","playoutHonest":true,"solvePlies":0,"rootSolvePlies":0,"rewardsSearch":false,"inference":0,"epsilon":0,"strengthTiebreak":4e-6}'
run tenka shogun --protocol 5p --budget-ms 200 --workers 12 --games 240 --tenka "$CLONE0"
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 12 --games 240 --tenka '{"strengthTiebreak":4e-6}'
run tenka tenka-prev --protocol 2p --budget-ms 200 --workers 12 --games 400 --tenka '{"strengthTiebreak":4e-6}'
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 12 --games 240 --tenka '{"leaf":"exact"}'
run tenka tenka-prev --protocol 3p --budget-ms 200 --workers 12 --games 200 --tenka '{"strengthTiebreak":4e-6}'
echo "PHASE1B-DONE $(date +%H:%M:%S)"
