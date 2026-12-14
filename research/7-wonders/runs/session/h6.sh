#!/bin/bash
# H6 — exact rollouts (no value net) against the live net4-hybrid leaves, 3-7p.
# On 7p deal 326 (Olympia) live loses 6/6 search seeds, no-net wins 5/6.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
nice -n 15 venv/bin/python b39/bench/gate.py H6 --sw7 b39/build/sw7 --threads 8 \
  --sizes 3,4,5,6,7 --opps arch --primary arch --games 256 --block 128 --aa 1 --latency-budget 0 \
  --add nonet "iters=3000 worlds=1000 endgame=3" \
  --note "exact rollouts (no net) vs net4 hybrid leaves; latency not judged here" > logs/h6.log 2>&1
date -u +"%F %T done" >> logs/h6.log
