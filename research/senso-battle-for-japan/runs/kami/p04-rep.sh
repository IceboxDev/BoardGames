#!/bin/bash
# Replicate the temperature knob on fresh deals; then the combination with cube weight 0.3.
cd /home/mantas/Documents/Projects/Personal/BoardGames
# (cube-weight queue stopped early: null)
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
K='{"rewardsSearch":true,"rewardWidth":8,"rewardTimeMs":300}'
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --offset 3000 --tenka '{"rewardsSearch":true,"rewardWidth":8,"rewardTimeMs":300,"playoutTemperature":1,"epsilon":0}' --tenka-prev "$K"
echo "P04R-DONE $(date +%H:%M:%S)"
