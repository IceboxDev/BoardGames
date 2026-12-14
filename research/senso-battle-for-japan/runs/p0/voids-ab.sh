#!/bin/bash
# Direct A/B of the one default-behaviour change: replayed decisions see revealed voids (new default)
# vs the root's final mask (pre-2026-09-13). tenka = "root" (old), tenka-prev = new default.
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "FINAL-GATE-DONE" scratch/bench/p0/final-gate.log 2>/dev/null; do sleep 30; done
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 12 --games 240 --tenka '{"inferenceVoids":"root"}'
run tenka tenka-prev --protocol 2p --budget-ms 200 --workers 12 --games 400 --tenka '{"inferenceVoids":"root"}'
run tenka tenka-prev --protocol 3p --budget-ms 200 --workers 12 --games 200 --tenka '{"inferenceVoids":"root"}'
echo "VOIDS-AB-DONE $(date +%H:%M:%S)"
