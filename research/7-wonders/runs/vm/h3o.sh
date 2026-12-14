#!/bin/bash
# H3O: strategy fusion. obs=1 (below the root, branch on the hand this seat is passed next,
# so its later decisions are planned per observation) vs the live base, arch 6p/7p; the A/A
# floor comes from the H3S controls (same set, base, scope). Runs after h3.sh.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
until grep -q " done$" logs/h3.log; do sleep 60; done
G="nice -n 15 ./venv/bin/python b33/bench/gate.py"
C="--sizes 6,7 --opps arch --primary arch --games 384 --block 128 --threads 12 --sw7 b33/build/sw7 --dir gate --changelog sp/CHANGELOG.md --set G-H2"
date -u +"%F %T start H3O"
$G H3O --add obs1 "iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin obs=1" $C \
   --note "strategy fusion: obs=1 branches on the next hand passed (inference already at the posterior, inferbench)"
date -u +"%F %T done"
