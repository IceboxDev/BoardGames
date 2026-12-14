#!/bin/bash
# Phase 0.2 data: 500 games per table size, mixed population, Tenka at 100 ms, 8 counterfactual rewards phases per round.
cd /home/mantas/Documents/Projects/Personal/BoardGames
C=packages/core/src/games/senso-battle-for-japan/mcts/collect-value.ts
for P in 5 3 2; do
  for i in 0 1 2 3; do
    npx tsx $C $P 125 $((P*10000 + i*1000)) scratch/value/p02-${P}p-$i 100 > scratch/value/p02-${P}p-$i.log 2>&1 &
  done
  wait
  echo "collected ${P}p $(date +%H:%M:%S)"
done
echo "P02-DONE $(date +%H:%M:%S)"
