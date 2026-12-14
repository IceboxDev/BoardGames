#!/bin/bash
# The stacked candidate (Kami + learned cells + sampled playouts + cube 0.3) vs plain Kami, then vs Shōgun.
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "P04R-DONE" scratch/bench/kami/p04-rep.log 2>/dev/null; do sleep 30; done
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
K='{"rewardsSearch":true,"rewardWidth":8,"rewardTimeMs":300}'
S='{"rewardsSearch":true,"rewardWidth":8,"rewardTimeMs":300,"leaf":"vround","playoutTemperature":1,"epsilon":0}'
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --offset 5000 --tenka "$S" --tenka-prev "$K"
run tenka tenka-prev --protocol 3p --budget-ms 200 --workers 20 --games 600 --mirror --offset 5000 --tenka "$S" --tenka-prev "$K"
run tenka tenka-prev --protocol 2p --budget-ms 200 --workers 20 --games 400 --mirror --offset 5000 --tenka "$S" --tenka-prev "$K"
echo "PSTACK-DONE $(date +%H:%M:%S)"
