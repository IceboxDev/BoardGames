#!/bin/bash
# Phase 6 ship gates for Kami (width 8 / 300 ms): absolute and paired references at every table size.
cd /home/mantas/Documents/Projects/Personal/BoardGames
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
run kami shogun --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror
run kami tenka  --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror
run kami tenka  --protocol 3p --budget-ms 200 --workers 20 --games 600 --mirror
run kami shogun --protocol 3p --budget-ms 200 --workers 20 --games 600 --mirror
run kami tenka  --protocol 2p --budget-ms 200 --workers 20 --games 400 --mirror
run kami shogun --protocol 2p --budget-ms 200 --workers 20 --games 400 --mirror
run kami heuristic-v1 --protocol 2p --budget-ms 200 --workers 20 --games 200 --mirror
echo "P6-DONE $(date +%H:%M:%S)"
