#!/bin/bash
# Phase 2: per-table nets. Evaluate the shared nets on 3p/5p rows first, then fit per-table playout
# (Shōgun only) and opponent (population) nets with 32 hidden units.
cd /home/mantas/Documents/Projects/Personal/BoardGames/packages/core
until grep -q "COLLECT-DONE" ../../scratch/bench/p0/collect-phase2.log 2>/dev/null; do sleep 20; done
M=src/games/senso-battle-for-japan/mcts
P=../../scratch/policy
echo "=== row counts ==="; wc -l $P/shogun-3p*.jsonl $P/shogun-5p*.jsonl $P/daimyo-3p.jsonl $P/daimyo-5p.jsonl $P/warlord-3p.jsonl $P/warlord-5p.jsonl
echo "=== shared playout net on Shōgun rows, by table ==="
pnpm exec tsx $M/eval-policy.ts $P/shogun-2p-0.jsonl $P/shogun-3p.jsonl $P/shogun-3p-0.jsonl $P/shogun-5p.jsonl $P/shogun-5p-0.jsonl --by-players
echo "=== shared opponent net on population rows, by table ==="
pnpm exec tsx $M/eval-policy.ts --model opponent $P/shogun-3p-0.jsonl $P/daimyo-3p.jsonl $P/warlord-3p.jsonl $P/shogun-5p-0.jsonl $P/daimyo-5p.jsonl $P/warlord-5p.jsonl --by-players
echo "=== fit playout 3p ==="
pnpm exec tsx $M/fit-policy.ts $P/shogun-3p.jsonl $P/shogun-3p-*.jsonl --players 3 --hidden 32 --name POLICY_MODEL_3P --out $M/policy-weights-3p.ts --note "Playout policy for 3-player tables, distilled from Shōgun self-play at that table size (plan Phase 2, 2026-09-13)."
echo "=== fit playout 5p ==="
pnpm exec tsx $M/fit-policy.ts $P/shogun-5p.jsonl $P/shogun-5p-*.jsonl --players 5 --hidden 32 --name POLICY_MODEL_5P --out $M/policy-weights-5p.ts --note "Playout policy for 5-player tables, distilled from Shōgun self-play at that table size (plan Phase 2, 2026-09-13)."
echo "=== fit opponent 3p ==="
pnpm exec tsx $M/fit-policy.ts $P/shogun-3p.jsonl $P/shogun-3p-*.jsonl $P/daimyo-3p.jsonl $P/warlord-3p.jsonl --players 3 --hidden 32 --name OPPONENT_MODEL_3P --out $M/opponent-weights-3p.ts --note "Opponent (deal-likelihood) model for 3-player tables, fitted on a population of styles (Shōgun, Daimyō, Warlord) at that table size."
echo "=== fit opponent 5p ==="
pnpm exec tsx $M/fit-policy.ts $P/shogun-5p.jsonl $P/shogun-5p-*.jsonl $P/daimyo-5p.jsonl $P/warlord-5p.jsonl --players 5 --hidden 32 --name OPPONENT_MODEL_5P --out $M/opponent-weights-5p.ts --note "Opponent (deal-likelihood) model for 5-player tables, fitted on a population of styles (Shōgun, Daimyō, Warlord) at that table size."
echo "FIT-DONE $(date +%H:%M:%S)"
