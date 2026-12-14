#!/bin/bash
# Is a stronger cheap-card tie-break better still? (1e-4 beat 4e-6 at 2p and 5p.)
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "PHASE1C-DONE" scratch/bench/p0/phase1c.log 2>/dev/null; do sleep 30; done
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
run tenka tenka-prev --protocol 2p --budget-ms 200 --workers 12 --games 400 --tenka '{"strengthTiebreak":3e-4}'
run tenka tenka-prev --protocol 5p --budget-ms 200 --workers 12 --games 240 --tenka '{"strengthTiebreak":3e-4}'
echo "PHASE1E-DONE $(date +%H:%M:%S)"
