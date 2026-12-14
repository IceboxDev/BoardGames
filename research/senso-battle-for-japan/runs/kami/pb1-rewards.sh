#!/bin/bash
# Track B1 — Tenka's rewards-phase max^n at 5p/3p/2p: replication (mirrored), width/time sweep, and vs tenka-prev.
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "P01-DONE" scratch/bench/kami/p01-leverage.log 2>/dev/null; do sleep 30; done
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
run tenka shogun     --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --tenka '{"rewardsSearch":true}'
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --tenka '{"rewardsSearch":true}'
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --tenka '{"rewardsSearch":true,"rewardWidth":4}'
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --tenka '{"rewardsSearch":true,"rewardWidth":8,"rewardTimeMs":300}'
run tenka tenka-prev --protocol 3p --budget-ms 200 --workers 20 --games 600 --mirror --tenka '{"rewardsSearch":true}'
run tenka shogun     --protocol 3p --budget-ms 200 --workers 20 --games 600 --mirror --tenka '{"rewardsSearch":true}'
run tenka tenka-prev --protocol 2p --budget-ms 200 --workers 20 --games 400 --mirror --tenka '{"rewardsSearch":true}'
run tenka heuristic-v1 --protocol 2p --budget-ms 200 --workers 20 --games 200 --mirror --tenka '{"rewardsSearch":true}'
echo "PB1-DONE $(date +%H:%M:%S)"
