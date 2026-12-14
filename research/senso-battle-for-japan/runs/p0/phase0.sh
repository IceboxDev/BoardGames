#!/bin/bash
# Phase 0 of the stored Sensō plan: multi-seat cheat ceilings + 5p clone parity on the corrected solver.
cd /home/mantas/Documents/Projects/Personal/BoardGames
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
CHEAT='{"cheat":true,"playout":"learned","epsilon":0.3}'
CLONE8='{"maxNodes":1,"leaf":"tier","playout":"daimyo","playoutHonest":true,"solvePlies":0,"rootSolvePlies":8,"rewardsSearch":false,"inference":0,"epsilon":0}'
CLONE0='{"maxNodes":1,"leaf":"tier","playout":"daimyo","playoutHonest":true,"solvePlies":0,"rootSolvePlies":0,"rewardsSearch":false,"inference":0,"epsilon":0}'
run tenka shogun --protocol 5p --budget-ms 200 --workers 12 --games 240 --tenka "$CHEAT"
run tenka shogun --protocol 3p --budget-ms 200 --workers 12 --games 200 --tenka "$CHEAT"
run tenka shogun --protocol 5p --budget-ms 200 --workers 12 --games 240 --tenka "$CLONE8"
run tenka shogun --protocol 5p --budget-ms 200 --workers 12 --games 240 --tenka "$CLONE0"
echo "PHASE0-DONE $(date +%H:%M:%S)"
