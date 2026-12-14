#!/bin/bash
cd /home/mantas/Documents/Projects/Personal/BoardGames
run() { echo "=== $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^2p|latency|^3p|^5p"; }
run tenka shogun --protocol 2p --budget-ms 100 --workers 12 --tenka '{"rewardsSearch":false}'
run tenka shogun --protocol 2p --budget-ms 100 --workers 12
run tenka shogun --protocol 2p --budget-ms 100 --workers 12 --tenka '{"rewardsSearch":false,"leaf":"tier"}'
run tenka shogun --protocol 2p --budget-ms 1000 --workers 12 --tenka '{"rewardsSearch":false}'
echo ALL-DONE
