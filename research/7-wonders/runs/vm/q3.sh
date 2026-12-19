#!/bin/bash
# When L1 finishes, give L2 the whole box: stop q2's 3-thread L2 and rerun it on 15 threads (finished cells are cached).
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
until grep -qE "^[0-9]{4}-[0-9-]+ [0-9:]+ done$" logs/l1.log; do sleep 60; done
pkill -f "rl/run1/q2.sh|bash q2.sh|./q2.sh" ; pkill -f "league.py L2"; pkill -f "set=L-L2"
sleep 5
L="iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin"
B=rl/run1/gen052.policy.bin
nice -n 15 venv/bin/python b44/bench/league.py L2 --sw7 b44/build/sw7 --threads 15 --dir league --sizes 6,7 --games 128 \
  --pools tuned,tunedx,arch --ref live --agent live "$L" --agent prior "$L policy=$B puct=1 netcands=1" \
  --agent roll6 "iters=600 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin rollpol=$B" --agent polbot "me=rlpol policy=$B" \
  --agent tunedbot "me=tuned" \
  --note "Fix 4 in the search: $B as PUCT prior + candidates (prior), as the rollouts at equal time (roll6), alone (polbot)" >> logs/l2.log 2>&1
date -u +"%F %T done" >> logs/l2.log
