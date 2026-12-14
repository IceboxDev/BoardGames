#!/bin/bash
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "ALL-DONE" scratch/bench/ab23.log; do sleep 15; done
run() { echo "=== $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^2p|latency|^3p|^5p|seat"; }
run tenka shogun --protocol 5p --budget-ms 100 --workers 12 --games 240 --tenka '{"maxNodes":1,"leaf":"tier","playoutHonest":true,"solvePlies":0,"rootSolvePlies":8,"rewardsSearch":false}'
run tenka shogun --protocol 5p --budget-ms 100 --workers 12 --games 240 --tenka '{"maxNodes":1,"leaf":"tier","playoutHonest":true,"solvePlies":0,"rootSolvePlies":0,"rewardsSearch":false}'
run tenka shogun --protocol 5p --budget-ms 100 --workers 12 --games 240 --tenka '{"maxNodes":1,"leaf":"tier","playout":"learned","rewardsSearch":false,"inference":3,"epsilon":0.3}'
run tenka shogun --protocol 5p --budget-ms 100 --workers 12 --games 240 --tenka '{"maxNodes":1,"leaf":"tier","playout":"learned","rewardsSearch":false,"inference":3,"epsilon":0.3,"inferencePerOpponent":false}'
run tenka shogun --protocol 5p --budget-ms 300 --workers 12 --games 240 --tenka '{"maxNodes":1,"leaf":"tier","playout":"learned","rewardsSearch":false,"inference":3,"epsilon":0.3}'
echo ALL-DONE
