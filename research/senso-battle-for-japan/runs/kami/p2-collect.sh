#!/bin/bash
# Phase 2/3 data: 3000 5p games (mixed population, Tenka 60 ms) with post-rewards boards and sampled plies; then 1500 3p.
cd /home/mantas/Documents/Projects/Personal/BoardGames
C=packages/core/src/games/senso-battle-for-japan/mcts/collect-value.ts
for i in 0 1 2 3 4 5; do npx tsx $C 5 500 $((60000 + i*1000)) scratch/value/p2-5p-$i 60 > scratch/value/p2-5p-$i.log 2>&1 & done; wait
echo "collected 5p $(date +%H:%M:%S)"
for i in 0 1 2 3 4 5; do npx tsx $C 3 250 $((70000 + i*1000)) scratch/value/p2-3p-$i 60 > scratch/value/p2-3p-$i.log 2>&1 & done; wait
echo "P2-COLLECT-DONE $(date +%H:%M:%S)"
