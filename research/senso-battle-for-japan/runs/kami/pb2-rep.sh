#!/bin/bash
# Replicate cube weight 0.3 on fresh deals (offset 1000), plus 0.1; both arms on Kami's config.
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "P3-DONE" scratch/bench/kami/p3-arms.log 2>/dev/null; do sleep 30; done
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
K='{"rewardsSearch":true,"rewardWidth":8,"rewardTimeMs":300}'
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --offset 1000 --tenka '{"rewardsSearch":true,"rewardWidth":8,"rewardTimeMs":300,"rewardsCubeWeight":0.3}' --tenka-prev "$K"
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --offset 2000 --tenka '{"rewardsSearch":true,"rewardWidth":8,"rewardTimeMs":300,"rewardsCubeWeight":0.1}' --tenka-prev "$K"
echo "PB2R-DONE $(date +%H:%M:%S)"
