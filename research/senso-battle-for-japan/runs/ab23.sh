#!/bin/bash
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "ALL-DONE" scratch/bench/ab22.log; do sleep 15; done
run() { echo "=== $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^2p|latency|^3p|^5p|seat"; }
run shogun heuristic-v1 --protocol 2p --budget-ms 100 --workers 12 --games 200
run tenka heuristic-v1 --protocol 2p --budget-ms 100 --workers 12 --games 200 --tenka '{"maxNodes":1,"leaf":"tier","playout":"learned","rewardsSearch":false}'
run tenka heuristic-v1 --protocol 2p --budget-ms 100 --workers 12 --games 200 --tenka '{"maxNodes":1,"leaf":"tier","rewardsSearch":false,"inference":3}'
echo ALL-DONE
