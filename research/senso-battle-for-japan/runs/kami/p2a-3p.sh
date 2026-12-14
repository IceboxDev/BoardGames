#!/bin/bash
# Phase 2a at 3p (cell net R² 0.59 → 0.84) and the 3p/2p Kami regression checks.
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "P2A-DONE" scratch/bench/kami/p2a-vround.log 2>/dev/null; do sleep 30; done
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
run tenka tenka-prev --protocol 3p --budget-ms 200 --workers 12 --games 600 --mirror --tenka '{"leaf":"vround"}'
run kami tenka --protocol 5p --budget-ms 200 --workers 12 --games 800 --mirror
run kami shogun --protocol 2p --budget-ms 200 --workers 12 --games 400 --mirror
echo "P2A3-DONE $(date +%H:%M:%S)"
