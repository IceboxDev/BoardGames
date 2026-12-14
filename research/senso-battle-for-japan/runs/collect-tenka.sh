#!/bin/bash
cd /home/mantas/Documents/Projects/Personal/BoardGames/packages/core
until grep -q "ALL-DONE" ../../scratch/bench/ab14.log; do sleep 15; done
CFG='{"maxNodes":1,"leaf":"tier","rewardsSearch":false,"inference":3,"playout":"learned"}'
for i in 0 1 2 3; do pnpm exec tsx src/games/senso-battle-for-japan/mcts/collect-policy.ts tenka 2 100 $((20000+i*1000)) ../../scratch/policy/tenka-2p-$i.jsonl 100 "$CFG" > ../../scratch/policy/collect-tenka-2p-$i.log 2>&1 & done
pnpm exec tsx src/games/senso-battle-for-japan/mcts/collect-policy.ts tenka 3 60 25000 ../../scratch/policy/tenka-3p.jsonl 100 "$CFG" > ../../scratch/policy/collect-tenka-3p.log 2>&1 &
pnpm exec tsx src/games/senso-battle-for-japan/mcts/collect-policy.ts tenka 5 40 27000 ../../scratch/policy/tenka-5p.jsonl 100 "$CFG" > ../../scratch/policy/collect-tenka-5p.log 2>&1 &
wait
echo ALL-DONE
