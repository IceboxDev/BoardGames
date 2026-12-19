#!/bin/bash
# After CS: Fix 5 (who loses the 6p side choice) and league L1 (Fix 2 inside the search), on b44.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
until grep -q " done" logs/cs.log; do sleep 120; done
L="iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin"
nice -n 15 venv/bin/python b44/bench/gate.py SO6 --set G-SO6 --sw7 b44/build/sw7 --threads 12 --sizes 6 --opps arch \
  --primary arch --games 512 --block 256 --aa 1 --decide margin --latency-budget 0 --base "$L" \
  --add me "$L sides=me" --add opp "$L sides=opp" --add all "$L sides=choose" \
  --note "Fix 5: the 6p side-choice loss (GOAL1 770 vs 824): only Strategist chooses / only opponents / everyone" > logs/so6.log 2>&1
nice -n 15 venv/bin/python b44/bench/league.py L1 --sw7 b44/build/sw7 --threads 12 --dir league --sizes 6,7 --games 256 \
  --pools arch,tuned,tunedx,mix --ref live \
  --agent live "$L" --agent oppw "$L oppw=tuned" --agent selft "$L self=tuned" \
  --agent tunedbot "me=tuned" --agent archbot "me=arch" \
  --note "Fix 2 in the search: unknown seats modelled as tuned (oppw), my own play by tuned weights (selft); tunedx/mix are held out" > logs/l1.log 2>&1
date -u +"%F %T done" >> logs/l1.log
