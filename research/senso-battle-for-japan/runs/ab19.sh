#!/bin/bash
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "ALL-DONE" scratch/bench/ab18.log; do sleep 15; done
run() { echo "=== $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^2p|latency|^3p|^5p|seat"; }
run tenka heuristic-v1 --protocol 2p --budget-ms 100 --workers 12 --games 200 --tenka '{"maxNodes":1,"leaf":"tier","rewardsSearch":false}'
run tenka heuristic-v1 --protocol 2p --budget-ms 100 --workers 12 --games 200 --tenka '{"maxNodes":1,"leaf":"tier","playout":"learned","rewardsSearch":false,"inference":3,"inferenceFloor":0.1}'
run tenka heuristic-v1 --protocol 2p --budget-ms 100 --workers 12 --games 200 --tenka '{"maxNodes":1,"leaf":"tier","playout":"learned","rewardsSearch":false,"inference":3,"inferenceFloor":0.3}'
run tenka shogun --protocol 2p --budget-ms 100 --workers 12 --tenka '{"maxNodes":1,"leaf":"tier","playout":"learned","rewardsSearch":false,"inference":3,"inferenceFloor":0.1}'
run tenka shogun --protocol 2p --budget-ms 100 --workers 12 --tenka '{"maxNodes":1,"leaf":"tier","playout":"learned","rewardsSearch":false,"inference":3,"inferenceFloor":0.3}'
echo ALL-DONE
