#!/bin/bash
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "ALL-DONE" scratch/bench/ab21.log; do sleep 15; done
run() { echo "=== $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^2p|latency|^3p|^5p|seat"; }
run tenka shogun --protocol 5p --budget-ms 100 --workers 12 --tenka '{"maxNodes":1,"leaf":"tier","rewardsSearch":false,"inference":3}'
run tenka shogun --protocol 5p --budget-ms 300 --workers 12 --tenka '{"maxNodes":1,"leaf":"tier","playout":"learned","rewardsSearch":false,"inference":3}'
run tenka shogun --protocol 5p --budget-ms 300 --workers 12 --tenka '{"maxNodes":1,"leaf":"tier","rewardsSearch":false,"inference":3}'
run tenka shogun --protocol 3p --budget-ms 100 --workers 12 --tenka '{"maxNodes":1,"leaf":"tier","rewardsSearch":false,"inference":3}'
echo ALL-DONE
