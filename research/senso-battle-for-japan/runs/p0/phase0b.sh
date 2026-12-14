#!/bin/bash
# Phase 0 addendum: which 5p evaluation has headroom under perfect information?
cd /home/mantas/Documents/Projects/Personal/BoardGames
# phase0 finished before this launch
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
run tenka shogun --protocol 5p --budget-ms 200 --workers 12 --games 240 --tenka '{"cheat":true,"playout":"daimyo","epsilon":0.3}'
run tenka shogun --protocol 5p --budget-ms 200 --workers 12 --games 240 --tenka '{"cheat":true,"playout":"learned","epsilon":0.3,"leaf":"exact"}'
echo "PHASE0B-DONE $(date +%H:%M:%S)"
