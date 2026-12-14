#!/bin/bash
# Phase 2 A/B: per-table playout and opponent nets vs the shared ones (tenka-prev), 200 ms, 12 workers.
cd /home/mantas/Documents/Projects/Personal/BoardGames
until [ -f scratch/bench/p0/models-ready ]; do sleep 20; done
until grep -q "PHASE1B-DONE" scratch/bench/p0/phase1b.log 2>/dev/null; do sleep 20; done
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
for P in 5 3; do
  G=200; [ "$P" = 5 ] && G=240
  run tenka tenka-prev --protocol ${P}p --budget-ms 200 --workers 12 --games $G --tenka '{"playoutModel":"per-table"}'
  run tenka tenka-prev --protocol ${P}p --budget-ms 200 --workers 12 --games $G --tenka '{"opponentModel":"per-table"}'
  run tenka tenka-prev --protocol ${P}p --budget-ms 200 --workers 12 --games $G --tenka '{"playoutModel":"per-table","opponentModel":"per-table"}'
done
echo "PHASE1C-DONE $(date +%H:%M:%S)"
