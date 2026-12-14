#!/bin/bash
# Track B2-lite — the rewards max^n objective's cube credit, both arms with rewardsSearch on.
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "PB1-DONE" scratch/bench/kami/pb1-rewards.log 2>/dev/null; do sleep 30; done
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
P='{"rewardsSearch":true}'
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --tenka '{"rewardsSearch":true,"rewardsCubeWeight":0.3}' --tenka-prev "$P"
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --tenka '{"rewardsSearch":true,"rewardsCubeWeight":1}' --tenka-prev "$P"
run tenka tenka-prev --protocol 3p --budget-ms 200 --workers 20 --games 600 --mirror --tenka '{"rewardsSearch":true,"rewardsCubeWeight":0.3}' --tenka-prev "$P"
echo "PB2-DONE $(date +%H:%M:%S)"
