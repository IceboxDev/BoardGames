#!/bin/bash
# Step 2 gate: does exact (double-dummy) evaluation help once compute is free? Iteration-capped, same deals per arm.
cd /home/mantas/Documents/Projects/Personal/BoardGames
run() { echo "=== $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^2p|^3p|latency|seat"; }
run tenka shogun --protocol 2p --budget-ms 0 --workers 12 --tenka '{"timeMs":0,"iterations":7000}'
run tenka shogun --protocol 2p --budget-ms 0 --workers 12 --tenka '{"timeMs":0,"iterations":7000,"solvePlies":4}'
run tenka shogun --protocol 2p --budget-ms 0 --workers 12 --tenka '{"timeMs":0,"iterations":7000,"solvePlies":8}'
run tenka shogun --protocol 2p --budget-ms 0 --workers 12 --tenka '{"timeMs":0,"iterations":7000,"rootSolvePlies":12,"rootSolveDets":500}'
run tenka shogun --protocol 2p --budget-ms 0 --workers 12 --tenka '{"timeMs":0,"iterations":7000,"rootSolvePlies":12,"rootSolveDets":2000}'
run tenka shogun --protocol 2p --budget-ms 0 --workers 12 --tenka '{"timeMs":0,"iterations":7000,"rootSolvePlies":14,"rootSolveDets":500}'
run tenka shogun --protocol 2p --budget-ms 0 --workers 12 --tenka '{"timeMs":0,"iterations":1500,"solvePlies":12}'
run tenka shogun --protocol 3p --budget-ms 0 --workers 12 --tenka '{"timeMs":0,"iterations":4400}'
run tenka shogun --protocol 3p --budget-ms 0 --workers 12 --tenka '{"timeMs":0,"iterations":4400,"rootSolvePlies":12,"rootSolveDets":500}'
echo ALL-DONE
