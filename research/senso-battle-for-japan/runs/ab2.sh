#!/bin/bash
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "ALL-DONE" scratch/bench/ab1.log; do sleep 15; done
run() { echo "=== $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^2p|latency|^3p|^5p"; }
run tenka shogun --protocol 2p --budget-ms 100 --workers 12 --tenka '{"maxNodes":1,"leaf":"tier","playoutHonest":true,"solvePlies":0}'
run tenka shogun --protocol 2p --budget-ms 100 --workers 12 --tenka '{"maxNodes":1}'
run tenka shogun --protocol 2p --budget-ms 100 --workers 12 --tenka '{"maxNodes":1,"playoutHonest":true,"leaf":"tier"}'
run tenka shogun --protocol 2p --budget-ms 100 --workers 12 --tenka '{"maxNodes":1,"playoutHonest":true}'
echo ALL-DONE
