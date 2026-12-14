#!/bin/bash
# Phase 2 data: Shōgun self-play at 3p/5p to parity with 2p, plus Daimyō/Warlord at 3p/5p for the population model.
cd /home/mantas/Documents/Projects/Personal/BoardGames/packages/core
until grep -q "PHASE0B-DONE" ../../scratch/bench/p0/phase0b.log 2>/dev/null; do sleep 20; done
C=src/games/senso-battle-for-japan/mcts/collect-policy.ts
P=../../scratch/policy
for i in 0 1 2 3; do pnpm exec tsx $C shogun 3 100 $((3000+i*100)) $P/shogun-3p-$i.jsonl > $P/collect-shogun-3p-$i.log 2>&1 & done
for i in 0 1 2 3; do pnpm exec tsx $C shogun 5 60 $((5000+i*100)) $P/shogun-5p-$i.jsonl > $P/collect-shogun-5p-$i.log 2>&1 & done
pnpm exec tsx $C heuristic-v1 5 250 7000 $P/daimyo-5p.jsonl > $P/collect-daimyo-5p.log 2>&1 &
pnpm exec tsx $C aggressive 3 200 8000 $P/warlord-3p.jsonl > $P/collect-warlord-3p.log 2>&1 &
pnpm exec tsx $C aggressive 5 200 9000 $P/warlord-5p.jsonl > $P/collect-warlord-5p.log 2>&1 &
wait
echo "COLLECT-DONE $(date +%H:%M:%S)"
