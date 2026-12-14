#!/bin/bash
# Phase 0.4 — softmax-sampled honest playouts vs argmax+ε (tenka-prev), mirrored pairs.
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "PB2-DONE" scratch/bench/kami/pb2-cubes.log 2>/dev/null; do sleep 30; done
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --tenka '{"playoutTemperature":1,"epsilon":0}'
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --tenka '{"playoutTemperature":1,"epsilon":0.15}'
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 20 --games 800 --mirror --tenka '{"playoutTemperature":2,"epsilon":0}'
run tenka tenka-prev --protocol 3p --budget-ms 200 --workers 20 --games 600 --mirror --tenka '{"playoutTemperature":1,"epsilon":0}'
run tenka tenka-prev --protocol 2p --budget-ms 200 --workers 20 --games 400 --mirror --tenka '{"playoutTemperature":1,"epsilon":0}'
echo "P04-DONE $(date +%H:%M:%S)"
