#!/bin/bash
# Phase 3 (expected-tier net), Track B2-lite (cube weight), Phase 0.4 (temperature), Phase 2a at 3p. All mirrored; both arms on Kami's rewards config.
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "P6-DONE" scratch/bench/kami/p6-gates.log 2>/dev/null; do sleep 30; done
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
K='{"rewardsSearch":true,"rewardWidth":8,"rewardTimeMs":300}'
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --tenka '{"rewardsSearch":true,"rewardWidth":8,"rewardTimeMs":300,"valueNet":"expected-tier","truncatePlies":0}' --tenka-prev "$K"
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --tenka '{"rewardsSearch":true,"rewardWidth":8,"rewardTimeMs":300,"valueNet":"expected-tier","truncatePlies":5}' --tenka-prev "$K"
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --tenka '{"rewardsSearch":true,"rewardWidth":8,"rewardTimeMs":300,"rewardsCubeWeight":0.3}' --tenka-prev "$K"
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --tenka '{"rewardsSearch":true,"rewardWidth":8,"rewardTimeMs":300,"rewardsCubeWeight":1}' --tenka-prev "$K"
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --tenka '{"rewardsSearch":true,"rewardWidth":8,"rewardTimeMs":300,"playoutTemperature":1,"epsilon":0}' --tenka-prev "$K"
run tenka tenka-prev --protocol 3p --budget-ms 200 --workers 20 --games 600 --mirror --tenka '{"leaf":"vround"}'
run tenka tenka-prev --protocol 3p --budget-ms 200 --workers 20 --games 600 --mirror --tenka '{"playoutTemperature":1,"epsilon":0}'
echo "P3-DONE $(date +%H:%M:%S)"
