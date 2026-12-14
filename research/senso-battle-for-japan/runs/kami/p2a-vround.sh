#!/bin/bash
# Phase 2a — learned tier cells (vround leaf) vs the tier table, mirrored pairs, 5p first.
cd /home/mantas/Documents/Projects/Personal/BoardGames
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 12 --games 800 --mirror --tenka '{"leaf":"vround"}'
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 12 --games 800 --mirror --tenka '{"leaf":"vround","rewardsSearch":true}'
run tenka shogun --protocol 5p --budget-ms 200 --workers 12 --games 800 --mirror --tenka '{"leaf":"vround"}'
echo "P2A-DONE $(date +%H:%M:%S)"
