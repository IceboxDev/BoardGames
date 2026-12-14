#!/bin/bash
# Phase 0.1 — where are games decided? Phase hybrids vs Shōgun, mirrored pairs. 200 ms budget (Tenka), Shōgun iteration-capped as live.
cd /home/mantas/Documents/Projects/Personal/BoardGames
run() { echo "=== $(date +%H:%M:%S) $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^[235]p|latency|wrote"; }
for P in 5 3; do
  G=800; [ "$P" = 3 ] && G=600
  run random-tricks shogun --protocol ${P}p --budget-ms 200 --workers 20 --games $G --mirror
  run daimyo-tricks shogun --protocol ${P}p --budget-ms 200 --workers 20 --games $G --mirror
  run greedy-rewards shogun --protocol ${P}p --budget-ms 200 --workers 20 --games $G --mirror
  run tenka shogun --protocol ${P}p --budget-ms 200 --workers 20 --games $G --mirror --tenka '{"rewardsSearch":true}'
  run tenka-tricks-greedy-rewards shogun --protocol ${P}p --budget-ms 200 --workers 20 --games $G --mirror
done
echo "P01-DONE $(date +%H:%M:%S)"
