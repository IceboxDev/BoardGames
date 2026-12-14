#!/bin/bash
# Population opponent model (Shōgun + Daimyō + Warlord decisions) for inference; playouts keep the Shōgun-fitted net.
cd /home/mantas/Documents/Projects/Personal/BoardGames
until grep -q "ALL-DONE" scratch/bench/ab19.log; do sleep 15; done
O=packages/core/src/games/senso-battle-for-japan/mcts/opponent-weights.ts
cp $O scratch/policy/opponent-weights.default.ts
sed 's/export const POLICY_MODEL/export const OPPONENT_MODEL/' scratch/policy/population-mlp16-weights.ts > $O
run() { echo "=== $* ==="; pnpm --filter @boardgames/core bench -- "$@" 2>&1 | grep -E "^2p|latency|^3p|^5p|seat"; }
CFG='{"maxNodes":1,"leaf":"tier","playout":"learned","rewardsSearch":false,"inference":3}'
run tenka shogun --protocol 2p --budget-ms 100 --workers 12 --tenka "$CFG"
run tenka heuristic-v1 --protocol 2p --budget-ms 100 --workers 12 --games 200 --tenka "$CFG"
cp scratch/policy/opponent-weights.default.ts $O
echo "restored default opponent model"
echo ALL-DONE
