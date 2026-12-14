#!/bin/bash
# 5p follow-ups: sampler replication + Shōgun gate; is the clone's residual loss a convergence effect?
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "PHASE1B-DONE" scratch/bench/p0/phase1b.log 2>/dev/null; do sleep 30; done
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
CLONE24='{"maxNodes":1,"leaf":"tier","playout":"daimyo","playoutHonest":true,"solvePlies":0,"rootSolvePlies":0,"rewardsSearch":false,"inference":0,"epsilon":0,"timeMs":0,"iterations":144}'
run tenka shogun --protocol 5p --budget-ms 0 --workers 12 --games 240 --tenka "$CLONE24"
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 12 --games 240 --tenka '{"sampler":"mcmc"}'
run tenka shogun --protocol 5p --budget-ms 200 --workers 12 --games 240 --tenka '{"sampler":"mcmc"}'
echo "PHASE1D-DONE $(date +%H:%M:%S)"
