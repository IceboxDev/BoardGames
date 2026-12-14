#!/bin/bash
cd /home/mantas/Documents/Projects/Personal/BoardGames
run() { echo "=== $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^2p|latency|^3p|^5p"; }
run tenka shogun --protocol 2p --budget-ms 100 --workers 12
run tenka shogun --protocol 2p --budget-ms 100 --workers 12 --tenka '{"rootPaired":false}'
run tenka shogun --protocol 2p --budget-ms 100 --workers 12 --tenka '{"playoutHonest":true}'
run tenka shogun --protocol 2p --budget-ms 100 --workers 12 --tenka '{"rootSolvePlies":12}'
run tenka shogun --protocol 2p --budget-ms 100 --workers 12 --tenka '{"solvePlies":8}'
run tenka shogun --protocol 2p --budget-ms 100 --workers 12 --tenka '{"leaf":"tier"}'
echo ALL-DONE
