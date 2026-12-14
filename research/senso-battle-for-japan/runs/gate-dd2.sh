#!/bin/bash
# Extension: whole-round exact PIMC in 2p (the classic double-dummy PIMC), with and without deal weighting.
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "ALL-DONE" scratch/bench/gate-dd.log; do sleep 20; done
run() { echo "=== $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^2p|^3p|latency|seat"; }
run tenka shogun --protocol 2p --budget-ms 0 --workers 12 --tenka '{"timeMs":0,"iterations":7000,"rootSolvePlies":26,"rootSolveDets":2000}'
run tenka shogun --protocol 2p --budget-ms 0 --workers 12 --tenka '{"timeMs":0,"iterations":7000,"rootSolvePlies":26,"rootSolveDets":2000,"inference":0}'
echo ALL-DONE
