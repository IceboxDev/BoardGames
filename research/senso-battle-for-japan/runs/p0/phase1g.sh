#!/bin/bash
# 5p playout noise: does more ε help where averaging over lines is what the deal average really does?
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "PHASE1E-DONE" scratch/bench/p0/phase1e.log 2>/dev/null; do sleep 30; done
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 12 --games 240 --tenka '{"epsilon":0.5}'
run tenka tenka-prev --protocol 3p --budget-ms 200 --workers 12 --games 200 --tenka '{"epsilon":0.5}'
echo "PHASE1G-DONE $(date +%H:%M:%S)"
