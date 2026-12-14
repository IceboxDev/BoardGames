#!/bin/bash
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "ALL-DONE" scratch/bench/ab26.log; do sleep 15; done
run() { echo "=== $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^2p|latency|^3p|^5p|seat"; }
CLONE='{"maxNodes":1,"leaf":"tier","playout":"daimyo","playoutHonest":true,"solvePlies":0,"rootSolvePlies":8,"rewardsSearch":false,"inference":0,"epsilon":0}'
FINAL='{"maxNodes":1,"leaf":"tier","playout":"learned","rewardsSearch":false,"inference":3,"inferencePerOpponent":false,"inferenceFloor":0.1,"epsilon":0.3,"rootSolvePlies":0}'
run tenka shogun --protocol 5p --budget-ms 100 --workers 12 --games 240 --tenka "$CLONE"
run tenka shogun --protocol 5p --budget-ms 200 --workers 12 --games 240 --tenka "$FINAL"
run tenka shogun --protocol 2p --budget-ms 200 --workers 12 --tenka "$FINAL"
run tenka shogun --protocol 3p --budget-ms 200 --workers 12 --tenka "$FINAL"
echo ALL-DONE
