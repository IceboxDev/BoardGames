#!/bin/bash
# H7 — confirm H6 at 6-7p on fresh deals: exact rollouts vs net4 leaves, plus a variant cut to the 8 s budget.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
nice -n 15 venv/bin/python b39/bench/gate.py H7 --sw7 b39/build/sw7 --threads 8 \
  --sizes 6,7 --opps arch --primary arch --games 512 --block 256 --aa 1 --latency-budget 0 \
  --add nonet "iters=3000 worlds=1000 endgame=3" \
  --add nonet18 "iters=1800 worlds=1000 endgame=3" \
  --note "H6 follow-up: nonet +3.9/+3.5 pts at 6/7p, -2 at 5p; confirm on fresh deals and test a budget-fitting cut" > logs/h7.log 2>&1
date -u +"%F %T done" >> logs/h7.log
