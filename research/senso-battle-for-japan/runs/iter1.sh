#!/bin/bash
# Expert iteration 1: refit the policy on Tenka's own decisions (alone and mixed with Shōgun's), bench each.
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "ALL-DONE" scratch/bench/collect-tenka.log && grep -q "ALL-DONE" scratch/bench/ab17.log; do sleep 15; done
W=packages/core/src/games/senso-battle-for-japan/mcts/policy-weights.ts
cp $W scratch/policy/shogun-mlp16-weights.ts
run() { echo "=== $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^2p|latency|^3p|^5p|seat"; }
CFG='{"maxNodes":1,"leaf":"tier","playout":"learned","rewardsSearch":false,"inference":3}'
cd packages/core
echo "--- fit: tenka only"
pnpm exec tsx src/games/senso-battle-for-japan/mcts/fit-policy.ts ../../scratch/policy/tenka-2p-0.jsonl ../../scratch/policy/tenka-2p-1.jsonl ../../scratch/policy/tenka-2p-2.jsonl ../../scratch/policy/tenka-2p-3.jsonl ../../scratch/policy/tenka-3p.jsonl ../../scratch/policy/tenka-5p.jsonl --hidden 16 --epochs 30 --out ../../scratch/policy/tenka-mlp16-weights.ts 2>&1 | grep -v WARN | tail -2
echo "--- fit: mixed"
pnpm exec tsx src/games/senso-battle-for-japan/mcts/fit-policy.ts ../../scratch/policy/tenka-2p-0.jsonl ../../scratch/policy/tenka-2p-1.jsonl ../../scratch/policy/tenka-2p-2.jsonl ../../scratch/policy/tenka-2p-3.jsonl ../../scratch/policy/tenka-3p.jsonl ../../scratch/policy/tenka-5p.jsonl ../../scratch/policy/shogun-2p-0.jsonl ../../scratch/policy/shogun-2p-1.jsonl ../../scratch/policy/shogun-3p.jsonl ../../scratch/policy/shogun-5p.jsonl --hidden 16 --epochs 30 --out ../../scratch/policy/mixed-mlp16-weights.ts 2>&1 | grep -v WARN | tail -2
cd ../..
cp scratch/policy/tenka-mlp16-weights.ts $W
run tenka shogun --protocol 2p --budget-ms 100 --workers 12 --tenka "$CFG"
cp scratch/policy/mixed-mlp16-weights.ts $W
run tenka shogun --protocol 2p --budget-ms 100 --workers 12 --tenka "$CFG"
cp scratch/policy/shogun-mlp16-weights.ts $W
echo "restored shogun-fitted weights"
echo ALL-DONE
